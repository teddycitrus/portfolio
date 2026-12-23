// Bundles a TypeScript entry, opens it in headless Chrome as `window.audio`, and writes rendered sound to WAV.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rolldown } from 'rolldown';
import { launch } from '../lib/chrome.mjs';

export const OUT = process.env.AUDIO_OUT || join(tmpdir(), 'portfolio-audio');

export const bundle = async (input, minify = false) => {
  const build = await rolldown({ input });
  const { output } = await build.generate({ format: 'esm', minify });
  await build.close();
  return output[0].code;
};

/** 32 bit float stereo WAV, so quiet faults are not hidden by rounding. */
const wav = (samples, rate) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + samples.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 8, 28);
  h.writeUInt16LE(8, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(samples.length, 40);
  return Buffer.concat([h, samples]);
};

/** Defines `save(name, buffer)` in the page. */
const HTML = `<!doctype html><link rel="icon" href="data:,"><title>audio</title><script type="module">
import * as audio from './audio.js';
window.audio = audio;
window.save = async (name, buffer) => {
  const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(buffer.numberOfChannels - 1)];
  const both = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i += 1) (both[2 * i] = l[i]), (both[2 * i + 1] = r[i]);
  await fetch('/' + name + '?' + buffer.sampleRate, { method: 'POST', body: both.buffer });
};
</script>`;

/** Shares the common browser unless `own` or `args` ask for a separate one, as timing runs should. */
export const open = async (entry, { args, own } = {}) => {
  const code = await bundle(entry);
  mkdirSync(OUT, { recursive: true });
  const server = createServer((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://x');
    if (req.method === 'POST') {
      const parts = [];
      req.on('data', (d) => parts.push(d));
      req.on('end', () => {
        writeFileSync(join(OUT, `${pathname.slice(1)}.wav`), wav(Buffer.concat(parts), Number(search.slice(1))));
        res.end();
      });
      return;
    }
    const js = pathname.endsWith('.js');
    res.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' });
    res.end(js ? code : HTML);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const chrome = await launch({ gpu: 'none', args, own });
  const page = await chrome.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return {
    page,
    /** Processor seconds this browser's pages have used so far. Unlike a stopwatch it is fair on a busy machine. */
    cpu: async () => {
      const { processInfo } = await chrome.send('SystemInfo.getProcessInfo');
      return processInfo.filter((p) => p.type === 'renderer').reduce((sum, p) => sum + p.cpuTime, 0);
    },
    close: async () => {
      await chrome.close();
      server.closeAllConnections();
      server.close();
    },
  };
};

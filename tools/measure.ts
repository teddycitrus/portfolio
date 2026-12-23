// Measures the built site on the real GPU: what is downloaded, how long things take, what a frame costs.
//   node tools/measure.ts            after npm run build
// Options: --dir dist  --size 1440x900  --dpr 1.5  --mobile  --net slow4g|fast4g  --cpu 4 (slowdown)  --stops about-hello,contact
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, sleep } from './lib/chrome.mjs';
import { serve } from './lib/serve.mjs';

const args = process.argv.slice(2);
const flag = (name: string, or: string): string => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const [width, height] = flag('size', '1440x900').split('x').map(Number);
const NET: Record<string, [number, number]> = { slow4g: [150, 1.6], fast4g: [60, 9] };

const site = await serve(resolve(flag('dir', 'dist')));
const browser = await launch({ size: [width, height], own: true });
const page = await browser.newPage({ width, height, dpr: Number(flag('dpr', '1.5')), mobile: args.includes('--mobile') });
const row = (name: string, x: unknown): void => console.log(name.padEnd(24), typeof x === 'string' ? x : JSON.stringify(x));
try {
  await page.send('Network.enable');
  const net = NET[flag('net', '')];
  if (net) await page.send('Network.emulateNetworkConditions', { offline: false, latency: net[0], downloadThroughput: (net[1] * 1e6) / 8, uploadThroughput: 1e5 });
  const slow = Number(flag('cpu', '1'));
  if (slow > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const names = new Map<string, string>();
  const got: [string, number][] = [];
  page.on('Network.requestWillBeSent', (e: { requestId: string; request: { url: string } }) => names.set(e.requestId, e.request.url));
  page.on('Network.loadingFinished', (e: { requestId: string; encodedDataLength: number }) => {
    const url = names.get(e.requestId) ?? '';
    if (url.startsWith('http')) got.push([url.split('/').pop() || 'index.html', Math.round(e.encodedDataLength)]);
  });
  // a browser that has been in use: its graphics process is up before the visitor comes
  await page.goto('about:blank');
  await page.eval("(() => { const g = document.createElement('canvas').getContext('webgl2'); g.clear(16384); g.finish(); })()");
  await sleep(600);
  await page.onNew(readFileSync(new URL('./lib/probe.js', import.meta.url), 'utf8'));
  await page.goto(site.url);
  for (let i = 0; i < 400 && !(await page.eval("performance.getEntriesByName('worlds').length")); i += 1) await sleep(50);
  await sleep(1200);
  row('gpu', await page.eval("(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); })()"));
  row('first paint ms', await page.eval("Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1)"));
  row('sky, worlds ms', await page.eval("['sky', 'worlds'].map((n) => Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1))"));
  row('programs, link ms', await page.eval('[__probe.programs, Math.round(__probe.linkMs)]'));
  row('long tasks before start', await page.eval('__probe.long.splice(0)'));
  row('downloaded', `${(got.reduce((s, g) => s + g[1], 0) / 1024).toFixed(0)} KB in ${got.length} requests: ${got.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, b]) => `${n} ${(b / 1024).toFixed(1)}`).join(', ')}`);
  const steady = async (name: string, ms = 3000): Promise<void> => {
    await page.eval('__probe.start()');
    await sleep(ms);
    const s = await page.eval('({ ...__probe.stop(), long: __probe.long.splice(0) })');
    // an idle card runs at a low clock and makes a frame look dear, so some are drawn flat out as well
    const flat: number[] = [];
    for (let i = 0; i < 3; i += 1) flat.push(await page.eval('__probe.burst(90)'));
    await sleep(100);
    await page.eval('__probe.long.length = 0');
    row(name, { ...s, flatOut: +Math.min(...flat).toFixed(2) });
  };
  await steady('opening screen');
  await page.eval('__probe.start()');
  await page.click(width / 2, height * 0.92);
  await sleep(2700);
  row('launch', await page.eval('({ ...__probe.stop(), long: __probe.long.splice(0) })'));
  await sleep(600);
  await steady('open space');
  const stops = flag('stops', '').split(',').filter(Boolean);
  const all: string[] = stops.length ? stops : await page.eval("[...document.querySelectorAll('article')].map((a) => a.id)");
  for (const id of all) {
    await page.eval('__probe.long.length = 0; __probe.start()');
    const ms = await page.eval(`new Promise((done) => {
      const t = performance.now();
      const panel = document.getElementById('panel');
      (document.querySelector('#nav a[href="#${id}"]') ?? document.querySelector('#nav a[href="#' + document.getElementById('${id}').closest('section').id + '"]')).click();
      const look = () => (panel.classList.contains('open') && panel.dataset.stop === '${id}') || performance.now() - t > 12000 ? done(Math.round(performance.now() - t)) : setTimeout(look, 16);
      look();
    })`);
    row(`trip to ${id}`, { ms, ...(await page.eval('({ ...__probe.stop(), long: __probe.long.splice(0) })')) });
    await sleep(700);
    await steady(`at ${id}`, 2000);
  }
  await page.eval('__probe.long.length = 0; __probe.start(); document.getElementById("mode").click()');
  await sleep(2000);
  row('the sheet', await page.eval('({ ...__probe.stop(), long: __probe.long.splice(0) })'));
  row('heap MB', ((await page.send('Runtime.getHeapUsage')).usedSize / 1e6).toFixed(1));
  const errors = page.errors.filter((e) => !e.includes('favicon'));
  if (errors.length) row('errors', errors.slice(0, 5));
} finally {
  await browser.close();
  site.close();
}
process.exit(0);

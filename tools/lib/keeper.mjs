// Keeps one headless browser open for all tool runs and closes it after two idle minutes. Started by chrome.mjs.
import { createServer } from 'node:http';
import { sleep, start } from './chrome.mjs';

const [, , gpu, port] = process.argv;
const IDLE = 120e3;
let last = Date.now();
let ready;
// the port is the lock: a second keeper finds it taken and leaves
const server = createServer(async (_, res) => {
  last = Date.now();
  try {
    res.end((await ready).url);
  } catch {
    res.destroy();
    process.exit(1);
  }
});
server.once('error', () => process.exit(0));
server.listen(Number(port), '127.0.0.1', async () => {
  ready = start(gpu);
  const browser = await ready;
  browser.proc.once('exit', () => process.exit(0));
  const list = browser.url.replace(/^ws/, 'http').replace(/devtools.*/, 'json/list');
  for (;;) {
    await sleep(10e3);
    // the blank page it was started with is always there
    const pages = await fetch(list).then((r) => r.json()).then((l) => l.filter((t) => t.type === 'page').length, () => 0);
    if (pages > 1) last = Date.now();
    if (Date.now() - last > IDLE) break;
  }
  server.close();
  browser.proc.removeAllListeners('exit');
  browser.kill();
  process.exit(0);
});

// Photographs the running site.
//   node tools/shot.ts gate space about-hello read     the opening screen, all worlds, one stop and the sheet with the words
//   wait500 waits, over820,240 points at that spot, both without a click to start when they come first
// Options: --out <dir>  --size 1440x900  --dpr 1  --mobile  --reduced  --clean (no buttons)  --dist (the built site)
// The picture other sites show for this one: node tools/shot.ts gate --clean --size 1200x630 --out public, saved as og.jpg
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch, sleep } from './lib/chrome.mjs';
import { serve } from './lib/serve.mjs';

const args = process.argv.slice(2);
const flag = (name: string, or: string): string => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const has = (name: string): boolean => args.includes(`--${name}`);
const steps = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1]?.startsWith('--') && !['--mobile', '--reduced', '--clean', '--dist'].includes(args[i - 1])));
const out = resolve(flag('out', '.shots'));
const [width, height] = flag('size', '1440x900').split('x').map(Number);
mkdirSync(out, { recursive: true });

let base: string;
let stop: () => unknown;
if (has('dist')) {
  if (!existsSync('dist/index.html')) throw new Error('build first');
  const s = await serve(resolve('dist'));
  [base, stop] = [s.url, s.close];
} else {
  const config = process.env.SHOT_CONFIG;
  const s = await createServer({ ...(config ? { configFile: config } : {}), root: resolve('.'), server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' });
  await s.listen();
  base = `http://127.0.0.1:${(s.httpServer!.address() as { port: number }).port}/`;
  stop = () => s.close();
}
const browser = await launch({ size: [width, height] });
const tag = `${width}x${height}`;
try {
  const page = await browser.newPage({ width, height, dpr: Number(flag('dpr', '1')), mobile: has('mobile'), reduced: has('reduced') });
  await page.goto(base);
  const shot = async (name: string): Promise<void> => {
    await page.shot(`${out}/${name}-${tag}.jpg`, { quality: 92 });
    console.log(`${name}-${tag}.jpg`);
  };
  for (let i = 0; i < 200 && !(await page.eval("document.documentElement.classList.contains('sky') || !document.documentElement.className")); i += 1) await sleep(25);
  if (has('clean')) await page.eval("document.head.insertAdjacentHTML('beforeend', '<style>#bar, #hint, #tags, #ways { display: none !important }</style>')");
  await sleep(1500);
  for (const step of steps) {
    if (step.startsWith('wait')) {
      await sleep(Number(step.slice(4)));
      continue;
    }
    if (step !== 'gate' && (await page.eval("document.documentElement.classList.contains('gate')"))) {
      await page.click(width / 2, height * 0.9);
      if (step === 'launch') {
        for (const [i, ms] of [500, 700, 700].entries()) {
          await sleep(ms);
          await shot(`launch-${i}`);
        }
        continue;
      }
      await sleep(3200);
    }
    if (step.startsWith('over')) {
      const [x, y] = step.slice(4).split(',').map(Number);
      await page.mouse('mouseMoved', x, y);
      await sleep(400);
    } else if (step === 'read') {
      await page.eval("document.getElementById('mode').click()");
      await sleep(700);
    } else if (step === 'space') {
      await page.eval("document.getElementById('home').click()");
      await sleep(3600);
    } else if (step !== 'gate') {
      // the only stop of a place is in the menu under the name of the place
      await page.eval(`(document.querySelector('#nav a[href="#${step}"]') ?? document.querySelector('#nav a[href="#' + document.getElementById('${step}').closest('section').id + '"]')).click()`);
      for (let i = 0; i < 160 && !(await page.eval("document.getElementById('panel').classList.contains('open')")); i += 1) await sleep(50);
      await sleep(1100);
    }
    await shot(step.replace(/\W/g, '-'));
  }
  const errors = page.errors.filter((e) => !e.includes('favicon'));
  if (errors.length) console.log('page errors:', [...new Set(errors)].slice(0, 6));
} finally {
  await browser.close();
  await stop();
}
process.exit(0);

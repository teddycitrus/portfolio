// Bakes a world or a single asset and photographs it with the site's own renderer.
//   node tools/preview.ts about                                 a world from tools/bake/worlds: every stop, plus views from space
//   node tools/preview.ts tools/bake/worlds/about/house.ts      one landmark file, on a disc or in open space, from six sides
// Options: --time 2.5 (seconds into every motion)  --out <dir>  --views name,name  --size 960x600  --dpr 1.5
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'vite';
import { SUN, placeOf } from '../src/layout.ts';
import { type Vec3, add, norm, scale } from '../src/math.ts';
import type { Body } from '../src/gl/renderer.ts';
import type { AssetFile, Model, View, WorldFile } from './bake/model.ts';
import { type Part, pack } from './bake/pack.ts';
import { drum } from './bake/shapes.ts';
import { launch } from './lib/chrome.mjs';

const args = process.argv.slice(2);
const flag = (name: string, or: string): string => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const world = !args[0].endsWith('.ts');
const file = world ? resolve(`tools/bake/worlds/${args[0]}.ts`) : resolve(args[0]);
if (!existsSync(file)) throw new Error(`no such file: ${file}`);
const name = basename(file, '.ts');
const out = resolve(flag('out', 'node_modules/.cache/preview'));
const [w, h] = flag('size', '960x600').split('x').map(Number);
const only = flag('views', '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

let t = performance.now();
const lap = (what: string): void => {
  console.log(`${what} in ${(performance.now() - t).toFixed(0)} ms`);
  t = performance.now();
};
let model: Model;
let body: Body;
let sun: Vec3 = [...SUN];
const views: Record<string, View> = {};
if (world) {
  const mod = (await import(pathToFileURL(file).href)) as WorldFile;
  if (!mod.model) throw new Error(`${name} has no body of its own: look at the files in its folder`);
  model = mod.model();
  const place = placeOf(name);
  body = { id: name, pos: place.pos, reach: model.reach, solid: model.solid, shadow: model.shadow, close: model.close, air: place.air, rim: place.rim };
  const far = model.reach * 2.4;
  const from = norm([0, 0, 0] as Vec3, scale([0, 0, 0] as Vec3, place.pos, -1));
  views.arrival = { pos: scale([0, 0, 0] as Vec3, from, far), look: [0, 0, 0], up: [0, 1, 0], air: false };
  views.above = { pos: [from[0] * far * 0.6, far * 0.8, from[2] * far * 0.6], look: [0, 0, 0], up: [0, 1, 0], air: false };
  for (const [id, s] of Object.entries(model.stops)) views[id] = s;
  Object.assign(views, mod.views);
} else {
  const mod = (await import(pathToFileURL(file).href)) as AssetFile;
  const parts: Part[] = mod.parts?.() ?? [{ name, mesh: mod.asset!() }];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const b = p.mesh.bounds();
    for (const q of p.places ?? [{ pos: p.pos ?? [0, 0, 0], scale: 1 }])
      for (let a = 0; a < 3; a += 1) {
        min[a] = Math.min(min[a], b.min[a] * (q.scale ?? 1) + q.pos[a]);
        max[a] = Math.max(max[a], b.max[a] * (q.scale ?? 1) + q.pos[a]);
      }
  }
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const mid: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const place = placeOf('about');
  if (!mod.space) parts.push({ name: 'floor', mesh: drum(size * 1.6, size * 1.6, 0.2, 64, 0xedb182).move(mid[0], Math.min(0, min[1]) - 0.2, mid[2]) });
  model = { parts, reach: size * 2, solid: 0, shadow: 1024, close: [{ pos: mid, reach: size, size: 1024 }], stops: {} };
  body = { id: name, pos: [0, 0, 0], reach: model.reach, solid: 0, shadow: 1024, close: model.close, air: mod.space ? undefined : { ...place.air!, haze: 0 }, rim: mod.space ? [1, 0.9, 0.85, 0.3] : place.rim };
  sun = [-2600, 1900, 2400];
  if (mod.stop) views.stop = { ...mod.stop, fov: 60 };
  const eye = (a: number, up: number, k = 1.75): Vec3 => [mid[0] + Math.sin(a) * size * k, mid[1] + size * up, mid[2] + Math.cos(a) * size * k];
  Object.assign(views, {
    front: { pos: eye(0, 0.12), look: mid, up: [0, 1, 0], fov: 45 },
    right: { pos: eye(1.0, 0.45), look: mid, up: [0, 1, 0], fov: 45 },
    left: { pos: eye(-0.9, -0.2, 1.5), look: mid, up: [0, 1, 0], fov: 45 },
    back: { pos: eye(2.8, 0.5), look: mid, up: [0, 1, 0], fov: 45 },
    top: { pos: eye(0.4, 1.7, 0.8), look: mid, up: [0, 1, 0], fov: 45 },
    detail: { pos: eye(0.5, 0.1, 0.85), look: mid, up: [0, 1, 0], fov: 45 },
  } satisfies Record<string, View>);
  // a file with views of its own shows those instead
  if (mod.views) {
    for (const id of Object.keys(views)) delete views[id];
    Object.assign(views, mod.views);
  }
}
lap('modelled');
const packed = await pack(model.parts);
packed.report.forEach((l) => console.log(l));
lap('packed');
const cache = resolve('node_modules/.cache/bake');
mkdirSync(cache, { recursive: true });
writeFileSync(`${cache}/${name}.bin`, packed.file);

const server = await createServer({ root: resolve('.'), server: { port: 0, host: '127.0.0.1', watch: null }, logLevel: 'error', optimizeDeps: { noDiscovery: true } });
await server.listen();
const base = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}`;
const browser = await launch({ size: [w, h] });
try {
  const page = await browser.newPage({ width: w, height: h, dpr: Number(flag('dpr', '1.5')) });
  await page.goto(`${base}/tools/studio/index.html`);
  for (let i = 0; i < 100 && !(await page.eval('!!window.studio')); i += 1) await new Promise((r) => setTimeout(r, 50));
  const at = (p: Vec3): Vec3 => add([0, 0, 0] as Vec3, p, body.pos);
  await page.eval(`studio.open(${JSON.stringify(`${base}/node_modules/.cache/bake/${name}.bin`)}, ${JSON.stringify({ ...body, close: body.close.map((c) => ({ ...c, pos: at(c.pos) })) })}, ${JSON.stringify(sun)})`);
  const shots: string[] = [];
  for (const [view, v] of Object.entries(views)) {
    if (only.length && !only.includes(view)) continue;
    const air = v.air === false || !body.air ? {} : { ...body.air, amount: 1, up: v.up, body: 0 };
    await page.eval(`studio.show(${JSON.stringify({ pos: at(v.pos), look: at(v.look), up: v.up, fov: v.fov, air, time: Number(flag('time', '0')) })})`);
    const path = `${out}/${name}-${view}.jpg`;
    await page.shot(path, { quality: 92 });
    shots.push(path);
  }
  const errors = page.errors.filter((e) => !e.includes('favicon'));
  if (errors.length) console.log('page errors:', errors.slice(0, 5));
  if (shots.length > 1) {
    const cols = shots.length > 4 ? 3 : 2;
    const tile = 720;
    const spots = shots.map((_, i) => `${(i % cols) * tile}_${Math.floor(i / cols) * Math.round((tile * h) / w)}`).join('|');
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...shots.flatMap((s) => ['-i', s]), '-filter_complex', `${shots.map((_, i) => `[${i}]scale=${tile}:-1[v${i}]`).join(';')};${shots.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${shots.length}:layout=${spots}:fill=black`, '-frames:v', '1', `${out}/${name}-sheet.jpg`], { stdio: 'inherit' });
  }
  lap('photographed');
  console.log(`${shots.map((s) => basename(s)).join(' ')}${shots.length > 1 ? ` and ${name}-sheet.jpg` : ''} in ${out}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);

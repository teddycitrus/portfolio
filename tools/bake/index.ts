// Bakes every world into src/world.bin, the one file of geometry the site loads.  node tools/bake/index.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type Quat, type V, type Vec3, TAU, add as plus, dist, norm, rotate, sub } from '../../src/math.ts';
import { PLACES, RING, ringAt } from '../../src/layout.ts';
import { EYE } from '../../src/flight.ts';
import { landOf } from '../../src/land.ts';
import type { Head, Hull, StopPlace } from '../../src/world.ts';
import { Bvh } from './bvh.ts';
import { measureLand } from './land.ts';
import { Mesh } from './mesh.ts';
import type { AssetFile, Ball, Model, WorldFile } from './model.ts';
import { type Blob, type Part, pack } from './pack.ts';

const worldFile = (id: string): URL => new URL(`./worlds/${id}.ts`, import.meta.url);

/** Everything that stands still, as one mesh in the body's own axes. */
const still = (parts: readonly Part[]): Mesh => {
  const all = new Mesh();
  for (const p of parts) {
    if (p.motion || p.on || p.open || p.live) continue;
    for (const at of p.places ?? [{ pos: p.pos ?? [0, 0, 0], quat: p.quat ?? [0, 0, 0, 1], scale: 1 }] as { pos: Vec3; quat: Quat; scale?: number }[]) {
      const k = at.scale ?? 1;
      const first = all.p.length / 3;
      for (let i = 0; i < p.mesh.p.length; i += 3) {
        const v = rotate([0, 0, 0] as Vec3, [p.mesh.p[i] * k, p.mesh.p[i + 1] * k, p.mesh.p[i + 2] * k], at.quat);
        all.p.push(v[0] + at.pos[0], v[1] + at.pos[1], v[2] + at.pos[2]);
      }
      for (const t of p.mesh.t) all.t.push(first + t);
    }
  }
  return all;
};

/** Distance from the middle to the ground in every direction, one byte per cell of a map with twice as many columns as rows. */
const measure = (parts: readonly Part[], reach: number, cell: number): { rows: number; low: number; high: number; map: Uint8Array; at: (d: V) => number; top: number } => {
  const tree = new Bvh(still(parts));
  const rows = Math.ceil((Math.PI * reach) / cell);
  const cols = rows * 2;
  const far = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      let top = 0;
      // the highest of four spots in the cell, so thin things are not missed
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const lat = ((r + v) / rows - 0.5) * Math.PI;
        const lon = ((c + u) / cols - 0.5) * TAU;
        const d: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
        const from = reach * 1.2;
        const t = tree.ray([d[0] * from, d[1] * from, d[2] * from], [-d[0], -d[1], -d[2]], from);
        if (t >= 0) top = Math.max(top, from - t);
      }
      far[r * cols + c] = top;
    }
  const low = far.reduce((a, b) => Math.min(a, b));
  const top = far.reduce((a, b) => Math.max(a, b));
  // no finer than anyone could tell, so that the map packs small
  const high = low + Math.max(255 * 0.16, top - low);
  const map = Uint8Array.from(far, (x) => Math.ceil(((x - low) / (high - low)) * 255));
  const at = (d: V): number => {
    const r = Math.min(rows - 1, Math.floor((Math.asin(Math.max(-1, Math.min(1, d[1]))) / Math.PI + 0.5) * rows));
    const c = Math.min(cols - 1, Math.floor((Math.atan2(d[2], d[0]) / TAU + 0.5) * cols));
    return low + (map[r * cols + c] / 255) * (high - low);
  };
  return { rows, low, high, top, map, at };
};

const parts: Part[] = [];
const blobs: Record<string, Blob> = {};
const stops = new Map<string, StopPlace>();
const head: Head = { bodies: [], hulls: [], stops: [], lands: [], suit: [0, 0] };
const round = (p: V, n = 3): Vec3 => [+p[0].toFixed(n), +p[1].toFixed(n), +p[2].toFixed(n)];
const content = JSON.parse(readFileSync(new URL('../../src/content.json', import.meta.url), 'utf8')) as { worlds: { id: string; stops: { id: string }[] }[] };

for (const place of PLACES) {
  if (!existsSync(worldFile(place.id))) {
    console.log(`${place.id}: not made yet`);
    continue;
  }
  const file = (await import(worldFile(place.id).href)) as WorldFile;
  /** Adds one body with everything on it. Its stops are given from the middle of the place, whatever way it goes round. */
  const add = (id: string, m: Model, pos: Vec3, hulls: (Hull & { at: (d: V) => number })[], more: { angle?: number; turn?: number; floor?: (x: number, z: number) => number } = {}): void => {
    const body = head.bodies.length;
    const first = parts.length;
    parts.push(...m.parts);
    const { angle, turn, floor } = more;
    const close = m.close.map((c) => ({ ...c, pos: round(plus([0, 0, 0] as Vec3, c.pos, pos)) }));
    head.bodies.push({ id, pos, reach: m.reach, solid: m.solid, shadow: m.shadow, close, air: place.air, rim: place.rim, chunks: [first, parts.length], ...(angle === undefined ? {} : { angle }) });
    for (const [stop, v] of Object.entries(m.stops)) {
      if (v.foot) v.pos[1] = floor!(v.pos[0], v.pos[2]) + EYE;
      const eye = round(plus([0, 0, 0] as Vec3, v.pos, place.pos));
      const dir = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, v.look, v.pos));
      if (Math.abs(v.up[1]) < 0.9999) console.log(`${stop}: not level`);
      const mark = v.mark ?? { pos: v.look, radius: dist(v.pos, v.look) * 0.36 };
      stops.set(stop, {
        id: stop, place: place.id, body, pos: eye, dir: round(dir, 5), look: round(plus([0, 0, 0] as Vec3, v.look, place.pos)),
        mark: [...round(plus([0, 0, 0] as Vec3, mark.pos, place.pos)), +mark.radius.toFixed(2)],
        ...(turn === undefined ? {} : { turn }), ...(v.foot ? { foot: true } : {}),
      });
      for (const h of hulls) {
        if (angle !== undefined || v.foot) continue;
        const gap = dist(eye, h.pos) - h.at(norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, eye, h.pos)));
        if (gap < 1.6) console.log(`${stop}: only ${gap.toFixed(2)} above ${h.id}`);
      }
    }
    head.hulls.push(...hulls.map(({ at: _, ...h }) => ({ ...h, body })));
  };

  // what keeps visitors out: balls for open structures, the measured ground for everything else
  const ball = (id: string, b: Ball, pos: Vec3): Hull & { at: (d: V) => number } => ({ id, place: place.id, body: 0, pos: round(plus([0, 0, 0] as Vec3, b.pos, pos)), radius: +b.radius.toFixed(2), top: +b.radius.toFixed(2), at: () => b.radius });
  const m = file.model?.();
  if (m) {
    const hulls = [...(file.solids ?? []), ...(file.posts ?? [])].map((b, i) => ball(`${place.id}-${i}`, b, place.pos));
    if (!file.solids) {
      const g = measure(m.parts, m.reach, place.radius > 30 ? 2.4 : 1.4);
      blobs[`ground-${place.id}`] = { data: g.map, columns: g.rows * 2 };
      hulls.push({ id: place.id, place: place.id, body: 0, pos: place.pos, radius: place.radius, top: +g.top.toFixed(2), map: { rows: g.rows, low: +g.low.toFixed(3), high: +g.high.toFixed(3) }, at: g.at });
    }
    let floor;
    if (file.walk) {
      const { ground } = file.walk;
      const land = measureLand(place.id, file.walk, still(m.parts.filter((p) => p.name === ground)), still(m.parts.filter((p) => p.name !== ground).map((p) => ({ ...p, open: false }))));
      head.lands.push(land.map);
      blobs[`floor-${place.id}`] = { data: land.floor, columns: land.map.size };
      blobs[`room-${place.id}`] = { data: land.room, columns: land.map.size };
      floor = landOf(land.map, land.floor, land.room, [0, 0, 0]).floor;
    }
    add(place.id, m, place.pos, hulls, { turn: file.turn, floor });
  }
  for (const moon of file.moons?.() ?? []) {
    const pos = round(plus([0, 0, 0] as Vec3, place.pos, ringAt([0, 0, 0] as Vec3, moon.angle)));
    add(moon.id, moon, pos, moon.solids.map((b, i) => ball(`${moon.id}-${i}`, b, pos)), { angle: moon.angle, turn: RING.slot - moon.angle });
  }
}
// in the order of the text
for (const { id } of content.worlds.flatMap((w) => w.stops)) {
  const s = stops.get(id);
  if (s) head.stops.push(s);
  else console.log(`${id}: no stop yet`);
}

head.suit[0] = parts.length;
parts.push(...((await import(worldFile('suit').href)) as AssetFile).parts!());
head.suit[1] = parts.length;

const packed = await pack(parts, head, blobs);
packed.report.forEach((l) => console.log(l));
writeFileSync(new URL('../../src/world.bin', import.meta.url), packed.file);

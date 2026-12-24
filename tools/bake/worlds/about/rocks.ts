// Desert sandstone after the real thing: an arch (Delicate Arch, Utah), hoodoos, buttes with a broken skyline, boulders.
import { type Vec3, clamp, lerp, smooth as ease } from '../../../../src/math.ts';
import type { Color, Mesh } from '../../mesh.ts';
import type { Ball } from '../../model.ts';
import { noise, rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import { sEllipsoid, sculpt } from '../../sdf.ts';

/** How high a point lies in the beds of rock, which are tilted a little and never quite even. */
const bedded = (p: Vec3, seed: number, tilt: number): number => p[1] + p[0] * tilt + 0.35 * noise(p[0] * 0.16, p[2] * 0.16, seed, seed);
/** A thin soft bed worn back between two hard ones. */
const worn = (y: number, at: number, deep: number, wide: number): number => deep * Math.exp(-(((y - at) / wide) ** 2));

/** One colour a face, so that the beds meet in a clean line. */
const tone = (m: Mesh, fn: (p: Vec3, up: number) => Color): Mesh => {
  for (let f = 0; f < m.triangles; f += 1) m.c[f * 3] = m.c[f * 3 + 1] = m.c[f * 3 + 2] = fn(m.center(f), m.faceNormal(f)[1]);
  return m;
};

/* ---------- the arch ---------- */

/** Middle of the arch from foot to foot: x, y, radius. A thin leg pinched in the middle, a heavy one, and a flat bed on top. */
const SPAN: readonly Vec3[] = [
  [-7.0, -1.5, 2.3],
  [-7.0, 2.2, 2.0],
  [-7.2, 4.7, 1.2],
  [-7.1, 6.6, 1.75],
  [-6.2, 9.6, 2.0],
  [-4.2, 12.0, 1.8],
  [-1.6, 13.1, 1.55],
  [1.0, 12.5, 1.7],
  [2.9, 10.4, 2.1],
  [4.1, 7.4, 2.6],
  [5.2, 3.9, 3.1],
  [6.2, -1.5, 3.8],
];
const NOTCHES: readonly Vec3[] = [
  [2.7, 0.3, 0.16],
  [6.9, 0.22, 0.12],
  [9.5, 0.26, 0.14],
  [13.9, 0.5, 0.2],
];
export const arch = (): Mesh => {
  const m = sculpt(
    (p) => {
      const y = bedded(p, 4, -0.03);
      let best = Infinity;
      let w = 0;
      // soft minimum over the pieces, so the curve has no elbows
      for (let i = 1; i < SPAN.length; i += 1) {
        const [a, b] = [SPAN[i - 1], SPAN[i]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy));
        const r = lerp(a[2], b[2], t);
        const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t, p[2] * 1.12) - r;
        const k = Math.exp(-d * 5);
        w += k;
        best = Math.min(best, d);
      }
      let d = w > 1e-12 ? -Math.log(w) / 5 : best;
      for (const [at, deep, wide] of NOTCHES) d += worn(y, at, deep, wide);
      d += 0.3 * noise(p[0] * 0.42, p[1] * 0.3, p[2] * 0.42, 9);
      // the hard bed it is all hung from
      const cap = Math.max(Math.abs(y - 14.75) - 0.62, Math.hypot((p[0] + 2.0) / 1.28, p[2] * 1.05) - 2.9 - 0.4 * noise(p[0] * 0.5, 3, p[2] * 0.5, 2) + worn(y, 14.8, 0.22, 0.1));
      return Math.min(d, cap) * 0.85;
    },
    { min: [-10.5, -1.4, -4.4], max: [10.8, 16.2, 4.4], cell: 0.5, color: C.terracotta, smooth: 34, error: 0.075 },
  );
  for (const at of [2.7, 6.9, 9.5]) m.cut((p) => bedded(p, 4, -0.03) - at);
  tone(m, (p) => {
    const y = bedded(p, 4, -0.03);
    return y > 14 ? C.rust : y > 6.9 && y < 9.5 ? C.sand : C.terracotta;
  });
  return m.ink({ angle: 34, colors: true, w: 0.7, min: 1.8, taper: 1.2, round: 1, tol: 0.03 });
};
/** What a visitor bumps into, since the way through is open. */
export const ARCH_BALLS: readonly Ball[] = [...SPAN.slice(1, -1).map(([x, y, r]): Ball => ({ pos: [x, y, 0], radius: r * 1.05 })), { pos: [-2, 14.6, 0], radius: 2.6 }];

/* ---------- hoodoos ---------- */

interface Hoodoo {
  x: number;
  z: number;
  r: number;
  h: number;
  /** size of the hard block left on top, against the column */
  cap?: number;
}
const column = ({ x, z, r, h, cap = 0 }: Hoodoo, seed: number): ((p: Vec3) => number) => {
  const rand = rng(seed);
  // uneven beads, slimmer toward the top
  const n = Math.round(h / (r * 1.05));
  const joints = [-1];
  for (let i = 0; i < n; i += 1) joints.push(joints[i] + 0.6 + rand() * 0.8);
  const k = (h + 1) / (joints[n] + 1);
  const ys = joints.map((j) => (j + 1) * k - 1);
  const fat = ys.map(() => 0.82 + rand() * 0.36);
  return (p) => {
    const [px, pz] = [p[0] - x, p[2] - z];
    const y = p[1] + px * 0.05;
    let i = 0;
    while (i < n - 1 && y > ys[i + 1]) i += 1;
    const u = clamp((y - ys[i]) / (ys[i + 1] - ys[i]));
    const bead = 0.66 + 0.34 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
    const slim = lerp(1.25, 0.72, clamp(y / h)) + 0.7 * ease(1.4, -0.4, y);
    const a = 1 + 0.16 * noise(px / r, i * 2.3, pz / r, seed);
    const w = r * bead * fat[i] * slim * a;
    let d = Math.max((Math.hypot(px, pz) - w) * 0.75, y - h);
    if (cap) {
      const c = r * cap;
      d = Math.min(d, Math.max(Math.abs(y - h - c * 0.42) - c * 0.46, Math.hypot(px + c * 0.12, pz * 1.1) - c * (1 + 0.16 * noise(px, 5, pz, seed)), (px * 0.5 + y - h) * 0.89 - c * 0.86) * 0.9);
    }
    return d;
  };
};
const GROVE: readonly Hoodoo[] = [
  { x: 0, z: 0, r: 1.35, h: 9.6, cap: 1.25 },
  { x: 3.6, z: 1.3, r: 1.05, h: 6.4, cap: 1.35 },
  { x: -3.0, z: 1.6, r: 1.1, h: 4.6 },
  { x: 1.7, z: -3.2, r: 0.95, h: 7.4, cap: 1.2 },
  { x: -2.2, z: -2.6, r: 0.8, h: 2.9 },
];
export const hoodoos = (): Mesh => {
  const all = GROVE.map((g, i) => column(g, 31 + i * 7));
  const m = sculpt((p) => Math.min(...all.map((f) => f(p))), { min: [-5.6, -0.9, -5.4], max: [6.2, 12, 4.4], cell: 0.36, color: C.terracotta, smooth: 38, error: 0.06 });
  const caps = GROVE.filter((g) => g.cap);
  tone(m, (p) => {
    if (caps.some((g) => Math.hypot(p[0] - g.x, p[2] - g.z) < g.r * 2 && p[1] + (p[0] - g.x) * 0.05 > g.h - 0.05)) return C.rust;
    return Math.sin(p[1] * 1.35 + p[0] * 0.07 + 0.8) > 0.45 ? C.sand : C.terracotta;
  });
  return m.ink({ angle: 36, w: 0.65, min: 1, taper: 0.5, round: 1, tol: 0.03 });
};

/* ---------- buttes ---------- */

/** Blocks standing close together on an apron of their own rubble: x, z, radius, height, turn. */
type Block = readonly [x: number, z: number, r: number, h: number, turn: number];
const FORT: readonly Block[] = [
  [0, 0, 3.4, 9.4, 0.2],
  [3.6, 0.7, 2.5, 8.2, 0.9],
  [-3.7, 0.5, 2.7, 7.6, 0.5],
  [6.3, -0.2, 1.5, 6.0, 0.1],
  [-6.6, -0.4, 1.3, 4.9, 1.1],
  [1.4, 2.3, 1.9, 7.0, 0.4],
];
const butteOf = (blocks: readonly Block[], foot: number, spread: number, seed: number, cell: number): Mesh => {
  const top = Math.max(...blocks.map((b) => b[3]));
  const reach = Math.max(...blocks.map((b) => Math.hypot(b[0], b[1]) + b[2])) + spread;
  const wide = Math.max(...blocks.map((b) => Math.abs(b[1]) + b[2])) + spread;
  const beds = [foot, foot + 0.55, top * 0.66];
  const layer = (p: Vec3): number => bedded(p, seed, 0.02);
  const m = sculpt(
    (p) => {
      const y = layer(p);
      let cliff = Infinity;
      let apron = Infinity;
      for (const [x, z, r, h, turn] of blocks) {
        const [px, pz] = [p[0] - x, p[2] - z];
        const a = Math.atan2(pz, px) + turn;
        const d = Math.hypot(px, pz);
        // five flat sides each, narrowing upward
        const side = ((a / (Math.PI * 2)) * 5 - Math.floor((a / (Math.PI * 2)) * 5) - 0.5) * ((Math.PI * 2) / 5);
        const flat = d * Math.cos(side) * 1.09;
        const crack = 0.16 * Math.max(0, 1 - Math.abs(noise(Math.cos(a) * 3, Math.sin(a) * 3, x, seed)) * 7);
        cliff = Math.min(cliff, Math.max(flat - r * lerp(1.06, 0.93, clamp(y / h)) + crack, y - h - 0.25 * noise(px * 0.5, pz * 0.5, x, seed)));
        apron = Math.min(apron, d - r);
      }
      cliff += worn(y, beds[1] + 0.05, 0.22, 0.14) + worn(y, beds[2], 0.16, 0.12);
      const ledge = Math.max(cliff - 0.42, y - beds[1], foot * 0.5 - y);
      const t = clamp(1 - y / foot);
      const rubble = Math.max(apron - 0.3 - spread * t ** 1.7 - 0.3 * noise(p[0] * 0.5, p[1] * 0.2, p[2] * 0.5, seed + 2), y - foot);
      return Math.min(cliff, ledge, rubble * 0.7) * 0.85;
    },
    { min: [-reach - 1, -0.7, -wide - 1], max: [reach + 1, top + 1, wide + 1], cell, color: C.terracotta, smooth: 0, error: cell * 0.2 },
  );
  for (const at of beds) m.cut((p) => layer(p) - at);
  tone(m, (p, up) => {
    const y = layer(p);
    return y > foot && y < beds[1] ? C.rust : up > 0.8 && y > beds[1] ? C.sand : C.terracotta;
  });
  return m.ink({ angle: 42, w: 0.65, min: cell * 3.4, taper: cell * 2, round: 1, tol: 0.04 });
};
export const fort = (): Mesh => butteOf(FORT, 2.9, 3.4, 5, 0.62);
export const needle = (): Mesh => butteOf([[0, 0, 1.7, 9.8, 0.3], [2.1, 0.5, 1.25, 7.0, 0.8], [-1.5, 1.0, 1.0, 5.2, 0.1]], 2.5, 2.7, 12, 0.46);

/** Broken boulder half sunk in sand. */
export const boulder = (seed: number, r: number): Mesh => {
  const rand = rng(seed);
  const [x, y, z] = [r * (0.8 + rand() * 0.5), r * (0.6 + rand() * 0.35), r * (0.7 + rand() * 0.4)];
  const base = sEllipsoid(x, y, z);
  // a few flat breaks across a round body
  const cuts = Array.from({ length: 7 }, () => {
    const [a, b] = [rand() * Math.PI * 2, rand() * 1.2];
    return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b), r * (0.5 + rand() * 0.25)];
  });
  const m = sculpt((p) => Math.max(base(p), ...cuts.map((c) => p[0] * c[0] + p[1] * c[1] + p[2] * c[2] - c[3])), {
    min: [-x * 1.2, -y * 0.5, -z * 1.2],
    max: [x * 1.2, y * 1.2, z * 1.2],
    cell: r * 0.14,
    color: seed % 3 ? C.terracotta : C.rust,
    smooth: 0,
    error: r * 0.03,
  });
  return m.ink({ angle: 24, w: 0.6, min: r * 0.4, taper: r * 0.2 });
};

export const asset = (): Mesh =>
  arch()
    .add(fort().move(24, 0, -4), hoodoos().move(-19, 0, 0), needle().move(-32, 0, -6))
    .add(boulder(1, 1.2).move(9, 0, 9), boulder(2, 0.8).move(-10, 0, 7), boulder(6, 1.6).move(13, 0, 5));

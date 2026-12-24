// Thick black curly hair, parted in the middle. Wavy locks leave the part, rise, and fall to both sides, each lying over the
// next one behind it, with curls rolled up on top of them. It is full on top and close at the sides: the ears are free, in
// front of them it ends in short sideburns, and behind them it is cut down to the nape.
import { type Vec3, dot, mad, norm, sub } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { NECK, bare, curve, step } from './head-field.ts';

type Path = readonly Vec3[];
const v = (): Vec3 => [0, 0, 0];
/** How the hair runs on the left side, root to tip, from the front of the part (0) to the middle of the back (8). */
const FLOW: readonly Path[] = [
  [[-2, 84, 74], [4, 100, 92], [13, 99, 110], [24, 82, 115], [34, 62, 112], [41, 46, 106], [46, 33, 101]],
  [[-4, 104, 64], [10, 120, 86], [30, 116, 103], [48, 95, 105], [58, 70, 99], [62, 47, 90], [64, 29, 80]],
  [[-6, 116, 56], [16, 134, 69], [42, 128, 79], [62, 103, 79], [71, 73, 71], [71, 45, 61], [69.5, 23, 51]],
  [[-7, 124, 40], [17, 142, 48], [45, 135, 54], [65.5, 108, 51], [73, 75, 43], [72.5, 44, 34], [70, 17, 25]],
  [[-7, 128, 20], [18, 145, 24], [47, 137, 25], [67.5, 109, 18], [74, 74, 8], [73, 42, -2], [69, 13, -10]],
  [[-7, 129, -4], [18, 145, -6], [47, 136, -12], [67, 106, -22], [72.5, 70, -34], [70, 34, -42], [62, 2, -48]],
  [[-7, 126, -26], [17, 140, -34], [44, 129, -46], [62, 97, -60], [65, 59, -71], [58, 22, -75], [48, -12, -72]],
  [[-5, 120, -46], [11, 128, -64], [28, 112, -84], [40, 80, -99], [41, 43, -104], [35, 6, -95], [26, -30, -80]],
  [[0, 111, -54], [3, 120, -77], [7, 99, -100], [10, 64, -112], [9, 26, -110], [6, -12, -97], [3, -42, -82]],
];
/** A point on a smooth line through others. */
const along = (p: Path, t: number): Vec3 => {
  const u = Math.max(0, t) * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(u));
  const f = u - i;
  const q = (k: number): Vec3 => p[Math.min(p.length - 1, Math.max(0, k))];
  const [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as Vec3;
};
/** `s` tells which way it falls, `t` how far down: 0 the root, 1 the tip. */
const flow = (s: number, t: number): Vec3 => {
  if (s > 8) {
    const p = flow(16 - s, t);
    return [-p[0], p[1], p[2]];
  }
  const row = (k: number): Vec3 => along(FLOW[Math.max(0, Math.min(FLOW.length - 1, k))], t);
  if (s < 0) return mad(v(), row(0), sub(v(), row(1), row(0)), s);
  const i = Math.min(FLOW.length - 2, Math.floor(s));
  const f = s - i;
  const [a, b, c, d] = [row(i - 1), row(i), row(i + 1), row(i + 2)];
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as Vec3;
};
const HEART: Vec3 = [0, 22, -6];

interface Lock {
  /** Its front and rear edge in the flow. */
  from: number;
  to: number;
  /** Where its tip goes, and how far down. */
  tip: number;
  long?: number;
  thick?: number;
  lift?: number;
  /** Waves: how far sideways (in steps of the flow) and outward (millimetres), how many, starting where. */
  sway?: number;
  puff?: number;
  turns?: number;
  phase?: number;
  /** From here on it narrows. */
  belly?: number;
  /** A slanting patch of light along the crest, from one ring to another. */
  shine?: readonly [from: number, to: number];
  rings?: number;
  path?: (s: number, t: number) => Vec3;
}
/** Section from the front edge, tucked under the lock before it, over the crest to the rear edge, and underneath. */
const SECTION: readonly (readonly [across: number, high: number])[] = [[-1, -0.15], [-0.5, 0.72], [-0.06, 1], [0.6, 0.86], [1, 0.12], [0.1, -0.5]];

const lock = ({ from, to, tip, long = 1, thick = 13, lift = 0, sway = 0.18, puff = 4.9, turns = 2.3, phase = 0, belly = 0.5, shine, rings = 14, path = flow }: Lock): Mesh => {
  const n = SECTION.length;
  const spot = (a: number, t: number): Vec3 => {
    const narrow = t < belly ? 1 : Math.cos(((t - belly) / (1 - belly)) * Math.PI * 0.5) ** 0.85;
    const mid = (from + to) / 2;
    const bent = mid + (tip - mid) * (t < 0.25 ? 0 : ((t - 0.25) / 0.75) ** 1.6);
    const s = bent + ((to - from) / 2) * a * narrow + sway * Math.sin((turns * t + phase) * Math.PI * 2) * Math.min(1, t * 1.6);
    return path(s, t * long);
  };
  const place = (a: number, high: number, t: number): Vec3 => {
    const p = spot(a, t);
    const dir = norm(v(), sub(v(), spot(a, Math.min(1, t + 0.04)), spot(a, Math.max(0, t - 0.04))));
    const up = sub(v(), p, HEART);
    mad(up, up, dir, -dot(up, dir));
    norm(up, up);
    const h = (thick / 2) * Math.min(1, 0.55 + t * 2) * (t > 0.55 ? Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)) : 1);
    const q = mad(v(), p, up, h * high + lift * Math.min(1, t * 2.4) + puff * Math.sin((turns * t + phase + 0.25) * Math.PI * 2) * Math.min(1, t * 3) * (1 - 0.6 * t));
    // the root goes into the head, the rest lies on it
    for (let k = 0; k < 3 && t > 0.1; k += 1) {
      const d = bare(...q) - 1.5 - Math.max(0, high) * h;
      if (d < 0) mad(q, q, up, -d);
    }
    return q;
  };
  // laid out flat first: across the picture runs round the lock, up runs along it
  const m = new Mesh();
  const rows = Array.from({ length: rings + 1 }, (_, j) => Array.from({ length: j === rings ? 1 : n + 1 }, (_, i) => m.vertex(j === rings ? 2 : i, (j / rings) ** 1.12 * 40, 0)));
  for (let j = 1; j <= rings; j += 1)
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [rows[j - 1], rows[j]];
      if (j === rings) {
        m.tri(a[i], b[0], a[i + 1], C.hair, 180);
        continue;
      }
      const on = shine && i === 1 && j > shine[0] && j <= shine[1];
      // the front of the crest is a shade lighter, which draws a strand along every lock
      const plain = i === 1 ? C.hairLit : C.hair;
      m.tri(a[i], b[i], b[i + 1], on && j < shine[1] ? C.hairShine : plain, 180);
      m.tri(a[i], b[i + 1], a[i + 1], on && j > shine[0] + 1 ? C.hairShine : plain, 180);
    }
  m.warp((p) => {
    const t = p[1] / 40;
    const i = Math.min(n - 1, Math.floor(p[0]));
    const f = p[0] - i;
    const [a, b] = [SECTION[i], SECTION[(i + 1) % n]];
    return place(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, t);
  });
  // the root is closed
  const root = m.vertex(...place(0, 0.2, 0));
  for (let i = 0; i < n; i += 1) m.tri(root, rows[0][i], rows[0][i + 1], C.hair, 180);
  return m;
};

/** Close to the head: `s` is degrees round from the nose, and it runs down from one height to another. */
const down = (y0: number, y1: number, lift: readonly [number, number, number]) => (s: number, t: number): Vec3 => {
  const a = (s * Math.PI) / 180;
  const h = y0 + (y1 - y0) * t;
  let r = 130;
  while (r > 20 && bare(Math.sin(a) * r, h, -6 + Math.cos(a) * r) > 0) r -= 0.5;
  r += t < 0.5 ? lift[0] + (lift[1] - lift[0]) * t * 2 : lift[1] + (lift[2] - lift[1]) * (t * 2 - 1);
  return [Math.sin(a) * r, h, -6 + Math.cos(a) * r];
};

/** A curl rolled up on the locks: round a spot `t` of the way down the flow at `s`, `size` millimetres wide. */
interface Curl {
  s: number;
  t: number;
  size: number;
  /** Degrees where it starts, and how far it goes round: against the clock if below zero. */
  start: number;
  turn: number;
  wide?: number;
  lift?: number;
  shine?: boolean;
}
const curl = ({ s, t, size, start, turn, wide = 8.5, lift = 4.5, shine = false }: Curl): Mesh =>
  lock({
    from: -wide,
    to: wide,
    tip: 0,
    thick: 10,
    lift,
    sway: 0,
    puff: 0,
    belly: 0.35,
    rings: 11,
    shine: shine ? [2, 6] : undefined,
    // one step of the flow is about 20 mm, all the way down about 170
    path: (a, u) => {
      const at = ((start + turn * u) * Math.PI) / 180;
      const r = (size / 2) * (1 - 0.5 * u) + a * Math.sign(turn);
      return flow(s + (r * Math.cos(at)) / 20, t + (r * Math.sin(at)) / 170);
    },
  });

export const hair = (): Mesh => {
  const all = new Mesh();
  const lay = (m: Mesh, side: 1 | -1): void => void all.add(side > 0 ? m : m.scale(-1, 1, 1));
  const put = (side: 1 | -1, ...list: Lock[]): void => list.forEach((l) => lay(lock(l), side));
  const roll = (side: 1 | -1, ...list: Curl[]): void => list.forEach((c) => lay(curl(c), side));

  /* cut close: the sideburn, over the ear, behind it, the nape */
  for (const side of [1, -1] as const)
    put(
      side,
      { path: down(48, -23, [2, 2.6, 0.6]), from: 59, to: 74, tip: 67, thick: 3.6, sway: 0.6, puff: 0.2, belly: 0.8, rings: 5 },
      { path: down(62, 5, [2, 5, 2]), from: 68, to: 92, tip: side > 0 ? 88 : 83, thick: 7, sway: 2, puff: 0, rings: 5 },
      { path: down(62, 0, [2, 5.5, 2]), from: 88, to: 114, tip: side > 0 ? 108 : 104, thick: 7, sway: 2, puff: 0, rings: 5 },
      { path: down(44, -40, [2, 6, 0.8]), from: 110, to: 134, tip: side > 0 ? 130 : 132, thick: 7, sway: 2.5, puff: 0.8, rings: 6 },
      { path: down(36, -66, [2, 8, 0.6]), from: 126, to: 152, tip: side > 0 ? 144 : 140, thick: 8, sway: 2.5, puff: 0.8, rings: 6 },
    );
  put(1, { path: down(30, -62, [2, 9, 0.6]), from: 148, to: 180, tip: 168, thick: 8, sway: 2.5, puff: 0.8, rings: 6 });
  put(-1, { path: down(30, -70, [2, 9, 0.6]), from: 150, to: 182, tip: 164, thick: 8, sway: 2.5, puff: 0.8, phase: 0.3, rings: 6 });

  /* the fall to the left, front to back: broad, with a wave in it and the tips turned */
  const wavy = { sway: 0.2, puff: 4.2, turns: 2.5, thick: 14, belly: 0.62, rings: 15 };
  const fringe = { sway: 0.26, turns: 2.9, belly: 0.5, rings: 18 };
  put(
    1,
    { ...wavy, ...fringe, from: -0.7, to: 0.05, tip: -0.95, phase: 0.5, long: 0.9 },
    { ...wavy, ...fringe, from: -0.1, to: 0.65, tip: -0.1, phase: 0.62, long: 1.04, shine: [3, 8] },
    { ...wavy, ...fringe, from: 0.5, to: 1.4, tip: 0.75, phase: 0.76, long: 1.02 },
    { ...wavy, from: 1.25, to: 2.6, tip: 1.75, phase: 0.86, long: 0.97, shine: [4, 8] },
    { ...wavy, from: 2.3, to: 3.4, tip: 3.15, phase: 1 },
    { ...wavy, from: 3.1, to: 4.5, tip: 3.7, phase: 1.14, long: 0.98, shine: [3, 7] },
    { ...wavy, from: 4.2, to: 5.4, tip: 5.1, phase: 1.28 },
    { ...wavy, from: 5.1, to: 6.4, tip: 5.6, phase: 1.42, long: 0.94, shine: [4, 8] },
    { ...wavy, from: 6.1, to: 7.3, tip: 6.9, phase: 1.56, long: 0.9 },
    { ...wavy, from: 7, to: 8.5, tip: 7.7, phase: 1.7, long: 0.88 },
  );
  /* and to the right */
  put(
    -1,
    { ...wavy, ...fringe, from: -0.65, to: 0.15, tip: -0.5, phase: 0.56, long: 0.98 },
    { ...wavy, ...fringe, from: 0, to: 0.8, tip: 0.35, phase: 0.7, long: 1.05, shine: [3, 8] },
    { ...wavy, ...fringe, from: 0.65, to: 1.65, tip: 1, phase: 0.84 },
    { ...wavy, from: 1.5, to: 2.75, tip: 2.45, phase: 0.94, shine: [4, 8] },
    { ...wavy, from: 2.45, to: 3.8, tip: 2.9, phase: 1.08, long: 0.96 },
    { ...wavy, from: 3.5, to: 4.7, tip: 4.4, phase: 1.2, shine: [3, 7] },
    { ...wavy, from: 4.4, to: 5.8, tip: 4.95, phase: 1.35, long: 0.97 },
    { ...wavy, from: 5.5, to: 6.7, tip: 6.4, phase: 1.5, long: 0.92, shine: [4, 8] },
    { ...wavy, from: 6.4, to: 7.9, tip: 6.9, phase: 1.64, long: 0.88 },
  );

  /* a second, shorter layer whose ends roll in, which breaks the lines of the first */
  const short = { thick: 11, lift: 5, sway: 0.28, puff: 3, turns: 1.6, belly: 0.4, rings: 10 };
  put(
    1,
    { ...short, from: 0, to: 0.7, tip: 1.3, phase: 0.2, long: 0.72 },
    { ...short, from: 1.5, to: 2.2, tip: 1, phase: 0.5, long: 0.8 },
    { ...short, from: 2.7, to: 3.4, tip: 4.1, phase: 0.3, long: 0.7 },
    { ...short, from: 4.4, to: 5.1, tip: 3.9, phase: 0.6, long: 0.78 },
    { ...short, from: 5.7, to: 6.4, tip: 7, phase: 0.4, long: 0.72 },
    { ...short, from: 7.1, to: 7.8, tip: 6.6, phase: 0.7, long: 0.74 },
  );
  put(
    -1,
    { ...short, from: 0.2, to: 0.9, tip: -0.3, phase: 0.6, long: 0.8 },
    { ...short, from: 1.1, to: 1.8, tip: 2.4, phase: 0.3, long: 0.7 },
    { ...short, from: 2.9, to: 3.6, tip: 2.3, phase: 0.55, long: 0.8 },
    { ...short, from: 4, to: 4.7, tip: 5.4, phase: 0.25, long: 0.7 },
    { ...short, from: 5.6, to: 6.3, tip: 5.1, phase: 0.65, long: 0.76 },
    { ...short, from: 6.9, to: 7.6, tip: 8.1, phase: 0.35, long: 0.72 },
  );
  /* curls among them, no two alike */
  roll(
    1,
    { s: 0.2, t: 0.44, size: 26, start: 200, turn: 240 },
    { s: 0.9, t: 0.24, size: 29, start: 190, turn: 250, shine: true },
    { s: 1.35, t: 0.58, size: 25, start: 160, turn: -230 },
    { s: 2.2, t: 0.52, size: 27, start: 150, turn: -220 },
    { s: 3.7, t: 0.3, size: 31, start: 200, turn: 230 },
    { s: 4.3, t: 0.12, size: 27, start: 160, turn: -240 },
    { s: 4.9, t: 0.56, size: 27, start: 210, turn: 220 },
    { s: 6.3, t: 0.3, size: 30, start: 150, turn: -230 },
  );
  roll(
    -1,
    { s: 0.35, t: 0.28, size: 27, start: 170, turn: -240 },
    { s: 0.75, t: 0.56, size: 25, start: 210, turn: 230 },
    { s: 1.5, t: 0.36, size: 29, start: 160, turn: -250, shine: true },
    { s: 2.6, t: 0.28, size: 28, start: 200, turn: 220 },
    { s: 3.3, t: 0.58, size: 27, start: 190, turn: 230 },
    { s: 4.2, t: 0.14, size: 27, start: 200, turn: 240 },
    { s: 5.1, t: 0.32, size: 31, start: 160, turn: -230 },
    { s: 6.6, t: 0.5, size: 28, start: 200, turn: 220 },
  );

  /* strands that have slipped out over the forehead */
  const strand = { thick: 5, sway: 0.24, puff: 2, turns: 2, belly: 0.3, rings: 12 };
  lay(lock({ ...strand, from: -0.85, to: -0.5, tip: -1.3, phase: 0.5, long: 0.76 }), 1);
  lay(lock({ ...strand, from: -0.7, to: -0.35, tip: -0.75, phase: 0.42, long: 0.95 }), -1);
  lay(lock({ ...strand, from: -0.45, to: -0.1, tip: 0.35, phase: 0.8, long: 1.08 }), 1);

  /* and curls that stand off the outline */
  const off = { wide: 3.6, lift: 10 };
  lay(curl({ ...off, s: 3.4, t: 0.13, size: 22, start: 180, turn: 290 }), 1);
  lay(curl({ ...off, s: 6.2, t: 0.16, size: 22, start: 200, turn: 290 }), 1);
  lay(curl({ ...off, s: 4.8, t: 0.13, size: 22, start: 190, turn: 290 }), -1);
  lay(curl({ ...off, s: 7.2, t: 0.34, size: 20, start: 160, turn: -280 }), -1);
  return all.outline(0.9);
};

/** Lower edge of the hair by how far forward it is: back of the head, over the ear, the sideburn, temple, forehead. */
const EDGE = curve([[-80, -60], [-44, -50], [-33, 0], [-26, 4], [1, 4], [6, -23], [23, -26], [28, 8], [36, 30], [60, 62], [74, 72], [96, 80]]);
/** Below zero where hair grows, for the colour of the scalp. */
export const scalp = (x: number, y: number, z: number): number => EDGE(z) + 14 * Math.exp(-((x / 24) ** 2)) * step(58, 72, z) - y;
/** The same on the neck, by degrees round from the front. */
const LOW = curve([[96, -10], [112, -40], [126, -66], [144, -75], [162, -73], [180, -69]]);
export const nape = (x: number, y: number, z: number): number => {
  const { mid, deep, wide } = NECK(y);
  return LOW(Math.abs((Math.atan2(x / wide, (z - mid) / deep) * 180) / Math.PI)) - y;
};

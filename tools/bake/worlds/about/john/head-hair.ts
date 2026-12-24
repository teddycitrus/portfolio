// Thick black wavy hair with a middle part. From the bare line of the part broad locks lie down to both sides like curtains,
// each over the next one behind it, and leave the forehead open between them. It stays close to the head on top and at the
// sides: the ears are free, in front of them it ends in short sideburns, and behind them it is cut down to the nape.
import { type Vec3, dot, mad, norm, sub } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { NECK, bare, curve, step } from './head-field.ts';

type Path = readonly Vec3[];
const v = (): Vec3 => [0, 0, 0];
/** How the hair runs on the left side, root to tip, from the front of the part (0) to the middle of the back (8). */
const FLOW: readonly Path[] = [
  [[2, 80, 78], [7, 91, 92], [18, 91, 103], [32, 77, 107], [44, 57, 104], [52, 38, 97], [57.5, 21, 88]],
  [[2.5, 95, 66], [11, 105, 83], [29, 101, 95], [48, 82, 96], [59, 58, 90], [63.5, 36, 81], [66, 18, 70]],
  [[3, 108, 54], [15, 115, 67], [39, 109, 75], [59, 88, 75], [68, 62, 67], [70, 38, 58], [69.5, 18, 48]],
  [[3, 117, 38], [17, 122, 47], [44, 115, 52], [64, 93, 49], [72, 66, 41], [72.5, 40, 32], [70, 15, 24]],
  [[3, 123, 20], [18, 126, 24], [46, 118, 24], [66.5, 96, 17], [73.5, 66, 7], [73, 38, -2], [69, 11, -10]],
  [[3, 124, -4], [18, 127, -6], [46, 118, -12], [66, 93, -22], [72, 62, -33], [70, 30, -41], [62, 0, -47]],
  [[3, 121, -26], [17, 123, -34], [43, 113, -45], [61, 86, -58], [65, 52, -69], [58, 18, -73], [48, -14, -71]],
  [[2.5, 112, -48], [11, 114, -64], [27, 101, -82], [39, 72, -96], [41, 38, -101], [35, 3, -93], [26, -32, -79]],
  [[0, 100, -58], [3, 107, -77], [7, 88, -97], [10, 57, -108], [9, 22, -107], [6, -14, -95], [3, -43, -81]],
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

export const hair = (): Mesh => {
  const all = new Mesh();
  const lay = (m: Mesh, side: 1 | -1): void => void all.add(side > 0 ? m : m.scale(-1, 1, 1));
  const put = (side: 1 | -1, ...list: Lock[]): void => list.forEach((l) => lay(lock(l), side));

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

  /* the fall to the left, front to back */
  const wavy = { sway: 0.2, puff: 2.4, turns: 2.3, thick: 12, belly: 0.6, rings: 16 };
  put(
    1,
    { ...wavy, from: -0.5, to: 0.35, tip: -0.2, phase: 0.55, long: 0.98 },
    { ...wavy, from: 0.2, to: 1.15, tip: 0.75, phase: 0.66, long: 1.02, shine: [3, 8] },
    { ...wavy, from: 1, to: 2.1, tip: 1.5, phase: 0.78, long: 0.97 },
    { ...wavy, from: 1.95, to: 3, tip: 2.65, phase: 0.9, shine: [4, 8] },
    { ...wavy, from: 2.8, to: 4, tip: 3.35, phase: 1.02, long: 0.98 },
    { ...wavy, from: 3.8, to: 4.95, tip: 4.6, phase: 1.14, shine: [3, 7] },
    { ...wavy, from: 4.75, to: 5.95, tip: 5.3, phase: 1.26, long: 0.95 },
    { ...wavy, from: 5.75, to: 7, tip: 6.6, phase: 1.38, long: 0.9 },
    { ...wavy, from: 6.8, to: 8.5, tip: 7.6, phase: 1.5, long: 0.88 },
  );
  /* and to the right */
  put(
    -1,
    { ...wavy, from: -0.5, to: 0.45, tip: -0.05, phase: 0.6, long: 1.01, shine: [3, 8] },
    { ...wavy, from: 0.3, to: 1.35, tip: 1, phase: 0.72, long: 0.97 },
    { ...wavy, from: 1.2, to: 2.25, tip: 1.65, phase: 0.84, long: 1.02, shine: [4, 8] },
    { ...wavy, from: 2.05, to: 3.3, tip: 2.95, phase: 0.96, long: 0.97 },
    { ...wavy, from: 3.1, to: 4.2, tip: 3.6, phase: 1.08 },
    { ...wavy, from: 4, to: 5.3, tip: 4.9, phase: 1.2, long: 0.96, shine: [3, 7] },
    { ...wavy, from: 5.1, to: 6.3, tip: 5.7, phase: 1.32, long: 0.92 },
    { ...wavy, from: 6.1, to: 7.9, tip: 7.1, phase: 1.44, long: 0.88 },
  );
  /* narrower ones lying in the hollows between them, which break the long lines */
  const between = { thick: 8, lift: 3, sway: 0.24, puff: 1.8, turns: 2, belly: 0.45, rings: 12 };
  put(
    1,
    { ...between, from: 0.05, to: 0.5, tip: 0.7, phase: 0.3, long: 0.86 },
    { ...between, from: 1.7, to: 2.2, tip: 1.6, phase: 0.5, long: 0.88 },
    { ...between, from: 3.5, to: 4, tip: 4.4, phase: 0.4, long: 0.84 },
    { ...between, from: 5.5, to: 6, tip: 5.4, phase: 0.6, long: 0.84 },
  );
  put(
    -1,
    { ...between, from: 0.95, to: 1.4, tip: 0.75, phase: 0.45, long: 0.88 },
    { ...between, from: 2.8, to: 3.3, tip: 3.6, phase: 0.35, long: 0.84 },
    { ...between, from: 4.8, to: 5.3, tip: 4.7, phase: 0.55, long: 0.86 },
  );
  /* a thin strand along the inner edge of each curtain */
  const strand = { thick: 5, sway: 0.16, puff: 1.5, turns: 1.7, belly: 0.3, rings: 12 };
  lay(lock({ ...strand, from: -0.62, to: -0.34, tip: -0.75, phase: 0.5, long: 0.84 }), 1);
  lay(lock({ ...strand, from: -0.64, to: -0.36, tip: -0.9, phase: 0.42, long: 0.92 }), -1);
  return all.outline(0.9);
};

/** Lower edge of the hair by how far forward it is: back of the head, over the ear, the sideburn, temple, forehead. */
const EDGE = curve([[-80, -60], [-44, -50], [-33, 0], [-26, 4], [1, 4], [6, -23], [23, -26], [28, 8], [36, 30], [60, 62], [74, 72], [96, 80]]);
/** Half as wide as the bare line of the part, which closes toward the crown. */
const part = (z: number): number => 3.4 * step(-46, -12, z) - 1;
/** Below zero where hair grows, for the colour of the scalp. */
export const scalp = (x: number, y: number, z: number): number => Math.max(EDGE(z) + 12 * Math.exp(-((x / 24) ** 2)) * step(58, 72, z) - y, y > 60 ? part(z) - Math.abs(x) : -1);
/** The same on the neck, by degrees round from the front. */
const LOW = curve([[96, -10], [112, -40], [126, -66], [144, -75], [162, -73], [180, -69]]);
export const nape = (x: number, y: number, z: number): number => {
  const { mid, deep, wide } = NECK(y);
  return LOW(Math.abs((Math.atan2(x / wide, (z - mid) / deep) * 180) / Math.PI)) - y;
};

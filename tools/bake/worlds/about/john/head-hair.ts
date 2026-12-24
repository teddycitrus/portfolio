// Thick black wavy hair parted in the middle. Broad locks leave the part, rise, and fall to both sides, each lying over the
// next one behind it; under them shorter ones stay close to the head and taper over the ears and down to the nape.
import { type Vec3, dot, mad, norm, sub } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { bare, curve } from './head-field.ts';

type Path = readonly Vec3[];
const v = (): Vec3 => [0, 0, 0];
/** How the hair runs on the left side, root to tip, from the front of the part (0) to the middle of the back (8). */
const FLOW: readonly Path[] = [
  [[-2, 78, 74], [5, 86, 91], [19, 87, 104], [36, 71, 108], [47, 48, 103], [49.5, 27, 96], [58, 11, 87]],
  [[-4, 97, 66], [11, 108, 88], [32, 108, 101], [49, 85, 99], [57.5, 55, 89], [59, 30, 80], [63, 8, 69]],
  [[-6, 112, 58], [15, 129, 75], [37, 122, 84], [58, 92, 77], [67, 58, 64], [66, 28, 53], [66, 3, 41]],
  [[-7, 121, 42], [15.5, 139, 54], [40, 130, 57], [62.5, 96, 48], [71.5, 60, 34], [69, 26, 21], [66, 0, 9]],
  [[-7, 127, 20], [16, 144, 26], [42, 134, 26], [66, 99, 14], [73, 60, -1], [69, 23, -14], [62, -8, -22]],
  [[-7, 129, -4], [16, 145, -5], [42, 134, -11], [65, 98, -25], [71, 58, -40], [66, 17, -49], [56, -20, -53]],
  [[-7, 126, -26], [15.5, 141, -34], [39, 128, -47], [58, 94, -62], [61, 53, -74], [54, 9, -76], [43, -36, -69]],
  [[-5, 119, -46], [10, 128, -65], [26, 112, -86], [39, 77, -102], [40, 34, -105], [33, -11, -90], [25, -56, -75]],
  [[0, 111, -54], [3, 121, -78], [8, 99, -102], [11, 61, -115], [10, 16, -109], [7, -24, -90], [3, -64, -76]],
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
      m.tri(a[i], b[i], b[i + 1], on && j < shine[1] ? C.hairShine : C.hair, 180);
      m.tri(a[i], b[i + 1], a[i + 1], on && j > shine[0] + 1 ? C.hairShine : C.hair, 180);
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

/** The hair, and by themselves the few strands too thin to throw a shadow. */
export const hair = (): { locks: Mesh; loose: Mesh } => {
  const locks = new Mesh();
  const loose = new Mesh();
  const lay = (m: Mesh, side: 1 | -1, l: Lock): void => void m.add(side > 0 ? lock(l) : lock(l).scale(-1, 1, 1));
  const put = (side: 1 | -1, ...all: Lock[]): void => all.forEach((l) => lay(locks, side, l));

  /* close to the head: before the ear, over it, behind it, the nape */
  for (const side of [1, -1] as const)
    put(
      side,
      { path: down(62, -19, [1, 5, 1]), from: 56, to: 73, tip: 69, thick: 6, sway: 1.5, puff: 0.5, rings: 6 },
      { path: down(66, 3, [2, 7, 4]), from: 68, to: 92, tip: side > 0 ? 90 : 84, thick: 9, sway: 2, puff: 0, rings: 5 },
      { path: down(64, -16, [2, 8, 3]), from: 88, to: 114, tip: side > 0 ? 114 : 108, thick: 9, sway: 2, puff: 0, rings: 5 },
      { path: down(44, -50, [2, 9, 2]), from: 110, to: 134, tip: side > 0 ? 120 : 126, thick: 10, sway: 2.5, puff: 1, rings: 6 },
      { path: down(36, -74, [2, 12, 1.5]), from: 130, to: 156, tip: side > 0 ? 148 : 142, thick: 10, sway: 2.5, puff: 1, rings: 6 },
    );
  put(1, { path: down(30, -66, [2, 12, 1.5]), from: 152, to: 182, tip: 172, thick: 10, sway: 2.5, puff: 1, rings: 6 });
  put(-1, { path: down(30, -78, [2, 12, 1.5]), from: 154, to: 180, tip: 166, thick: 10, sway: 2.5, puff: 1, phase: 0.3, rings: 6 });

  /* the fall to the left, front to back, and what crosses over it */
  put(
    1,
    { from: -0.35, to: 0.75, tip: 0.2, phase: 0.55, rings: 19, shine: [3, 9] },
    { from: 0.65, to: 1.35, tip: 1.15, phase: 0.62, rings: 17 },
    { from: 1.25, to: 2.65, tip: 1.85, phase: 0.7, long: 0.95, shine: [3, 7] },
    { from: 2.55, to: 3.25, tip: 3.15, phase: 0.8, long: 1.03 },
    { from: 3.15, to: 4.65, tip: 3.8, phase: 0.86, shine: [3, 8] },
    { from: 4.55, to: 5.25, tip: 5.2, phase: 0.92, long: 0.96 },
    { from: 5.15, to: 6.6, tip: 5.9, phase: 1, shine: [4, 8] },
    { from: 6.5, to: 7.3, tip: 7.1, phase: 1.05, long: 0.97 },
    { from: 7.2, to: 8.5, tip: 7.8, phase: 1.12 },
    { from: 1.35, to: 1.9, tip: 2.7, thick: 9, lift: 7, phase: 0.72, long: 0.9, rings: 10 },
    { from: 3.4, to: 4, tip: 5, thick: 9, lift: 8, phase: 0.88, long: 0.92, rings: 10 },
    { from: 5.4, to: 6, tip: 6.9, thick: 9, lift: 8, phase: 1.02, long: 0.9, rings: 10 },
  );
  /* and to the right */
  put(
    -1,
    { from: -0.3, to: 0.9, tip: 0.35, phase: 0.6, long: 0.97, rings: 19, shine: [3, 9] },
    { from: 0.8, to: 1.95, tip: 1.6, phase: 0.7, rings: 17, shine: [4, 9] },
    { from: 1.85, to: 2.6, tip: 2.2, phase: 0.76, long: 1.02 },
    { from: 2.5, to: 3.95, tip: 3.45, phase: 0.83, long: 0.95, shine: [3, 7] },
    { from: 3.85, to: 4.5, tip: 4.1, phase: 0.9 },
    { from: 4.4, to: 5.85, tip: 5.4, phase: 0.96, long: 0.96, shine: [4, 8] },
    { from: 5.75, to: 6.5, tip: 6.1, phase: 1.04 },
    { from: 6.4, to: 7.6, tip: 7.2, phase: 1.1, long: 0.97, shine: [4, 8] },
    { from: 2.65, to: 3.25, tip: 4.1, thick: 9, lift: 7, phase: 0.85, long: 0.9, rings: 10 },
    { from: 4.6, to: 5.2, tip: 6.1, thick: 9, lift: 8, phase: 0.98, long: 0.93, rings: 10 },
    { from: 6.6, to: 7.15, tip: 7.9, thick: 9, lift: 8, phase: 1.12, long: 0.88, rings: 10 },
  );
  /* two that have slipped out over the forehead */
  lay(loose, 1, { from: -0.42, to: -0.1, tip: -0.62, thick: 5, sway: 0.16, puff: 2, turns: 1.6, phase: 0.5, long: 0.8, belly: 0.3, rings: 12 });
  lay(loose, -1, { from: -0.45, to: -0.08, tip: -0.98, thick: 5, sway: 0.18, puff: 2, turns: 1.7, phase: 0.42, long: 0.88, belly: 0.3, rings: 13 });

  /* a few that will not lie down */
  const tuft = (at: number, side: 1 | -1, from: number, tip: number, start: number, end: number, rise: number): void =>
    lay(loose, side, { path: (s, t) => mad(v(), flow(s, start + (end - start) * t), norm(v(), sub(v(), flow(s, start + (end - start) * t), HEART)), rise * t * t), from, to: from + at, tip, thick: 7, lift: 6, sway: 0.08, puff: 1.5, turns: 1, phase: 0.1, belly: 0.35, rings: 6 });
  tuft(0.45, 1, 6.2, 6.9, 0.12, 0.5, 11);
  tuft(0.4, -1, 5.2, 5.9, 0.1, 0.46, 11);
  tuft(0.4, 1, 4.1, 3.5, 0.42, 0.86, 9);
  tuft(0.4, -1, 3.3, 4, 0.46, 0.9, 9);
  tuft(0.45, -1, 7.3, 8.1, 0.2, 0.62, 13);
  return { locks: locks.outline(0.9), loose: loose.outline(0.9) };
};

/** Lower edge of the hair by how far forward it is: nape, over the ear, the strip before the ear, temple, forehead. */
const EDGE = curve([[-80, -52], [-44, -46], [-33, 10], [-26, 22], [4, 22], [9, -12], [21, -15], [27, 14], [36, 34], [60, 76], [74, 84], [96, 90]]);
/** Below zero where hair grows, for the colour of the scalp. */
export const scalp = (_: number, y: number, z: number): number => EDGE(z) - y;

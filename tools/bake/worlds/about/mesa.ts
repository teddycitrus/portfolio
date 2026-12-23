// The body of the little desert: a ball of canyon rock with a level top. Hard beds stand as cliffs, soft ones lie between
// them as slopes, and gullies bite into the rim.
import { type Vec3, DEG, clamp, smooth } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { noise, rng } from '../../noise.ts';
import { C } from '../../palette.ts';

/** Height of the level top above the middle. */
export const TOP = 38;

/**
 * Edges between the beds from the top down: height, distance from the axis, colour of the rock above, and the bed they
 * belong to. Two edges of one bed move in and out together, which keeps its cliff steep.
 */
const EDGES: readonly (readonly [y: number, r: number, color: Color, bed: number])[] = [
  [TOP, 44.4, C.sand, 0],
  [34.6, 45.2, C.rust, 0],
  [33.8, 43.8, C.terracotta, 1],
  [26, 45, C.terracotta, 1],
  [24, 47.2, C.sand, 1.5],
  [20.6, 50.2, C.terracotta, 2],
  [9, 51.6, C.terracotta, 2],
  [7, 53.4, C.rust, 2.5],
  [3.6, 56.6, C.sand, 3],
  [-9, 56.8, C.terracotta, 3],
  [-11, 54.6, C.rust, 4],
  [-19, 53, C.sand, 4],
  [-21, 50.6, C.terracotta, 5],
  [-32, 45.6, C.terracotta, 5],
  [-34, 42.4, C.rust, 6],
  [-43, 35.6, C.sand, 6],
  [-45, 31.6, C.terracotta, 7],
  [-53, 19.6, C.terracotta, 7],
  [-54.6, 14, C.rust, 8],
  [-58, 3.4, C.terracotta, 8],
];
/** Gullies: degrees round the axis, clockwise from the side visitors arrive at; half width in degrees; depth at the rim. */
const GULLIES = [[-37, 13, 6.5], [21, 15, 8.5], [84, 12, 6], [121, 16, 8], [161, 12, 6], [199, 17, 9], [241, 12, 6.5], [272, 9, 4]] as const;
const COLUMNS = 84;

const turn = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;
const rand = rng(41);
/** Where the creases of the rock run, unevenly spaced. */
const CREASES = Array.from({ length: COLUMNS }, (_, j) => ((j + 0.7 * (rand() - 0.5)) / COLUMNS) * 360);
const bay = (deg: number): number =>
  GULLIES.reduce((d, [at, half, deep]) => {
    const x = Math.abs(turn(deg - at)) / half;
    return Math.max(d, x < 1 ? deep * (1 - x) ** 0.8 * (1 + 0.35 * x) : 0);
  }, 0);
const at = (deg: number, r: number, y: number): Vec3 => [Math.sin(deg * DEG) * r, y, Math.cos(deg * DEG) * r];

/** A point of the rock: bed edge `i` at crease `j`. */
const edge = (i: number, j: number): Vec3 => {
  const deg = CREASES[j % COLUMNS];
  const [y, r, , bed] = EDGES[i];
  const [c, s] = [Math.cos(deg * DEG), Math.sin(deg * DEG)];
  const block = 1.5 * noise(c * 5, bed * 0.8, s * 5, 3) + 0.9 * noise(c * 13, bed * 2.1, s * 13, 8);
  const out = r - bay(deg) * smooth(-12, 30, y) + block * smooth(0, 12, r);
  // the beds are not quite level
  return at(deg, out, y + (i ? 0.7 * noise(c * 1.6, 2, s * 1.6, 5) * smooth(0, 20, r) : 0));
};
const RIM = CREASES.map((_, j) => edge(0, j));

/** Above 0 inside the rim, seen from above: about the distance to it. */
export const inside = (x: number, z: number): number => {
  const deg = (Math.atan2(x, z) / DEG + 360) % 360;
  let j = CREASES.findIndex((c) => c > deg);
  if (j < 0) j = 0;
  const [a, b] = [RIM[(j + COLUMNS - 1) % COLUMNS], RIM[j]];
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  return ((z - a[2]) * dx - (x - a[0]) * dz) / -Math.hypot(dx, dz);
};

/** The rock below the sand. `ground` is the height of the sand at a spot of the rim. */
export const mesa = (ground: (x: number, z: number) => number): Mesh => {
  const m = new Mesh();
  const rows = EDGES.map((_, i) =>
    CREASES.map((_, j) => {
      const p = edge(i, j);
      return m.vertex(p[0], i ? p[1] : ground(p[0], p[2]) - 0.7, p[2]);
    }),
  );
  for (let i = 1; i < EDGES.length; i += 1)
    for (let j = 0; j < COLUMNS; j += 1) {
      const k = (j + 1) % COLUMNS;
      const [a, b, c, d] = [rows[i - 1][j], rows[i][j], rows[i][k], rows[i - 1][k]];
      // fold each facet along the diagonal that sticks out
      const [pa, pb, pc, pd] = [m.at(a), m.at(b), m.at(c), m.at(d)];
      const far = (p: Vec3, q: Vec3): number => Math.hypot(p[0] + q[0], p[2] + q[2]);
      if (far(pa, pc) > far(pb, pd)) m.quad(a, b, c, d, EDGES[i][2], 12);
      else m.quad(b, c, d, a, EDGES[i][2], 12);
    }
  const foot = m.vertex(0, -58.6, 0);
  const last = rows[EDGES.length - 1];
  for (let j = 0; j < COLUMNS; j += 1) m.tri(last[(j + 1) % COLUMNS], last[j], foot, C.terracotta, 12);
  m.ink({ angle: 34, colors: true, w: 0.8, min: 2.5, taper: 1.5, tol: 0.03 });
  // cracks running down from the edges of the cliffs
  for (let n = 0; n < 90; n += 1) {
    const i = [3, 6, 9, 11, 13][Math.floor(rand() * 5)];
    const j = Math.floor(rand() * COLUMNS);
    const t = 0.25 + rand() * 0.5;
    const deep = 0.3 + rand() * 0.45;
    const [a, b, c, d] = [edge(i - 1, j), edge(i - 1, j + 1), edge(i, j), edge(i, j + 1)];
    const on = (u: number, v: number): Vec3 => [0, 1, 2].map((q) => (a[q] * (1 - u) + b[q] * u) * (1 - v) + (c[q] * (1 - u) + d[q] * u) * v) as Vec3;
    m.line([on(t, 0), on(clamp(t + 0.1 * (rand() - 0.5)), deep * 0.5), on(clamp(t + 0.24 * (rand() - 0.5)), deep)], { w: 0.6, taper: 0.7 });
  }
  return m;
};

export const asset = (): Mesh => mesa(() => TOP);
export const space = true;

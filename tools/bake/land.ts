// Measures the ground one can walk on: its height under every spot, and how far it is from there to the next thing in the way.
import { type LandMap, ROOM } from '../../src/land.ts';
import type { Vec3 } from '../../src/math.ts';
import { Bvh } from './bvh.ts';
import type { Mesh } from './mesh.ts';
import type { Ball } from './model.ts';

/** What stands lower than this over the ground is stepped over, what hangs higher is walked under. */
const [KNEE, HEAD] = [0.35, 2.3];
/** Steps of the finer grid on which obstacles are marked. */
const FINE = 3;
/** Half as wide as the visitor. */
const WIDE = 0.55;

export interface Walk {
  /** name of the part that is the ground */
  ground: string;
  /** half the side of the measured square, and the distance between its spots */
  half: number;
  cell: number;
  /** may one stand here at all? */
  within: (x: number, z: number) => boolean;
  /** things in the way that the bake cannot see because they move: only their x and z count */
  posts?: Ball[];
  /** a ball whose underside is that of something that hangs over the ground */
  roof?: Ball;
}

export const measureLand = (id: string, walk: Walk, land: Mesh, rest: Mesh): { map: LandMap; floor: Uint8Array; room: Uint8Array } => {
  const { half, cell } = walk;
  const size = Math.round((2 * half) / cell) + 1;
  const tree = new Bvh(land);
  const top = land.bounds().max[1] + 1;
  const high = new Float32Array(size * size).fill(NaN);
  const spot = (i: number): number => i * cell - half;
  for (let j = 0; j < size; j += 1)
    for (let i = 0; i < size; i += 1) {
      const t = tree.ray([spot(i), top, spot(j)], [0, -1, 0], 60);
      if (t >= 0) high[j * size + i] = top - t;
    }

  /* what is in the way, on a finer grid */
  const n = (size - 1) * FINE + 1;
  const step = cell / FINE;
  const wall = new Uint8Array(n * n);
  const floorAt = (x: number, z: number): number => {
    const [i, j] = [Math.round((x + half) / cell), Math.round((z + half) / cell)];
    return i < 0 || j < 0 || i >= size || j >= size ? NaN : high[j * size + i];
  };
  const past = (x: number, z: number): boolean => !walk.within(x, z) || Number.isNaN(floorAt(x, z));
  for (let j = 0; j < n; j += 1)
    for (let i = 0; i < n; i += 1) {
      const [x, z] = [i * step - half, j * step - half];
      if (past(x, z) || walk.posts?.some((p) => Math.hypot(x - p.pos[0], z - p.pos[2]) < p.radius)) wall[j * n + i] = 1;
    }
  const mark = (x: number, y: number, z: number): void => {
    const up = y - floorAt(x, z);
    if (!(up > KNEE && up < HEAD)) return;
    const [i, j] = [Math.round((x + half) / step), Math.round((z + half) / step)];
    if (i >= 0 && j >= 0 && i < n && j < n) wall[j * n + i] = 1;
  };
  for (let f = 0; f < rest.t.length; f += 3) {
    const [a, b, c]: Vec3[] = [rest.at(rest.t[f]), rest.at(rest.t[f + 1]), rest.at(rest.t[f + 2])];
    if (Math.min(a[1], b[1], c[1]) > top + HEAD || Math.max(Math.hypot(a[0], a[2]), 0) > half * 1.6) continue;
    const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    const m = Math.max(1, Math.ceil(long / (step * 0.8)));
    for (let u = 0; u <= m; u += 1)
      for (let v = 0; v <= m - u; v += 1) {
        const [p, q] = [u / m, v / m];
        const r = 1 - p - q;
        mark(a[0] * r + b[0] * p + c[0] * q, a[1] * r + b[1] * p + c[1] * q, a[2] * r + b[2] * p + c[2] * q);
      }
  }

  /** Exact distances to the nearest marked spot: the lower envelope of parabolas, along rows and then along columns. */
  const spread = (marked: ArrayLike<number>): Float64Array => {
    const far = Float64Array.from(marked, (w) => (w ? 0 : 1e9));
    const line = (get: (i: number) => number, put: (i: number, x: number) => void): void => {
      const f = Array.from({ length: n }, (_, i) => get(i));
      const at = [0];
      const from = [-Infinity, Infinity];
      for (let q = 1; q < n; q += 1) {
        const meet = (p: number): number => (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p);
        while (meet(at[at.length - 1]) <= from[at.length - 1]) (at.pop(), from.pop());
        from[at.length] = meet(at[at.length - 1]);
        at.push(q);
        from[at.length] = Infinity;
      }
      for (let i = 0, k = 0; i < n; i += 1) {
        while (from[k + 1] < i) k += 1;
        put(i, (i - at[k]) ** 2 + f[at[k]]);
      }
    };
    for (let j = 0; j < n; j += 1) line((i) => far[j * n + i], (i, x) => (far[j * n + i] = x));
    for (let i = 0; i < n; i += 1) line((j) => far[j * n + i], (j, x) => (far[j * n + i] = x));
    return far.map((x) => Math.sqrt(x) * step);
  };

  /* what one cannot walk to is in the way as well: the inside of a house */
  const free = spread(wall);
  const seen = new Uint8Array(n * n);
  let most: number[] = [];
  for (let first = 0; first < n * n; first += 1) {
    if (seen[first] || free[first] < WIDE) continue;
    const all = [first];
    seen[first] = 1;
    for (const c of all)
      for (const by of [1, -1, n, -n]) if (!seen[c + by] && free[c + by] >= WIDE) (all.push(c + by), (seen[c + by] = 1));
    if (all.length > most.length) most = all;
  }
  const open = new Uint8Array(n * n);
  for (const c of most) open[c] = 1;
  spread(open).forEach((x, c) => x > WIDE * 1.5 && (wall[c] = 1));

  const far = spread(wall);
  const room = new Uint8Array(size * size);
  for (let j = 0; j < size; j += 1)
    for (let i = 0; i < size; i += 1) room[j * size + i] = past(spot(i), spot(j)) ? 0 : Math.max(1, Math.min(255, Math.floor((far[j * FINE * n + i * FINE] - step / 2) / ROOM)));

  /* heights as bytes; spots without ground take that of their neighbours, so that the edge does not drop */
  for (let round = 0; high.some(Number.isNaN) && round < size; round += 1) {
    const was = high.slice();
    for (let j = 0; j < size; j += 1)
      for (let i = 0; i < size; i += 1) {
        if (!Number.isNaN(was[j * size + i])) continue;
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => (i + x < 0 || i + x >= size || j + z < 0 || j + z >= size ? NaN : was[(j + z) * size + i + x])).filter((y) => !Number.isNaN(y));
        if (near.length) high[j * size + i] = near.reduce((s, y) => s + y, 0) / near.length;
      }
  }
  const low = high.reduce((x, y) => Math.min(x, y));
  const by = Math.max(0.02, (high.reduce((x, y) => Math.max(x, y)) - low) / 255);
  const { roof } = walk;
  return { map: { id, size, cell, low: +low.toFixed(3), step: +by.toPrecision(5), ...(roof ? { roof: [...roof.pos.map((v) => +v.toFixed(2)), +roof.radius.toFixed(2)] as LandMap['roof'] } : {}) }, floor: Uint8Array.from(high, (y) => Math.round((y - low) / by)), room };
};

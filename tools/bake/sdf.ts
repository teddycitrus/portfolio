// Sculpting with distance fields: shapes that melt together, get carved and roughened, then become a mesh.
import { MeshoptSimplifier } from 'meshoptimizer';
import { type V, type Vec3, clamp, rotate, qaxis, norm, DEG } from '../../src/math.ts';
import { type Color, Mesh } from './mesh.ts';

/** Signed distance to a solid: negative inside. */
export type Sdf = (p: Vec3) => number;

/* ---------- solids, centred on the origin ---------- */

export const sEllipsoid = (x: number, y: number, z: number): Sdf => (p) => {
  const k0 = Math.hypot(p[0] / x, p[1] / y, p[2] / z);
  const k1 = Math.hypot(p[0] / (x * x), p[1] / (y * y), p[2] / (z * z));
  return k1 < 1e-9 ? -Math.min(x, y, z) : (k0 * (k0 - 1)) / k1;
};
/** Full sizes, `r` rounds the edges. */
export const sBox = (w: number, h: number, d: number, r = 0): Sdf => (p) => {
  const [x, y, z] = [Math.abs(p[0]) - w / 2 + r, Math.abs(p[1]) - h / 2 + r, Math.abs(p[2]) - d / 2 + r];
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r;
};
/** Along Y. */
export const sCylinder = (r: number, h: number, round = 0): Sdf => (p) => {
  const [x, y] = [Math.hypot(p[0], p[2]) - r + round, Math.abs(p[1]) - h / 2 + round];
  return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - round;
};
/** Between two points, radius changing from `ra` to `rb`. */
export const sCapsule = (a: Vec3, b: Vec3, ra: number, rb = ra): Sdf => {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const bb = bx * bx + by * by + bz * bz || 1e-9;
  return (p) => {
    const [x, y, z] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const h = clamp((x * bx + y * by + z * bz) / bb);
    return Math.hypot(x - bx * h, y - by * h, z - bz * h) - (ra + (rb - ra) * h);
  };
};

/* ---------- combining ---------- */

export const carve = (a: Sdf, ...cuts: Sdf[]): Sdf => (p) => Math.max(a(p), ...cuts.map((f) => -f(p)));
const sminBase = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
/** Union whose seam melts over about `k`. */
export const melt = (k: number, ...s: Sdf[]): Sdf => (p) => s.slice(1).reduce((d, f) => sminBase(d, f(p), k), s[0](p));
export const carveSoft = (k: number, a: Sdf, ...cuts: Sdf[]): Sdf => (p) => cuts.reduce((d, f) => -sminBase(-d, f(p), k), a(p));

/* ---------- placing ---------- */

export const sMove = (s: Sdf, x: number, y: number, z: number): Sdf => (p) => s([p[0] - x, p[1] - y, p[2] - z]);
export const sTurn = (s: Sdf, axis: Vec3, deg: number): Sdf => {
  const q = qaxis([0, 0, 0, 1], norm([0, 0, 0] as Vec3, axis), -deg * DEG);
  return (p) => s(rotate([0, 0, 0] as Vec3, p, q));
};
/** Swells or roughens the surface by `fn`. */
export const bump = (s: Sdf, fn: (p: Vec3) => number): Sdf => (p) => s(p) - fn(p);
/** Bends space before the shape is measured. */
export const bend = (s: Sdf, fn: (p: Vec3) => Vec3): Sdf => (p) => s(fn(p));

/* ---------- to a mesh ---------- */

export interface SculptOptions {
  min: V;
  max: V;
  /** Size of the sampling grid; features smaller than about two cells are lost. */
  cell: number;
  color?: Color;
  /** Folds below this many degrees shade smooth. */
  smooth?: number;
  /** Largest shape error the simplifier may make, in units. 0 keeps every triangle. */
  error?: number;
}

await MeshoptSimplifier.ready;

/** Dual contouring, so carved edges stay sharp, then simplified. */
export const sculpt = (sdf: Sdf, { min, max, cell, color = 0xffffff, smooth = 40, error = cell * 0.08 }: SculptOptions): Mesh => {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1);
  const [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const pos = (i: number, j: number, k: number): Vec3 => [min[0] + i * cell, min[1] + j * cell, min[2] + k * cell];
  const val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k += 1) for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) val[at(i, j, k)] = sdf(pos(i, j, k));

  const e = cell * 0.02;
  const grad = (p: Vec3): Vec3 =>
    norm([0, 0, 0] as Vec3, [
      sdf([p[0] + e, p[1], p[2]]) - sdf([p[0] - e, p[1], p[2]]),
      sdf([p[0], p[1] + e, p[2]]) - sdf([p[0], p[1] - e, p[2]]),
      sdf([p[0], p[1], p[2] + e]) - sdf([p[0], p[1], p[2] - e]),
    ]);

  const m = new Mesh();
  const cellVertex = new Map<number, number>();
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k += 1)
    for (let j = 0; j < ny - 1; j += 1)
      for (let i = 0; i < nx - 1; i += 1) {
        const v = corners.map((c) => val[at(i + c[0], j + c[1], k + c[2])]);
        const inside = v.reduce((s, x) => s + (x < 0 ? 1 : 0), 0);
        if (inside === 0 || inside === 8) continue;
        const hits: { p: Vec3; n: Vec3 }[] = [];
        for (const [a, b] of edges) {
          if (v[a] < 0 === v[b] < 0) continue;
          const pa = pos(i + corners[a][0], j + corners[a][1], k + corners[a][2]);
          const pb = pos(i + corners[b][0], j + corners[b][1], k + corners[b][2]);
          let [lo, hi] = [0, 1];
          const neg = v[a] < 0;
          for (let r = 0; r < 10; r += 1) {
            const mid = (lo + hi) / 2;
            if (sdf([pa[0] + (pb[0] - pa[0]) * mid, pa[1] + (pb[1] - pa[1]) * mid, pa[2] + (pb[2] - pa[2]) * mid]) < 0 === neg) lo = mid;
            else hi = mid;
          }
          const t = (lo + hi) / 2;
          const p: Vec3 = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
          hits.push({ p, n: grad(p) });
        }
        // slide from the mean of the crossings toward the point that lies on all their tangent planes
        const x = hits.reduce((s, h) => [s[0] + h.p[0] / hits.length, s[1] + h.p[1] / hits.length, s[2] + h.p[2] / hits.length] as Vec3, [0, 0, 0] as Vec3);
        for (let r = 0; r < 24; r += 1) {
          const f: Vec3 = [0, 0, 0];
          for (const h of hits) {
            const d = (h.p[0] - x[0]) * h.n[0] + (h.p[1] - x[1]) * h.n[1] + (h.p[2] - x[2]) * h.n[2];
            f[0] += h.n[0] * d;
            f[1] += h.n[1] * d;
            f[2] += h.n[2] * d;
          }
          for (let a = 0; a < 3; a += 1) x[a] += (f[a] / hits.length) * 1.4;
        }
        const lo = pos(i, j, k);
        for (let a = 0; a < 3; a += 1) x[a] = clamp(x[a], lo[a] - cell * 0.1, lo[a] + cell * 1.1);
        cellVertex.set(at(i, j, k), m.vertex(...x));
      }
  const face = (a: number, b: number, c: number, d: number, flip: boolean) => {
    const [va, vb, vc, vd] = [a, b, c, d].map((q) => cellVertex.get(q));
    if (va === undefined || vb === undefined || vc === undefined || vd === undefined) return;
    if (flip) m.quad(va, vd, vc, vb, color, smooth);
    else m.quad(va, vb, vc, vd, color, smooth);
  };
  for (let k = 1; k < nz - 1; k += 1)
    for (let j = 1; j < ny - 1; j += 1)
      for (let i = 1; i < nx - 1; i += 1) {
        const neg = val[at(i, j, k)] < 0;
        if (neg !== val[at(i + 1, j, k)] < 0) face(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !neg);
        if (neg !== val[at(i, j + 1, k)] < 0) face(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !neg);
        if (neg !== val[at(i, j, k + 1)] < 0) face(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !neg);
      }
  return error > 0 ? simplify(m, error) : m;
};

/** Fewer triangles for (almost) the same shape. Only for a mesh of one colour, before cutting, painting and inking. */
export const simplify = (m: Mesh, error: number): Mesh => {
  const pos = new Float32Array(m.p);
  const [idx] = MeshoptSimplifier.simplify(new Uint32Array(m.t), pos, 3, 0, error, ['ErrorAbsolute', 'PreserveFolds']);
  const out = new Mesh();
  const map = new Map<number, number>();
  const [color, smooth] = [m.c[0] ?? 0xffffff, m.k[0] ?? 40];
  const id = (i: number): number => {
    let v = map.get(i);
    if (v === undefined) map.set(i, (v = out.vertex(...m.at(i))));
    return v;
  };
  for (let i = 0; i < idx.length; i += 3) out.tri(id(idx[i]), id(idx[i + 1]), id(idx[i + 2]), color, smooth);
  return out;
};

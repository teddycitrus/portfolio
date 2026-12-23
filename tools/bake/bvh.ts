// Triangle tree: dropping points onto surfaces, measuring the ground, contact lines.
import type { V, Vec3 } from '../../src/math.ts';
import { cross, dot, norm, sub } from '../../src/math.ts';
import { type Segment, strokes } from './ink.ts';
import type { Mesh } from './mesh.ts';

export class Bvh {
  /** 9 numbers per triangle, in tree order */
  readonly tri: Float64Array;
  /** which triangle of the mesh each one was */
  readonly face: Uint32Array;
  /** 6 numbers per node: min, max */
  private readonly box: Float64Array;
  /** 2 per node: first child (or first triangle), triangle count (0 for a branch) */
  private readonly node: Uint32Array;
  private readonly stack = new Uint32Array(128);

  constructor(m: Mesh) {
    const n = m.triangles;
    const src = new Float64Array(n * 9);
    const mid = new Float64Array(n * 3);
    for (let f = 0; f < n; f += 1)
      for (let c = 0; c < 3; c += 1)
        for (let a = 0; a < 3; a += 1) {
          const x = m.p[m.t[f * 3 + c] * 3 + a];
          src[f * 9 + c * 3 + a] = x;
          mid[f * 3 + a] += x / 3;
        }
    const order = Uint32Array.from({ length: n }, (_, i) => i);
    const box = new Float64Array(Math.max(1, n * 2) * 6);
    const node = new Uint32Array(Math.max(1, n * 2) * 2);
    let used = 1;
    const build = (id: number, from: number, to: number): void => {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      const cl = [Infinity, Infinity, Infinity];
      const ch = [-Infinity, -Infinity, -Infinity];
      for (let i = from; i < to; i += 1) {
        const f = order[i];
        for (let a = 0; a < 3; a += 1) {
          for (let c = 0; c < 3; c += 1) {
            const x = src[f * 9 + c * 3 + a];
            if (x < lo[a]) lo[a] = x;
            if (x > hi[a]) hi[a] = x;
          }
          const q = mid[f * 3 + a];
          if (q < cl[a]) cl[a] = q;
          if (q > ch[a]) ch[a] = q;
        }
      }
      for (let a = 0; a < 3; a += 1) {
        box[id * 6 + a] = lo[a];
        box[id * 6 + 3 + a] = hi[a];
      }
      if (to - from <= 4) {
        node[id * 2] = from;
        node[id * 2 + 1] = to - from;
        return;
      }
      const ax = [0, 1, 2].reduce((b, a) => (ch[a] - cl[a] > ch[b] - cl[b] ? a : b), 0);
      const part = order.subarray(from, to).sort((x, y) => mid[x * 3 + ax] - mid[y * 3 + ax]);
      const half = from + (part.length >> 1);
      const kids = used;
      used += 2;
      node[id * 2] = kids;
      node[id * 2 + 1] = 0;
      build(kids, from, half);
      build(kids + 1, half, to);
    };
    if (n) build(0, 0, n);
    this.tri = new Float64Array(n * 9);
    order.forEach((f, i) => this.tri.set(src.subarray(f * 9, f * 9 + 9), i * 9));
    this.face = order;
    this.box = box.slice(0, used * 6);
    this.node = node.slice(0, used * 2);
  }

  /** Distance along `d` to the nearest hit before `far`, or -1. */
  ray(o: V, d: V, far: number): number {
    if (!this.face.length) return -1;
    const { box, node, tri, stack } = this;
    const [ox, oy, oz] = [o[0], o[1], o[2]];
    const [dx, dy, dz] = [d[0], d[1], d[2]];
    const [ix, iy, iz] = [1 / (dx || 1e-12), 1 / (dy || 1e-12), 1 / (dz || 1e-12)];
    let best = far;
    let hit = -1;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const id = stack[--top];
      const b = id * 6;
      const x1 = (box[b] - ox) * ix;
      const x2 = (box[b + 3] - ox) * ix;
      const y1 = (box[b + 1] - oy) * iy;
      const y2 = (box[b + 4] - oy) * iy;
      const z1 = (box[b + 2] - oz) * iz;
      const z2 = (box[b + 5] - oz) * iz;
      const near = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0);
      const exit = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2));
      if (near > exit || near > best) continue;
      const count = node[id * 2 + 1];
      if (!count) {
        stack[top++] = node[id * 2];
        stack[top++] = node[id * 2] + 1;
        continue;
      }
      for (let i = node[id * 2], end = i + count; i < end; i += 1) {
        const q = i * 9;
        const e1x = tri[q + 3] - tri[q];
        const e1y = tri[q + 4] - tri[q + 1];
        const e1z = tri[q + 5] - tri[q + 2];
        const e2x = tri[q + 6] - tri[q];
        const e2y = tri[q + 7] - tri[q + 1];
        const e2z = tri[q + 8] - tri[q + 2];
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        const tx = ox - tri[q];
        const ty = oy - tri[q + 1];
        const tz = oz - tri[q + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > 1e-6 && t < best) {
          best = t;
          hit = i;
        }
      }
    }
    return hit < 0 ? -1 : best;
  }

  /** Runs `fn` for every triangle whose box touches the given one. */
  overlap(lo: V, hi: V, fn: (i: number) => void): void {
    if (!this.face.length) return;
    const { box, node, tri } = this;
    const stack = [0];
    while (stack.length) {
      const id = stack.pop()!;
      const b = id * 6;
      if (box[b] > hi[0] || box[b + 3] < lo[0] || box[b + 1] > hi[1] || box[b + 4] < lo[1] || box[b + 2] > hi[2] || box[b + 5] < lo[2]) continue;
      const count = node[id * 2 + 1];
      if (!count) {
        stack.push(node[id * 2], node[id * 2] + 1);
        continue;
      }
      for (let i = node[id * 2], end = i + count; i < end; i += 1) {
        const q = i * 9;
        let out = false;
        for (let a = 0; a < 3 && !out; a += 1) out = Math.min(tri[q + a], tri[q + 3 + a], tri[q + 6 + a]) > hi[a] || Math.max(tri[q + a], tri[q + 3 + a], tri[q + 6 + a]) < lo[a];
        if (!out) fn(i);
      }
    }
  }
}

/** Ink where two parts run into each other, as they share no edge there. The strokes go to `a`. */
export const contact = (a: Mesh, b: Mesh, w = 1): Mesh => {
  const tree = new Bvh(b);
  const T = tree.tri;
  const seg = (p: V, q: V, t: V): Vec3 | null => {
    // where segment p-q passes through triangle t (9 numbers)
    const e1: Vec3 = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
    const e2: Vec3 = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
    const n = cross([0, 0, 0] as Vec3, e1, e2);
    const d0 = (p[0] - t[0]) * n[0] + (p[1] - t[1]) * n[1] + (p[2] - t[2]) * n[2];
    const d1 = (q[0] - t[0]) * n[0] + (q[1] - t[1]) * n[1] + (q[2] - t[2]) * n[2];
    if (d0 > 0 === d1 > 0 || Math.abs(d0 - d1) < 1e-12) return null;
    const k = d0 / (d0 - d1);
    const x: Vec3 = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    const v: Vec3 = [x[0] - t[0], x[1] - t[1], x[2] - t[2]];
    const [d11, d12, d22, dv1, dv2] = [dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(v, e1), dot(v, e2)];
    const den = d11 * d22 - d12 * d12;
    if (Math.abs(den) < 1e-14) return null;
    const s = (d22 * dv1 - d12 * dv2) / den;
    const r = (d11 * dv2 - d12 * dv1) / den;
    return s >= -1e-6 && r >= -1e-6 && s + r <= 1 + 1e-6 ? x : null;
  };
  const found: Segment[] = [];
  for (let f = 0; f < a.triangles; f += 1) {
    const p = [a.at(a.t[f * 3]), a.at(a.t[f * 3 + 1]), a.at(a.t[f * 3 + 2])];
    const lo = [0, 1, 2].map((i) => Math.min(p[0][i], p[1][i], p[2][i]));
    const hi = [0, 1, 2].map((i) => Math.max(p[0][i], p[1][i], p[2][i]));
    const flat = p.flat();
    tree.overlap(lo, hi, (i) => {
      const t = T.subarray(i * 9, i * 9 + 9);
      const hits: Vec3[] = [];
      const push = (h: Vec3 | null) => {
        if (h && !hits.some((o) => Math.hypot(o[0] - h[0], o[1] - h[1], o[2] - h[2]) < 1e-5)) hits.push(h);
      };
      for (let e = 0; e < 3; e += 1) {
        push(seg(p[e], p[(e + 1) % 3], t));
        push(seg(t.subarray(e * 3, e * 3 + 3), t.subarray(((e + 1) % 3) * 3, ((e + 1) % 3) * 3 + 3), flat));
      }
      if (hits.length >= 2) found.push({ a: hits[0], b: hits[1] });
    });
  }
  for (const s of strokes(found, { w, min: 0.15 })) a.s.push(s);
  return a;
};

/** Drops a point onto the mesh along `dir`, or returns it unmoved when nothing is there. */
export const drop = (tree: Bvh, p: Vec3, dir: Vec3, back = 50): Vec3 => {
  const d = norm([0, 0, 0] as Vec3, dir);
  const o = sub([0, 0, 0] as Vec3, p, [d[0] * back, d[1] * back, d[2] * back]);
  const t = tree.ray(o, d, back * 4);
  return t < 0 ? p : [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
};

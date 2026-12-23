// Building blocks. Solids stand on y = 0 and are centred on the Y axis unless a comment says otherwise.
// Units are metres-ish: a door is about 2 high, a planet 50 to 60 in radius.
import earcut from 'earcut';
import { type Vec3, TAU, DEG, add, cross, dot, norm, qbetween, rotate, scale, sub } from '../../src/math.ts';
import { type Color, Mesh, blend } from './mesh.ts';

export type Vec2 = [number, number];
/** Radius or width along a path, t from 0 to 1. */
type Along = number | ((t: number) => number);
const along = (f: Along, t: number): number => (typeof f === 'number' ? f : f(t));

/* ---------- outlines in 2D, counter-clockwise ---------- */

export const circle = (r: number, n = 24, from = 0): Vec2[] => Array.from({ length: n }, (_, i) => [Math.cos(from * DEG + (i / n) * TAU) * r, Math.sin(from * DEG + (i / n) * TAU) * r]);

export const rect = (w: number, h: number): Vec2[] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
];

/** Rectangle with round corners, centred. */
export const rounded = (w: number, h: number, r: number, n = 5): Vec2[] => {
  const out: Vec2[] = [];
  const q = Math.min(r, w / 2, h / 2);
  for (const [cx, cy, a] of [
    [w / 2 - q, h / 2 - q, 0],
    [-w / 2 + q, h / 2 - q, 90],
    [-w / 2 + q, -h / 2 + q, 180],
    [w / 2 - q, -h / 2 + q, 270],
  ])
    for (let i = 0; i <= n; i += 1) out.push([cx + Math.cos((a + (i / n) * 90) * DEG) * q, cy + Math.sin((a + (i / n) * 90) * DEG) * q]);
  return out;
};

/** Doorway standing on y = 0: `h` is the full height, `point` 0 gives a round head, 1 an equilateral Gothic one. */
export const arch = (w: number, h: number, point = 0, n = 10): Vec2[] => {
  const half = w / 2;
  const r = half * (1 + point);
  const rise = Math.sqrt(r * r - (r - half) ** 2);
  const spring = Math.max(0, h - rise);
  const out: Vec2[] = [
    [-half, 0],
    [half, 0],
  ];
  const end = Math.acos((r - half) / r);
  for (let i = 0; i <= n; i += 1) out.push([half - r + Math.cos((i / n) * end) * r, spring + Math.sin((i / n) * end) * r]);
  for (let i = n - 1; i >= 0; i -= 1) out.push([r - half - Math.cos((i / n) * end) * r, spring + Math.sin((i / n) * end) * r]);
  return out;
};

export const shift = (o: readonly Vec2[], x: number, y: number): Vec2[] => o.map((p) => [p[0] + x, p[1] + y]);
export const area = (o: readonly Vec2[]): number => o.reduce((s, p, i) => s + (p[0] * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * p[1]) / 2, 0);
const ccw = (o: readonly Vec2[]): Vec2[] => (area(o) < 0 ? [...o].reverse() : [...o]);

/** Moves an outline outward (or inward when negative) by `d`, mitred. */
export const offset = (o: readonly Vec2[], d: number): Vec2[] => {
  const p = ccw(o);
  return p.map((c, i) => {
    const a = p[(i + p.length - 1) % p.length];
    const b = p[(i + 1) % p.length];
    const n1 = unit2([c[1] - a[1], a[0] - c[0]]);
    const n2 = unit2([b[1] - c[1], c[0] - b[0]]);
    const m = unit2([n1[0] + n2[0], n1[1] + n2[1]]);
    const k = d / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
    return [c[0] + m[0] * k, c[1] + m[1] * k];
  });
};
const unit2 = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};

/** Smooth closed or open curve through points (Catmull-Rom), `n` steps per span. */
export const curve2 = (pts: readonly Vec2[], n = 6, closed = false): Vec2[] => curve3(pts.map((p) => [p[0], p[1], 0]), n, closed).map((p) => [p[0], p[1]]);
export const curve3 = (pts: readonly Vec3[], n = 6, closed = false): Vec3[] => {
  const m = pts.length;
  const get = (i: number): Vec3 => (closed ? pts[(i + m) % m] : pts[Math.max(0, Math.min(m - 1, i))]);
  const out: Vec3[] = [];
  const spans = closed ? m : m - 1;
  for (let s = 0; s < spans; s += 1) {
    const [a, b, c, d] = [get(s - 1), get(s), get(s + 1), get(s + 2)];
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)) as Vec3);
    }
  }
  if (!closed) out.push([...pts[m - 1]] as Vec3);
  return out;
};

/* ---------- solids ---------- */

export const box = (w: number, h: number, d: number, color: Color = 0xffffff): Mesh => {
  const m = new Mesh();
  const v = [
    [-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1],
    [-1, 0, -1], [1, 0, -1], [1, 1, -1], [-1, 1, -1],
  ].map(([x, y, z]) => m.vertex((x * w) / 2, y * h, (z * d) / 2));
  for (const [a, b, c, e] of [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]]) m.quad(v[a], v[b], v[c], v[e], color);
  return m;
};

/**
 * Turned shape: `profile` lists [radius, y] from bottom to top. Closes itself where the radius is 0.
 * `color` may be a list, one per step of the profile: the cheapest way to paint bands. `sweep` below 360 leaves an open
 * shell.
 */
export const lathe = (profile: readonly Vec2[], seg = 28, color: Color | readonly Color[] = 0xffffff, { smooth = 40, sweep = 360, from = 0 } = {}): Mesh => {
  const m = new Mesh();
  const full = sweep >= 360;
  const cols = full ? seg : seg + 1;
  const rows = profile.map(([r, y]) => {
    if (Math.abs(r) < 1e-6) return Array(cols).fill(m.vertex(0, y, 0)) as number[];
    return Array.from({ length: cols }, (_, i) => {
      const a = (from + (i / seg) * sweep) * DEG;
      return m.vertex(Math.sin(a) * r, y, Math.cos(a) * r);
    });
  });
  for (let j = 1; j < rows.length; j += 1)
    for (let i = 0; i < seg; i += 1) {
      const [a, b] = [rows[j - 1], rows[j]];
      const k = full ? (i + 1) % seg : i + 1;
      const c = typeof color === 'number' ? color : color[Math.min(j - 1, color.length - 1)];
      if (a[i] !== a[k]) m.tri(a[i], a[k], b[k], c, smooth);
      if (b[i] !== b[k]) m.tri(a[i], b[k], b[i], c, smooth);
    }
  return m;
};

/** Closed cylinder or cone frustum. */
export const drum = (r0: number, r1: number, h: number, seg = 24, color: Color = 0xffffff): Mesh =>
  lathe([[0, 0], [r0, 0], [r1, h], [0, h]].filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]) as Vec2[], seg, color);

/** Ball centred on the origin. */
export const ball = (r: number, seg = 28, rows = 16, color: Color = 0xffffff): Mesh =>
  lathe(Array.from({ length: rows + 1 }, (_, i) => [i === 0 || i === rows ? 0 : Math.sin((i / rows) * Math.PI) * r, -Math.cos((i / rows) * Math.PI) * r]), seg, color, { smooth: 180 });

/** Ring lying flat, centred on the origin: `R` to the middle of the band, `r` its thickness. */
export const torus = (R: number, r: number, seg = 48, sides = 10, color: Color = 0xffffff): Mesh =>
  tube(Array.from({ length: seg }, (_, i) => [Math.cos((i / seg) * TAU) * R, 0, Math.sin((i / seg) * TAU) * R] as Vec3), r, sides, color, { closed: true });

/** Outline in XY pushed along Z, centred on z = 0. `bevel` rounds the rims by one chamfer. */
export const extrude = (outline: readonly Vec2[], depth: number, color: Color = 0xffffff, { holes = [], bevel = 0, smooth = 30 }: { holes?: readonly (readonly Vec2[])[]; bevel?: number; smooth?: number } = {}): Mesh => {
  const m = new Mesh();
  const outer = ccw(outline);
  const inner = holes.map((h) => ccw(h).reverse());
  const faceO = bevel ? offset(outer, -bevel) : outer;
  const faceH = inner.map((h) => (bevel ? [...offset(h, bevel)].reverse() : h));
  const flat = [faceO, ...faceH].flat();
  const starts: number[] = [];
  let n = faceO.length;
  for (const h of faceH) (starts.push(n), (n += h.length));
  const cap = earcut(flat.flat(), starts, 2) as number[];
  const front = flat.map((p) => m.vertex(p[0], p[1], depth / 2));
  const back = flat.map((p) => m.vertex(p[0], p[1], -depth / 2));
  for (let i = 0; i < cap.length; i += 3) {
    const [a, b, c] = [cap[i], cap[i + 1], cap[i + 2]];
    const s = (flat[b][0] - flat[a][0]) * (flat[c][1] - flat[a][1]) - (flat[c][0] - flat[a][0]) * (flat[b][1] - flat[a][1]);
    const [q, r] = s > 0 ? [b, c] : [c, b];
    m.tri(front[a], front[q], front[r], color, smooth).tri(back[a], back[r], back[q], color, smooth);
  }
  let base = 0;
  [outer, ...inner].forEach((loop) => {
    const l = loop.length;
    const rim = (z: number) => (bevel ? loop.map((p) => m.vertex(p[0], p[1], z)) : null);
    const f = rim(depth / 2 - bevel) ?? front.slice(base, base + l);
    const b = rim(-depth / 2 + bevel) ?? back.slice(base, base + l);
    for (let i = 0; i < l; i += 1) {
      const j = (i + 1) % l;
      if (bevel) {
        m.quad(f[i], f[j], front[base + j], front[base + i], color, smooth);
        m.quad(back[base + i], back[base + j], b[j], b[i], color, smooth);
      }
      m.quad(b[i], b[j], f[j], f[i], color, smooth);
    }
    base += l;
  });
  return m;
};

/** Pipe along a path. `flat` squashes the section across its second axis (straps, blades). */
export const tube = (path: readonly Vec3[], radius: Along, sides = 8, color: Color = 0xffffff, { closed = false, caps = true, flat = 1, smooth = 60, twist = 0 } = {}): Mesh => {
  const m = new Mesh();
  const n = path.length;
  const tan = path.map((_, i) => {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
    const b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    return norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, b, a));
  });
  // carry one frame along the path, so the section never spins
  const ref: Vec3 = Math.abs(tan[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, ref, tan[0]));
  const frames = tan.map((t, i) => {
    if (i > 0) u = rotate([0, 0, 0] as Vec3, u, qbetween([0, 0, 0, 1], tan[i - 1], t));
    return { u: [...u] as Vec3, v: cross([0, 0, 0] as Vec3, t, u) };
  });
  if (closed) {
    // spread what is left of the turn over the loop so the ends meet
    const back = rotate([0, 0, 0] as Vec3, frames[n - 1].u, qbetween([0, 0, 0, 1], tan[n - 1], tan[0]));
    const left = Math.atan2(dot(back, frames[0].v), dot(back, frames[0].u));
    frames.forEach((f, i) => turnFrame(f, (-left * i) / n));
  }
  const rings = path.map((p, i) => {
    const t = closed ? i / n : i / (n - 1);
    const r = along(radius, t);
    if (twist) turnFrame(frames[i], twist * DEG * t);
    const { u: a, v: b } = frames[i];
    if (r < 1e-5) return Array(sides).fill(m.vertex(...p)) as number[];
    return Array.from({ length: sides }, (_, s) => {
      const q = (s / sides) * TAU;
      const [cu, cv] = [Math.cos(q) * r, Math.sin(q) * r * flat];
      return m.vertex(p[0] + a[0] * cu + b[0] * cv, p[1] + a[1] * cu + b[1] * cv, p[2] + a[2] * cu + b[2] * cv);
    });
  });
  const rows = closed ? n : n - 1;
  for (let j = 0; j < rows; j += 1)
    for (let s = 0; s < sides; s += 1) {
      const [a, b] = [rings[j], rings[(j + 1) % n]];
      const k = (s + 1) % sides;
      if (a[s] !== a[k]) m.tri(a[s], a[k], b[k], color, smooth);
      if (b[s] !== b[k]) m.tri(a[s], b[k], b[s], color, smooth);
    }
  if (!closed && caps)
    for (const [ring, p, sign] of [[rings[0], path[0], -1], [rings[n - 1], path[n - 1], 1]] as const) {
      if (ring[0] === ring[1]) continue;
      const c = m.vertex(...p);
      for (let s = 0; s < sides; s += 1) {
        const k = (s + 1) % sides;
        if (sign > 0) m.tri(c, ring[s], ring[k], color, smooth);
        else m.tri(c, ring[k], ring[s], color, smooth);
      }
    }
  return m;
};
const turnFrame = (f: { u: Vec3; v: Vec3 }, a: number): void => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const u: Vec3 = [f.u[0] * c + f.v[0] * s, f.u[1] * c + f.v[1] * s, f.u[2] * c + f.v[2] * s];
  f.v = [f.v[0] * c - f.u[0] * s, f.v[1] * c - f.u[1] * s, f.v[2] * c - f.u[2] * s];
  f.u = u;
};

/** Straight bar between two points. */
export const bar = (a: Vec3, b: Vec3, r: number, sides = 6, color: Color = 0xffffff): Mesh => tube([a, b], r, sides, color);

/** Skin over cross-sections with the same number of points each, counter-clockwise seen from the end it runs toward. */
export const loft = (sections: readonly (readonly Vec3[])[], color: Color = 0xffffff, { caps = true, smooth = 50, open = false } = {}): Mesh => {
  const m = new Mesh();
  const rings = sections.map((s) => s.map((p) => m.vertex(...p)));
  const n = sections[0].length;
  for (let j = 1; j < rings.length; j += 1)
    for (let i = 0; i < (open ? n - 1 : n); i += 1) {
      const k = (i + 1) % n;
      m.quad(rings[j - 1][i], rings[j - 1][k], rings[j][k], rings[j][i], color, smooth);
    }
  if (caps && !open)
    for (const [ring, sec, up] of [[rings[0], sections[0], false], [rings[rings.length - 1], sections[sections.length - 1], true]] as const) {
      const c = sec.reduce((s, p) => add(s, s, p), [0, 0, 0] as Vec3);
      const mid = m.vertex(...(scale([0, 0, 0] as Vec3, c, 1 / n) as Vec3));
      for (let i = 0; i < n; i += 1) {
        const k = (i + 1) % n;
        if (up) m.tri(mid, ring[i], ring[k], color, smooth);
        else m.tri(mid, ring[k], ring[i], color, smooth);
      }
    }
  return m;
};

/** Surface from a formula over u, v in 0..1. Its outside is du x dv. `solid` gives it a back at that thickness. */
export const sheet = (fn: (u: number, v: number) => Vec3, nu: number, nv: number, color: Color = 0xffffff, { closeU = false, closeV = false, smooth = 60, solid = 0 } = {}): Mesh => {
  const m = new Mesh();
  const [cu, cv] = [closeU ? nu : nu + 1, closeV ? nv : nv + 1];
  const id = (i: number, j: number) => (j % cv) * cu + (i % cu);
  for (let j = 0; j < cv; j += 1) for (let i = 0; i < cu; i += 1) m.vertex(...fn(i / nu, j / nv));
  for (let j = 0; j < nv; j += 1) for (let i = 0; i < nu; i += 1) m.quad(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1), color, smooth);
  if (!solid) return m;
  // a back face pushed along the normals, and a rim round open edges
  const nor = vertexNormals(m);
  const base = m.p.length / 3;
  for (let i = 0; i < base; i += 1) {
    const p = m.at(i);
    m.vertex(p[0] - nor[i][0] * solid, p[1] - nor[i][1] * solid, p[2] - nor[i][2] * solid);
  }
  const faces = m.t.slice();
  for (let i = 0; i < faces.length; i += 3) m.tri(faces[i] + base, faces[i + 2] + base, faces[i + 1] + base, color, smooth);
  const rim = (a: number, b: number) => m.quad(b, a, a + base, b + base, color, 20);
  if (!closeV) for (let i = 0; i < nu; i += 1) (rim(id(i, 0), id(i + 1, 0)), rim(id(i + 1, nv), id(i, nv)));
  if (!closeU) for (let j = 0; j < nv; j += 1) (rim(id(0, j + 1), id(0, j)), rim(id(nu, j), id(nu, j + 1)));
  return m;
};

export const vertexNormals = (m: Mesh): Vec3[] => {
  const out: Vec3[] = Array.from({ length: m.p.length / 3 }, () => [0, 0, 0]);
  for (let f = 0; f < m.triangles; f += 1) {
    const [a, b, c] = [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]];
    const u = sub([0, 0, 0] as Vec3, m.at(b), m.at(a));
    const n = cross(u, u, sub([0, 0, 0] as Vec3, m.at(c), m.at(a)));
    for (const i of [a, b, c]) add(out[i], out[i], n);
  }
  return out.map((n) => norm(n, n));
};

/** Vertical gradient for `paint`. */
export const rise = (low: Color, high: Color, y0: number, y1: number) => (p: Vec3): Color => blend(low, high, (p[1] - y0) / (y1 - y0));

// Soft things for the figure: a net of faces that is rounded off, given a thickness, folded, and drawn on.
import { type Quat, type V, type Vec3, DEG, add, clamp, cross, dot, len, mad, norm, qbetween, rotate, scale, smooth, sub, v3 } from '../../../../../src/math.ts';
import { Bvh } from '../../../bvh.ts';
import { type Color, Mesh } from '../../../mesh.ts';
import { curve2 } from '../../../shapes.ts';

export type Pair = [number, number];

/* ---------- the net ---------- */

/** Points on the finished surface and the faces between them, counter-clockwise seen from outside. */
export class Net {
  p: Vec3[] = [];
  f: number[][] = [];
  c: Color[] = [];
  /** in a rounded net: the face of the first one that each of its faces came from */
  from: number[] = [];

  point(p: V): number {
    this.p.push([p[0], p[1], p[2]]);
    return this.p.length - 1;
  }
  points(list: readonly V[]): number[] {
    return list.map((p) => this.point(p));
  }
  /** Corners that are the same point count once, so a face may have three. */
  face(corners: readonly number[], color: Color): void {
    const own = corners.filter((x, i) => x !== corners[(i + 1) % corners.length]);
    if (own.length < 3) return;
    this.f.push(own);
    this.c.push(color);
  }
  /** Faces between rows of points. `loop` joins the ends of the rows, `flip` turns the outside in. */
  weave(rows: readonly (readonly number[])[], color: Color | ((row: number, col: number) => Color), { loop = false, flip = false } = {}): this {
    for (let r = 1; r < rows.length; r += 1) {
      const [a, b] = [rows[r - 1], rows[r]];
      for (let i = 0; i < (loop ? a.length : a.length - 1); i += 1) {
        const k = (i + 1) % a.length;
        const own = [a[i], a[k], b[k], b[i]];
        this.face(flip ? own.reverse() : own, typeof color === 'number' ? color : color(r - 1, i));
      }
    }
    return this;
  }
  /** Closes a loop of points with faces that meet in its middle. */
  close(loop: readonly number[], color: Color, flip = false, lift: V = [0, 0, 0]): this {
    const mid = loop.reduce((s, i) => add(s, s, this.p[i]), v3());
    const m = this.point(add(mid, scale(mid, mid, 1 / loop.length), lift));
    for (let i = 0; i < loop.length; i += 1) {
      const k = (i + 1) % loop.length;
      this.face(flip ? [loop[k], loop[i], m] : [loop[i], loop[k], m], color);
    }
    return this;
  }
  copy(): Net {
    const n = new Net();
    n.p = this.p.map((p) => [...p]);
    n.f = this.f.map((f) => [...f]);
    n.c = [...this.c];
    return n;
  }
  normals(): Vec3[] {
    const out = this.p.map(() => v3());
    for (const f of this.f) {
      const n = faceOf(this.p, f);
      for (const i of f) add(out[i], out[i], n);
    }
    return out.map((n) => norm(n, n));
  }
  /** Moves every point along its slope. */
  push(fn: (p: Vec3, n: Vec3, i: number) => number): this {
    const n = this.normals();
    const by = this.p.map((p, i) => fn(p, n[i], i));
    this.p.forEach((p, i) => mad(p, p, n[i], by[i]));
    return this;
  }
  warp(fn: (p: Vec3, i: number) => Vec3): this {
    this.p = this.p.map(fn);
    return this;
  }
  /** `fold` in degrees: sharper folds keep a hard edge in the shading. `only` leaves out faces, but no points. */
  mesh(fold = 55, only: (face: number) => boolean = () => true): Mesh {
    const m = new Mesh();
    for (const p of this.p) m.vertex(...p);
    this.f.forEach((f, i) => {
      if (!only(i)) return;
      if (f.length === 3) return void m.tri(f[0], f[1], f[2], this.c[i], fold);
      // split along the shorter way across
      const [a, b, c, d] = f;
      const far = (x: number, y: number): number => len(sub(v3(), this.p[x], this.p[y]));
      if (far(a, c) <= far(b, d)) m.quad(a, b, c, d, this.c[i], fold);
      else m.quad(b, c, d, a, this.c[i], fold);
    });
    return m;
  }
}
/** Slope of a face, as long as its area is large. */
const faceOf = (p: readonly Vec3[], f: readonly number[]): Vec3 => {
  const n = v3();
  for (let i = 1; i + 1 < f.length; i += 1) add(n, n, cross(v3(), sub(v3(), p[f[i]], p[f[0]]), sub(v3(), p[f[i + 1]], p[f[0]])));
  return n;
};

interface Edge {
  a: number;
  b: number;
  faces: number[];
  id: number;
}
const edgesOf = (n: Net): Map<string, Edge> => {
  const edges = new Map<string, Edge>();
  n.f.forEach((f, i) =>
    f.forEach((a, k) => {
      const b = f[(k + 1) % f.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const e = edges.get(key);
      if (e) e.faces.push(i);
      else edges.set(key, { a, b, faces: [i], id: edges.size });
    }),
  );
  return edges;
};

/**
 * One round of Catmull and Clark: every face becomes four and the corners melt. The points of the net are first moved
 * out until the rounded surface runs through where they were, so what is written down is what comes out.
 */
export const round = (n: Net, fit = 7): Net => {
  const edges = [...edgesOf(n).values()];
  const rim = n.p.map((): number[] => []);
  const near = n.p.map((): Edge[] => []);
  for (const e of edges) {
    near[e.a].push(e);
    near[e.b].push(e);
    if (e.faces.length === 1) (rim[e.a].push(e.b), rim[e.b].push(e.a));
  }
  const round_ = n.p.map((): number[] => []);
  n.f.forEach((f, i) => f.forEach((v) => round_[v].push(i)));
  const base = n.p.length;
  const melt = (p: readonly Vec3[]): Vec3[] => {
    const faces = n.f.map((f) => scale(v3(), f.reduce((s, i) => add(s, s, p[i]), v3()), 1 / f.length));
    const mids = edges.map((e) => {
      const m = scale(v3(), add(v3(), p[e.a], p[e.b]), 0.5);
      if (e.faces.length !== 2) return m;
      return scale(v3(), add(v3(), m, scale(v3(), add(v3(), faces[e.faces[0]], faces[e.faces[1]]), 0.5)), 0.5);
    });
    const old = p.map((v, i): Vec3 => {
      if (!near[i].length) return [...v];
      if (rim[i].length) {
        if (round_[i].length === 1) return [...v];
        return scale(v3(), mad(v3(), add(v3(), p[rim[i][0]], p[rim[i][1]]), v, 6), 1 / 8);
      }
      const k = round_[i].length;
      const F = scale(v3(), round_[i].reduce((s, f) => add(s, s, faces[f]), v3()), 1 / k);
      const R = scale(v3(), near[i].reduce((s, e) => mad(s, add(s, s, scale(v3(), p[e.a], 0.5)), p[e.b], 0.5), v3()), 1 / k);
      return scale(v3(), mad(v3(), mad(v3(), F, R, 2), v, k - 3), 1 / k);
    });
    return [...old, ...mids, ...faces];
  };
  const cage = n.p.map((p): Vec3 => [...p]);
  for (let r = 0; r < fit; r += 1) {
    const now = melt(cage);
    cage.forEach((p, i) => add(p, p, sub(v3(), n.p[i], now[i])));
  }
  const out = new Net();
  out.p = melt(cage);
  const id = new Map(edges.map((e) => [e.a < e.b ? `${e.a},${e.b}` : `${e.b},${e.a}`, base + e.id]));
  const mid = (a: number, b: number): number => id.get(a < b ? `${a},${b}` : `${b},${a}`)!;
  n.f.forEach((f, i) => {
    const m = base + edges.length + i;
    f.forEach((v, k) => {
      out.face([v, mid(v, f[(k + 1) % f.length]), m, mid(f[(k + f.length - 1) % f.length], v)], n.c[i]);
      out.from.push(i);
    });
  });
  return out;
};

/**
 * Gives an open sheet a second layer on its inside and a rim along its open edges. `deep` is the thickness at a point;
 * `both` leaves faces single that nobody sees the back of.
 */
export const thick = (n: Net, deep: (p: Vec3) => number, inner: Color, { rim = () => inner, both = () => true }: { rim?: (mid: Vec3) => Color; both?: (face: number) => boolean } = {}): Net => {
  const out = n.copy();
  const nor = n.normals();
  const under = new Map<number, number>();
  const low = (i: number): number => {
    let k = under.get(i);
    if (k === undefined) under.set(i, (k = out.point(mad(v3(), n.p[i], nor[i], -deep(n.p[i])))));
    return k;
  };
  const twin = n.f.map((_, i) => both(i));
  n.f.forEach((f, i) => twin[i] && out.face([...f].reverse().map(low), inner));
  for (const e of edgesOf(n).values()) {
    if (e.faces.length !== 1 || !twin[e.faces[0]]) continue;
    const f = n.f[e.faces[0]];
    const [a, b] = f[(f.indexOf(e.a) + 1) % f.length] === e.b ? [e.a, e.b] : [e.b, e.a];
    out.face([b, a, low(a), low(b)], rim(scale(v3(), add(v3(), n.p[a], n.p[b]), 0.5)));
  }
  return out;
};

/* ---------- the line through a limb ---------- */

/** A bent line through the middle of something, measured in metres from its start, with an angle round it. */
export class Axis {
  private readonly run: number[] = [0];
  private readonly u: Vec3[] = [];
  private readonly pts: Vec3[];
  private readonly quarter: V;
  /** Angle 0 lies toward `zero`; 90 degrees is a quarter turn on toward `quarter`. */
  constructor(points: readonly V[], zero: V, quarter: V, melt = 0.045) {
    this.quarter = quarter;
    // the corners are rounded off over `melt`
    const raw = points.map((p): Vec3 => [p[0], p[1], p[2]]);
    this.pts = [];
    raw.forEach((p, i) => {
      if (i === 0 || i === raw.length - 1) return void this.pts.push(p);
      const [a, b] = [norm(v3(), sub(v3(), raw[i - 1], p)), norm(v3(), sub(v3(), raw[i + 1], p))];
      const [from, to] = [mad(v3(), p, a, melt), mad(v3(), p, b, melt)];
      for (let k = 0; k <= 6; k += 1) {
        const t = k / 6;
        this.pts.push([0, 1, 2].map((c) => (1 - t) ** 2 * from[c] + 2 * t * (1 - t) * p[c] + t * t * to[c]) as Vec3);
      }
    });
    for (let i = 1; i < this.pts.length; i += 1) this.run.push(this.run[i - 1] + len(sub(v3(), this.pts[i], this.pts[i - 1])));
    let last = this.way(0);
    let u: Vec3 = [zero[0], zero[1], zero[2]];
    for (let i = 0; i < this.pts.length; i += 1) {
      const d = this.way(i);
      u = rotate(v3(), u, qbetween([0, 0, 0, 1] as Quat, last, d));
      mad(u, u, d, -dot(u, d));
      this.u.push(norm(v3(), u));
      last = d;
    }
  }
  get long(): number {
    return this.run[this.run.length - 1];
  }
  private way(i: number): Vec3 {
    const [a, b] = [this.pts[Math.max(0, i - 1)], this.pts[Math.min(this.pts.length - 1, i + 1)]];
    return norm(v3(), sub(v3(), b, a));
  }
  /** Middle, direction along, and the directions of 0 and 90 degrees. */
  at(t: number): { c: Vec3; d: Vec3; u: Vec3; v: Vec3 } {
    const { run, pts } = this;
    let i = 1;
    while (i < run.length - 1 && run[i] < t) i += 1;
    const k = (t - run[i - 1]) / (run[i] - run[i - 1]);
    const mix = (a: V, b: V): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const kk = clamp(k);
    const soft = (a: V, b: V): Vec3 => norm(v3(), [a[0] + (b[0] - a[0]) * kk, a[1] + (b[1] - a[1]) * kk, a[2] + (b[2] - a[2]) * kk]);
    const d = soft(this.way(i - 1), this.way(i));
    const u = soft(this.u[i - 1], this.u[i]);
    mad(u, u, d, -dot(u, d));
    norm(u, u);
    const v = cross(v3(), d, u);
    if (dot(v, this.quarter) < 0) scale(v, v, -1);
    return { c: mix(pts[i - 1], pts[i]), d, u, v };
  }
  /** The point `r` away from the line at an angle in degrees, or `r` and `s` along the two directions. */
  spot(t: number, deg: number, r: number, s = r): Vec3 {
    const { c, u, v } = this.at(t);
    return mad(v3(), mad(v3(), c, u, Math.cos(deg * DEG) * r), v, Math.sin(deg * DEG) * s);
  }
  /** Where a point is: how far along, at which angle (degrees, 0 to 360) and how far out. */
  find(p: V): { t: number; deg: number; r: number } {
    let best = Infinity;
    let t = 0;
    const { run, pts } = this;
    for (let i = 1; i < pts.length; i += 1) {
      const d = sub(v3(), pts[i], pts[i - 1]);
      const l = dot(d, d);
      const raw = dot(sub(v3(), p, pts[i - 1]), d) / l;
      const k = clamp(raw, i === 1 ? -9 : 0, i === pts.length - 1 ? 9 : 1);
      const far = len(sub(v3(), p, mad(v3(), pts[i - 1], d, k)));
      if (far < best) [best, t] = [far, run[i - 1] + k * (run[i] - run[i - 1])];
    }
    const { c, u, v } = this.at(t);
    const o = sub(v3(), p, c);
    return { t, deg: (Math.atan2(dot(o, v), dot(o, u)) / DEG + 360) % 360, r: best };
  }
}
/** Degrees from `a` to `b` the short way. */
const apart = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;
/** 1 at `mid`, falling to 0 at `wide` to either side. */
export const hump = (x: number, mid: number, wide: number): number => 1 - smooth(0, wide, Math.abs(x - mid));
/** A smooth line through spots given as [along, angle]. Every angle counts the short way from the last, so 350 to 10 crosses the front. */
const path = (spots: readonly Pair[], steps: number): Pair[] => {
  let last = spots[0][1];
  return curve2(spots.map(([t, deg]): Pair => [t, (last += apart(last, deg))]), steps) as Pair[];
};

/* ---------- folds ---------- */

/** A valley pressed into the cloth along a line, with the cloth heaped up on both sides of it. */
export interface Fold {
  /** Spots the valley runs through: how far along the limb and at which angle round it. */
  at: readonly Pair[];
  /** Half its width. */
  wide?: number;
  deep?: number;
  /** How high the cloth heaps up beside it, as a share of the depth. */
  heap?: number;
  /** Weight of the ink in its deepest part, 0 for none. */
  ink?: number;
}
/** Folds a rounded net. Points close to a valley are drawn into it, so the valley comes out as sharp as the net allows. */
export const folded = (n: Net, axis: Axis, folds: readonly Fold[], { where = () => true, snap = 0.006 }: { where?: (p: Vec3, i: number) => boolean; snap?: number } = {}): Net => {
  const lines = folds.map((f) => path(f.at, 6));
  return n.warp((p, at) => {
    if (!where(p, at)) return p;
    const { t, deg, r } = axis.find(p);
    const c = axis.at(t).c;
    let by = 0;
    let pull: [number, number, number] = [0, 0, 0];
    folds.forEach(({ wide = 0.022, deep = 0.007, heap = 0.5 }, k) => {
      const l = lines[k];
      let [best, s, da, db] = [Infinity, 0, 0, 0];
      for (let i = 1; i < l.length; i += 1) {
        const [ax, ay] = [l[i - 1][0] - t, apart(deg, l[i - 1][1]) * DEG * r];
        const [bx, by2] = [l[i][0] - t, apart(deg, l[i][1]) * DEG * r];
        const [dx, dy] = [bx - ax, by2 - ay];
        const u = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1e-9));
        const [qx, qy] = [ax + dx * u, ay + dy * u];
        const d = Math.hypot(qx, qy);
        if (d < best) [best, s, da, db] = [d, (i - 1 + u) / (l.length - 1), qx, qy];
      }
      const x = best / wide;
      if (x > 2.3) return;
      const end = Math.sqrt(clamp(5 * Math.min(s, 1 - s)));
      by += deep * end * (heap * hump(x, 1.15, 1.1) - (x < 1 ? (1 - x) ** 1.5 : 0));
      const k2 = end * (1 - smooth(snap * 0.6, snap, best));
      if (k2 > pull[2]) pull = [da, db, k2];
    });
    if (!by && !pull[2]) return p;
    const q = pull[2] ? axis.spot(t + pull[0] * pull[2], deg + (pull[1] * pull[2]) / r / DEG, r) : p;
    const m = pull[2] ? axis.at(t + pull[0] * pull[2]).c : c;
    return mad(v3(), q, norm(v3(), sub(v3(), q, m)), by);
  });
};
/** The ink that goes with the folds, drawn on the finished surface. */
export const creased = (to: Mesh, on: Skin, folds: readonly Fold[]): Mesh => {
  for (const f of folds) if (f.ink) on.line(to, f.at, { w: f.ink });
  return to;
};

/** Faces of a closed net turned so that they look outward. */
export const outward = (n: Net): Net => {
  let v = 0;
  for (const f of n.f) for (let i = 1; i + 1 < f.length; i += 1) v += dot(n.p[f[0]], cross(v3(), n.p[f[i]], n.p[f[i + 1]]));
  if (v < 0) for (const f of n.f) f.reverse();
  return n;
};

/* ---------- drawing on it ---------- */

/** A finished surface that lines and bands can be laid on, told by a line through it and angles round that. */
export class Skin {
  private readonly tree: Bvh;
  private readonly axis: Axis;
  private readonly far: number;
  /** `far` is how far from the line it starts to look for the surface. */
  constructor(m: Mesh, axis: Axis, far = 0.13) {
    this.tree = new Bvh(m);
    this.axis = axis;
    this.far = far;
  }
  /** The surface at `t` along and `deg` round, seen from outside, or from the middle with `inside`. */
  on(t: number, deg: number, inside = false): { p: Vec3; n: Vec3 } {
    const { c } = this.axis.at(t);
    const o = this.axis.spot(t, deg, this.far);
    const n = norm(v3(), sub(v3(), o, c));
    const [from, way]: [Vec3, Vec3] = inside ? [c, n] : [o, scale(v3(), n, -1)];
    const hit = this.tree.ray(from, way, this.far * 1.2);
    return { p: hit < 0 ? this.axis.spot(t, deg, 0.02) : mad(v3(), from, way, hit), n: inside ? scale(v3(), n, -1) : n };
  }
  /** A line through spots given as [along, angle], thinning out toward its ends. */
  line(to: Mesh, spots: readonly Pair[], { w = 0.6, taper = 0.35, steps = 3, inside = false } = {}): void {
    // a hair above the cloth, or the straight pieces would dip under where it curves
    const above = ([t, deg]: Pair): Vec3 => {
      const { p, n } = this.on(t, deg, inside);
      return mad(p, p, n, 0.0015);
    };
    to.line(path(spots, steps).map(above), { w, taper });
  }
  /** A flat painted band along the same kind of line; `ends` is its width at the ends as a share of that in the middle. */
  band(spots: readonly Pair[], wide: number, color: Color, { lift = 0.0014, ends = 1, steps = 3, inside = false } = {}): Mesh {
    const m = new Mesh();
    const at = path(spots, steps).map(([t, deg]) => this.on(t, deg, inside));
    const last = at.length - 1;
    const rows = at.map(({ p, n }, i) => {
      const d = norm(v3(), sub(v3(), at[Math.min(last, i + 1)].p, at[Math.max(0, i - 1)].p));
      const side = norm(v3(), cross(v3(), n, d));
      const k = i / last;
      const half = (wide / 2) * (ends + (1 - ends) * Math.min(1, 4 * k * (1 - k) * 1.3));
      const q = mad(v3(), p, n, lift);
      return [m.vertex(...mad(v3(), q, side, -half)), m.vertex(...mad(v3(), q, side, half))];
    });
    for (let i = 1; i < rows.length; i += 1) m.quad(rows[i - 1][0], rows[i][0], rows[i][1], rows[i - 1][1], color, 40);
    return m.outline(0);
  }
}

/** A flat strip of cloth sewn on along a line: `wide` across and `high` proud, its sides going into what it lies on. */
export const strap = (on: Skin, spots: readonly Pair[], wide: number, high: number, color: Color, { steps = 2, inside = false } = {}): Mesh => {
  const m = new Mesh();
  const at = path(spots, steps).map(([t, deg]) => on.on(t, deg, inside));
  const last = at.length - 1;
  const rows = at.map(({ p, n }, i) => {
    const d = norm(v3(), sub(v3(), at[Math.min(last, i + 1)].p, at[Math.max(0, i - 1)].p));
    const side = norm(v3(), cross(v3(), n, d));
    const spot = (x: number, y: number): number => m.vertex(...mad(v3(), mad(v3(), p, side, x * wide * 0.5), n, y));
    return [spot(-1, -0.004), spot(-1, high * 0.7), spot(-0.75, high), spot(0.75, high), spot(1, high * 0.7), spot(1, -0.004)];
  });
  for (let i = 1; i <= last; i += 1) for (let k = 0; k < 5; k += 1) m.quad(rows[i - 1][k], rows[i][k], rows[i][k + 1], rows[i - 1][k + 1], color, 50);
  for (const [r, back] of [[rows[0], false], [rows[last], true]] as const) {
    const f = back ? [...r].reverse() : r;
    m.quad(f[0], f[1], f[4], f[5], color, 50).quad(f[1], f[2], f[3], f[4], color, 50);
  }
  return m;
};

/** A pocket or flap lying on the cloth: a grid of [along, angle, height] whose edge goes down to `sunk`. */
export const patch = (on: Skin, grid: readonly (readonly [number, number, number])[][], color: Color, sunk = -0.005): Net => {
  const net = new Net();
  const spot = ([t, deg, h]: readonly [number, number, number], up = h): number => {
    const { p, n } = on.on(t, deg);
    return net.point(mad(v3(), p, n, up));
  };
  const top = grid.map((r) => r.map((g) => spot(g)));
  const [rows, cols] = [grid.length, grid[0].length];
  const edge: Pair[] = [
    ...Array.from({ length: cols }, (_, i): Pair => [0, i]),
    ...Array.from({ length: rows - 1 }, (_, i): Pair => [i + 1, cols - 1]),
    ...Array.from({ length: cols - 1 }, (_, i): Pair => [rows - 1, cols - 2 - i]),
    ...Array.from({ length: rows - 2 }, (_, i): Pair => [rows - 2 - i, 0]),
  ];
  net.weave(top, color, { flip: true });
  net.weave([edge.map(([r, c]) => top[r][c]), edge.map(([r, c]) => spot(grid[r][c], sunk))], color, { loop: true });
  return net;
};

/** Marks of wool: small open curls in loose groups with calm places between them, on the faces `where` allows. */
export const curls = (to: Mesh, on: Mesh, where: (p: Vec3, n: Vec3, color: Color) => boolean, { gap = 0.04, seed = 7, w = 0.5 } = {}): void => {
  let k = seed;
  const next = (): number => ((k = (k * 16807) % 2147483647) % 9973) / 9973;
  const faces = Array.from({ length: on.triangles }, (_, f) => ({ f, at: next() })).sort((a, b) => a.at - b.at);
  const taken: Vec3[] = [];
  for (const { f } of faces) {
    const [c, n] = [on.center(f), on.faceNormal(f)];
    if (!where(c, n, on.c[f * 3])) continue;
    const near = Math.min(9, ...taken.map((q) => len(sub(v3(), q, c))));
    // two or three stand together, the next lot is `gap` away
    if (near < 0.0125 || (near > 0.02 && near < gap)) continue;
    taken.push(c);
    const a = norm(v3(), sub(v3(), on.at(on.t[f * 3]), c));
    const b = cross(v3(), n, a);
    const [r, from] = [0.0046 + next() * 0.0024, next() * 6.3];
    // half a turn that tightens toward its end
    to.line([0, 1, 2, 3].map((i): Vec3 => {
      const [turn, far] = [from + i * (0.75 + 0.2 * i), r * (1 - 0.14 * i)];
      return mad(v3(), mad(v3(), mad(v3(), c, n, 0.0008), a, Math.cos(turn) * far), b, Math.sin(turn) * far);
    }), { w, taper: 0.45 });
  }
};

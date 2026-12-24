// Mesh being modelled: shared vertices, a colour per triangle corner, and the ink strokes drawn on it.
// Every method changes the mesh in place and returns it, so parts are built as chains.
import { type Quat, type V, type Vec3, cross, dot, len, norm, qaxis, rotate, sub, DEG } from '../../src/math.ts';
import { type ChainOptions, type Segment, type Stroke, pointKey, strokes } from './ink.ts';

/** 0xrrggbb */
export type Color = number;
export type { Stroke };
export interface InkOptions extends ChainOptions {
  /** Edges folding by more than this many degrees get a line. With `min` set, fainter folds are drawn too where they carry on a clear one. */
  angle?: number;
  /** Open edges get a line. */
  borders?: boolean;
  /** Edges between two colours get a line. */
  colors?: boolean;
  /** Only folds that stick out (a crest), or only those that go in (a corner). */
  only?: 'out' | 'in';
  /** Leaves out edges this returns false for (gets the middle of the edge). */
  where?: (p: Vec3) => boolean;
}

export class Mesh {
  /** xyz per vertex */
  p: number[] = [];
  /** three vertex indices per triangle, counter-clockwise seen from outside */
  t: number[] = [];
  /** colour per triangle corner */
  c: Color[] = [];
  /** per triangle: folds below this angle (degrees) are shaded smooth */
  k: number[] = [];
  /** per triangle: 0..1 glow, unaffected by light */
  g: number[] = [];
  /** per triangle: weight of the outline drawn round the shape, 1 = normal, 0 = none */
  o: number[] = [];
  /** ink strokes */
  s: Stroke[] = [];
  /** for a figure that moves: what each vertex follows, from `skin` in src/bones.ts; empty for everything else */
  b: number[] = [];

  get triangles(): number {
    return this.t.length / 3;
  }

  vertex(x: number, y: number, z: number): number {
    this.p.push(x, y, z);
    return this.p.length / 3 - 1;
  }

  tri(a: number, b: number, c: number, color: Color = 0xffffff, smooth = 40): this {
    this.t.push(a, b, c);
    this.c.push(color, color, color);
    this.k.push(smooth);
    this.g.push(0);
    this.o.push(1);
    return this;
  }

  quad(a: number, b: number, c: number, d: number, color: Color = 0xffffff, smooth = 40): this {
    return this.tri(a, b, c, color, smooth).tri(a, c, d, color, smooth);
  }

  at(i: number): Vec3 {
    return [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]];
  }

  clone(): Mesh {
    const m = new Mesh();
    m.p = this.p.slice();
    m.t = this.t.slice();
    m.c = this.c.slice();
    m.k = this.k.slice();
    m.g = this.g.slice();
    m.o = this.o.slice();
    m.s = this.s.map((s) => ({ ...s, a: [...s.a], b: [...s.b] }));
    m.b = this.b.slice();
    return m;
  }

  add(...others: (Mesh | readonly Mesh[])[]): this {
    for (const o of others.flat() as Mesh[]) {
      const base = this.p.length / 3;
      if (o.b.length) for (let i = this.b.length; i < base; i += 1) this.b.push(0);
      for (const id of o.b) this.b.push(id);
      for (const v of o.p) this.p.push(v);
      for (const i of o.t) this.t.push(i + base);
      for (const c of o.c) this.c.push(c);
      for (const k of o.k) this.k.push(k);
      for (const g of o.g) this.g.push(g);
      for (const w of o.o) this.o.push(w);
      for (const s of o.s) this.s.push(s);
    }
    return this;
  }

  /** The mesh cut in two: triangles `fn` returns true for, and the rest. Strokes go with the side their middle is on. */
  split(fn: (p: Vec3) => boolean): [Mesh, Mesh] {
    const half = (yes: boolean): Mesh => {
      const m = this.clone().keep((p) => fn(p) === yes);
      m.s = m.s.filter((s) => fn([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2]) === yes);
      return m;
    };
    return [half(true), half(false)];
  }

  /* ---------- moving and bending ---------- */

  /** Moves every point through `fn`. Strokes follow. */
  warp(fn: (p: Vec3) => Vec3): this {
    for (let i = 0; i < this.p.length; i += 3) {
      const q = fn([this.p[i], this.p[i + 1], this.p[i + 2]]);
      this.p[i] = q[0];
      this.p[i + 1] = q[1];
      this.p[i + 2] = q[2];
    }
    for (const s of this.s) {
      s.a = fn(s.a);
      s.b = fn(s.b);
    }
    return this;
  }
  move(x: number, y = 0, z = 0): this {
    return this.warp((p) => [p[0] + x, p[1] + y, p[2] + z]);
  }
  /** Uniform or per axis. A negative factor mirrors, and the winding is put right. */
  scale(x: number, y = x, z = x): this {
    this.warp((p) => [p[0] * x, p[1] * y, p[2] * z]);
    return x * y * z < 0 ? this.flip() : this;
  }
  spin(q: V): this {
    return this.warp((p) => rotate([0, 0, 0] as Vec3, p, q));
  }
  /** Degrees about an axis. */
  turn(axis: Vec3, deg: number): this {
    return this.spin(qaxis([0, 0, 0, 1] as Quat, norm([0, 0, 0] as Vec3, axis), deg * DEG));
  }
  turnX(deg: number): this {
    return this.turn([1, 0, 0], deg);
  }
  turnY(deg: number): this {
    return this.turn([0, 1, 0], deg);
  }
  turnZ(deg: number): this {
    return this.turn([0, 0, 1], deg);
  }
  flip(): this {
    for (let i = 0; i < this.t.length; i += 3) {
      [this.t[i + 1], this.t[i + 2]] = [this.t[i + 2], this.t[i + 1]];
      [this.c[i + 1], this.c[i + 2]] = [this.c[i + 2], this.c[i + 1]];
    }
    return this;
  }
  /** Copies turned about Y, evenly spaced, this one included. */
  ring(n: number, from = 0): Mesh {
    const out = new Mesh();
    for (let i = 0; i < n; i += 1) out.add(this.clone().turnY(from + (360 * i) / n));
    return out;
  }
  /** Copies placed at each point. */
  each(points: readonly Vec3[]): Mesh {
    const out = new Mesh();
    for (const q of points) out.add(this.clone().move(...q));
    return out;
  }
  mirrored(axis: 'x' | 'y' | 'z'): Mesh {
    return this.clone().scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, axis === 'z' ? -1 : 1);
  }

  /** Ties every point and stroke to the bones of src/bones.ts. Comes last: points made afterwards would follow nothing. */
  bind(fn: (p: Vec3) => number): this {
    this.b = Array.from({ length: this.p.length / 3 }, (_, i) => fn(this.at(i)));
    for (const s of this.s) [s.ba, s.bb] = [fn(s.a), fn(s.b)];
    return this;
  }

  /* ---------- colour ---------- */

  /** One colour, or one per point (and face normal) for a sprayed gradient. */
  paint(color: Color | ((p: Vec3, n: Vec3) => Color), where?: (p: Vec3, n: Vec3) => boolean): this {
    for (let f = 0; f < this.t.length; f += 3) {
      const n = this.faceNormal(f / 3);
      if (where && !where(this.center(f / 3), n)) continue;
      for (let i = 0; i < 3; i += 1) this.c[f + i] = typeof color === 'number' ? color : color(this.at(this.t[f + i]), n);
    }
    return this;
  }
  glow(amount = 1, where?: (p: Vec3) => boolean): this {
    for (let f = 0; f < this.g.length; f += 1) if (!where || where(this.center(f))) this.g[f] = amount;
    return this;
  }
  /** Degrees: folds sharper than this shade as hard edges. */
  smooth(deg: number): this {
    this.k.fill(deg);
    return this;
  }
  /** Weight of the outline round the shape: 0 for small litter and flat inlays, up to 1.5 for a hero shape. */
  outline(w: number): this {
    this.o.fill(w);
    return this;
  }

  /* ---------- queries ---------- */

  center(f: number): Vec3 {
    const [a, b, c] = [this.at(this.t[f * 3]), this.at(this.t[f * 3 + 1]), this.at(this.t[f * 3 + 2])];
    return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  }
  faceNormal(f: number): Vec3 {
    const a = this.at(this.t[f * 3]);
    const u = sub([0, 0, 0] as Vec3, this.at(this.t[f * 3 + 1]), a);
    const v = sub([0, 0, 0] as Vec3, this.at(this.t[f * 3 + 2]), a);
    return norm(u, cross(u, u, v));
  }
  bounds(): { min: Vec3; max: Vec3 } {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    const grow = (x: number, i: number) => {
      if (x < min[i]) min[i] = x;
      if (x > max[i]) max[i] = x;
    };
    this.p.forEach((x, i) => grow(x, i % 3));
    for (const s of this.s) for (let i = 0; i < 3; i += 1) (grow(s.a[i], i), grow(s.b[i], i));
    return { min, max };
  }

  /* ---------- editing ---------- */

  /** Rebuilds the triangle list: `fn` gets each triangle and emits what takes its place. */
  private remake(fn: (v: number[], c: Color[], emit: (v: number[], c: Color[]) => void) => void): this {
    const [t, c, k, g, o] = [this.t, this.c, this.k, this.g, this.o];
    [this.t, this.c, this.k, this.g, this.o] = [[], [], [], [], []];
    for (let f = 0; f < k.length; f += 1)
      fn(t.slice(f * 3, f * 3 + 3), c.slice(f * 3, f * 3 + 3), (v, col) => {
        this.t.push(...v);
        this.c.push(...col);
        this.k.push(k[f]);
        this.g.push(g[f]);
        this.o.push(o[f]);
      });
    return this;
  }

  /** Drops triangles `fn` returns false for (gets the middle of the triangle). */
  keep(fn: (p: Vec3) => boolean): this {
    return this.remake((v, c, emit) => {
      const [a, b, d] = [this.at(v[0]), this.at(v[1]), this.at(v[2])];
      if (fn([(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3])) emit(v, c);
    });
  }

  /** Splits every triangle into four, `n` times, so a warp has something to bend. */
  divide(n = 1): this {
    for (let r = 0; r < n; r += 1) {
      const mid = new Map<string, number>();
      const half = (a: number, b: number): number => {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        let i = mid.get(key);
        if (i === undefined) {
          const [p, q] = [this.at(a), this.at(b)];
          mid.set(key, (i = this.vertex((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)));
        }
        return i;
      };
      this.remake(([a, b, d], [ca, cb, cd], emit) => {
        const [ab, bd, da] = [half(a, b), half(b, d), half(d, a)];
        const [cab, cbd, cda] = [blend(ca, cb, 0.5), blend(cb, cd, 0.5), blend(cd, ca, 0.5)];
        emit([a, ab, da], [ca, cab, cda]);
        emit([ab, b, bd], [cab, cb, cbd]);
        emit([da, bd, d], [cda, cbd, cd]);
        emit([ab, bd, da], [cab, cbd, cda]);
      });
    }
    return this;
  }

  /**
   * Splits only the edges `mark` asks for, again and again until it asks for none, so detail goes where it is needed
   * and nothing cracks. `place` puts each new point (the middle of its edge) where it belongs.
   */
  refine(mark: (a: Vec3, b: Vec3) => boolean, place: (p: Vec3) => Vec3 = (p) => p, rounds = 12): this {
    const known = new Map<string, boolean>();
    for (let r = 0; r < rounds; r += 1) {
      const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
      const cut = new Map<string, number>();
      const length = (a: number, b: number) => (this.p[a * 3] - this.p[b * 3]) ** 2 + (this.p[a * 3 + 1] - this.p[b * 3 + 1]) ** 2 + (this.p[a * 3 + 2] - this.p[b * 3 + 2]) ** 2;
      const edges = (f: number): [number, number][] => [0, 1, 2].map((i) => [this.t[f * 3 + i], this.t[f * 3 + ((i + 1) % 3)]]);
      for (let f = 0; f < this.k.length; f += 1)
        for (const [a, b] of edges(f)) {
          const k = key(a, b);
          let yes = known.get(k);
          if (yes === undefined) known.set(k, (yes = mark(this.at(a), this.at(b))));
          if (yes) cut.set(k, -1);
        }
      if (!cut.size) break;
      // a triangle that is split at all is split on its longest side too, which keeps the pieces well shaped
      for (let more = true; more; ) {
        more = false;
        for (let f = 0; f < this.k.length; f += 1) {
          const e = edges(f);
          const l = e.map(([a, b]) => length(a, b));
          const long = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2;
          if (!cut.has(key(...e[long])) && e.some(([a, b]) => cut.has(key(a, b)))) {
            cut.set(key(...e[long]), -1);
            more = true;
          }
        }
      }
      const mid = (a: number, b: number): number => {
        const k = key(a, b);
        let i = cut.get(k);
        if (i === undefined) return -1;
        if (i < 0) {
          const [p, q] = [this.at(a), this.at(b)];
          cut.set(k, (i = this.vertex(...place([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]))));
        }
        return i;
      };
      this.remake((v, c, emit) => {
        const m = [0, 1, 2].map((i) => mid(v[i], v[(i + 1) % 3]));
        const cm = [0, 1, 2].map((i) => blend(c[i], c[(i + 1) % 3], 0.5));
        const n = m.filter((i) => i >= 0).length;
        if (n === 0) return emit(v, c);
        if (n === 3) {
          emit([v[0], m[0], m[2]], [c[0], cm[0], cm[2]]);
          emit([m[0], v[1], m[1]], [cm[0], c[1], cm[1]]);
          emit([m[2], m[1], v[2]], [cm[2], cm[1], c[2]]);
          return emit(m, cm);
        }
        if (n === 1) {
          const i = m.findIndex((x) => x >= 0);
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          emit([v[i], m[i], v[k]], [c[i], cm[i], c[k]]);
          return emit([m[i], v[j], v[k]], [cm[i], c[j], c[k]]);
        }
        // two sides split: the corner between them comes off, the rest is a four-sided piece
        const o = m.findIndex((x) => x < 0);
        const [i, j, k] = [(o + 2) % 3, o, (o + 1) % 3]; // corner i sits between the split sides (k-i) and (i-j)
        const [mi, mk] = [m[i], m[k]];
        emit([v[i], mi, mk], [c[i], cm[i], cm[k]]);
        if (length(mi, v[k]) < length(mk, v[j])) {
          emit([mi, v[j], v[k]], [cm[i], c[j], c[k]]);
          emit([mi, v[k], mk], [cm[i], c[k], cm[k]]);
        } else {
          emit([mi, v[j], mk], [cm[i], c[j], cm[k]]);
          emit([v[j], v[k], mk], [c[j], c[k], cm[k]]);
        }
      });
    }
    return this;
  }

  /**
   * Cuts the surface along the line where `field` is zero, so colour regions get a clean drawn border whatever the
   * triangles underneath look like. Optionally inks the cut (`w`) and paints both sides (`inside` is where the field
   * is negative). `where` limits it to part of the mesh. `thin` also finds bands so narrow that both ends of an edge
   * lie outside them (a painted ring on a long pipe).
   */
  cut(field: (p: Vec3) => number, { w = 0, inside, outside, where, thin = false }: { w?: number; inside?: Color; outside?: Color; where?: (p: Vec3) => boolean; thin?: boolean } = {}): this {
    if (thin) {
      const split = new Map<string, Vec3>();
      const near = (a: Vec3, b: Vec3): Vec3 | undefined => {
        const s = field(a) < 0;
        if (field(b) < 0 !== s) return undefined;
        for (let i = 1; i < 32; i += 1) {
          const q: Vec3 = [a[0] + ((b[0] - a[0]) * i) / 32, a[1] + ((b[1] - a[1]) * i) / 32, a[2] + ((b[2] - a[2]) * i) / 32];
          if (field(q) < 0 !== s) return q;
        }
        return undefined;
      };
      const name = (p: Vec3) => p.map((x) => x.toFixed(5)).join();
      this.refine(
        (a, b) => {
          const q = near(a, b);
          if (q) split.set(name([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]), q);
          return !!q;
        },
        (p) => split.get(name(p)) ?? p,
        3,
      );
    }
    const val = new Map<number, number>();
    const at = (i: number): number => {
      let v = val.get(i);
      if (v === undefined) val.set(i, (v = field(this.at(i)) || 1e-9));
      return v;
    };
    const cuts = new Map<string, number>();
    const crossing = (a: number, b: number): number => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let i = cuts.get(key);
      if (i !== undefined) return i;
      const [p, q] = [this.at(a), this.at(b)];
      const on = (m: number): Vec3 => [p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m, p[2] + (q[2] - p[2]) * m];
      const neg = at(a) < 0;
      let [lo, hi] = [0, 1];
      for (let n = 0; n < 24; n += 1) {
        const m = (lo + hi) / 2;
        if (field(on(m)) < 0 === neg) lo = m;
        else hi = m;
      }
      // stay off the corners, so no sliver is born
      i = this.vertex(...on(Math.min(0.98, Math.max(0.02, (lo + hi) / 2))));
      cuts.set(key, i);
      return i;
    };
    const side = (c: Color[], neg: boolean): Color[] => {
      const over = neg ? inside : outside;
      return over === undefined ? c : [over, over, over];
    };
    return this.remake((v, c, emit) => {
      const [a, b, d] = [this.at(v[0]), this.at(v[1]), this.at(v[2])];
      if (where && !where([(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3])) return emit(v, c);
      const neg = v.map((i) => at(i) < 0);
      const count = Number(neg[0]) + Number(neg[1]) + Number(neg[2]);
      if (count === 0 || count === 3) return emit(v, side(c, count === 3));
      // turn the triangle so the corner alone on its side comes first
      const lone = neg.findIndex((x) => x === (count === 1));
      const [i, j, k] = [lone, (lone + 1) % 3, (lone + 2) % 3];
      const [e1, e2] = [crossing(v[i], v[j]), crossing(v[i], v[k])];
      const [m1, m2] = [blend(c[i], c[j], 0.5), blend(c[i], c[k], 0.5)];
      emit([v[i], e1, e2], side([c[i], m1, m2], neg[i]));
      emit([e1, v[j], v[k]], side([m1, c[j], c[k]], !neg[i]));
      emit([e1, v[k], e2], side([m1, c[k], m2], !neg[i]));
      if (w) this.s.push({ a: this.at(e1), b: this.at(e2), wa: w, wb: w });
    });
  }

  /* ---------- ink ---------- */

  /**
   * Draws lines along folds, open edges and colour borders. Call it on a finished part. For rock and other rough shapes
   * give `min` (drops stray bits shorter than that), `taper` and `round`: `ink({ angle: 45, min: 1.5, taper: 0.8, round: 2 })`.
   */
  ink({ angle = 32, borders = true, colors = false, only, where, ...chain }: InkOptions = {}): this {
    const ids = new Map<string, number>();
    const id = (i: number): number => {
      const key = pointKey(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
      let n = ids.get(key);
      if (n === undefined) ids.set(key, (n = ids.size));
      return n;
    };
    interface Edge {
      a: number;
      b: number;
      faces: number[];
    }
    const edges = new Map<string, Edge>();
    for (let f = 0; f < this.k.length; f += 1)
      for (let i = 0; i < 3; i += 1) {
        const [a, b] = [this.t[f * 3 + i], this.t[f * 3 + ((i + 1) % 3)]];
        const [ia, ib] = [id(a), id(b)];
        if (ia === ib) continue;
        const key = ia < ib ? `${ia},${ib}` : `${ib},${ia}`;
        const e = edges.get(key);
        if (e) e.faces.push(f);
        else edges.set(key, { a, b, faces: [f] });
      }
    const limit = Math.cos(angle * DEG);
    const faint = chain.min ? Math.cos(angle * 0.55 * DEG) : limit;
    const found: Segment[] = [];
    for (const e of edges.values()) {
      let fold = 1;
      let draw = false;
      if (e.faces.length === 1) draw = borders;
      else {
        const n0 = this.faceNormal(e.faces[0]);
        for (const f of e.faces.slice(1)) fold = Math.min(fold, dot(n0, this.faceNormal(f)));
        draw = fold < limit || (colors && e.faces.some((f) => this.c[f * 3] !== this.c[e.faces[0] * 3]));
      }
      if (!draw && fold >= faint) continue;
      if (only && e.faces.length === 2 && fold < faint) {
        const [f, g] = e.faces;
        const c = sub([0, 0, 0] as Vec3, this.center(g), this.center(f));
        if (dot(c, this.faceNormal(f)) < 0 !== (only === 'out')) continue;
      }
      const [a, b] = [this.at(e.a), this.at(e.b)];
      if (where && !where([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])) continue;
      found.push({ a, b, strong: draw });
    }
    for (const s of strokes(found, chain)) this.s.push(s);
    return this;
  }

  /** A hand-drawn line through points already on (or just above) the surface, thinning toward its ends. */
  line(points: readonly Vec3[], { w = 1, taper = 0.35, closed = false }: { w?: number; taper?: number; closed?: boolean } = {}): this {
    const pts = closed ? [...points, points[0]] : points;
    let total = 0;
    const run = [0];
    for (let i = 1; i < pts.length; i += 1) run.push((total += len(sub([0, 0, 0] as Vec3, pts[i], pts[i - 1]))));
    const width = (d: number): number => {
      if (closed || taper <= 0) return w;
      const edge = Math.min(d, total - d) / (total * taper);
      return w * Math.min(1, 0.15 + edge);
    };
    for (let i = 1; i < pts.length; i += 1) this.s.push({ a: [...pts[i - 1]] as Vec3, b: [...pts[i]] as Vec3, wa: width(run[i - 1]), wb: width(run[i]) });
    return this;
  }

  /** Scales every stroke width drawn so far. */
  weight(k: number): this {
    for (const s of this.s) {
      s.wa *= k;
      s.wb *= k;
    }
    return this;
  }
}

/** Mixes two packed colours. */
export const blend = (a: Color, b: Color, t: number): Color => {
  if (a === b) return a;
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * Math.min(1, Math.max(0, t)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

// A lump of ice cut out by planes: flat faces whose borders are worn back unevenly, and craters set into the faces.
import earcut from 'earcut';
import { type Quat, type Vec3, cross, dot, norm, qbetween, rotate } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { noise } from '../../noise.ts';
import type { Vec2 } from '../../shapes.ts';

/** Everything on the side `n` points away from, `d` from the origin. */
export interface Plane {
  n: Vec3;
  d: number;
  color: Color;
}
/** Seen from the middle of the lump in direction `dir`; `r` is the radius of its rim. It gives way to the edges of its face. */
export interface Crater {
  dir: Vec3;
  r: number;
}
export interface Look {
  /** the worn edges between the faces */
  edge: Color;
  /** outer slope of a crater, its inner wall, its floor */
  crater: readonly [Color, Color, Color];
  /** widest wear, to each side of an edge */
  wear: number;
  middle?: Vec3;
}

const EPS = 1e-7;
/** The outline of every face, in the order of the planes. */
const cutFaces = (planes: readonly Plane[]): Vec3[][] =>
  planes.map(({ n, d }, i) => {
    const u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
    const v = cross([0, 0, 0] as Vec3, n, u);
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [0, 1, 2].map((k) => n[k] * d + (u[k] * a + v[k] * b) * 100) as Vec3);
    planes.forEach((q, j) => {
      if (j === i) return;
      const next: Vec3[] = [];
      poly.forEach((a, k) => {
        const b = poly[(k + 1) % poly.length];
        const [da, db] = [dot(a, q.n) - q.d, dot(b, q.n) - q.d];
        if (da <= EPS) next.push(a);
        if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
          const t = da / (da - db);
          next.push([0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * t) as Vec3);
        }
      });
      poly = next;
    });
    return poly;
  });

/** Ring wall and bowl of a crater with rim radius 1: [radius, height]. */
const WALL: readonly Vec2[] = [[1.28, 0], [1, 0.17], [0.89, 0.07], [0.72, -0.15], [0.42, -0.28], [0, -0.33]];

/** Moves a crater away from the edges of its face, and shrinks it if there is no room. `outline` is convex. */
const fit = (outline: readonly Vec2[], dirs: readonly Vec2[], at: Vec2, r: number, margin: number): [Vec2, number] => {
  const need = r * 1.4 + margin;
  let c = at;
  let best = { c, room: -Infinity };
  for (let i = 0; i < 400; i += 1) {
    let [room, side] = [Infinity, 0];
    outline.forEach((p, k) => {
      const d = (c[1] - p[1]) * dirs[k][0] - (c[0] - p[0]) * dirs[k][1];
      if (d < room) [room, side] = [d, k];
    });
    if (room > best.room) best = { c, room };
    if (room >= need) break;
    const step = 0.2 / (1 + i * 0.05);
    c = [c[0] - dirs[side][1] * step, c[1] + dirs[side][0] * step];
  }
  return [best.c, Math.min(r, (best.room - margin) / 1.4)];
};

export const faceted = (planes: readonly Plane[], craters: readonly Crater[], { edge, crater, wear, middle = [0, 0, 0] }: Look): Mesh => {
  const m = new Mesh();
  const outlines = cutFaces(planes);
  const key = (p: Vec3): string => p.map((x) => Math.round(x * 1e4)).join();
  const pits = craters.map((c) => {
    // the first face a line from the middle runs into
    const far = planes.map(({ n, d }) => { const k = dot(n, c.dir); return k > 1e-6 ? (d - dot(n, middle)) / k : Infinity; });
    const face = far.indexOf(Math.min(...far));
    return { ...c, face, at: [0, 1, 2].map((k) => middle[k] + c.dir[k] * far[face]) as Vec3 };
  });
  /** corner of the uncut lump -> the corner each face kept there */
  const corners = new Map<string, number[]>();
  /** edge of the uncut lump -> the border a face kept along it */
  const borders = new Map<string, number[]>();
  outlines.forEach((poly, f) => {
    if (poly.length < 3) return;
    const { n, color } = planes[f];
    const mid = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length, s[2] + p[2] / poly.length] as Vec3, [0, 0, 0] as Vec3);
    const quat = qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], n);
    const back: Quat = [-quat[0], -quat[1], -quat[2], quat[3]];
    // the face laid flat; (z, x) turns the same way round as the face seen from outside
    const flat = (p: Vec3): Vec2 => { const q = rotate([0, 0, 0] as Vec3, [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], back); return [q[2], q[0]]; };
    const lift = (a: number, b: number, h = 0): Vec3 => { const q = rotate([0, 0, 0] as Vec3, [b, h, a], quat); return [q[0] + mid[0], q[1] + mid[1], q[2] + mid[2]]; };
    const p2 = poly.map(flat);
    const count = p2.length;
    const dirs = p2.map((a, i): Vec2 => { const b = p2[(i + 1) % count]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    const small = Math.min(...p2.map((a, i) => Math.hypot(p2[(i + 1) % count][0] - a[0], p2[(i + 1) % count][1] - a[1])));
    const base = Math.min(wear * 0.55, small * 0.3);
    const inset = p2.map((c, i): Vec2 => {
      const [e1, e2] = [dirs[(i + count - 1) % count], dirs[i]];
      const s = Math.max(0.3, e1[0] * e2[1] - e1[1] * e2[0]);
      return [c[0] + ((e2[0] - e1[0]) * base) / s, c[1] + ((e2[1] - e1[1]) * base) / s];
    });
    const points: Vec2[] = [];
    const all: number[] = [];
    inset.forEach((a, i) => {
      const b = inset[(i + 1) % count];
      const [pa, pb] = [poly[i], poly[(i + 1) % count]];
      // as many steps as the face on the other side of the edge takes
      const steps = Math.max(1, Math.round(Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) / 2));
      const run: number[] = [];
      for (let k = 0; k < steps; k += 1) {
        const t = k / steps;
        const q: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (k > 0) {
          const w = lift(q[0], q[1]);
          const eat = (noise(w[0] * 0.5, w[1] * 0.5, w[2] * 0.5, f + 3) + 0.2) * wear * 1.25 * Math.min(1, steps / 4);
          q[0] -= dirs[i][1] * Math.max(-base * 0.8, eat);
          q[1] += dirs[i][0] * Math.max(-base * 0.8, eat);
        }
        points.push(q);
        const id = m.vertex(...lift(q[0], q[1]));
        all.push(id);
        run.push(id);
        if (k === 0) corners.set(key(pa), [...(corners.get(key(pa)) ?? []), id]);
      }
      borders.set(`${key(pa)}|${key(pb)}`, run);
    });
    // the last point of every border is the first of the next one
    poly.forEach((p, i) => {
      const [run, next] = [borders.get(`${key(p)}|${key(poly[(i + 1) % count])}`), borders.get(`${key(poly[(i + 1) % count])}|${key(poly[(i + 2) % count])}`)];
      if (run && next) run.push(next[0]);
    });
    const holes: number[] = [];
    pits.forEach((pit, c) => {
      if (pit.face !== f) return;
      const [[cx, cy], r1] = fit(p2, dirs, flat(pit.at), pit.r, wear * 1.3);
      if (r1 < 0.4) return;
      const seg = Math.round(12 + r1 * 2.2);
      // never quite round
      const wobble = (a: number): number => 1 + 0.05 * Math.sin(a * 2 + c * 1.7) + 0.04 * Math.sin(a * 3 + c * 2.9);
      const rings = WALL.map(([r, h]) =>
        r === 0
          ? [m.vertex(...lift(cx, cy, h * r1))]
          : Array.from({ length: seg }, (_, i) => {
              const a = (i / seg) * Math.PI * 2;
              const w = r > 0.6 ? wobble(a) : 1 + (wobble(a) - 1) * 0.5;
              return m.vertex(...lift(cx + Math.cos(a) * r * r1 * w, cy + Math.sin(a) * r * r1 * w, h * r1 * (r > 0.8 ? 1 + 0.3 * Math.sin(a + c * 2) : 1)));
            }),
      );
      for (let j = 1; j < rings.length; j += 1)
        for (let i = 0; i < seg; i += 1) {
          const [a, b] = [rings[j - 1], rings[j]];
          const e = (i + 1) % seg;
          const col = j < 2 ? crater[0] : j < 4 ? crater[1] : crater[2];
          if (b.length === 1) m.tri(a[i], a[e], b[0], col, 35);
          else m.quad(a[i], a[e], b[e], b[i], col, 35);
        }
      holes.push(points.length);
      for (const id of rings[0]) {
        points.push(flat(m.at(id)));
        all.push(id);
      }
      // the crest whole; the floor and the foot of the wall only in part
      m.line(rings[1].map((i) => m.at(i)), { w: 0.75, closed: true });
      const arc = (ring: number[], from: number, part: number, w: number): void => void m.line(Array.from({ length: Math.round(seg * part) }, (_, i) => m.at(ring[(from + i) % seg])), { w, taper: 0.4 });
      arc(rings[3], c * 5, 0.62, 0.5);
      arc(rings[0], c * 3 + 4, 0.4, 0.5);
    });
    const tris = earcut(points.flat(), holes, 2) as number[];
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      const s = (points[b][0] - points[a][0]) * (points[c][1] - points[a][1]) - (points[c][0] - points[a][0]) * (points[b][1] - points[a][1]);
      m.tri(all[a], all[s > 0 ? b : c], all[s > 0 ? c : b], color, 0);
    }
  });
  // worn edges: a strip of changing width between the two borders
  const turned = (a: number, b: number, c: number): void => {
    const [p, q, r] = [m.at(a), m.at(b), m.at(c)];
    const n = cross([0, 0, 0] as Vec3, [q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]);
    if (dot(n, [p[0] - middle[0], p[1] - middle[1], p[2] - middle[2]]) > 0) m.tri(a, b, c, edge, 0);
    else m.tri(a, c, b, edge, 0);
  };
  for (const [name, run] of borders) {
    const [from, to] = name.split('|');
    const other = borders.get(`${to}|${from}`);
    if (from > to || !other) continue;
    const l = run.length - 1;
    for (let i = 0; i < l; i += 1) {
      turned(run[i], run[i + 1], other[l - i - 1]);
      turned(run[i], other[l - i - 1], other[l - i]);
    }
    m.line(run.map((i) => m.at(i)), { w: 0.7, taper: 0.3 });
  }
  for (const list of corners.values()) for (let i = 2; i < list.length; i += 1) turned(list[0], list[i - 1], list[i]);
  return m;
};

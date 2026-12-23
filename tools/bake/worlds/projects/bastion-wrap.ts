// Building on a ball: outlines are directions from its middle, heights are distances from it. Walls come out upright
// and corners sharp wherever they stand.
import earcut from 'earcut';
import { type Quat, type Vec3, DEG, cross, dot, norm, qbasis } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';

const cross3 = (a: Vec3, b: Vec3): Vec3 => cross([0, 0, 0] as Vec3, a, b);
export const unit = (a: Vec3): Vec3 => norm([0, 0, 0] as Vec3, a);
export const out = (d: Vec3, r: number): Vec3 => [d[0] * r, d[1] * r, d[2] * r];

/** Direction `down` degrees from the pole, `turn` degrees round it: 0 is the front, 90 the right. */
export const dir = (down: number, turn: number): Vec3 => [Math.sin(down * DEG) * Math.sin(turn * DEG), Math.cos(down * DEG), Math.sin(down * DEG) * Math.cos(turn * DEG)];

/** Angle between two directions, radians. */
export const apart = (a: Vec3, b: Vec3): number => Math.atan2(Math.hypot(...cross3(a, b)), dot(a, b));

/** Unit step at `a` along the ball toward `b`. */
export const toward = (a: Vec3, b: Vec3): Vec3 => {
  const k = dot(a, b);
  return unit([b[0] - a[0] * k, b[1] - a[1] * k, b[2] - a[2] * k]);
};
/** From `a` along the unit step `t`, by an angle. */
export const go = (a: Vec3, t: Vec3, angle: number): Vec3 => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return unit([a[0] * c + t[0] * s, a[1] * c + t[1] * s, a[2] * c + t[2] * s]);
};
/** Where the lines a-b and c-d (great circles) meet, on the side of `near`. */
export const meet = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, near: Vec3): Vec3 => {
  const x = unit(cross3(cross3(a, b), cross3(c, d)));
  return dot(x, near) < 0 ? [-x[0], -x[1], -x[2]] : x;
};

/** Axes of something standing at `d`: Y away from the middle, +Z downhill from the pole. */
export const stood = (d: Vec3, turn: number): Quat => {
  const x: Vec3 = [Math.cos(turn * DEG), 0, -Math.sin(turn * DEG)];
  return qbasis([0, 0, 0, 1] as Quat, x, d, unit(cross3(x, d)));
};

/** A closed outline, counter-clockwise from above. `edge` marks the corners that get an upright line. */
export interface Ring {
  at: Vec3[];
  edge: boolean[];
}
/** Splits the sides so that no piece is longer than `most` degrees; the new points are no corners. */
export const split = (ring: Ring, most: number): Ring => {
  const o: Ring = { at: [], edge: [] };
  ring.at.forEach((a, i) => {
    const b = ring.at[(i + 1) % ring.at.length];
    const l = apart(a, b);
    const n = Math.max(1, Math.ceil(l / (most * DEG)));
    const t = toward(a, b);
    for (let k = 0; k < n; k += 1) {
      o.at.push(k ? go(a, t, (l * k) / n) : a);
      o.edge.push(k ? false : ring.edge[i]);
    }
  });
  return o;
};

/** Moves an outline outward by `d` units at distance `r`, corners mitred. */
export const push = (at: readonly Vec3[], d: number, r: number): Vec3[] =>
  at.map((c, i) => {
    if (!d) return c;
    const n = at.length;
    let p = i - 1;
    let q = i + 1;
    while (apart(at[(p + n * 2) % n], c) < 1e-5) p -= 1;
    while (apart(at[(q + n * 2) % n], c) < 1e-5) q += 1;
    const u = toward(c, at[(p + n * 2) % n]);
    const v = toward(c, at[(q + n * 2) % n]);
    const n1 = cross3([-u[0], -u[1], -u[2]], c);
    const n2 = cross3(v, c);
    const m = unit([n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]]);
    return go(c, m, d / r / Math.max(0.4, dot(m, n1)));
  });

/** One line of a wall's section: how far outside the outline, how high, the colour of the strip leading up to it. */
export interface Step {
  o: number;
  r: number;
  color?: Color;
  /** ink along it */
  w?: number;
  /** upright lines at the corners of the strip leading up to it */
  up?: number;
  smooth?: number;
}
/** A wall along an outline, built from its foot outside to its last step inside. */
export const wall = (ring: Ring, steps: readonly Step[]): Mesh => {
  const m = new Mesh();
  const n = ring.at.length;
  const rows = steps.map((s) => push(ring.at, s.o, s.r).map((d) => m.vertex(...out(d, s.r))));
  for (let j = 1; j < rows.length; j += 1) {
    const s = steps[j];
    for (let i = 0; i < n; i += 1) {
      const k = (i + 1) % n;
      m.quad(rows[j - 1][i], rows[j - 1][k], rows[j][k], rows[j][i], s.color, s.smooth ?? 0);
      if (s.up && ring.edge[i]) m.line([m.at(rows[j - 1][i]), m.at(rows[j][i])], { w: s.up, taper: 0 });
    }
  }
  steps.forEach((s, j) => {
    if (s.w) m.line(rows[j].map((i) => m.at(i)), { w: s.w, closed: true });
  });
  return m;
};

/** Ground inside an outline, less its holes. Follows the ball: no edge inside it stays longer than `most` units. */
export const floor = (outer: readonly Vec3[], holes: readonly (readonly Vec3[])[], r: number, color: Color, most = 1.6): Mesh => {
  const m = new Mesh();
  const loops = [outer, ...holes];
  // drawn flat for cutting into triangles
  const flat = loops.flat().map((d) => {
    const k = 2 / (1 + d[1]);
    return [d[0] * k, d[2] * k] as const;
  });
  const starts: number[] = [];
  let n = outer.length;
  for (const h of holes) (starts.push(n), (n += h.length));
  for (const d of loops.flat()) m.vertex(...out(d, r));
  const cap = earcut(flat.flat(), starts, 2) as number[];
  for (let i = 0; i < cap.length; i += 3) {
    const [a, b, c] = [cap[i], cap[i + 1], cap[i + 2]];
    const s = (flat[b][0] - flat[a][0]) * (flat[c][1] - flat[a][1]) - (flat[c][0] - flat[a][0]) * (flat[b][1] - flat[a][1]);
    if (s < 0) m.tri(a, b, c, color, 40);
    else m.tri(a, c, b, color, 40);
  }
  // sides are shared with walls, so they stay whole
  const name = (a: Vec3, b: Vec3) => [0, 1, 2].map((i) => Math.round((a[i] + b[i]) * 1e4)).join();
  const sides = new Set<string>();
  for (const l of loops) l.forEach((d, i) => sides.add(name(out(d, r), out(l[(i + 1) % l.length], r))));
  return m.refine(
    (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > most && !sides.has(name(a, b)),
    (p) => out(unit(p), r),
  );
};

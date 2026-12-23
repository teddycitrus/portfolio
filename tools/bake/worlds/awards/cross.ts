// Hack The Valley X: two gold beams crossed over a valley, one foot on each slope, and a star where they open upward.
// Light is painted as coming from the left; mirror the mesh where it comes from the right.
import { type Vec3, TAU } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import type { StopView } from '../../model.ts';
import { Mesh } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, bar, lathe } from '../../shapes.ts';
import { banded, cutGem, outward, side } from './ledge.ts';

const HIGH = 7.5;
/** Where the beams cross, and the star's middle. */
const KNOT: Vec3 = [0, 4.05, 0];
export const STAR: Vec3 = [0, 8.15, 0];

/** A beam with a ridge down its front and back, wider toward the ends, cut level at both. */
const beam = (a: Vec2, b: Vec2, z: number): Mesh => {
  const m = new Mesh();
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const n: Vec2 = [-d[1], d[0]];
  const [edge, ridge, chamfer] = [0.36, 0.72, 0.13];
  const steps = [0, 0.16, 0.34, 0.5, 0.66, 0.84, 1];
  const half = (s: number): number => 0.7 + 0.36 * Math.abs((2 * s) / l - 1) ** 2.4;
  // points round the section: how far across the beam, less the chamfer, and how far to the front
  const section: [number, number, number][] = [[1, 0, -edge], [1, 0, edge], [1, chamfer, edge + chamfer], [0, 0, ridge], [-1, chamfer, edge + chamfer], [-1, 0, edge], [-1, 0, -edge], [-1, chamfer, -edge - chamfer], [0, 0, -ridge], [1, chamfer, -edge - chamfer]];
  const rows = steps.map((t) =>
    section.map(([k, less, y]) => {
      const across = (s: number): number => k * (half(s) - less);
      let s = t * l;
      // the ends are level, so each corner sits where its own edge reaches that height
      if (t === 0 || t === 1) for (let i = 0; i < 12; i += 1) s = ((t ? b[1] : a[1]) - a[1] - n[1] * across(s)) / d[1];
      return m.vertex(a[0] + d[0] * s + n[0] * across(s), a[1] + d[1] * s + n[1] * across(s), y + z);
    }),
  );
  const k = rows[0].length;
  for (let j = 1; j < rows.length; j += 1) for (let i = 0; i < k; i += 1) m.quad(rows[j - 1][i], rows[j - 1][(i + 1) % k], rows[j][(i + 1) % k], rows[j][i], i, 0);
  for (let i = 1; i < k - 1; i += 1) m.tri(rows[0][0], rows[0][i + 1], rows[0][i], C.ochre, 0).tri(rows[6][0], rows[6][i], rows[6][i + 1], C.hot, 0);
  // which side of the ridge the light falls on: the left one
  const left = n[0] < 0;
  const tones = [left ? C.hot : C.ochre, left ? C.hot : C.ochre, left ? C.gold : C.pennant, left ? C.pennant : C.gold, left ? C.ochre : C.hot, left ? C.ochre : C.hot, left ? C.ochre : C.hot, left ? C.pennant : C.gold, left ? C.gold : C.pennant, left ? C.hot : C.ochre];
  for (let i = 0; i < m.c.length; i += 1) if (m.c[i] < k) m.c[i] = tones[m.c[i]];
  return outward(m);
};

/** Eight points, long and short, with a ridge to each. */
export const star = (r = 1.35): Mesh => {
  const m = new Mesh();
  const rim = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * TAU;
    const l = i % 4 === 0 ? r : i % 4 === 2 ? r * 0.62 : r * 0.3;
    return m.vertex(Math.sin(a) * l, Math.cos(a) * l, 0);
  });
  for (const s of [1, -1]) {
    const mid = m.vertex(0, 0, r * 0.32 * s);
    rim.forEach((v, i) => {
      const w = rim[(i + 1) % 16];
      const color = i % 2 ? C.gold : C.hot;
      if (s > 0) m.tri(mid, w, v, color, 0);
      else m.tri(mid, v, w, color, 0);
    });
  }
  return m.ink({ angle: 12, w: 0.45 }).glow(1);
};

/** The river lies this far above the shelf: any more and its edge throws a ragged thread of shadow. */
const LIE = 0.035;
/** Two slopes of banded stone. Between them a river, which leaves the shelf over its front edge and falls `fall`. */
export const FALL = { x: 0.35, z: 4.6 };
export const valley = (fall = 9.5): Mesh => {
  const edge = FALL.z - 0.6;
  const left = cutGem([
    side([0.56, 0.83, 0.05], [-4.0, 2.75, 0]),
    side([-0.28, 0.95, 0.12], [-4.1, 2.75, -0.2]),
    side([0.16, 0.66, 0.74], [-3.6, 1.55, 1.4]),
    side([0.42, 0.3, 0.86], [-2.2, 0.5, 2.3]),
    side([-0.62, 0.5, 0.6], [-4.8, 1.5, 1]),
    side([-0.94, 0.3, -0.12], [-5.4, 1, 0]),
    side([-0.1, 0.62, -0.78], [-3.9, 2, -1.7]),
    side([0.2, 0.1, -0.97], [-3, 0, -3.1]),
    side([0.93, 0.36, -0.14], [-0.95, 0.3, -0.6]),
    side([0, -1, 0], [0, -0.3, 0]),
  ], 20);
  const right = cutGem([
    side([-0.42, 0.9, 0.08], [4.2, 2.15, 0]),
    side([0.34, 0.93, -0.06], [4.4, 2.15, -0.3]),
    side([-0.14, 0.7, 0.7], [3.9, 1.35, 1.2]),
    side([-0.5, 0.26, 0.82], [2.4, 0.4, 2.1]),
    side([0.55, 0.42, 0.72], [4.7, 1, 1.4]),
    side([0.93, 0.36, 0.05], [5.4, 0.8, 0]),
    side([0.12, 0.6, -0.79], [3.8, 1.6, -1.8]),
    side([-0.2, 0.1, -0.97], [3, 0, -3]),
    side([-0.95, 0.3, 0.12], [1.15, 0.3, 0.4]),
    side([0, -1, 0], [0, -0.3, 0]),
  ], 20);
  const m = new Mesh();
  for (const [i, h] of [left, right].entries()) m.add(banded(h, (p) => 1.35 - p[1] + (i ? -0.35 : 0) + 0.1 * p[0]).ink({ angle: 20, w: 0.6 }));
  // the river from the back to the edge and down over it: middle, half width, and how far it has fallen
  const course: [x: number, y: number, z: number, half: number][] = [
    [0.1, LIE, -3.4, 0.45], [0.35, LIE, -2.2, 0.5], [0.15, LIE, -1, 0.62], [-0.3, LIE, 0.2, 0.72], [-0.2, LIE, 1.4, 0.95], [0.25, LIE, 2.6, 1.2], [0.35, LIE, edge - 0.1, 1.1],
    [0.35, -0.14, edge + 0.12, 1.03], [0.35, -0.6, edge + 0.32, 0.94], [0.35, -2, edge + 0.45, 0.82], [0.35, -fall * 0.5, edge + 0.55, 0.7], [0.35, -fall, edge + 0.6, 0.6],
  ];
  const n = course.length;
  const water = new Mesh();
  const rings = course.map(([x, y, z, half], i) => {
    const [p, q] = [course[Math.max(0, i - 1)], course[Math.min(n - 1, i + 1)]];
    // the way it runs, in the plane of its fall, and the way its surface faces
    const l = Math.hypot(q[1] - p[1], q[2] - p[2]);
    const [uy, uz] = [(q[2] - p[2]) / l, -(q[1] - p[1]) / l];
    return [[-1, 0], [-0.34, 0], [0.3, 0], [1, 0], [1, -0.35], [-1, -0.35]].map(([s, d]) => water.vertex(x + s * half, y + uy * d, z + uz * d));
  });
  for (let j = 1; j < n; j += 1)
    for (let i = 0; i < 6; i += 1) {
      const k = (i + 1) % 6;
      water.quad(rings[j - 1][i], rings[j - 1][k], rings[j][k], rings[j][i], C.teal, 0);
    }
  for (const r of [rings[0], rings[n - 1]]) water.quad(r[0], r[1], r[4], r[5], C.teal, 0).quad(r[1], r[2], r[3], r[4], C.teal, 0);
  outward(water);
  // the light on the fall: two long slips, pointed above and below
  const slip = (x: number, half: number, from: number, to: number) => (p: Vec3): number => {
    const t = (p[1] - from) / (to - from);
    return Math.abs(p[0] - x) - (t > 0 && t < 1 ? half * Math.min(1, t * 6, (1 - t) * 2.5) : -1);
  };
  for (const f of [slip(0.12, 0.27, 0, -fall * 0.85), slip(0.78, 0.1, -0.9, -fall * 0.55)]) water.cut(f, { inside: C.tealPale, thin: true, where: (p) => p[2] > edge && p[1] < 0.02 });
  // both banks, and a few lines of the current
  const at = (i: number, k: number, lift = 0.03): Vec3 => {
    const v = water.at(rings[i][k]);
    return [v[0], v[1] + (i < 8 ? lift : 0), v[2] + (i < 8 ? 0 : lift)];
  };
  water.line(course.map((_, i) => at(i, 0)), { w: 0.6, taper: 0.05 }).line(course.map((_, i) => at(i, 3)), { w: 0.6, taper: 0.05 });
  water.line([1, 2, 3].map((i) => at(i, 1)), { w: 0.45, taper: 0.5 }).line([3, 4, 5].map((i) => at(i, 2)), { w: 0.45, taper: 0.5 });
  water.line([6, 7, 8, 9, 10].map((i) => at(i, 1)), { w: 0.5, taper: 0.4 }).line([7, 8, 9].map((i) => at(i, 2)), { w: 0.45, taper: 0.5 });
  return m.add(water);
};

/** The wet ground at x, z where the river lands, `floor` being the height of the rock there: pale round the fall. */
export const pool = (x: number, z: number, floor: (x: number, z: number) => number): Mesh => {
  const m = new Mesh();
  const rand = rng(8);
  const n = 11;
  const ring = (r: number, lift: number): number[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      const k = r * (0.75 + rand() * 0.5);
      const [u, v] = [x + Math.sin(a) * k * 1.35, z + Math.cos(a) * k];
      return m.vertex(u, floor(u, v) + lift, v);
    });
  const [outer, inner] = [ring(2.2, 0.06), ring(1.05, 0.12)];
  const mid = m.vertex(x, floor(x, z) + 0.14, z);
  for (let i = 0; i < n; i += 1) {
    const k = (i + 1) % n;
    m.quad(outer[i], outer[k], inner[k], inner[i], C.teal, 0).tri(inner[i], inner[k], mid, C.tealPale, 0);
  }
  return m.line(outer.map((i) => m.at(i)), { w: 0.6, closed: true });
};

/** Everything that stands still. */
export const cross = (fall?: number): Mesh => {
  const back = beam([3.35, 0.5], [-3.05, HIGH], -0.3).ink({ angle: 24, w: 0.65 });
  const front = beam([-3.35, 0.5], [3.05, HIGH], 0.3).ink({ angle: 24, w: 0.65 });
  contact(back, front, 0.8);
  const ground = valley(fall);
  contact(back, ground, 0.8);
  contact(front, ground, 0.8);
  // a pin holds the star
  const pin = bar([0, KNOT[1] + 0.3, 0], [0, STAR[1] - 0.3, 0], 0.075, 6, C.brass);
  const collar = lathe([[0, -0.16], [0.2, -0.1], [0.24, 0.02], [0.13, 0.14], [0, 0.16]], 8, C.brass, { smooth: 0 }).move(0, KNOT[1] + 1.05, 0);
  return ground.add(back, front, pin, collar);
};

export const parts = (): Part[] => [
  { name: 'awards-cross', mesh: cross() },
  { name: 'awards-star', mesh: star(), pos: STAR, motion: { kind: 'spin', axis: [0, 0, 1], period: 60 } },
];
export const stop: StopView = { pos: [0, 5.2, 15.5], look: [0, 4.6, 0], up: [0, 1, 0] };

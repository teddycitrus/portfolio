// The small world under the fort: violet rock in beds, a ledge all round, and what stands on it outside the walls.
import { type V, type Vec3, clamp } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { sculpt } from '../../sdf.ts';
import { type Vec2, arch, ball, circle, curve2, extrude, lathe, loft, shift } from '../../shapes.ts';
import { type Crag, crag, strata } from './bastion-crag.ts';

/** Height of the ledge. */
export const LEDGE = 1;

const MAIN: Crag = {
  seed: 4,
  beds: [
    { h: 1.4, from: 12.3, to: 12.0, color: C.lilac, broken: 0.35 },
    { h: 3.2, from: 11.3, to: 10.4, color: C.violet },
    { h: 0.9, from: 10.6, to: 10.2, color: C.plum },
    { h: 2.8, from: 9.4, to: 7.7, color: C.violet },
    { h: 0.85, from: 7.8, to: 7.3, color: C.plum },
    { h: 2.7, from: 6.3, to: 2.6, color: C.violet },
  ],
  flute: 0.06,
  rough: 0.08,
  grain: 3.6,
  at: [0, LEDGE, 0],
};
/** A crag standing off to the side, for the decoy. */
const SPUR: Crag = {
  seed: 9,
  beds: [
    { h: 1.2, from: 2.3, to: 2.15, color: C.lilac, broken: 0.6 },
    { h: 2.8, from: 1.95, to: 1.6, color: C.violet },
    { h: 0.8, from: 1.7, to: 1.45, color: C.plum },
    { h: 2.6, from: 1.2, to: 0.3, color: C.violet },
  ],
  flute: 0.1,
  rough: 0.1,
  grain: 2.2,
  at: [-12.25, LEDGE, 6.25],
};
/** The open path along the ledge, from the foot of the road to the decoy. */
const PATH: Vec2[] = [[-0.6, 11.6], [-2.8, 11.3], [-5.2, 10.35], [-7.6, 8.9], [-9.8, 7.4], [-11.6, 6.6]];

/** Distance in plan to a piece of path. */
const across = (p: Vec3, a: V, b: V): number => {
  const [x, z] = [b[0] - a[0], b[1] - a[1]];
  const t = clamp(((p[0] - a[0]) * x + (p[2] - a[1]) * z) / (x * x + z * z));
  return Math.hypot(p[0] - a[0] - x * t, p[2] - a[1] - z * t);
};

export const rock = (): Mesh => {
  const [a, b] = [crag(MAIN).solid, crag(SPUR).solid];
  const m = sculpt((p) => Math.min(a(p), b(p)), { min: [-15.8, -11.8, -13.2], max: [13.2, 2, 13.2], cell: 0.6, color: C.violet, smooth: 0, error: 0.3 });
  strata(m, MAIN, (p) => a(p) <= b(p));
  strata(m, SPUR, (p) => b(p) < a(p));
  m.ink({ angle: 58, w: 0.65, min: 4, taper: 0.8, tol: 0.12 });
  // the path is a colour in the ground
  const line = curve2(PATH, 2);
  return m.cut((p) => (p[1] < LEDGE - 0.06 ? 1 : Math.min(...line.slice(1).map((q, i) => across(p, line[i], q))) - 0.36), { inside: C.ringCream, w: 0.5, thin: true, where: (p) => p[1] > LEDGE - 0.06 });
};

/** The decoy: a straw hive outside the walls, its door open to anyone. */
export const hive = (ground: Mesh): Mesh => {
  const n = 6;
  const h = 2.3;
  const r = (t: number): number => Math.sqrt(1 - t ** 2.3) * 1.15;
  const coils = Array.from({ length: n }, (_, i): Vec2[] => [
    [r(i / n) - 0.06, (i / n) * h],
    [r((i + 0.35) / n) + 0.05, ((i + 0.35) / n) * h],
    [r((i + 0.75) / n) + 0.02, ((i + 0.75) / n) * h],
  ]).flat();
  const m = lathe([[0, 0], ...coils, [0, h]], 12, C.brassPale, { smooth: 60 });
  for (let i = 1; i < n; i += 1) m.line(circle(coils[i * 3][0], 12).map(([x, z]): Vec3 => [x, coils[i * 3][1], z]), { w: 0.5, closed: true });
  m.add(extrude(arch(0.56, 0.66, 0, 5), 0.3, C.hollow).ink({ angle: 50, w: 0.6 }).move(0, 0.02, 1.1));
  m.add(lathe([[0, -0.4], [1.5, -0.4], [1.5, 0], [0, 0]], 12, C.blush, { smooth: 30 }).ink({ angle: 40, w: 0.6, where: (p) => p[1] > -0.1 }));
  return contact(m.turnY(28).move(-12.4, LEDGE + 0.22, 6.2), ground, 0.6);
};

/** Landing stage at the foot of the road, with a lamp on each side. */
export const quay = (ground: Mesh): Mesh => {
  const [w, z] = [1.2, 13.1];
  // a clear step up from the ledge: a lower one throws a shadow too thin to draw
  const top = LEDGE + 0.3;
  const end = circle(w, 16).slice(0, 9);
  const m = new Mesh();
  const slab = extrude([...shift(end, 0, z), [-w, 10], [w, 10]], 0.44, C.blush, { smooth: 30 }).scale(1, 1, -1).turnX(90).move(0, top - 0.22, 0);
  m.add(slab.paint(C.ringCream, (_, n) => n[1] > 0.9).ink({ angle: 40, w: 0.75, where: (p) => p[2] > 10.2 }));
  const under: Vec3[] = [[1.02, 0.95, 13.05], [0.95, 0.5, 13], [0.7, -0.05, 12.2], [0.5, 0.1, 11.2]];
  m.add(loft(under.map(([r, y, c]) => circle(r, 10).map(([x, v]): Vec3 => [x, y, c - v])).reverse(), C.rose, { smooth: 40 }));
  for (const x of [-0.98, 0.98]) {
    m.add(lathe([[0.18, 0], [0.07, 0.22], [0.05, 1.05], [0.16, 1.12], [0, 1.14]], 6, C.brass, { smooth: 30 }).move(x, top, 13.1));
    m.add(ball(0.22, 8, 5, C.lamp).glow(1).move(x, top + 1.3, 13.1));
  }
  return contact(m, ground, 0.6);
};

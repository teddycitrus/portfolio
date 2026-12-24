// One ear, built of closed loops from its back over the rolled rim into the hollow.
import { type Vec3, DEG, cross, norm } from '../../../../../src/math.ts';
import type { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { loft } from '../../../shapes.ts';

/** Outline of the left ear seen from outside, u toward the back and v up; how far the rim rolls over, and the inner ridge. */
const EDGE: readonly (readonly [u: number, v: number, roll: number, inner: number])[] = [
  [17.6, 8, 1, 1], [17, 18, 1, 1], [12.4, 24.6, 1, 0.7], [5, 28, 1, 0.3], [-5, 28, 1, 0], [-12, 23.6, 0.9, 0], [-14.6, 15.5, 0.6, 0], [-14, 6.5, 0.1, 0],
  [-15.4, -3.4, 0, 0.9], [-14.8, -12, 0, 0.8], [-13, -22, 0, 0.1], [-9.6, -29.6, 0, 0], [-2.6, -30.6, 0, 0], [4, -25.6, 0.05, 0.3], [9.4, -17, 0.5, 0.9], [14.6, -4, 0.9, 1],
];

export const ear = (side: number): Mesh => {
  const v = norm([0, 0, 0] as Vec3, [0.06, Math.cos(12 * DEG), -Math.sin(12 * DEG)]);
  const out = norm([0, 0, 0] as Vec3, [Math.cos(17 * DEG), 0, Math.sin(17 * DEG)]);
  const u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, v, out));
  const n = cross([0, 0, 0] as Vec3, u, v);
  const at = (a: number, b: number, c: number): Vec3 => [67 + u[0] * a + v[0] * b + n[0] * c, -17 + u[1] * a + v[1] * b + n[1] * c, -4 + u[2] * a + v[2] * b + n[2] * c];
  /** A loop the outline shrinks to round a point of the hollow, `high` above the plane of the ear. */
  const loop = (k: number, high: (roll: number, inner: number) => number, mu = -2, mv = 1): Vec3[] => EDGE.map(([a, b, roll, inner]) => at(mu + (a - mu) * k, mv + (b - mv) * k, high(roll, inner)));
  const rows = [
    loop(0.62, () => -17),
    loop(0.94, () => -4),
    loop(1, (r) => -0.6 + 1.4 * r),
    loop(0.9, (r) => 0.8 + 2.8 * r),
    loop(0.8, (r) => 0.8 - 2.2 * r),
    loop(0.62, (_, i) => -0.6 + 3 * i),
    loop(0.46, (_, i) => -4.5 + 1 * i, -4, -3),
    loop(0.22, () => -10, -4.5, -3),
  ];
  const m = loft(rows, C.skin, { smooth: 180 });
  const draw = (row: Vec3[], from: number, to: number, w: number): void => {
    const pts = Array.from({ length: to - from + 1 }, (_, i) => row[(from + i + EDGE.length) % EDGE.length]);
    pts.slice(1).forEach((b, i) => m.s.push({ a: pts[i], b, wa: w * Math.sin((Math.PI * (i + 0.15)) / (to - from + 0.3)), wb: w * Math.sin((Math.PI * (i + 1.15)) / (to - from + 0.3)) }));
  };
  draw(rows[4], -3, 6, 0.55);
  draw(rows[6], -6, 4, 0.5);
  m.outline(0.7);
  return side < 0 ? m.scale(-1, 1, 1) : m;
};

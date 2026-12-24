// One ear, built of closed loops from its back over the rolled rim into the hollow.
import { type Vec3, DEG, cross, norm } from '../../../../../src/math.ts';
import type { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { loft } from '../../../shapes.ts';

/** Outline of the left ear seen from outside, u toward the back and v up; how far the rim rolls over, and the inner ridge. */
const EDGE: readonly (readonly [u: number, v: number, roll: number, inner: number])[] = [
  [20.5, 9, 1, 1], [19.5, 19, 1, 1], [14, 27.5, 1, 0.7], [5, 31.5, 1, 0.3], [-4.5, 30, 1, 0], [-10.5, 23.5, 0.9, 0], [-12.5, 14.5, 0.6, 0], [-12, 5.5, 0.1, 0],
  [-13, -3, 0, 0.9], [-12, -12, 0, 0.8], [-10, -22, 0, 0.1], [-6.5, -30.5, 0, 0], [1, -32.5, 0, 0], [7.5, -27, 0.05, 0.3], [12.5, -16, 0.5, 0.9], [18, -3, 0.9, 1],
];

/** How wide and how high it is against the outline: broad, from just under the eyes to the height of the mouth. */
const [U, V] = [1.12, 0.92];

/** Degrees it stands off the head: it lies close. */
const OUT = 15;

export const ear = (side: number): Mesh => {
  const v = norm([0, 0, 0] as Vec3, [0.16, Math.cos(15 * DEG), -Math.sin(15 * DEG)]);
  const out = norm([0, 0, 0] as Vec3, [Math.cos(OUT * DEG), 0, Math.sin(OUT * DEG)]);
  const u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, v, out));
  const n = cross([0, 0, 0] as Vec3, u, v);
  const at = (a: number, b: number, c: number): Vec3 => [63.5 + u[0] * a * U + v[0] * b * V + n[0] * c, -29.5 + u[1] * a * U + v[1] * b * V + n[1] * c, -9 + u[2] * a * U + v[2] * b * V + n[2] * c];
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
  // the groove under the rim and the hollow lie in the shade, whatever the light does; the last ring is the cap in the hollow
  const ring = EDGE.length * 6;
  for (const row of [3, 6]) m.c.fill(C.skinDeep, row * ring, (row + 1) * ring);
  m.c.fill(C.skinDeep, m.c.length - ring / 2);
  const draw = (row: Vec3[], from: number, to: number, w: number): void => {
    const pts = Array.from({ length: to - from + 1 }, (_, i) => row[(from + i + EDGE.length) % EDGE.length]);
    pts.slice(1).forEach((b, i) => m.s.push({ a: pts[i], b, wa: w * Math.sin((Math.PI * (i + 0.15)) / (to - from + 0.3)), wb: w * Math.sin((Math.PI * (i + 1.15)) / (to - from + 0.3)) }));
  };
  draw(rows[4], -3, 6, 0.6);
  draw(rows[6], -6, 4, 0.45);
  m.outline(0.7);
  return side < 0 ? m.scale(-1, 1, 1) : m;
};

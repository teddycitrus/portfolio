// Thin dark rectangular glasses with rounded corners. Without lenses: nothing here may be see-through.
import type { Vec3 } from '../../../../../src/math.ts';
import type { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { type Vec2, tube } from '../../../shapes.ts';

/** The front is a little bent round the face and leans back at the bottom. */
const plane = (x: number, y: number): Vec3 => [x, y, 111.5 - 0.0021 * x * x + 0.11 * (y + 4)];
const [MX, MY, HX, HY, R] = [35, -7, 25.2, 17.2, 9];
/** One rim, from the middle of its top edge outward. */
const rim = (): Vec2[] => {
  const pts: Vec2[] = [[0, HY]];
  for (const [sx, sy, from] of [[1, 1, 90], [1, -1, 0], [-1, -1, -90], [-1, 1, -180]]) {
    for (const a of [0, 30, 60, 90]) {
      const q = ((from - a) * Math.PI) / 180;
      pts.push([sx * (HX - R) + Math.cos(q) * R, sy * (HY - R) + Math.sin(q) * R]);
    }
    if (sy < 0 && sx > 0) pts.push([0, -HY]);
  }
  // narrower at the bottom, above all beside the nose
  return pts.map(([x, y]) => [MX + x * (1 + (x < 0 ? 0.0062 : 0.0024) * (y - HY)), MY + y]);
};
export const glasses = (): Mesh => {
  const path = rim().map(([x, y]) => plane(x, y));
  const one = tube(path, 1.9, 4, C.frame, { closed: true, flat: 0.78, smooth: 180 });
  const ends = path.map((p): Vec3 => [p[0], p[1], p[2] + 1.9]);
  ends.forEach((a, i) => one.s.push({ a, b: ends[(i + 1) % ends.length], wa: 0.6, wb: 0.6 }));
  const arm: Vec3[] = [[58.8, 5.4, 104.4], [64.4, 5.7, 101.8], [68.2, 5.8, 95.8], [69.6, 6, 70], [69.4, 6.6, 34], [67.6, 8, 2], [65, 5, -14], [63, -8, -23]];
  one.add(tube(arm, (t) => 1.15 - 0.3 * t, 4, C.frame, { flat: 1.9, smooth: 180 }));
  arm.slice(2, 5).forEach((p, i) => one.s.push({ a: [p[0] + 1, p[1], p[2]], b: [arm[i + 3][0] + 1, arm[i + 3][1], arm[i + 3][2]], wa: 0.55, wb: 0.55 }));
  const bridge = [-10.4, -6, 0, 6, 10.4].map((x): Vec3 => {
    const p = plane(x, 1.4 + 3 * (1 - (x / 10.4) ** 2));
    return [p[0], p[1], p[2] + 0.4];
  });
  const m = one.add(one.clone().scale(-1, 1, 1), tube(bridge, 1.7, 4, C.frame, { flat: 0.85, smooth: 180 }));
  bridge.slice(1).forEach((b, i) => m.s.push({ a: [bridge[i][0], bridge[i][1], bridge[i][2] + 1.8], b: [b[0], b[1], b[2] + 1.8], wa: 0.6, wb: 0.6 }));
  return m.outline(0);
};

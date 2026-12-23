// Outlines of the claw and the solids made from them: each outline is blown up into a rounded body, thick where it is wide.
import { clamp, lerp } from '../../../../src/math.ts';
import type { Sdf } from '../../sdf.ts';
import { type Vec2, curve2 } from '../../shapes.ts';

/** Depth inside a closed outline: positive within, negative outside. */
export const depth = (o: readonly Vec2[]) => (x: number, y: number): number => {
  let near = Infinity;
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i, i += 1) {
    const [a, b] = [o[j], o[i]];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey));
    near = Math.min(near, Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t));
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / ey) * ex) inside = !inside;
  }
  return inside ? near : -near;
};

export interface Swell {
  outline: readonly Vec2[];
  /** half thickness in the middle, and how far in from the edge it is reached */
  thick: (x: number, y: number) => number;
  reach: (x: number, y: number) => number;
  /** where its middle plane lies */
  mid: (x: number, y: number) => number;
}
export const swell = (s: Swell): Sdf => {
  const deep = depth(s.outline);
  return ([x, y, z]) => {
    const d = deep(x, y);
    const q = z - s.mid(x, y);
    if (d <= 0) return Math.hypot(d, q);
    const t = 1 - Math.min(1, d / s.reach(x, y));
    return (Math.abs(q) - s.thick(x, y) * Math.sqrt(1 - t * t)) * 0.8;
  };
};

/** Palm and fixed finger, from the right side of the wrist round to the left. The joint of the moving finger is at HINGE. */
export const HINGE: Vec2 = [4.9, 1.2];
export const PALM: Vec2[] = curve2(
  [
    [2.0, -7.5], [4.1, -6.7], [5.8, -4.7], [6.7, -2.2], [7.0, 0], [6.8, 1.6], [6.1, 2.8], [4.8, 3.2], [3.5, 2.5], [2.6, 1.35], [1.4, 0.8], [0.0, 0.85], [-1.3, 1.5], [-2.4, 2.7], [-3.4, 4.6],
    [-3.8, 6.6], [-3.5, 8.6], [-2.5, 10.4], [-1.3, 11.6], [-0.2, 12.6], [-1.9, 13.0], [-4.2, 12.2], [-6.4, 10.4], [-8.0, 7.7], [-8.8, 4.6], [-8.7, 1.4], [-7.8, -1.7], [-6.2, -4.4], [-4.3, -6.3], [-2.4, -7.4], [-0.2, -7.8],
  ],
  3,
  true,
);
/** The moving finger, measured from its joint. */
export const FINGER: Vec2[] = curve2(
  [
    [0.8, -1.4], [1.9, -0.3], [3.2, 1.5], [3.9, 4.0], [3.4, 6.8], [1.8, 9.3], [-0.4, 11.0], [-2.5, 11.6], [-3.9, 11.2], [-2.5, 10.2], [-1.0, 8.9], [0.1, 7.2], [0.5, 5.2], [0.3, 3.4], [-0.4, 1.9], [-1.3, 0.7], [-0.7, -1.0],
  ],
  3,
  true,
);

const ramp = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Height above the wrist plane at which the fingers lean toward the viewer, to close round what they hold. */
const lean = (y: number): number => ramp(3, 13, y) * 0.7;

export const palm: Swell = {
  outline: PALM,
  thick: (_, y) => lerp(lerp(3.6, 2.3, ramp(-1, 6, y)), 0.9, ramp(6, 13, y)),
  reach: (_, y) => lerp(5.6, 2.3, ramp(-2, 6, y)),
  mid: (_, y) => lean(y),
};
export const finger: Swell = {
  outline: FINGER,
  thick: (_, y) => lerp(lerp(1.3, 2.0, ramp(0.5, 3.5, y)), 0.8, ramp(5, 11.5, y)),
  reach: () => 1.9,
  mid: (_, y) => lean(y + HINGE[1]),
};

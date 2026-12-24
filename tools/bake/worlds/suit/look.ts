// The suit as the visitor sees it, for tools/preview.ts: both sides in place, then the same with the sticks at their limits.
import { type Quat, type Vec3, DEG, qaxis, qmul } from '../../../../src/math.ts';
import type { View } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { SEAT, parts as suit } from '../suit.ts';

/** How far a stick goes, in degrees: forward and back, twisted, sideways. */
const LIMIT = { x: 14, y: 16, z: 14 };
const lean = (x: number, y: number, z: number): Quat => {
  const about = (axis: Vec3, deg: number): Quat => qaxis([0, 0, 0, 1], axis, deg * DEG);
  const q = qmul([0, 0, 0, 1] as Quat, about([0, 1, 0], y * LIMIT.y), about([1, 0, 0], x * LIMIT.x));
  return qmul([0, 0, 0, 1] as Quat, q, about([0, 0, 1], z * LIMIT.z));
};
/** One pair on every floor, out of sight of the others: tilt of the left stick, then of the right one. */
const FLOORS: Record<string, [Quat, Quat]> = {
  seat: [lean(0, 0, 0), lean(0, 0, 0)],
  forward: [lean(-1, 0, 0), lean(-1, 0, 0)],
  back: [lean(1, 0, 0), lean(1, 0, 0)],
  outward: [lean(-1, 1, 1), lean(-1, -1, -1)],
  inward: [lean(1, -1, -1), lean(1, 1, 1)],
};
const TALL = 6;
const EYES = Object.keys(FLOORS).map((_, i): Vec3 => [0, -TALL * i, 0]);
const at = (eye: Vec3, side: number, x = 0, y = 0, z = 0): Vec3 => [side * (SEAT[0] + x), eye[1] + SEAT[1] + y, SEAT[2] + z];

export const space = true;
export const parts = (): Part[] =>
  suit().map((p): Part => {
    if (p.name === 'suit-puff') return { ...p, pos: [0, TALL, 0] };
    const side = p.name.endsWith('left') ? 1 : -1;
    const tilts = Object.values(FLOORS).map((pair) => (p.name.includes('hand') ? pair[side > 0 ? 0 : 1] : lean(0, 0, 0)));
    return { ...p, places: EYES.map((eye, i) => ({ pos: at(eye, side), quat: tilts[i] })) };
  });
export const views: Record<string, View> = {
  ...Object.fromEntries(Object.keys(FLOORS).map((name, i) => [name, { pos: EYES[i], look: [0, EYES[i][1], -1], up: [0, 1, 0], fov: 60 } satisfies View])),
  left: { pos: [0, 0, 0], look: at([0, 0, 0], 1, -0.05, 0.03, 0.03), up: [0, 1, 0], fov: 24 },
  right: { pos: [0, 0, 0], look: at([0, 0, 0], -1, -0.05, 0.03, 0.03), up: [0, 1, 0], fov: 24 },
  puff: { pos: [0.6, TALL + 0.5, 2.4], look: [0, TALL, 0], up: [0, 1, 0], fov: 32 },
};

// John's head: face, hair, glasses and neck, tied to the bones of src/bones.ts.
import { skin } from '../../../../../src/bones.ts';
import { type Vec3, DEG } from '../../../../../src/math.ts';
import type { Mesh } from '../../../mesh.ts';
import type { View } from '../../../model.ts';
import type { Part } from '../../../pack.ts';
import { ear } from './head-ear.ts';
import { visage } from './head-face.ts';
import { step } from './head-field.ts';
import { glasses } from './head-glasses.ts';
import { hair } from './head-hair.ts';

/** From millimetres round the middle between the eyes to metres above the ground. */
const placed = (m: Mesh): Mesh => m.warp((p) => [p[0] / 1000, 1.705 + p[1] / 1000, p[2] / 1000]);
/** The neck is shared: down in the collar it follows the chest, under the jaw the head. */
const throat = (p: Vec3): number => (p[1] < 1.54 ? skin('neck', 1 - step(1.47, 1.54, p[1])) : skin('head', 1 - step(1.545, 1.635, p[1])));

export const head = (): Mesh => {
  const { locks, loose } = hair();
  const v = visage(locks);
  const all = placed(v.skin.add(ear(1), ear(-1), glasses(), locks, loose)).bind(() => skin('head'));
  all.add(placed(v.neck).bind(throat));
  all.add(placed(v.balls[0]).bind(() => skin('eyeL')), placed(v.balls[1]).bind(() => skin('eyeR')));
  return all.add(placed(v.lids).bind(() => skin('lids')));
};

export const asset = head;
/** Seen from close, so its points need a finer grid than a house. */
export const parts = (): Part[] => [{ name: 'john-head', mesh: head(), step: 0.0001, lines: 14 }];

/** From `left` degrees round toward the left and `up` degrees above the eyes. */
const round = (left: number, up = 0): View => ({
  pos: [Math.sin(left * DEG) * Math.cos(up * DEG) * 1.5, 1.7 + Math.sin(up * DEG) * 1.5, 0.01 + Math.cos(left * DEG) * Math.cos(up * DEG) * 1.5],
  look: [0, 1.7, 0.01],
  up: [0, 1, 0],
  fov: 17,
});
export const views: Record<string, View> = {
  front: round(0),
  left34: round(38),
  right34: round(-38),
  left: round(90),
  right: round(-90),
  back: round(180),
  above: round(-25, 38),
  below: round(20, -28),
  // as visitors see it, from close and from where they stop
  close: { pos: [0.15, 1.75, 1.2], look: [0, 1.62, 0], up: [0, 1, 0], fov: 60 },
  stop: { pos: [0.5, 1.75, 3.46], look: [0, 1.5, 0], up: [0, 1, 0], fov: 60 },
};

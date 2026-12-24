// The whole figure in its poses side by side, for tools/preview.ts.
import { type Vec3, DEG } from '../../../../../src/math.ts';
import type { View } from '../../../model.ts';
import type { Part } from '../../../pack.ts';
import { POSES, posed } from '../../../pose.ts';
import { body } from './body.ts';
import { head } from './head.ts';

/** Metres from one to the next. */
const APART = 3;
export const parts = (): Part[] => {
  const john = body().add(head());
  return Object.entries(POSES).map(([name, pose], i) => ({ name: `john-${name}`, mesh: posed(john, pose()), pos: [i * APART, 0, 0], step: 0.0001, lines: 14 }));
};

/** From `left` degrees round toward the left, `far` metres from `look`. */
const from = (x: number, left: number, eye: number, far: number, look: number, fov: number): View => {
  const at: Vec3 = [x, look, 0];
  return { pos: [x + Math.sin(left * DEG) * far, eye, Math.cos(left * DEG) * far], look: at, up: [0, 1, 0], fov };
};
export const views: Record<string, View> = Object.fromEntries(
  Object.keys(POSES).flatMap((name, i) => {
    const x = i * APART;
    return [
      [`${name}-front`, from(x, 0, 1.35, 4.4, 0.93, 27)],
      [`${name}-left`, from(x, 48, 1.45, 4.4, 0.93, 27)],
      [`${name}-right`, from(x, -48, 1.45, 4.4, 0.93, 27)],
      [`${name}-back`, from(x, 180, 1.5, 4.4, 0.93, 27)],
      [`${name}-near`, from(x, -14, 1.62, 1.25, 1.45, 52)],
    ];
  }),
);

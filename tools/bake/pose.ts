// The figure in a pose, for looking at it before it moves by itself: `posed` bends a bound mesh the way the shader does.
import { ARM_L, ARM_R, BONE, COUNT, LEG_L, LEG_R, type Pose, follow, place, placed, reach, rest, rows, turnTo } from '../../src/bones.ts';
import { type Quat, type Vec3, DEG, qaxis, qmul } from '../../src/math.ts';
import type { Mesh } from './mesh.ts';

export const posed = (m: Mesh, pose: Pose): Mesh => {
  const at = placed();
  place(at, pose);
  const k = rows(new Float32Array(COUNT * 12), at);
  const out = m.clone();
  for (let i = 0; i < out.p.length / 3; i += 1) out.p.splice(i * 3, 3, ...follow(k, m.b[i] ?? 0, m.at(i)));
  m.s.forEach((s, i) => Object.assign(out.s[i], { a: follow(k, s.ba ?? 0, s.a), b: follow(k, s.bb ?? 0, s.b) }));
  return out;
};

const about = (axis: Vec3, deg: number): Quat => qaxis([0, 0, 0, 1] as Quat, axis, deg * DEG);
const X: Vec3 = [1, 0, 0];
/** Both feet flat on the ground where they are at rest, `x` further out and `z` further forward. */
const stand = (pose: Pose, at: ReturnType<typeof placed>, x: number, z: [number, number]): void => {
  for (const [limb, side, fore] of [[LEG_L, 1, z[0]], [LEG_R, -1, z[1]]] as const) {
    reach(at, pose, limb, [side * (0.125 + x), 0.105, -0.015 + fore], [side * 0.25, 0, 1]);
    turnTo(pose, at, limb === LEG_L ? BONE.footL : BONE.footR, [0, 0, 0, 1]);
  }
};
/** Knees bent and arms out in front with the hands together: a moment before the ball lands on them. */
const pass = (): Pose => {
  const p = rest();
  p.root = [0, 0.85, -0.06];
  p.turns[BONE.pelvis] = about(X, 18);
  p.turns[BONE.spine] = about(X, 8);
  p.turns[BONE.chest] = about(X, 4);
  p.turns[BONE.neck] = about(X, -18);
  p.turns[BONE.head] = about(X, -32);
  const at = placed();
  place(at, p);
  stand(p, at, 0.1, [0.1, -0.1]);
  reach(at, p, ARM_L, [0.035, 0.86, 0.6], [0.6, -1, 0]);
  reach(at, p, ARM_R, [-0.035, 0.86, 0.6], [-0.6, -1, 0]);
  return p;
};
/** Standing easy: one arm down, the other bent with something under it. */
const hold = (): Pose => {
  const p = rest();
  p.turns[BONE.head] = about([0, 1, 0], 20);
  const at = placed();
  place(at, p);
  stand(p, at, 0.01, [0.03, -0.03]);
  reach(at, p, ARM_L, [0.3, 0.98, 0.2], [0.7, -0.2, -1]);
  reach(at, p, ARM_R, [-0.27, 0.95, 0.04], [-0.3, 0, -1]);
  return p;
};
/** One hand up beside the head. */
const wave = (): Pose => {
  const p = hold();
  const at = placed();
  place(at, p);
  reach(at, p, ARM_R, [-0.4, 1.62, 0.2], [-0.6, -1, -0.1]);
  p.turns[BONE.handR] = qmul([0, 0, 0, 1] as Quat, p.turns[BONE.handR], about([0, 1, 0], -60));
  return p;
};
export const POSES = { rest, pass, hold, wave };

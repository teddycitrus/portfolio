// The lines through the limbs that the clothes are built round, and which bones they follow. All for the left side.
import { type BoneName, BONE, JOINTS, skin } from '../../../../../src/bones.ts';
import { type V, type Vec3, clamp, dot, len, mad, smooth, sub, v3 } from '../../../../../src/math.ts';
import { Axis } from './body-cloth.ts';

export const joint = (b: BoneName): Vec3 => [...JOINTS[BONE[b]]];

/** Angle 0 is the outside of the arm, 90 its front, 180 the side toward the body. */
export const ARM = new Axis([joint('armL'), joint('foreL'), joint('handL'), joint('fingersL')], [0.82, 0.574, 0], [0, 0, 1]);
const ELBOW = 0.292;
/** Angle 0 is the front, 90 the outside. */
const KNEE = 0.436;
export const LEG = new Axis([joint('thighL'), joint('shinL'), joint('footL'), [0.13, 0, -0.02]], [0, 0, 1], [1, 0, 0]);
/** Up through the trunk from 0.9 above the ground: angle 0 is the front, 90 the left. */
export const TRUNK = new Axis([[0, 0.9, -0.01], [0, 1.25, -0.02], [0, 1.62, -0.02]], [0, 0, 1], [1, 0, 0]);

/** Bones have a left and a right one; the right half of the clothes is a mirror image. */
export const other = (fn: (p: Vec3) => number) => (p: Vec3): number => {
  const id = fn([-p[0], p[1], p[2]]);
  return sides.get(id & 31) === undefined ? id : (id & ~31) | sides.get(id & 31)!;
};
const sides = new Map(
  (Object.keys(BONE) as BoneName[]).flatMap((n) => (/[a-z]L$/.test(n) ? [[BONE[n], BONE[`${n.slice(0, -1)}R` as BoneName]] as const] : [])),
);

/** Along the trunk: pelvis, spine, chest. */
const trunkSkin = (p: V): number => (p[1] > 1.12 ? skin('chest', 1 - smooth(1.12, 1.27, p[1])) : skin('spine', 1 - smooth(0.99, 1.12, p[1])));

/** The armhole of the hoodie: from the top over the front round under the arm. */
export const HOLE: Vec3[] = [[0.2, 1.507, -0.022], [0.183, 1.45, 0.039], [0.174, 1.375, 0.052], [0.18, 1.307, 0.056], [0.2, 1.305, -0.026], [0.184, 1.307, -0.093], [0.171, 1.378, -0.102], [0.184, 1.455, -0.082]];
const toHole = (p: Vec3): number =>
  Math.min(...HOLE.map((a, i) => {
    const d = sub(v3(), HOLE[(i + 1) % HOLE.length], a);
    const k = clamp(dot(sub(v3(), p, a), d) / dot(d, d));
    return len(sub(v3(), p, mad(v3(), a, d, k)));
  }));
/** Sleeves: from the shoulder over the upper arm to the forearm. */
export const sleeveSkin = (p: Vec3): number => {
  const { t } = ARM.find(p);
  if (t > ELBOW - 0.05) return skin('foreL', 1 - smooth(ELBOW - 0.05, ELBOW + 0.05, t));
  return skin('armL', 1 - smooth(-0.075, 0.1, toHole(p)));
};
/** The trunk of the hoodie goes along with the arm next to the armhole, then with the collar bone. */
export const coatSkin = (p: Vec3): number => {
  const d = toHole(p);
  if (d < 0.075) return skin('armL', 1 - smooth(-0.075, 0.1, -d));
  if (d < 0.13) return skin('collarL', smooth(0.075, 0.13, d));
  return trunkSkin(p);
};
/** The tee lies closer and only follows the collar bones. */
export const teeSkin = (p: Vec3): number => {
  const d = toHole(p);
  return d < 0.14 && p[1] > 1.26 ? skin('collarL', smooth(0.05, 0.14, d)) : trunkSkin(p);
};
/** Legs: from the hip, along the fold between belly and thigh, to the shin and a little of the foot. */
export const legSkin = (p: Vec3): number => {
  const { t } = LEG.find(p);
  if (t > 0.76) return skin('footL', 1 - 0.45 * smooth(0.79, 0.87, t));
  if (t > KNEE - 0.06) return skin('shinL', 1 - smooth(KNEE - 0.06, KNEE + 0.06, t));
  // the cloth between the legs belongs to both
  const free = Math.max(smooth(0, 0.035, p[0]), smooth(0.85, 0.79, p[1]));
  const fold = 0.85 + 0.65 * p[0];
  return skin('thighL', 1 - free * smooth(fold + 0.035, fold - 0.085, p[1]));
};
/** One rule for the left side, used for both. */
export const both = (fn: (p: Vec3) => number) => (p: Vec3): number => (p[0] >= 0 ? fn(p) : other(fn)(p));

// The cavity's own axes: +Z looks out of the mouth, Y is up, +X is to the right of someone looking in.
// Everything on this world is modelled in them and turned into the planet's by these few functions.
import { type Quat, type Vec3, DEG, norm, qaxis, qbetween, qmul, rotate, sub } from '../../../../src/math.ts';
import { SUN, placeOf } from '../../../../src/layout.ts';

const HOME = placeOf('awards');
/** The mouth points between the arriving visitor and the sun, so both look straight in. */
export const FACING: Quat = qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], -40 * DEG);
const BACK: Quat = [-FACING[0], -FACING[1], -FACING[2], FACING[3]];

/** A point or direction of the cavity, in the planet's axes. */
export const out = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, p, FACING);
export const outQ = (q: Quat): Quat => qmul([0, 0, 0, 1] as Quat, FACING, q);
const into = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, p, BACK);

/** Toward the sun and toward the arriving visitor, in the cavity's axes. */
export const SUNWARD = into(norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, SUN, HOME.pos)));
export const VISITOR = into(norm([0, 0, 0] as Vec3, [-HOME.pos[0], -HOME.pos[1], -HOME.pos[2]]));

/** Turn that stands +Y on `dir`, spun by `deg` about it. */
export const standing = (dir: Vec3, deg = 0): Quat => {
  const up = qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], norm([0, 0, 0] as Vec3, dir));
  return qmul([0, 0, 0, 1] as Quat, up, qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], deg * DEG));
};

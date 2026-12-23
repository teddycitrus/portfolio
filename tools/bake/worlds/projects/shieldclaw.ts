// ShieldClaw: a great claw risen out of a broken moonlet, closed gently round a shield.
import { type Quat, type Vec3, DEG, qaxis, qmul, rotate } from '../../../../src/math.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { fingerMesh, palmMesh, wristMesh } from './shieldclaw-claw.ts';
import { HINGE } from './shieldclaw-form.ts';
import { rock } from './shieldclaw-rock.ts';
import { MIDDLE, shieldMesh } from './shieldclaw-shield.ts';

/** Degrees the claw is turned from the front, so that it shows its thickness, and leaned. */
const TURN = 24;
const LEAN = 7;
/** Height of the claw's own origin. */
const LIFT = 2.8;

const turn = (axis: Vec3, deg: number): Quat => qaxis([0, 0, 0, 1], axis, deg * DEG) as Quat;

export const parts = (): Part[] => {
  const quat = qmul([0, 0, 0, 1], turn([0, 0, 1], LEAN), turn([0, 1, 0], TURN)) as Quat;
  const at = (p: Vec3): Vec3 => {
    const q = rotate([0, 0, 0] as Vec3, p, quat);
    return [q[0], q[1] + LIFT, q[2]];
  };
  return [
    { name: 'proj-shieldclaw-rock', mesh: rock().move(0, LIFT, 0) },
    { name: 'proj-shieldclaw-palm', mesh: palmMesh().add(wristMesh()), pos: at([0, 0, 0]), quat },
    { name: 'proj-shieldclaw-shield', mesh: shieldMesh(), pos: at([MIDDLE[0], MIDDLE[1], 0]), quat },
    // it breathes: the finger opens and closes a very little about its joint
    { name: 'proj-shieldclaw-finger', mesh: fingerMesh(), pos: at([HINGE[0], HINGE[1], 0]), quat, motion: { kind: 'swing', axis: [0, 0, 1], degrees: 1.1, period: 14 } },
  ];
};
export const stop: StopView = { pos: [12, 3, 45], look: [0, 0, 0], up: [0, 1, 0] };
export const space = true;

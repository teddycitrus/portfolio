// Experience: a small orbital dockyard. A slim tilted ring carries berths and cranes; the metronome in the middle keeps
// time for the work.
import { type Quat, type Vec3, DEG, add, qaxis, qmul, rotate } from '../../../src/math.ts';
import type { Ball, Model, View } from '../model.ts';
import type { Part } from '../pack.ts';
import { HOLD, berth } from './experience/berth.ts';
import { RAIL, crane, stand, trolley } from './experience/crane.ts';
import { BEAT, JOINT, PENDULUM, metronome, pendulum, stage } from './experience/metronome.ts';
import { PIECES, RING, on, piece } from './experience/ring.ts';
import { ship } from './experience/ship.ts';

/** The metronome faces this way (degrees from +Z toward +X); the ring dips this much toward `LOW`. */
const FACE = 20;
const [TILT, LOW] = [21, 38];
/** Where each piece of the ring points; every piece has one berth in its middle and a spoke at its end. */
const STEP = 360 / PIECES;
const BERTHS = Array.from({ length: PIECES }, (_, i) => 169 + i * STEP);
/** Cranes: degrees round the ring, and where the arm points, turned from straight out. */
const CRANES: readonly { at: number; aim: number }[] = [
  { at: 150, aim: 82 },
  { at: 260, aim: -84 },
  { at: 329, aim: 20 },
];

/** A place and a turn. */
interface Spot {
  pos: Vec3;
  quat: Quat;
}
/** A point in the axes of `s`, given in those of the whole place. */
const of = (s: Spot, p: Vec3): Vec3 => add([0, 0, 0] as Vec3, s.pos, rotate([0, 0, 0] as Vec3, p, s.quat));
const turn = (deg: number): Quat => qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], deg * DEG);
const face: Spot = { pos: [0, 0, 0], quat: turn(FACE) };
const ring: Spot = { pos: [0, JOINT, 0], quat: qaxis([0, 0, 0, 1] as Quat, [Math.cos(LOW * DEG), 0, -Math.sin(LOW * DEG)], TILT * DEG) };
const facing = (deg: number): Quat => qmul([0, 0, 0, 1] as Quat, ring.quat, turn(deg));

const pieces = BERTHS.map((a): Spot => ({ pos: ring.pos, quat: facing(a) }));
const slip: Spot = { pos: of(pieces[0], HOLD), quat: pieces[0].quat };
const stands = CRANES.map(({ at }): Spot => ({ pos: of(ring, on(at, 0, 0)), quat: facing(at) }));
const cranes = CRANES.map(({ at, aim }, i): Spot => ({ pos: stands[i].pos, quat: facing(at + aim) }));
const slung = cranes.map((c): Spot => ({ pos: of(c, [0, RAIL - 0.12, 6.4]), quat: c.quat }));

export const model = (): Model => {
  const parts: Part[] = [
    { name: 'dock-metronome', mesh: metronome(), quat: face.quat },
    { name: 'dock-stage', mesh: stage(), quat: face.quat },
    { name: 'dock-pendulum', mesh: pendulum(), pos: of(face, PENDULUM.pos), quat: qmul([0, 0, 0, 1] as Quat, face.quat, PENDULUM.quat), motion: BEAT },
    { name: 'dock-ring', mesh: piece(), places: pieces },
    { name: 'dock-berth', mesh: berth(), places: pieces },
    { name: 'dock-ship', mesh: ship(), ...slip },
    { name: 'dock-stand', mesh: stand(), places: stands },
    { name: 'dock-crane', mesh: crane(), places: cranes },
    { name: 'dock-plank', mesh: trolley(true), ...slung[0], motion: { kind: 'slide', axis: [0, 0, 1], amount: 1.4, period: 40 } },
    { name: 'dock-trolley', mesh: trolley(), places: slung.slice(1), motion: { kind: 'slide', axis: [0, 0, 1], amount: 2, period: 45 } },
  ];
  return {
    parts,
    reach: 40,
    solid: 0,
    shadow: 2048,
    close: [{ pos: [0, 10, 0], reach: 13, size: 1024 }, { pos: slip.pos, reach: 10, size: 1024 }],
    stops: { 'job-tempo': { pos: [16, 10.6, 27.7], look: [0, 9.2, 0], up: [0, 1, 0] } },
  };
};

const ball = (radius: number, s: Spot, p: Vec3): Ball => ({ pos: of(s, p), radius });
/** The boat stays out of these, and can pass between the spokes. */
export const solids: Ball[] = [
  // stage and metronome
  ball(10.2, face, [0, -0.1, 0]),
  ball(7, face, [0, 13, 0]),
  // three to a piece of the ring, where its lamps are; two to a spoke; one to a berth
  ...BERTHS.flatMap((a) => [-24, 0, 24].map((d) => ball(4.9, ring, on(a + d, 0, -0.1)))),
  ...BERTHS.flatMap((a) => [10.9, 18.6].map((r) => ball(3.1, ring, on(a + STEP / 2, r - RING, -0.5)))),
  ...pieces.map((p) => ball(4.9, p, [0, 0.4, HOLD[2] - 0.7])),
  // stern and bow
  ball(3.2, slip, [-6.9, -0.9, 0]),
  ball(3.1, slip, [6.5, 1.5, 0]),
  // tower and arm of each crane
  ...cranes.flatMap((c) => [ball(4.6, c, [0, 7.2, -0.8]), ball(3.7, c, [0, 7.2, 6.3])]),
];
export const views: Record<string, View> = {
  approach: { pos: [44, -1, 49], look: [0, 1, 0], up: [0, 1, 0] },
  behind: { pos: [-34, 17, -54], look: [0, 3, 0], up: [0, 1, 0] },
  below: { pos: [26, -42, 36], look: [0, 0, 0], up: [0, 1, 0] },
  slip: { pos: [-4, 14, -12], look: [6, 6, -34], up: [0, 1, 0] },
  outside: { pos: [30, 3, -58], look: [4, 7, -28], up: [0, 1, 0] },
  front: { pos: [5.5, 9, 17], look: [0, 9, 0], up: [0, 1, 0] },
};

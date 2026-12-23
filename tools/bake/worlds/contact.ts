// Contact: a lonely lump of ice with a radio dish on it. Someone lives beside it and listens.
import { type Quat, type Vec3, DEG, add, qaxis, qmul, rotate } from '../../../src/math.ts';
import { Bvh, drop } from '../bvh.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, View } from '../model.ts';
import type { Part } from '../pack.ts';
import { LAMP, cabin, lamp, mailbox, mast } from './contact/cabin.ts';
import { AXLE, RAISED, TURN, head, pier } from './contact/dish.ts';
import { LUMP, PAD, rock } from './contact/rock.ts';

const about = (axis: Vec3, deg: number): Quat => qaxis([0, 0, 0, 1] as Quat, axis, deg * DEG);
/** Bearing the bowl looks out on, in the middle of its slow sweep. */
const AIM = 30;
const PIER: Vec3 = [1.3, PAD, -0.6];
const POLE: Vec3 = [-6.3, PAD, -1.9];
const HUT: Vec3 = [-4.3, PAD, 2.7];

export const model = (): Model => {
  const land = rock();
  const tree = new Bvh(land);
  /** Height of the ground, counted from the pad. */
  const fall = (x: number, z: number): number => drop(tree, [x, PAD, z], [0, -1, 0], 6)[1] - PAD;
  const base = new Mesh();
  base.add(pier().turnY(-8).move(...PIER));
  base.add(cabin().turnY(-24).move(...HUT));
  base.add(mailbox().turnY(28).move(4.2, PAD, 4.2));
  base.add(mast((x, z) => [x, fall(x + POLE[0], z + POLE[2]), z]).move(...POLE));
  const parts: Part[] = [
    { name: 'contact-rock', mesh: land },
    { name: 'contact-base', mesh: base },
    { name: 'contact-dish', mesh: head(), pos: [PIER[0], PAD + TURN, PIER[2]], quat: about([0, 1, 0], AIM), motion: { kind: 'swing', axis: [0, 1, 0], degrees: 10, period: 80 } },
    { name: 'contact-lamp', mesh: lamp(), pos: [POLE[0], PAD + LAMP[1], POLE[2]] },
  ];
  return {
    parts,
    reach: 25,
    solid: 8,
    shadow: 2048,
    close: [{ pos: [0, PAD + 4, 0], reach: 10, size: 1024 }],
    stops: { 'contact-links': { pos: [-1.5, PAD + 4.3, 20], look: [0, PAD + 5, 0], up: [0, 1, 0] } },
  };
};

/** Middle of the bowl's opening, halfway through the sweep. */
const bowl = rotate([0, 0, 0] as Vec3, [0, 4.5, 0], qmul([0, 0, 0, 1] as Quat, about([0, 1, 0], AIM), about([1, 0, 0], 90 - RAISED)));
/** The boat stays out of these. */
export const solids: Ball[] = [
  { pos: [0, 0, 0], radius: 12.6 },
  { pos: [-5, 3, -7.5], radius: 5.6 },
  { pos: LUMP, radius: 8.6 },
  { pos: [LUMP[0] + 4.8, LUMP[1] - 2.1, LUMP[2] - 2], radius: 5.2 },
  { pos: [LUMP[0] + 5.4, LUMP[1] + 2.6, LUMP[2] - 1.2], radius: 3.8 },
  { pos: [HUT[0], PAD + 1.5, HUT[2]], radius: 2.4 },
  { pos: [PIER[0], PAD + 2.4, PIER[2]], radius: 3.4 },
  { pos: add([0, 0, 0] as Vec3, bowl, [PIER[0], PAD + TURN + AXLE, PIER[2]]), radius: 7 },
  ...[[3.2, 2.2], [8, 1.9], [12, 1.7]].map(([up, radius]): Ball => ({ pos: [POLE[0], PAD + up, POLE[2]], radius })),
];
export const views: Record<string, View> = {
  porch: { pos: [-3, PAD + 2.4, 12], look: [-1.6, PAD + 2.2, 0], up: [0, 1, 0] },
  left: { pos: [-34, 16, 8], look: [0, 6, 0], up: [0, 1, 0] },
  behind: { pos: [16, 20, -34], look: [0, 6, 0], up: [0, 1, 0] },
  below: { pos: [14, -34, 22], look: [0, 0, 0], up: [0, 1, 0] },
};

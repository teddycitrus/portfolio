// Contact: a lonely lump of ice with a radio dish on it. Someone lives beside it and listens.
import { type Quat, type Vec3, DEG, add, qaxis, qmul, rotate } from '../../../src/math.ts';
import { Bvh, drop } from '../bvh.ts';
import type { Walk } from '../land.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, View } from '../model.ts';
import type { Part } from '../pack.ts';
import { LAMP, cabin, lamp, mailbox, mast } from './contact/cabin.ts';
import { AXLE, RAISED, TURN, head, pier } from './contact/dish.ts';
import { PAD, rock } from './contact/rock.ts';

const about = (axis: Vec3, deg: number): Quat => qaxis([0, 0, 0, 1] as Quat, axis, deg * DEG);
/** Bearing the bowl looks out on, in the middle of its slow sweep. */
const AIM = 30;
const PIER: Vec3 = [1.3, PAD, -0.6];
const POLE: Vec3 = [-6.3, PAD, -1.9];
const HUT: Vec3 = [-4.3, PAD, 2.7];

const land = rock();
const tree = new Bvh(land);
/** Height of the ground, counted from the pad. */
const fall = (x: number, z: number): number => drop(tree, [x, PAD, z], [0, -1, 0], 6)[1] - PAD;

/** A ball `up` the axis of the bowl and `out` from it, halfway through the sweep. */
const at = (up: number, radius: number, out = 0, turn = 0): Ball => {
  const p: Vec3 = [Math.cos(turn * DEG) * out, up, Math.sin(turn * DEG) * out];
  rotate(p, p, qmul([0, 0, 0, 1] as Quat, about([0, 1, 0], AIM), about([1, 0, 0], 90 - RAISED)));
  return { pos: add(p, p, [PIER[0], PAD + TURN + AXLE, PIER[2]]), radius };
};
/** The bowl and its receiver keep moving, so they are not part of the measured shape. */
export const posts: Ball[] = [at(2.6, 2.7), at(4.6, 2.4), at(6.4, 1.3), ...Array.from({ length: 10 }, (_, i) => at(3, 1.6, 5.2, i * 36))];
/** The pad on top can be walked on, up to where it breaks off. Whoever takes off under the bowl slides up along the back of it. */
export const walk: Walk = { ground: 'contact-rock', half: 11.4, cell: 0.6, within: (x, z) => tree.ray([x, PAD + 1, z], [0, -1, 0], 1.12) >= 0, roof: at(12, 10.9) };

export const model = (): Model => {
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
    shadow: 512,
    close: [{ pos: [0, PAD + 4, 0], reach: 10, size: 1024 }],
    stops: { 'contact-links': { pos: [-1.5, PAD + 4.3, 20], look: [0, PAD + 5, 0], up: [0, 1, 0] } },
  };
};

export const views: Record<string, View> = {
  porch: { pos: [-3, PAD + 2.4, 12], look: [-1.6, PAD + 2.2, 0], up: [0, 1, 0] },
  left: { pos: [-34, 16, 8], look: [0, 6, 0], up: [0, 1, 0] },
  behind: { pos: [16, 20, -34], look: [0, 6, 0], up: [0, 1, 0] },
  below: { pos: [14, -34, 22], look: [0, 0, 0], up: [0, 1, 0] },
};

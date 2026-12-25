// Experience: a great metronome that keeps time for the work, and for the projects that go round it.
import { ringAt } from '../../../src/layout.ts';
import type { Vec3 } from '../../../src/math.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, View } from '../model.ts';
import { grown } from '../place.ts';
import { BEAT, MIDDLE, PENDULUM, metronome, pendulum } from './experience/metronome.ts';

/** It hangs this much larger than it was modelled, with its middle in the middle of the way round it. */
const SIZE = 2.1;
const down = ([x, y, z]: Vec3): Vec3 => [x, y - MIDDLE, z];

const small = (): Model => ({
  parts: [
    { name: 'metronome', mesh: metronome(), pos: down([0, 0, 0]) },
    { name: 'pendulum', mesh: pendulum(), pos: down(PENDULUM.pos), quat: PENDULUM.quat, motion: BEAT },
  ],
  reach: 14,
  solid: 0,
  shadow: 1024,
  close: [],
  stops: { 'job-tempo': { pos: down([5.6, 10.6, 31.5]), look: down([0, 9.2, 0]), up: [0, 1, 0], mark: { pos: [0, 0, 0], radius: 10 } } },
});

/** The way of the projects round it, as one thin line. */
const way = (): Mesh => {
  const m = new Mesh();
  const at = (i: number): Vec3 => ringAt([0, 0, 0] as Vec3, (i * 360) / 144);
  for (let i = 0; i < 144; i += 1) m.s.push({ a: at(i), b: at(i + 1), wa: 0.6, wb: 0.6 });
  return m;
};
export const model = (): Model => {
  const m = grown(small(), SIZE);
  return { ...m, parts: [...m.parts, { name: 'way', mesh: way(), lines: 1400, light: true }] };
};

const big = (p: Vec3): Vec3 => down(p).map((x) => x * SIZE) as Vec3;
/** The visitor stays out of these: the foot with the key, and the top with the rod at its widest. */
export const solids: Ball[] = [
  { pos: big([0, 3.8, 0]), radius: 9.4 * SIZE },
  { pos: big([0, 14, 0]), radius: 6.4 * SIZE },
];
const from = (x: number, y: number, z: number): View => ({ pos: big([x, y, z]), look: big([0, MIDDLE, 0]), up: [0, 1, 0] });
export const views: Record<string, View> = {
  front: from(0, 10, 32),
  right: from(30, 14, 12),
  behind: from(-14, 16, -30),
  below: from(12, -20, 18),
};

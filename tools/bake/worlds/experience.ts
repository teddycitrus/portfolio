// Experience: the planet of Tempo, with the projects going round it.
import { ringAt } from '../../../src/layout.ts';
import type { Vec3 } from '../../../src/math.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, View } from '../model.ts';
import { HIGH, RADIUS, planet, stop } from './experience/planet.ts';

const reach = RADIUS + HIGH;

/** The way of the projects round it, as one thin line. */
const way = (): Mesh => {
  const m = new Mesh();
  const at = (i: number): Vec3 => ringAt([0, 0, 0] as Vec3, (i * 360) / 144);
  for (let i = 0; i < 144; i += 1) m.s.push({ a: at(i), b: at(i + 1), wa: 0.6, wb: 0.6 });
  return m;
};
export const model = (): Model => ({
  parts: [
    { name: 'tempo', mesh: planet(), lines: 700 },
    { name: 'way', mesh: way(), lines: 1400, light: true },
  ],
  reach,
  solid: RADIUS * 0.99,
  shadow: 1024,
  // the logo
  close: [{ pos: [0, 0, 17], reach: 16, size: 1024 }],
  stops: { 'job-tempo': { ...stop, mark: { pos: [0, 0, 0], radius: reach } } },
});
/** The visitor stays out of this. */
export const solids: Ball[] = [{ pos: [0, 0, 0], radius: reach }];

const from = (x: number, y: number, z: number): View => ({ pos: [x, y, z], look: [0, 0, 0], up: [0, 1, 0] });
export const views: Record<string, View> = { front: from(0, 0, 76), right: from(70, 14, 24), behind: from(-24, 20, -72), below: from(24, -56, 44) };

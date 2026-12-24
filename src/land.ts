// Ground one can stand on: how high it is, and how much room there is round a spot, from two maps the bake has measured.
import { type V, type Vec3, clamp } from './math.ts';

/** `size` spots a side, `cell` units apart, round the middle of the body. */
export interface LandMap {
  /** the place it belongs to */
  id: string;
  size: number;
  cell: number;
  /** height of the lowest ground, and what one step of the map stands for */
  low: number;
  step: number;
  /** middle and radius of a ball that stands for something overhead, from the middle of the body */
  roof?: [number, number, number, number];
}
/** What one step of the map of free room stands for, in units. */
export const ROOM = 0.05;

export interface Land {
  id: string;
  pos: V;
  roof?: LandMap['roof'];
  /** height of the ground under a point of the world */
  floor(x: number, z: number): number;
  /** distance to the nearest wall, rock or edge: next to nothing inside those, and 0 where the ground has ended */
  room(x: number, z: number): number;
}

export const landOf = (m: LandMap, floor: Uint8Array, room: Uint8Array, pos: Vec3): Land => {
  const { size, cell } = m;
  const half = ((size - 1) * cell) / 2;
  const read = (map: Uint8Array, x: number, z: number): number => {
    const u = clamp((x - pos[0] + half) / cell, 0, size - 1.001);
    const v = clamp((z - pos[2] + half) / cell, 0, size - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const at = j * size + i;
    return (map[at] * (1 - s) + map[at + 1] * s) * (1 - t) + (map[at + size] * (1 - s) + map[at + size + 1] * s) * t;
  };
  return {
    id: m.id,
    pos,
    roof: m.roof,
    floor: (x, z) => pos[1] + m.low + read(floor, x, z) * m.step,
    room: (x, z) => (Math.abs(x - pos[0]) < half && Math.abs(z - pos[2]) < half ? read(room, x, z) * ROOM : 0),
  };
};

// The asteroid: a potato of ice broken into flat faces, with a few clean craters and a level pad on top.
import { type Vec3, DEG, dot, norm } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import type { Mesh } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import { type Crater, type Plane, faceted } from './faceted.ts';

/** Height of the pad above the middle, and the least distance from its middle to its edge. */
export const PAD = 9.4;
const ROOM = 7.4;

/** Unit direction from compass bearing (0 is +Z, 90 is +X) and elevation. */
export const toward = (az: number, el: number): Vec3 => [Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG)];

/** A face that has to be there: bearing, elevation, how far its neighbours keep away, how close it is cut (1 = not at all). */
type Set = readonly [az: number, el: number, apart: number, close: number];
/** Faces scattered unevenly round an ellipsoid, so big ones lie beside small chips. The `set` ones come first. */
const broken = (seed: number, count: number, size: Vec3, at: Vec3, set: readonly Set[], pad = false): Plane[] => {
  const rand = rng(seed);
  const planes: Plane[] = pad ? [{ n: [0, 1, 0], d: PAD, color: C.frost }] : [];
  const wide = planes.map(() => 24);
  const put = (n: Vec3, close: number, apart: number, color: number): void => {
    let d = Math.hypot(n[0] * size[0], n[1] * size[1], n[2] * size[2]) * close;
    if (pad) d = Math.max(d, PAD * n[1] + ROOM * Math.hypot(n[0], n[2]));
    planes.push({ n, d: d + dot(n, at), color });
    wide.push(apart);
  };
  for (const [az, el, apart, close] of set) put(toward(az, el), close, apart, C.icePale);
  for (let tries = 0; planes.length < count && tries < 6000; tries += 1) {
    const n = norm([0, 0, 0] as Vec3, [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);
    const apart = 24 + 24 * rand();
    if (planes.some((p, i) => dot(p.n, n) > Math.cos(Math.max(apart, wide[i]) * DEG))) continue;
    const tone = rand();
    put(n, 0.9 + 0.1 * rand(), apart, tone < 0.25 ? C.ice : tone < 0.4 ? C.frost : C.icePale);
  }
  return planes;
};

/** Middle of the smaller lump stuck to its side. */
export const LUMP: Vec3 = [8.8, -4.2, 2.6];
const PITS: readonly Crater[] = [
  { dir: toward(-46, -6), r: 2.7 },
  { dir: toward(-20, 18), r: 1.0 },
  { dir: toward(-88, 14), r: 1.4 },
  { dir: toward(28, 32), r: 1.5 },
  { dir: toward(-6, -44), r: 1.5 },
  { dir: toward(172, 6), r: 2.9 },
  { dir: toward(-140, -14), r: 1.8 },
  { dir: toward(-96, -62), r: 2.2 },
];

export const rock = (seed = 5): Mesh => {
  const look = { edge: C.frost, crater: [C.frost, C.ice, C.glacier], wear: 0.55 } as const;
  const big = faceted(broken(seed, 24, [12.4, 10.4, 11.4], [0, 0, 0], [[-44, -4, 46, 0.95], [6, 12, 38, 0.97], [172, 6, 46, 0.94], [-96, -62, 40, 0.95], [14, -38, 34, 0.96]], true), PITS, look);
  const small = faceted(broken(seed + 40, 17, [8.4, 7.6, 8.2], LUMP, [[66, 4, 44, 0.93], [140, 6, 38, 0.95]]), [{ dir: toward(66, 4), r: 2.2 }, { dir: toward(140, 6), r: 1.6 }], { ...look, middle: LUMP });
  return contact(big, small, 0.8).add(small);
};

export const asset = rock;
export const space = true;

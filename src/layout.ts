// Where everything is, and the air round it. Shared by the bake and the site.
import { type Out, type V, type Vec3, DEG, set } from './math.ts';

export type PlaceId = 'about' | 'experience' | 'projects' | 'awards' | 'contact';
export interface Air {
  /** sky colours from the horizon up, 0..1 */
  low: Vec3;
  mid: Vec3;
  top: Vec3;
  /** haze per unit near the ground */
  haze: number;
  /** height above the ground at which it has thinned away */
  height: number;
}
export interface Place {
  id: PlaceId;
  /** where it is, and where it goes on screens that are taller than wide */
  pos: Vec3;
  tall: Vec3;
  /** the ball the visitor thinks of as the place */
  radius: number;
  /** how far above its middle its name hangs */
  top: number;
  air?: Air;
  /** what is there goes by its own names, from everywhere, instead of the name of the place */
  open?: true;
  /** light its edge catches: colour and strength */
  rim: [number, number, number, number];
}

const hex = (c: number): Vec3 => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

export const SUN: Vec3 = [-900, 500, 700];

/**
 * The visitor comes in at the origin, looking down -Z, and sees all of it at once: every body there is holds something to
 * read and turns its good side this way. The work is in the middle: the metronome of the current job, with the
 * projects going round it. Up is +Y everywhere.
 */
export const PLACES: readonly Place[] = [
  { id: 'about', pos: [-215, -112, -330], tall: [-78, -142, -285], radius: 58, top: 72, air: { low: hex(0xfad0a5), mid: hex(0x93cbbe), top: hex(0x3e8d93), haze: 0.011, height: 34 }, rim: [0.99, 0.82, 0.66, 0.85] },
  { id: 'experience', pos: [0, 10, -256], tall: [0, 22, -285], radius: 62, top: 46, open: true, rim: [0.7, 0.9, 0.86, 0.3] },
  { id: 'projects', pos: [0, 10, -256], tall: [0, 22, -285], radius: 125, top: 46, open: true, rim: [1, 0.78, 0.8, 0.8] },
  { id: 'awards', pos: [286, 50, -415], tall: [88, 166, -330], radius: 50, top: 52, rim: [1, 0.86, 0.55, 0.5] },
  { id: 'contact', pos: [134, -74, -214], tall: [92, -106, -240], radius: 12, top: 26, rim: [0.75, 0.9, 1, 0.45] },
];

/**
 * The projects go round the metronome. `dip` is how far their ring leans toward the visitor, `period` the seconds of a
 * round, and `slot` the spot where a world waits while someone visits it. Degrees count from the right by the near side
 * to the left.
 */
export const RING = { radius: 104, dip: 20, period: 210, slot: 137 };
/** A spot on the ring, from the middle of the place. */
export const ringAt = <T extends Out>(out: T, deg: number): T => {
  const across = Math.cos(deg * DEG) * RING.radius;
  const near = Math.sin(deg * DEG) * RING.radius;
  return set(out, across, -near * Math.sin(RING.dip * DEG), near * Math.cos(RING.dip * DEG));
};

/** How far a point, given from the middle of the place, is from the line they go round on. */
export const offRing = (p: V): number => {
  const s = Math.sin(RING.dip * DEG);
  const c = Math.cos(RING.dip * DEG);
  return Math.hypot(Math.hypot(p[0], p[2] * c - p[1] * s) - RING.radius, p[1] * c + p[2] * s);
};

export const placeOf = (id: string): Place => {
  const p = PLACES.find((q) => q.id === id);
  if (!p) throw new Error(`no place called ${id}`);
  return p;
};
/** Whether two places are one group to the visitor: Tempo and the projects are, for these go round it. */
export const together = (a: string, b: string): boolean => String(placeOf(a).pos) === String(placeOf(b).pos);

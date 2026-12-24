// One puff of gas from a nozzle: a few round lumps pressed together, about one unit across. The dips between them are
// shallow, so the outline runs round the whole and hardly a line falls inside it, however small it is drawn.
import { type Vec3, dist, mad, norm } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';

/** The solid with twenty sides. Split once and blown up it is a ball of even triangles, round with few of them. */
const G = (1 + Math.sqrt(5)) / 2;
const CORNERS: readonly Vec3[] = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]];
const FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const bead = (at: Vec3, r: number): Mesh => {
  const m = new Mesh();
  for (const p of CORNERS) m.vertex(...p);
  for (const [a, b, c] of FACES) m.tri(a, b, c, C.suit, 75);
  return m.divide().warp((p) => mad([0, 0, 0] as Vec3, at, norm([0, 0, 0] as Vec3, p), r));
};

const LUMPS: readonly [Vec3, number][] = [
  [[0.02, 0.22, 0.04], 0.27],
  [[0.21, 0.05, 0.12], 0.26],
  [[-0.2, 0.08, 0.12], 0.27],
  [[0.0, -0.08, 0.22], 0.26],
  [[-0.16, -0.17, 0.0], 0.26],
  [[0.12, -0.2, 0.0], 0.26],
  [[0.16, 0.06, -0.17], 0.27],
  [[-0.12, 0.07, -0.19], 0.27],
];
export const puff = (): Mesh => {
  const m = new Mesh();
  LUMPS.forEach(([at, r], i) => {
    const deep = (p: Vec3): number => Math.max(...LUMPS.map(([q, s], j) => (i === j ? -1 : s - dist(p, q))));
    // what lies well inside another lump is never seen, and in the dips the pen is lifted
    const lump = bead(at, r).keep((p) => deep(p) < 0.07);
    for (let f = 0; f < lump.triangles; f += 1) if (deep(lump.center(f)) > -0.025) lump.o[f] = 0;
    m.add(lump);
  });
  return m.glow(0.4);
};

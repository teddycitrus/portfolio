// Shelves for the relics: broken pieces of the rind, still showing its bands on their edge.
import { type Vec3, dot, norm } from '../../../../src/math.ts';
import { type Color, Mesh, blend } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import type { Vec2 } from '../../shapes.ts';
import { type Side, cutGem } from './crystal.ts';

/** A flat side by its direction and a point on it. */
export const side = (n: Vec3, at: Vec3, color: Color = C.bone): Side => {
  const u = norm([0, 0, 0] as Vec3, n);
  return { n: u, d: dot(u, at), color };
};
/** The bands of the rind, from the top down: thickness and colour. */
export const RIND: readonly [number, Color][] = [
  [0.75, C.bone],
  [0.38, C.amethystPale],
  [0.55, C.crustPale],
  [1.3, C.ochre],
  [99, C.umber],
];
/** A shelf in the hollow: pale on top, dark as the wall it grows from below. */
const SHELF: readonly [number, Color][] = [
  [0.7, C.bone],
  [0.4, C.amethystPale],
  [1.1, C.amethyst],
  [99, blend(C.amethystDeep, C.amethyst, 0.35)],
];
/** Paints the bands into a mesh, `depth` being how far below the old surface a point lies. Faces outside `where` stay as they are. */
export const banded = (m: Mesh, depth: (p: Vec3) => number, bands = RIND, where: (p: Vec3) => boolean = () => true): Mesh => {
  let d = 0;
  for (const [t] of bands.slice(0, -1)) {
    const at = (d += t);
    m.cut((p) => depth(p) - at, { where });
  }
  for (let f = 0; f < m.triangles; f += 1) {
    const c = m.center(f);
    if (!where(c)) continue;
    const at = depth(c);
    let sum = 0;
    const color = bands.find(([t]) => at < (sum += t))?.[1] ?? C.umber;
    m.c[f * 3] = m.c[f * 3 + 1] = m.c[f * 3 + 2] = color;
  }
  return m;
};

/**
 * A shelf with its top at y = 0. `top` is its outline seen from above (x, z); it narrows downward and runs into the wall
 * at `root`, where it is `foot` times as wide. No lines are drawn where `bare` says so.
 */
export const shelf = (top: readonly Vec2[], root: Vec3, seed: number, { foot = 0.6, bare = () => false }: { foot?: number; bare?: (p: Vec3) => boolean } = {}): Mesh => {
  const rand = rng(seed);
  const m = new Mesh();
  const n = top.length;
  const mid = top.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n] as Vec2, [0, 0] as Vec2);
  const deep = Math.min(root[1], -4);
  // toward the root on the level, across that, and the foot's own "outward", which turns up where the root lies sideways
  const [gx, gz] = [root[0] - mid[0], root[2] - mid[1]];
  const level = Math.hypot(gx, gz) || 1;
  const [ax, az] = [gx / level, gz / level];
  const l = Math.hypot(level, root[1]);
  const turned: Vec3 = [(ax * -root[1]) / l, level / l, (az * -root[1]) / l];
  // height, size, how far toward the root, how far turned to it
  const rows: [y: number, size: number, pull: number, turn: number][] = [[0, 0.95, 0, 0], [-0.4, 1, 0, 0], [-1.5, 0.92, 0.03, 0], [deep * 0.5, 0.7, 0.3, 0.4], [root[1], foot, 1, 1]];
  const rough = top.map(() => [rand() - 0.5, rand() - 0.5, rand() - 0.5]);
  const rings = rows.map(([y, size, pull, turn], j) =>
    top.map(([x, z], i) => {
      const k = size + (j > 1 ? rough[i][j % 3] * 0.18 : j === 1 ? rough[i][0] * 0.04 : 0);
      const sag = j === 2 || j === 3 ? rough[i][(j + 1) % 3] * 1.2 : 0;
      const [dx, dz] = [(x - mid[0]) * k, (z - mid[1]) * k];
      const [along, over] = [dx * ax + dz * az, dz * ax - dx * az];
      const o: Vec3 = [ax * (1 - turn) + turned[0] * turn, turned[1] * turn, az * (1 - turn) + turned[2] * turn];
      // the foot stays below the top, out of sight behind it
      const low = j > 2 ? -1.6 : 0;
      return m.vertex(mid[0] + gx * pull - az * over + o[0] * along, Math.min(low, y + sag + o[1] * along), mid[1] + gz * pull + ax * over + o[2] * along);
    }),
  );
  for (let j = 1; j < rings.length; j += 1)
    for (let i = 0; i < n; i += 1) {
      const k = (i + 1) % n;
      const [a, b, c, d] = [rings[j][i], rings[j][k], rings[j - 1][k], rings[j - 1][i]];
      if ((i + j) % 2) m.quad(b, a, d, c, C.bone, 0);
      else m.quad(a, d, c, b, C.bone, 0);
    }
  for (let i = 1; i < n - 1; i += 1) m.tri(rings[0][0], rings[0][i + 1], rings[0][i], C.bone, 0).tri(rings[4][0], rings[4][i], rings[4][i + 1], C.bone, 0);
  // the two caps wind the other way round from the sides
  return banded(outward(m), (p) => -p[1], SHELF).ink({ angle: 24, w: 0.65, where: (p) => !bare(p) });
};
/** Positive when the faces of a closed mesh look outward. */
const volume = (m: Mesh): number => {
  let v = 0;
  for (let f = 0; f < m.triangles; f += 1) {
    const [p, q, r] = [0, 1, 2].map((i) => m.at(m.t[f * 3 + i]));
    v += p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
  }
  return v / 6;
};
export const outward = (m: Mesh): Mesh => (volume(m) < 0 ? m.flip() : m);

const TOP: Vec2[] = [[5.8, 0.4], [5, 2.6], [2.6, 3.9], [-0.6, 3.6], [-3.6, 4], [-5.7, 2], [-6, -1.4], [-3.4, -3.8], [1, -4.2], [4.6, -3]];
export const asset = (): Mesh => shelf(TOP, [8, -8, -8], 3).move(0, 9, 0);
export const space = true;
export { cutGem };

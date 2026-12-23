// What grows round the light in the geode: golden points along the edge of the cleft, and amethyst beyond them, warm on
// the sides that face it. A few more golden points stand in the room at the back. All in the cavity's axes.
import { type Vec3, DEG, clamp, dist, dot, norm, sub } from '../../../../src/math.ts';
import { type Bvh, contact } from '../../bvh.ts';
import { type Color, Mesh, blend } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import type { Vec2 } from '../../shapes.ts';
import { point } from './crystal.ts';
import { CLEFT, DEN, LIGHT, fromRear } from './stone.ts';

/** From the hot middle outward. */
const RAMP: readonly [number, Color][] = [
  [0, C.hot],
  [4.5, C.hot],
  [8, C.gold],
  [15, C.lamp],
];
const heat = (d: number): Color => {
  for (let i = 1; i < RAMP.length; i += 1) if (d < RAMP[i][0]) return blend(RAMP[i - 1][1], RAMP[i][1], (d - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]));
  return C.lamp;
};
interface Grown {
  r: number;
  h: number;
  seed: number;
  /** degrees off the wall's normal, on which bearing (0 up, 90 right) */
  lean: number;
  at: number;
}
/** A crystal growing out along +z from the origin, its root sunk in. */
const grown = ({ r, h, seed, lean, at }: Grown): Mesh => point({ r, h, seed, tip: 1.8 }).move(0, -r * 0.7, 0).turnX(90 + lean).turnZ(180 - at);
/** A golden one: pale at the root, deeper outward, `size` being how far the heat reaches. */
const golden = (g: Grown, size = 1): Mesh => {
  const p = grown(g);
  p.paint((q, n) => blend(heat(Math.hypot(...q) / size + 2.5), C.pennant, clamp(0.35 - 0.5 * n[1] - 0.35 * n[2], 0, 0.75)));
  return p.ink({ angle: 12, w: 0.4, where: (q) => Math.hypot(...q) > 1.5 * size }).glow(1).outline(0.5);
};

/** `stone` is the geode and `tree` the same for rays. */
export const heart = (stone: Mesh, tree: Bvh): Mesh => {
  const rand = rng(23);
  const hit = (o: Vec3, d: Vec3): Vec3 => {
    const t = Math.max(0, tree.ray(o, d, 60));
    return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  };
  /** The back wall behind a point given from the middle of the light. */
  const wall = (x: number, y: number): Vec3 => hit([LIGHT[0] + x, LIGHT[1] + y, 6], [0, 0, -1]);
  const m = new Mesh();
  // golden points rooted at corners of the cleft, leaning away from it
  const gold: [corner: number, r: number, h: number, lean: number][] = [
    [1, 0.95, 5.6, 48], [4, 1.25, 7.4, 44], [6, 1.05, 5.4, 40], [8, 0.8, 3.8, 34], [11, 0.85, 4.2, 38], [13, 1.15, 6.4, 44], [15, 1.35, 8.6, 50], [17, 0.9, 5, 46],
  ];
  gold.forEach(([corner, r, h, lean], i) => {
    const [x, y] = CLEFT[corner];
    m.add(golden({ r, h, lean, seed: 200 + i, at: Math.atan2(x, y * 0.7 + 1.2) / DEG }).move(...wall(x * 1.15, y * 1.05)));
  });
  // at the back: place on the floor, bearing
  const small: [Vec2, number, number, number, number][] = [
    [[0.5, 2.6], 0.95, 6, 24, 40], [[-0.6, 3.6], 0.6, 3.8, 34, 350], [[1, 0.8], 0.55, 3, 40, 95], [[-3.2, -2.8], 0.75, 4.4, 30, 235], [[-2.6, -4.4], 0.5, 2.8, 36, 190],
  ];
  const o = fromRear([0, 0, 0]);
  const turned = (q: Vec3): Vec3 => sub([0, 0, 0] as Vec3, fromRear(q), o);
  small.forEach(([[x, y], r, h, lean, at], i) => {
    const root = hit(fromRear([x, y, DEN[2]]), turned([0, 0, -1]));
    m.add(golden({ r, h, lean, at, seed: 230 + i }, 0.7).warp(turned).move(...root));
  });

  // amethyst round the light: a few tufts of three with gaps between them
  const warm = new Mesh();
  const tufts: [at: number, out: number, size: number][] = [[24, 8.2, 1], [74, 6.6, 1.15], [122, 7.6, 0.9], [168, 8.4, 0.95], [226, 7.4, 1.1], [282, 6.6, 0.95], [334, 8.4, 1.15]];
  const three: [at: number, out: number, r: number, h: number, lean: number][] = [[0, 0, 1.25, 7.2, 46], [13, -1.1, 0.85, 4.4, 40], [-11, 1.4, 0.8, 3.6, 58]];
  tufts.forEach(([about, far, size], i) =>
    three.forEach(([turn, more, thick, tall, lean], j) => {
      const at = about + (i % 2 ? -turn : turn) + (rand() - 0.5) * 5;
      const [r, h, away] = [thick * size, tall * size * (0.88 + rand() * 0.24), far + more];
      // the ring is taller than wide, as the cleft is
      const root = wall(Math.sin(at * DEG) * away, Math.cos(at * DEG) * (away + 3));
      const p = grown({ r, h, at, seed: 300 + i * 3 + j, lean: lean + (rand() - 0.5) * 8 }).ink({ angle: 12, w: 0.55 }).move(...root);
      for (let f = 0; f < p.triangles; f += 1) {
        const c = p.center(f);
        const to = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, [LIGHT[0], LIGHT[1], LIGHT[2] + 3], c));
        const lit = clamp(dot(p.faceNormal(f), to) * 1.5) * clamp(1.25 - dist(c, LIGHT) / 15);
        if (lit < 0.12) continue;
        // rose at the root, pale toward the tip
        for (let k = 0; k < 3; k += 1) {
          const y = clamp(dist(p.at(p.t[f * 3 + k]), root) / (h * 0.7));
          p.c[f * 3 + k] = blend(p.c[f * 3 + k], blend(C.deepRose, lit > 0.6 ? C.lampPale : C.rose, y), 0.4 + lit * 0.6);
        }
        p.g[f] = clamp(lit * 1.2);
      }
      warm.add(p);
    }),
  );
  return m.add(contact(warm, stone, 0.6));
};

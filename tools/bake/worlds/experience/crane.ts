// Dock crane: a portal that straddles the deck, and on it a slim tower with a long arm with round holes, like the old
// hammerhead cranes. The deck is y = 0 and runs along X, the arm points to +Z. Portal, crane and trolley are parts of
// their own, so the arm can point anywhere while the legs stay square on the deck.
import type { Vec3 } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, arch, ball, bar, box, circle, extrude, lathe, rounded, shift, tube } from '../../shapes.ts';
import { strap } from './strap.ts';

/** Underside of the arm, where the trolley runs. */
export const RAIL = 8.6;

/** Portal seen along the track: two legs under a round arch. */
const portal = (): Vec2[] => {
  const inner = arch(2.1, 2.75, 0, 7).slice(2);
  return [[-1.62, 0], [-1.05, 0], ...inner.reverse(), [1.05, 0], [1.62, 0], [1.2, 3.5], [-1.2, 3.5]];
};

export const stand = (): Mesh => {
  const m = new Mesh();
  const side = extrude(portal(), 0.42, C.steel, { bevel: 0.05, smooth: 30 }).ink({ angle: 60, w: 0.7 }).turnY(90);
  m.add(side.clone().move(-1.15, 0, 0), side.clone().move(1.15, 0, 0));
  for (const x of [-1.15, 1.15]) for (const z of [-1.33, 1.33]) m.add(box(1.0, 0.42, 0.56, C.burnt).ink({ angle: 40, w: 0.5 }).move(x, 0, z));
  return m.add(extrude(rounded(3.1, 2.7, 0.35, 3), 0.34, C.mint, { bevel: 0.05 }).turnX(-90).ink({ angle: 60, w: 0.7 }).move(0, 3.6, 0));
};

export const crane = (): Mesh => {
  const m = lathe([[0, 3.75], [1.05, 3.75], [1.05, 4.0], [0.85, 4.2], [0, 4.2]], 20, C.steel, { smooth: 30 }).ink({ angle: 40, w: 0.6 });
  // tower, with its braces drawn on
  const tower = lathe([[0, 4.1], [0.88, 4.1], [0.62, RAIL], [0, RAIL]], 4, C.mintPale, { from: 45, smooth: 0 }).ink({ angle: 40, w: 0.7 });
  const w = (y: number): number => (0.88 - ((y - 4.1) / (RAIL - 4.1)) * 0.26) / Math.SQRT2;
  const bays = [4.35, 5.7, 7.0, 8.2];
  for (let turn = 0; turn < 4; turn += 1) {
    const face = new Mesh();
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = [bays[i], bays[i + 1]];
      const s = i % 2 ? 1 : -1;
      face.line([[-s * w(a) * 0.86, a, w(a) + 0.01], [s * w(b) * 0.86, b, w(b) + 0.01]], { w: 0.5, taper: 0 });
      face.line([[-w(b), b, w(b) + 0.01], [w(b), b, w(b) + 0.01]], { w: 0.5, taper: 0 });
    }
    tower.add(face.turnY(turn * 90));
  }
  m.add(tower);
  // the arm: a plate with holes that shrink toward its tip
  const beam: Vec2[] = [[-3.7, RAIL], [9.6, RAIL], [9.6, RAIL + 0.32], [1.2, RAIL + 1.05], [-1.0, RAIL + 1.05], [-3.7, RAIL + 0.75]];
  const holes = [[-1.75, 0.27], [1.6, 0.31], [2.7, 0.28], [3.7, 0.25], [4.6, 0.22], [5.4, 0.19], [6.1, 0.17], [6.75, 0.14]].map(([z, r]) => shift(circle(r, 10), z, RAIL + (z > 0 ? 0.52 - (z - 1.2) * 0.041 : 0.46)));
  m.add(extrude(beam, 0.5, C.mint, { holes, smooth: 40 }).ink({ angle: 60, w: 0.65 }).turnY(-90));
  m.add(box(0.86, 0.12, 13.3, C.steel).ink({ angle: 40, w: 0.5 }).move(0, RAIL - 0.12, 2.95));
  // counterweight, stays, driver's cab
  m.add(extrude(rounded(1.5, 1.5, 0.25, 3), 1.35, C.burnt, { bevel: 0.08 }).ink({ angle: 60, w: 0.7 }).turnY(90).move(0, RAIL + 0.35, -3.6));
  const top: Vec3 = [0, RAIL + 2.9, 0];
  m.add(bar([-0.3, RAIL + 1, 0], top, 0.08, 5, C.steel), bar([0.3, RAIL + 1, 0], top, 0.08, 5, C.steel));
  m.add(bar(top, [0, RAIL + 0.55, 7.2], 0.05, 4, C.steel), bar(top, [0, RAIL + 0.8, -3.0], 0.05, 4, C.steel));
  m.add(ball(0.26, 12, 8, C.orange).glow(1).move(0, RAIL + 3.1, 0));
  const cab = extrude(rounded(1.3, 1.35, 0.22, 3), 1.15, C.bone, { bevel: 0.06 }).ink({ angle: 60, w: 0.65 });
  for (const s of [-1, 1]) cab.add(extrude(rounded(0.8, 0.55, 0.12, 2), 0.04, C.lampPale, { smooth: 0 }).glow(0.9).ink({ angle: 40, w: 0.5, where: (p) => p[2] > 0 }).move(0, 0.12, 0.575).turnY(s > 0 ? 0 : 180));
  m.add(cab.move(1.12, RAIL - 1.05, 0.1));
  return m;
};

/** Trolley with its cable; the origin is on the rail. It carries a hook, or the next plank for a hull in two slings. */
export const trolley = (plank = false): Mesh => {
  const drop = plank ? 2.0 : 2.6;
  const m = box(0.95, 0.34, 1.05, C.orange).ink({ angle: 40, w: 0.6 }).move(0, -0.36, 0);
  for (const s of [-1, 1]) m.add(bar([s * 0.16, -0.3, 0], [s * 0.1, -drop, 0], 0.035, 4, C.steel));
  m.add(extrude(circle(0.3, 12), 0.3, C.orange, { smooth: 40 }).ink({ angle: 60, w: 0.5 }).move(0, -drop - 0.15, 0));
  if (!plank) {
    const hook: Vec3[] = [[0, -drop - 0.4, 0], [0, -drop - 0.62, 0], [0.15, -drop - 0.8, 0], [0.14, -drop - 1.02, 0], [-0.06, -drop - 1.1, 0], [-0.2, -drop - 0.96, 0]];
    return m.add(tube(hook, (t) => 0.075 - t * 0.035, 5, C.steel));
  }
  // a sprung plank, bent like the hull it is meant for
  const low = -drop - 2.3;
  const bend = (x: number): number => low + 0.09 * x * x;
  for (const s of [-1, 1]) m.add(bar([0, -drop - 0.4, 0], [s * 1.5, bend(1.5), 0], 0.035, 4, C.steel));
  return m.add(strap(Array.from({ length: 8 }, (_, i): Vec3 => [i - 3.5, bend(i - 3.5), 0]), [0, 0, 1], 0.95, 0.14, C.mint, { ink: 0.6 }));
};

export const parts = (): Part[] => [
  { name: 'dock-stand', mesh: stand() },
  { name: 'dock-crane', mesh: crane() },
  { name: 'dock-trolley', mesh: trolley(true), pos: [0, RAIL - 0.12, 6.4], motion: { kind: 'slide', axis: [0, 0, 1], amount: 2, period: 45 } },
];
export const space = true;

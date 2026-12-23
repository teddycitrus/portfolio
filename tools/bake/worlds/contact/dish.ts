// The radio dish: a stepped pier with a ladder, and a head that turns on it: yoke, bowl on ribs, gear arc and
// counterweights, and the receiver on three legs. The ground is y = 0; the bowl looks up and out along +Z.
import { type Vec3, DEG } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, bar, circle, curve2, drum, extrude, lathe, rounded, torus } from '../../shapes.ts';

/** Top of the pier, where the head turns. */
export const TURN = 2.5;
/** Height of the elevation axle over that, and how far the bowl is raised above the horizon. */
export const AXLE = 2.75;
export const RAISED = 48;
/** The bowl: radius, focal length, and distance from the axle to its deepest point. */
const [BOWL, FOCUS, SEAT] = [7, 5, 1.45];
const curve = (r: number): number => SEAT + (r * r) / (4 * FOCUS);

export const pier = (): Mesh => {
  const m = lathe(
    [[0, 0], [3.0, 0], [3.0, 0.32], [2.86, 0.44], [2.4, 0.44], [2.4, 0.84], [2.26, 0.96], [1.72, 0.96], [1.42, 2.06], [2.05, 2.16], [2.05, TURN - 0.06], [1.99, TURN], [0, TURN]],
    26,
    [C.dish, C.dish, C.dish, C.dish, C.dish, C.dish, C.dish, C.dish, C.glacier, C.glacier, C.glacier, C.glacier],
    { smooth: 30 },
  ).ink({ angle: 38, w: 0.75, where: (p) => [0, 0.44, 0.96, 2.16, TURN].some((y) => Math.abs(p[1] - y) < 0.01) });
  // ladder up to the turning ring
  const ladder = new Mesh();
  const at = (k: number): Vec3 => [0, 0.42 + k * 2.3, 2.66 - k * 0.42];
  for (const s of [-1, 1]) {
    const [a, b] = [at(0), at(1.08)];
    ladder.add(bar([s * 0.24, a[1], a[2]], [s * 0.24, b[1], b[2]], 0.05, 4, C.mast));
  }
  for (let i = 0; i < 7; i += 1) {
    const [, y, z] = at(0.08 + i * 0.145);
    ladder.add(bar([-0.24, y, z], [0.24, y, z], 0.04, 3, C.mast));
  }
  return m.add(ladder.smooth(0).turnY(16));
};

/** Side view of one arm of the yoke: broad at the foot, round where it holds the axle. */
const arm = (): Vec2[] => {
  const head = circle(0.8, 14).slice(0, 8).map(([z, y]): Vec2 => [z, y + AXLE]);
  return [[-1.22, 0.38], [1.22, 0.38], [1.14, 0.85], [0.92, 1.6], ...head, [-0.92, 1.6], [-1.14, 0.85]];
};

const yoke = (): Mesh => {
  const m = lathe([[0, 0.02], [2.4, 0.02], [2.4, 0.32], [2.28, 0.42], [0, 0.42]], 26, C.ice, { smooth: 30 }).ink({ angle: 45, w: 0.7 });
  const side = extrude(arm(), 0.46, C.ice, { bevel: 0.06, smooth: 0 }).ink({ angle: 60, w: 0.7 }).turnY(-90);
  for (const s of [-1, 1]) {
    m.add(side.clone().move(s * 1.72, 0, 0));
    m.add(drum(0.5, 0.42, 0.24, 16, C.dish).ink({ angle: 45, w: 0.6 }).turnZ(-90 * s).move(s * 1.95, AXLE, 0));
  }
  return m.add(drum(0.34, 0.34, 3.5, 10, C.glacier).smooth(0).turnZ(90).move(1.75, AXLE, 0));
};

/** Toothed arc that raises the bowl, on the outer side of an arm. */
const gear = (): Mesh => {
  const [from, to, teeth] = [168, 318, 15];
  const outer: Vec2[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const step = (to - from) / teeth;
    for (const [k, r] of [[0, 1.8], [0.24, 2.06], [0.6, 2.06], [0.84, 1.8]]) {
      const a = (from + (i + k) * step) * DEG;
      outer.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }
  const inner = Array.from({ length: 11 }, (_, i): Vec2 => { const a = (to - ((to - from) * i) / 10) * DEG; return [Math.cos(a) * 1.46, Math.sin(a) * 1.46]; });
  const m = extrude([...outer, ...inner], 0.26, C.mast, { smooth: 0 }).ink({ angle: 60, w: 0.5, where: (p) => p[2] > 0 });
  // spokes to the axle
  for (const a of [172, 243, 314]) m.add(extrude([[0.2, -0.13], [1.56, -0.1], [1.56, 0.1], [0.2, 0.13]], 0.2, C.mast, { smooth: 0 }).ink({ angle: 60, w: 0.5, where: (p) => p[2] > 0 }).turnZ(a));
  return m.turnY(-90).move(-2.24, AXLE, 0);
};

const bowl = (): Mesh => {
  const steps = [1.0, 2.6, 3.8, 4.9, 6.0, BOWL];
  const lip = curve(BOWL);
  const back = [6.6, 4.4, 1.4].map((r): Vec2 => [r, curve(r) - 0.24]);
  // from the back of the hub round the rim and down into the bowl
  const m = lathe(
    [[0, SEAT - 0.3], ...back.slice().reverse(), [BOWL + 0.14, lip - 0.2], [BOWL + 0.16, lip + 0.1], [BOWL, lip + 0.12], ...steps.slice(0, -1).reverse().map((r): Vec2 => [r, curve(r)]), [0, SEAT]],
    40,
    [C.ice, C.icePale, C.icePale, C.icePale, C.frost, C.frost, C.dish, C.dish, C.dish, C.dish, C.dish, C.icePale],
    { smooth: 26 },
  );
  m.ink({ angle: 50, w: 0.8, where: (p) => p[1] > lip });
  // panels: rings and seams
  const on = (r: number, a: number): Vec3 => [Math.sin(a) * r, curve(r) + 0.012, Math.cos(a) * r];
  for (const r of [1.0, 2.6, 4.9]) m.line(circle(r, r > 4 ? 40 : 20).map(([x, z]) => on(r, Math.atan2(x, z))), { w: r > 4 ? 0.55 : 0.45, closed: true });
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    m.line([1.0, 2.6, 4.9].map((r) => on(r, a)), { w: 0.42, taper: 0 });
  }
  for (let i = 0; i < 24; i += 1) m.line([4.9, 6.95].map((r) => on(r, ((i + 0.5) / 24) * Math.PI * 2)), { w: 0.42, taper: 0 });
  // ribs behind, on a hub, tied by a hoop; no ink where they touch the bowl, it would show through
  const rib = extrude([[1.2, 0.42], [4.3, curve(4.3) - 0.95], [6.55, curve(6.55) - 0.32], [6.5, curve(6.5) - 0.2], [4.3, curve(4.3) - 0.2], [1.2, curve(1.2) - 0.2]], 0.12, C.ice, { smooth: 0 }).ink({ angle: 60, w: 0.5, where: (p) => p[1] < curve(p[0]) - 0.32 });
  m.add(rib.ring(12, 15));
  m.add(torus(4.35, 0.1, 24, 4, C.glacier).move(0, curve(4.3) - 0.9, 0));
  return m.add(drum(1.36, 1.5, 1.05, 18, C.glacier).ink({ angle: 45, w: 0.7, where: (p) => p[1] < 0.5 }).move(0, 0.34, 0));
};

const receiver = (): Mesh => {
  const m = lathe([[0, -0.75], [0.24, -0.75], [0.5, -0.2], [0.5, 0.45], [0.36, 0.6], [0, 0.6]], 16, [C.mast, C.mast, C.frost, C.glacier, C.glacier], { smooth: 30 }).ink({ angle: 45, w: 0.65, colors: true }).move(0, SEAT + FOCUS, 0);
  for (let i = 0; i < 3; i += 1) {
    const a = (i * 120 + 60) * DEG;
    m.add(bar([Math.sin(a) * 4.9, curve(4.9), Math.cos(a) * 4.9], [Math.sin(a) * 0.4, SEAT + FOCUS + 0.1, Math.cos(a) * 0.4], 0.1, 6, C.mast));
  }
  return m;
};

const weights = (): Mesh => {
  const m = new Mesh();
  for (const s of [-1, 1]) m.add(extrude(curve2([[-0.2, 0.42], [-1.6, 0.3], [-2.7, 0.24]], 1).concat([[-2.7, -0.3], [-0.2, -0.42]]), 0.24, C.ice, { smooth: 0 }).ink({ angle: 60, w: 0.6 }).turnY(-90).move(s * 1.05, 0, 0));
  m.add(extrude(rounded(1.15, 1.2, 0.22, 2), 2.7, C.glacier, { bevel: 0.08, smooth: 0 }).ink({ angle: 60, w: 0.7 }).turnY(90).move(0, -0.03, -2.75));
  return m.turnX(16).move(0, AXLE, 0);
};

/** Everything that turns; the origin is the middle of the turning ring. */
export const head = (): Mesh => {
  const top = bowl().add(receiver()).turnX(90 - RAISED).move(0, AXLE, 0);
  return yoke().add(gear(), weights(), top);
};

export const parts = (): Part[] => [
  { name: 'contact-pier', mesh: pier() },
  { name: 'contact-dish', mesh: head(), pos: [0, TURN, 0], motion: { kind: 'swing', axis: [0, 1, 0], degrees: 10, period: 80 } },
];
export const space = true;
export const stop: StopView = { pos: [-11, 4, 17], look: [0, 6, 0], up: [0, 1, 0] };

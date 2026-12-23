// Whoever listens lives here: a round-backed cabin with a lit window, a mailbox with its flag up, and the mast.
// Each stands on y = 0; fronts face +Z.
import { type Vec3, DEG } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, arch, ball, bar, box, circle, extrude, lathe, offset, rounded, torus } from '../../shapes.ts';

/** Ink on the front rim only, for thin plates laid on a wall. */
const rim = (m: Mesh, z = 0, w = 0.6): Mesh => m.ink({ angle: 40, w, where: (p) => p[2] > z });

/** A box shaded flat, which costs a third of a smooth one. */
const slab = (w: number, h: number, d: number, color: number): Mesh => box(w, h, d, color).smooth(0);

export const cabin = (): Mesh => {
  const [wide, tall, deep] = [2.9, 2.7, 3.0];
  const wall = arch(wide, tall, 0, 7);
  const m = extrude(wall, deep, C.dish, { smooth: 30 }).ink({ angle: 60, w: 0.7 }).move(0, 0.16, 0);
  // the roof is a thick half shell that stands out over both ends
  const [outer, inner] = [offset(wall, 0.2), offset(wall, 0.02)].map((o) => o.filter((p) => p[1] > 1.02));
  const low: Vec2[] = [[outer[0][0], 0.98], ...outer, [outer[outer.length - 1][0], 0.98]];
  const under: Vec2[] = [[inner[inner.length - 1][0], 0.98], ...inner.slice().reverse(), [inner[0][0], 0.98]];
  m.add(extrude([...low, ...under], deep + 0.5, C.glacier, { smooth: 30 }).ink({ angle: 60, w: 0.7 }).move(0, 0.16, 0));
  m.add(extrude(rounded(wide + 0.5, deep + 0.5, 0.3, 2), 0.18, C.ice, { smooth: 0 }).turnX(-90).move(0, 0.09, 0).ink({ angle: 60, w: 0.7 }));
  const face = deep / 2;
  // round window with a cross bar, the one warm light on the rock
  const pane = extrude(circle(0.44, 14), 0.06, C.lamp, { smooth: 180 }).glow(1).outline(0);
  const frame = torus(0.47, 0.085, 16, 4, C.mast).turnX(90);
  const window = pane.add(frame, slab(0.05, 0.86, 0.05, C.mast).outline(0).move(0, -0.43, 0.03), slab(0.86, 0.05, 0.05, C.mast).outline(0).move(0, -0.025, 0.03));
  m.add(window.clone().move(0.62, 1.55, face + 0.02), window.clone().turnY(180).move(0, 1.6, -face - 0.02));
  // door, step and handle
  m.add(rim(extrude(arch(0.92, 1.72, 0, 6), 0.1, C.red, { smooth: 30 }), 0, 0.7).move(-0.62, 0.18, face + 0.05));
  m.add(ball(0.06, 6, 4, C.lampPale).outline(0).move(-0.32, 1.0, face + 0.13));
  m.add(slab(1.15, 0.16, 0.5, C.frost).ink({ angle: 40, w: 0.6 }).move(-0.62, 0, face + 0.5));
  // stove pipe
  const pipe = lathe([[0, 0], [0.15, 0], [0.15, 0.9], [0.28, 0.95], [0.28, 1.06], [0, 1.3]], 10, [C.mast, C.mast, C.glacier, C.glacier, C.glacier], { smooth: 30 }).ink({ angle: 50, w: 0.5 });
  return m.add(pipe.move(0.72, 2.45, -0.75));
};

/** Tin mailbox on a post, its flag raised: there is something in it. */
export const mailbox = (): Mesh => {
  const m = lathe([[0, 0], [0.3, 0], [0.3, 0.1], [0.09, 0.2], [0.085, 1.0], [0, 1.0]], 8, C.mast, { smooth: 30 }).ink({ angle: 50, w: 0.5 });
  const tin = extrude(arch(0.62, 0.72, 0, 6), 1.2, C.ice, { smooth: 30 }).ink({ angle: 60, w: 0.65 });
  tin.add(rim(extrude(offset(arch(0.62, 0.72, 0, 6), 0.05), 0.1, C.frost, { smooth: 30 }), 0, 0.65).move(0, 0, 0.62));
  tin.add(slab(0.2, 0.07, 0.08, C.mast).move(0, 0.42, 0.68));
  m.add(tin.move(0, 1.0, 0));
  // flag on the side toward +X
  const flag = slab(0.06, 0.86, 0.09, C.mast).add(slab(0.07, 0.32, 0.46, C.red).ink({ angle: 40, w: 0.6 }).move(0, 0.6, 0.18));
  return m.add(flag.move(0.36, 1.32, -0.12));
};

/** Mast with two cross trees and three stays, anchored where `foot` says; the lamp on its top is a part of its own. */
export const MAST = 12.6;
export const mast = (foot: (x: number, z: number) => Vec3 = (x, z) => [x, 0, z]): Mesh => {
  const m = lathe([[0, 0], [0.62, 0], [0.62, 0.22], [0.3, 0.42], [0.2, 0.5], [0.09, MAST], [0, MAST]], 9, [C.frost, C.frost, C.glacier, C.mast, C.mast, C.mast], { smooth: 40 }).ink({ angle: 50, w: 0.6 });
  const trees = new Mesh();
  for (const [y, w] of [[MAST - 1.5, 1.5], [MAST - 2.6, 2.1]]) {
    trees.add(bar([-w / 2, y, 0], [w / 2, y, 0], 0.05, 5, C.mast));
    for (const s of [-1, 1]) trees.add(bar([(s * w) / 2, y - 0.3, 0], [(s * w) / 2, y + 0.3, 0], 0.045, 4, C.mast));
  }
  m.add(trees.smooth(0).turnY(35));
  for (const a of [40, 160, 280]) {
    const p = foot(Math.sin(a * DEG) * 2.3, Math.cos(a * DEG) * 2.3);
    m.add(bar([0, MAST - 3.4, 0], p, 0.042, 4, C.mast).smooth(0), slab(0.36, 0.4, 0.36, C.glacier).turnY(a).move(p[0], p[1] - 0.22, p[2]));
  }
  return m.add(lathe([[0, MAST - 0.05], [0.2, MAST], [0.24, MAST + 0.12], [0, MAST + 0.12]], 8, C.glacier, { smooth: 30 }));
};
/** The red lamp, about its own middle. */
export const lamp = (): Mesh => ball(0.42, 14, 8, C.red).glow(1);
export const LAMP: Vec3 = [0, MAST + 0.46, 0];

export const asset = (): Mesh => cabin().add(mailbox().move(3.4, 0, 1.2), mast().move(-4.2, 0, 0), lamp().move(-4.2 + LAMP[0], LAMP[1], LAMP[2]));
export const space = true;

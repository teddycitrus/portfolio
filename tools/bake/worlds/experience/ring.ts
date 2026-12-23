// The ring everything is built on: a slim girder with a deck, made of equal pieces, each with one spoke to the hub.
// Pieces are modelled about the middle of the ring, with the middle of the piece toward +Z.
import { type Vec3, DEG } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, ball, lathe, loft } from '../../shapes.ts';

/** Radius of the ring to the middle of its deck, and how many equal pieces it is made of. */
export const RING = 26;
export const PIECES = 5;
const SPAN = 360 / PIECES;

/** A point of the ring: degrees round it, out from the middle of the deck, up from the deck. */
export const on = (deg: number, out: number, y: number): Vec3 => [Math.sin(deg * DEG) * (RING + out), y, Math.cos(deg * DEG) * (RING + out)];

/** Section through the girder, counter-clockwise from the keel: [out, up]. The kerb is only painted: a raised one throws a ragged shadow. */
const SECTION: readonly Vec2[] = [
  [-0.4, -1.7],
  [0.4, -1.7],
  [1.25, -1.0],
  [1.6, -0.5],
  [1.8, -0.45],
  [1.8, 0],
  [1.48, 0],
  [-1.48, 0],
  [-1.8, 0],
  [-1.8, -0.45],
  [-1.6, -0.5],
  [-1.25, -1.0],
  [-0.4, -1.7],
];
const PAINT = [C.orange, C.deepTeal, C.jade, C.mint, C.mint, C.mint, C.mintPale, C.mint, C.mint, C.mint, C.jade, C.deepTeal];

/** Lamp on a thin post, standing on the kerb. */
export const lamp = (h = 2.5): Mesh => {
  const m = lathe([[0, 0], [0.24, 0], [0.24, 0.14], [0.08, 0.3], [0.06, h], [0.2, h + 0.08], [0, h + 0.16]], 7, C.steel, { smooth: 30 });
  return m.add(ball(0.36, 12, 7, C.lampPale).glow(1).move(0, h + 0.46, 0));
};

/** Footbridge from the hub to the ring along +Z: a flat walk on a keel, narrower toward the ring. */
const spoke = (): Mesh => {
  const [from, to] = [1.6, RING - 1.7];
  const cut = (z: number, w: number, h: number): Vec3[] => [[-w, 0, z], [-w, -0.28, z], [0, -h, z], [w, -0.28, z], [w, 0, z]];
  const m = loft([cut(from, 0.95, 1.7), cut(from + 7, 0.8, 1.15), cut(to, 0.62, 0.75)], C.mint, { smooth: 0 });
  m.paint(C.mintPale, (_, n) => n[1] > 0.9).paint(C.jade, (_, n) => n[1] < -0.2);
  return m.ink({ angle: 30, w: 0.7, where: (p) => p[2] > from + 0.1 && p[2] < to - 0.1 });
};

export const piece = (): Mesh => {
  const n = 14;
  const m = lathe(SECTION.map(([out, y]): Vec2 => [RING + out, y]), n, PAINT, { sweep: SPAN, from: -SPAN / 2, smooth: 30 });
  m.ink({ angle: 35, w: 0.75, borders: false, colors: true });
  // joints between the plates
  for (let i = 0; i < 6; i += 1) {
    const a = -SPAN / 2 + (i * SPAN) / 6;
    for (const s of [-1, 1]) m.line([on(a, s * 1.48, 0.01), on(a, s * 1.81, 0.01), on(a, s * 1.81, -0.45)], { w: 0.5, taper: 0 });
    m.line([on(a, 1.48, 0.01), on(a, -1.48, 0.01)], { w: 0.45, taper: 0 });
  }
  // small lit windows in the outer side
  for (const a of [-29, -27, -25, 19, 21, 23]) {
    const pane = new Mesh();
    for (const [deg, y] of [[a, -0.36], [a + 0.95, -0.36], [a + 0.95, -0.12], [a, -0.12]]) pane.vertex(...on(deg, 1.815, y));
    m.add(pane.quad(0, 1, 2, 3, C.lampPale, 0).glow(1).outline(0).ink({ w: 0.5 }));
  }
  for (const a of [-24, 0, 24]) m.add(lamp().move(...on(a, -1.64, 0)));
  return m.add(spoke().turnY(SPAN / 2));
};

export const asset = (): Mesh => {
  const m = new Mesh();
  for (let i = 0; i < PIECES; i += 1) m.add(piece().turnY(i * SPAN));
  return m;
};
export const space = true;

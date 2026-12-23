// One berth of the dockyard: a quay on the outer side of the ring and two cradle arms that hold a hull from below.
// Every berth is the same; a new job only needs a ship of its own. Modelled like the ring pieces, about its middle.
import { type Vec3, DEG } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, curve2, curve3, extrude, lathe, rounded } from '../../shapes.ts';
import { RING } from './ring.ts';
import { strap } from './strap.ts';

/** The middle of the cradle, out from the middle of the deck and up. Arms stand `arm` to each side of it. */
export const BERTH = { out: 7.3, up: 1.1, arm: 3.5, inner: 2.78 };

/** Point on the cradle: degrees round from straight down, positive away from the ring. */
const cradle = (deg: number, r: number): Vec3 => [0, BERTH.up - Math.cos(deg * DEG) * r, BERTH.out + Math.sin(deg * DEG) * r];

const arm = (): Mesh => {
  const thick = (k: number): number => 0.34 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.08 + k * 0.92)) ** 0.8;
  const m = strap(Array.from({ length: 10 }, (_, i) => { const k = i / 9; return cradle(-64 + k * 134, BERTH.inner + thick(k) / 2); }), [1, 0, 0], 0.62, thick, C.steel, { ink: 0.7 });
  // neck from the girder
  const neck = curve3([[0, -1.05, 1.0], [0, -1.62, 2.7], [0, -2.05, 4.6], cradle(-8, BERTH.inner + 0.42)], 3);
  m.add(strap(neck, [1, 0, 0], (k) => 0.95 - 0.38 * k, (k) => 1.05 - 0.45 * k, C.jade, { ink: 0.7, ends: [false, false] }));
  // blocks laid against the hull
  const block = extrude(rounded(1.2, 0.95, 0.2, 1), 0.36, C.burnt, { smooth: 0 }).ink({ angle: 60, w: 0.5 }).turnX(-90);
  for (const deg of [-46, 46]) m.add(block.clone().turnX(-deg).move(...cradle(deg, BERTH.inner - 0.12)));
  return m;
};

export const berth = (): Mesh => {
  const m = new Mesh();
  for (const s of [-1, 1]) m.add(arm().move(s * BERTH.arm, 0, 0));
  // quay between the arms
  const side: Vec2[] = curve2([[2.5, 3.1], [2.3, 3.7], [1.7, 3.95]], 2);
  const quay: Vec2[] = [[-2.5, 1.7], [2.5, 1.7], ...side, ...side.map(([x, y]): Vec2 => [-x, y]).reverse()];
  m.add(extrude(quay, 0.4, C.bone, { smooth: 30 }).turnX(90).move(0, -0.2, 0).ink({ angle: 60, w: 0.7 }));
  const bollard = lathe([[0, 0], [0.32, 0], [0.32, 0.1], [0.2, 0.22], [0.2, 0.5], [0.4, 0.62], [0.4, 0.78], [0.2, 0.9], [0, 0.9]], 10, C.burnt, { smooth: 40 }).ink({ angle: 50, w: 0.5 });
  m.add(bollard.each([[-1.7, 0, 3.2], [1.7, 0, 3.2]]));
  return m.move(0, 0, RING);
};

/** Origin of a ship lying in the berth, in the axes of the ring piece. Ships are modelled along X. */
export const HOLD: Vec3 = [0, BERTH.up, RING + BERTH.out];

export const asset = (): Mesh => berth().move(0, 0, -RING);
export const space = true;

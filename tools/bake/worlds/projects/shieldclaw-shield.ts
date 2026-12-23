// The shield the claw holds: a domed heater with a brass rim, rivets, and a padlock for its boss.
import type { Vec3 } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, bar, circle, curve2, extrude, lathe, offset, rounded, torus, tube } from '../../shapes.ts';

/** Its middle in the plane of the claw. */
export const MIDDLE: Vec2 = [0.8, 5.6];

/** Right half of the outline from the middle of the top edge down to the point. */
const HALF: Vec2[] = [...curve2([[0, 4.15], [2, 3.95], [3.9, 3.8]], 2), ...curve2([[3.9, 3.8], [3.95, 1.6], [3.7, -0.4], [2.6, -2.5], [0, -4.6]], 3).slice(1)];
/** Counter-clockwise, from the point up the right side. */
const OUTLINE: Vec2[] = [...HALF.slice(1).reverse(), ...HALF.slice(0, -1).map(([x, y]): Vec2 => [-x, y])];

/** How far forward the face bulges. */
const dome = (x: number, y: number): number => 0.95 - 0.05 * x * x - 0.014 * y * y;
const on = ([x, y]: Vec2, z: number): Vec3 => [x, y, dome(x, y) + z];

/** Rings of points joined into a skin; a ring of one point closes it. */
const skin = (m: Mesh, rings: readonly (readonly Vec3[])[], color: number, smooth: number): void => {
  const n = Math.max(...rings.map((r) => r.length));
  const ids = rings.map((r) => {
    const own = r.map((p) => m.vertex(...p));
    return Array.from({ length: n }, (_, i) => own[i % own.length]);
  });
  for (let j = 1; j < ids.length; j += 1)
    ids[j].forEach((_, i) => {
      const k = (i + 1) % ids[j].length;
      m.quad(ids[j - 1][i], ids[j - 1][k], ids[j][k], ids[j][i], color, smooth);
    });
};
const shrink = (k: number): Vec2[] => (k ? offset(OUTLINE, -0.3).map(([x, y]) => [x * k, y * k + (1 - k) * 0.4]) : [[0, 0.4]]);

/** Foot of the band across the top. */
const BAND = 2.72;

export const shieldMesh = (): Mesh => {
  const m = new Mesh();
  const inner = offset(OUTLINE, -0.58);
  // face and back
  const rows = [1, 0.7, 0.35, 0].map(shrink);
  skin(m, rows.map((r) => r.map((p) => on(p, 0.18))), C.ringCream, 60);
  m.cut((p) => BAND - p[1], { inside: C.violet, w: 0.6 });
  skin(m, [...rows].reverse().map((r) => r.map((p) => on(p, -0.22))), C.ringRose, 60);
  // rim
  const rim: Vec3[][] = [inner.map((p) => on(p, -0.4)), OUTLINE.map((p) => on(p, -0.4)), OUTLINE.map((p) => on(p, 0.45)), inner.map((p) => on(p, 0.45))];
  skin(m, [...rim, rim[0]], C.brass, 20);
  m.line(rim[2], { w: 0.6, closed: true }).line(rim[3], { w: 0.6, closed: true });
  offset(OUTLINE, -0.29).forEach((p, i) => {
    if (i % 2 === 0) m.add(lathe([[0.2, -0.05], [0.16, 0.1], [0, 0.17]], 6, C.brassPale, { smooth: 180 }).turnX(90).move(...on(p, 0.45)));
  });
  // the padlock
  const lock = new Mesh();
  const bow = (r: number): Vec2[] => [[-r, 1], ...Array.from({ length: 11 }, (_, i): Vec2 => [-Math.cos((i / 10) * Math.PI) * r, 1.85 + Math.sin((i / 10) * Math.PI) * r]), [r, 1]];
  const shackle = tube(bow(1.12).map(([x, v]): Vec3 => [x, v, 0]), 0.33, 7, C.brassPale);
  for (const r of [0.8, 1.44]) shackle.line(bow(r).map(([x, v]): Vec3 => [x, v, 0.1]), { w: 0.7, taper: 0 });
  lock.add(shackle.move(0, 0, 0.05));
  lock.add(extrude(rounded(3.6, 2.7, 0.4, 2), 0.9, C.brass, { bevel: 0.16, smooth: 30 }).ink({ angle: 28, w: 0.6 }).move(0, 0, 0.1));
  lock.add(torus(0.86, 0.13, 16, 4, C.red).turnX(90).move(0, 0, 0.55));
  const hole: Vec2[] = [...circle(0.42, 12, -60).slice(0, 11).map(([a, b]): Vec2 => [a, b + 0.24]), [-0.4, -0.72], [0.4, -0.72]];
  lock.add(extrude(hole, 0.2, C.hollow, { smooth: 20 }).outline(0).ink({ angle: 60, w: 0.6, where: (p) => p[2] > 0 }).move(0, 0, 0.5));
  m.add(lock.scale(0.92, 0.92, 0.92).move(...on([0, -0.85], 0.4)));
  // battens on the back
  for (const [h, w] of [[2.0, 3.4], [-1.4, 2.8]]) for (const s of [-1, 1]) m.add(bar(on([0, h], -0.34), on([s * w, h], -0.34), 0.28, 4, C.plum).smooth(0));
  return m;
};

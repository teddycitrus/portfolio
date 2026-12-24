// The loose white tee under the hoodie, with its ribbed collar.
import { type Vec3, DEG, smooth } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { type Fold, Net, Skin, creased, folded, outward, round } from './body-cloth.ts';
import { TRUNK, both, teeSkin } from './body-plan.ts';

/** Height, front, side and back of the cloth, and how square the ring is. */
const ROWS: readonly [number, number, number, number, number][] = [
  [0.986, 0.127, 0.17, -0.135, 2.3], [1.03, 0.126, 0.168, -0.132, 2.3], [1.085, 0.122, 0.166, -0.13, 2.3], [1.14, 0.119, 0.166, -0.13, 2.3],
  [1.2, 0.119, 0.154, -0.132, 2.3], [1.26, 0.121, 0.144, -0.135, 2.4], [1.32, 0.12, 0.139, -0.137, 2.5], [1.38, 0.113, 0.139, -0.132, 2.5],
  [1.435, 0.099, 0.14, -0.118, 2.4],
];
const ANGLES = [0, 27, 52, 90, 132, 180, 228, 270, 308, 333];
/** The rib of the collar lies on a ring that is tilted forward. */
export const collar = (deg: number, r: number, up = 0): Vec3 => {
  const a = deg * DEG;
  const [z, y] = [Math.cos(a) * r, up];
  return [Math.sin(a) * r, 1.525 + y * Math.cos(20 * DEG) - z * Math.sin(20 * DEG), -0.005 + z * Math.cos(20 * DEG) + y * Math.sin(20 * DEG)];
};

/** Folds: [height above 0.9, angle], 0 in front, the left positive. */
const FOLDS: Fold[] = [
  { at: [[0.49, 44], [0.435, 28], [0.375, 13]], wide: 0.026, deep: 0.008, ink: 0.55 },
  { at: [[0.455, -47], [0.4, -32], [0.33, -22]], wide: 0.026, deep: 0.008, ink: 0.55 },
  { at: [[0.365, 44], [0.285, 28], [0.2, 18], [0.11, 15]], wide: 0.032, deep: 0.011, ink: 0.7 },
  { at: [[0.31, -44], [0.245, -31], [0.175, -22], [0.095, -20]], wide: 0.032, deep: 0.011, ink: 0.7 },
  { at: [[0.225, -7], [0.17, -3], [0.105, -5]], wide: 0.028, deep: 0.008, ink: 0.5 },
  { at: [[0.19, 50], [0.158, 34], [0.162, 20]], wide: 0.022, deep: 0.008, ink: 0.55 },
  { at: [[0.145, -50], [0.126, -37], [0.134, -25]], wide: 0.022, deep: 0.008, ink: 0.55 },
];

export const tee = (): Mesh => {
  const net = new Net();
  const ring = ([y, zf, xs, zb, k]: (typeof ROWS)[number], inset = 0, up = 0): number[] =>
    net.points(
      ANGLES.map((deg): Vec3 => {
        const [s, c] = [Math.sin(deg * DEG), Math.cos(deg * DEG)];
        const f = (Math.abs(s) ** k + Math.abs(c) ** k) ** (-1 / k);
        // a little shorter behind
        return [s * f * (xs - inset), y + up + 0.032 * Math.max(0, 1.03 - y) * 25 * (0.5 - 0.5 * c), c * f * ((c > 0 ? zf : -zb) - inset)];
      }),
    );
  const under = [ring(ROWS[0], 0.012, 0.02), ring(ROWS[0], 0.006, 0)];
  const rows = ROWS.map((r) => ring(r));
  // low at the sides, where the hoodie lies on it
  const shoulder = net.points(ANGLES.map((deg): Vec3 => {
    const p = collar(deg, 0.108);
    const side = Math.abs(Math.sin(deg * DEG));
    return [p[0] * 1.12, p[1] - 0.012 * (1 - 0.6 * side) - 0.03 * smooth(0.6, 0.95, side), p[2]];
  }));
  const neck = net.points(ANGLES.map((deg) => collar(deg, 0.086, -0.001)));
  net.weave([under[0], under[1], rows[0]], C.tee, { loop: true });
  net.weave([...rows, shoulder, neck], C.tee, { loop: true });
  // what the hoodie covers for good is left out
  const soft = folded(round(net), TRUNK, FOLDS, { where: (p) => p[1] > 1 && p[1] < 1.42, snap: 0.008 });
  const m = soft.mesh(80).keep((p) => p[2] > 0.02 || p[1] < 1.05 || p[1] > 1.43);
  const on = new Skin(m, TRUNK, 0.25);
  creased(m, on, FOLDS);
  on.line(m, [[0.102, -58], [0.1, -30], [0.1, 0], [0.1, 30], [0.102, 58]], { w: 0.35, taper: 0.1 });

  const rib = new Net();
  const turns = [0, 30, 60, 100, 140, 180, 220, 260, 300, 330];
  const loops = [[0.088, -0.004], [0.0885, 0.003], [0.075, 0.0085], [0.067, 0.008], [0.068, -0.004]].map(([r, up]) => rib.points(turns.map((deg) => collar(deg, r, up))));
  rib.weave([...loops, loops[0]], C.tee, { loop: true });
  m.add(outward(round(rib)).mesh(75));
  m.line([-125, -100, -75, -50, -25, 0, 25, 50, 75, 100, 125].map((deg) => collar(deg, 0.0902, 0.0022)), { w: 0.6, taper: 0.1 });
  for (let deg = -96; deg <= 96; deg += 8) m.line([collar(deg, 0.0855, 0.0062), collar(deg, 0.0755, 0.0095)], { w: 0.3, taper: 0 });
  return m.bind(both(teeSkin));
};

// Black cargo trousers: loose and straight, a pocket with a flap on each thigh, heaped up over the shoes.
import { type Vec3, mad, v3 } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { box } from '../../../shapes.ts';
import { type Fold, Net, type Pair, Skin, creased, folded, patch, round, strap } from './body-cloth.ts';
import { LEG, TRUNK, both, legSkin } from './body-plan.ts';

/** From the middle of the front round the left side to the middle of the back. */
const HIPS: Vec3[][] = [
  [[0, 1.062, 0.094], [0.056, 1.062, 0.091], [0.112, 1.062, 0.066], [0.15, 1.062, -0.008], [0.114, 1.062, -0.08], [0.058, 1.062, -0.106], [0, 1.062, -0.104]],
  [[0, 1.003, 0.102], [0.058, 1.003, 0.1], [0.119, 1.003, 0.073], [0.161, 1.003, -0.008], [0.122, 1.003, -0.09], [0.062, 1.003, -0.121], [0, 1.003, -0.115]],
  [[0, 0.945, 0.104], [0.06, 0.945, 0.107], [0.125, 0.945, 0.079], [0.171, 0.945, -0.006], [0.13, 0.945, -0.096], [0.065, 0.945, -0.134], [0, 0.945, -0.12]],
  [[0, 0.902, 0.094], [0.066, 0.893, 0.111], [0.132, 0.892, 0.081], [0.18, 0.891, -0.004], [0.138, 0.892, -0.094], [0.071, 0.893, -0.134], [0, 0.905, -0.106]],
];
/** Where the leg begins, from the front round the outside and back along the seam between the legs. */
const CROTCH: Vec3[] = [[0.075, 0.845, 0.107], [0.141, 0.842, 0.076], [0.186, 0.841, -0.001], [0.145, 0.842, -0.082], [0.08, 0.845, -0.116], [0, 0.872, -0.068], [0, 0.852, -0.003], [0, 0.872, 0.061]];
/** Rings of the leg: how far down, half its depth, half its width. */
const RINGS: readonly [number, number, number][] = [
  [0.168, 0.1, 0.0915], [0.225, 0.097, 0.09], [0.285, 0.093, 0.087], [0.34, 0.09, 0.085], [0.385, 0.087, 0.083], [0.425, 0.085, 0.082],
  [0.465, 0.083, 0.081], [0.51, 0.082, 0.08], [0.565, 0.081, 0.079], [0.62, 0.08, 0.078], [0.665, 0.079, 0.077], [0.703, 0.078, 0.076],
  [0.741, 0.077, 0.075], [0.779, 0.0758, 0.0738], [0.817, 0.0751, 0.0731],
];
/** The end of the leg rests on the shoe: high in front, low behind. */
const hem = (deg: number, r: number, up = 0): Vec3 => {
  const a = (deg * Math.PI) / 180;
  const [far, high] = [r + 0.0035 * Math.sin(3 * a + 0.6), 0.004 * Math.sin(2 * a + 2.2)];
  return [0.128 + Math.sin(a) * far, 0.074 + 0.023 * Math.cos(a) + high + up, 0.003 + Math.cos(a) * far * 1.08];
};
const EIGHT = [0, 45, 90, 135, 180, 225, 270, 315];

const cloth = (): Net => {
  const net = new Net();
  const twin = new Map<number, number>();
  const put = (row: readonly Vec3[]): number[] =>
    row.map((p) => {
      const i = net.point(p);
      twin.set(i, p[0] ? net.point([-p[0], p[1], p[2]]) : i);
      return i;
    });
  const hips = HIPS.map(put);
  const top = put(CROTCH);
  const rings = RINGS.map(([t, z, x]) => put(EIGHT.map((deg) => LEG.spot(t, deg, z, x))));
  const end = put(EIGHT.map((deg) => hem(deg, 0.073)));
  const back = put(EIGHT.map((deg) => hem(deg, 0.064, 0.003)));
  const inner = put(EIGHT.map((deg) => hem(deg, 0.05, 0.016)));
  const low = hips[hips.length - 1];
  for (const left of [true, false]) {
    const side = (l: readonly number[]): number[] => (left ? [...l] : l.map((i) => twin.get(i)!));
    net.weave(hips.map(side), C.cargo, { flip: left });
    const [a, b] = [side(low), side(top)];
    net.weave([a.slice(1, 6), b.slice(0, 5)], C.cargo, { flip: left });
    for (const f of [[a[0], a[1], b[0], b[7]], [a[5], a[6], b[5], b[4]]]) net.face(left ? f.reverse() : f, C.cargo);
    net.weave([top, ...rings, end, back].map(side), C.cargo, { loop: true, flip: left });
    net.weave([back, inner].map(side), C.brow, { loop: true, flip: left });
    net.close(side(inner), C.brow, left);
  }
  return net;
};

/** Folds: [down the leg, angle], 0 in front, 90 outside, 180 behind. The ones with ink 2 catch the light. The left leg, then the right. */
const LEGS: Record<'l' | 'r', Fold[]> = {
  l: [
    // pulled out of the crotch
    { at: [[0.142, 296], [0.112, 326], [0.08, 356], [0.054, 26]], wide: 0.036, deep: 0.008 },
    { at: [[0.172, 290], [0.205, 322], [0.26, 348], [0.325, 6]], wide: 0.038, deep: 0.009, ink: 1 },
    // under the seat
    { at: [[0.14, 238], [0.126, 206], [0.112, 172], [0.104, 142]], wide: 0.044, deep: 0.007, ink: 1 },
    // behind the knee and the slack beside it
    { at: [[0.39, 126], [0.413, 176], [0.4, 232]], wide: 0.03, deep: 0.011, ink: 2 },
    { at: [[0.458, 118], [0.452, 172], [0.476, 242]], wide: 0.03, deep: 0.009, ink: 1 },
    { at: [[0.49, 286], [0.47, 320], [0.43, 352]], wide: 0.032, deep: 0.007, ink: 1 },
    // down the shin
    { at: [[0.52, 236], [0.564, 276], [0.614, 312], [0.655, 346]], wide: 0.04, deep: 0.01, ink: 2 },
    { at: [[0.555, 116], [0.6, 80], [0.646, 44]], wide: 0.036, deep: 0.008, ink: 1 },
    // heaped up over the shoe
    { at: [[0.7, 256], [0.718, 312], [0.704, 6], [0.722, 64]], wide: 0.034, deep: 0.012, ink: 1 },
    { at: [[0.73, 100], [0.746, 150], [0.735, 204], [0.75, 244]], wide: 0.034, deep: 0.011, ink: 1 },
    { at: [[0.765, 286], [0.78, 340], [0.766, 34], [0.784, 92]], wide: 0.034, deep: 0.013, ink: 1 },
    { at: [[0.796, 130], [0.81, 180], [0.798, 236]], wide: 0.032, deep: 0.01, ink: 1 },
  ],
  r: [
    { at: [[0.15, 298], [0.128, 328], [0.108, 358], [0.1, 30]], wide: 0.036, deep: 0.008 },
    { at: [[0.18, 288], [0.226, 318], [0.29, 342], [0.36, 358]], wide: 0.038, deep: 0.009, ink: 1 },
    { at: [[0.146, 238], [0.128, 204], [0.118, 170], [0.112, 140]], wide: 0.044, deep: 0.007, ink: 1 },
    { at: [[0.4, 130], [0.418, 180], [0.404, 230]], wide: 0.03, deep: 0.011, ink: 2 },
    { at: [[0.464, 122], [0.455, 176], [0.466, 238]], wide: 0.03, deep: 0.009, ink: 1 },
    { at: [[0.5, 74], [0.482, 42], [0.448, 12]], wide: 0.032, deep: 0.007, ink: 1 },
    { at: [[0.545, 122], [0.588, 84], [0.634, 48], [0.668, 16]], wide: 0.04, deep: 0.01, ink: 2 },
    { at: [[0.55, 242], [0.592, 278], [0.636, 312]], wide: 0.036, deep: 0.008, ink: 1 },
    { at: [[0.726, 294], [0.71, 346], [0.728, 40], [0.712, 98]], wide: 0.034, deep: 0.012, ink: 1 },
    { at: [[0.748, 122], [0.734, 172], [0.75, 222], [0.738, 262]], wide: 0.034, deep: 0.011, ink: 1 },
    { at: [[0.784, 268], [0.77, 322], [0.786, 14], [0.772, 70]], wide: 0.034, deep: 0.013, ink: 1 },
    { at: [[0.812, 116], [0.798, 168], [0.81, 222]], wide: 0.032, deep: 0.01, ink: 1 },
  ],
};
/** Short pulls in the cloth beside the fly, drawn only. */
const PULLS: Pair[][] = [[[0.128, 306], [0.112, 326], [0.092, 346]], [[0.104, 304], [0.078, 322], [0.056, 338]]];
/** The pocket on the thigh and the flap over it: [down the leg, angle, height]. */
const POCKET: [number, number, number][][] = [0.215, 0.262, 0.318, 0.368].map((t, r) => [42, 74, 106, 138].map((deg, c): [number, number, number] => [t + (r === 3 && c % 3 ? 0.004 : 0), deg, [0.007, 0.012, 0.015, 0.013][r] - (c % 3 ? 0 : 0.003)]));
/** The zip of the side pocket, from the waist down. */
const ZIP: Pair[] = [[-0.03, 62], [0.05, 71], [0.138, 82]];
const FLAP: [number, number, number][][] = [
  [[0.2, 41, 0.006], [0.2, 74, 0.007], [0.2, 106, 0.007], [0.2, 139, 0.006]],
  [[0.244, 40, 0.0145], [0.256, 72, 0.0195], [0.256, 108, 0.0195], [0.244, 140, 0.0145]],
];

export const trousers = (): Mesh => {
  const soft = round(cloth());
  const own = (p: Vec3): boolean => p[0] > 0.004 && p[1] > 0.115;
  const turn = (): Net => soft.warp((p) => [-p[0], p[1], p[2]]);
  folded(soft, LEG, LEGS.l, { where: own });
  turn();
  folded(soft, LEG, LEGS.r, { where: own });
  turn();
  const m = soft.mesh(88);
  const [l, r] = m.split((p) => p[0] > 0);
  for (const [piece, folds, mirror] of [[l, LEGS.l, false], [r.mirrored('x'), LEGS.r, true]] as const) {
    const on = new Skin(piece, LEG);
    const more = new Mesh();
    more.add(round(patch(on, POCKET, C.cargo)).mesh(88), round(patch(on, FLAP, C.cargo, 0.004)).mesh(88));
    // dark ink would drown in black cloth: seams and the crests of folds are thin light bands
    const over = new Skin(piece.clone().add(more), LEG);
    const band = (spots: Pair[], wide = 0.0026, ends = 1, steps = 2, lift = 0.0016): Mesh => over.band(spots, wide, C.cargoSeam, { ends, steps, lift });
    more.add(
      band([[0.208, 47], [0.238, 46.5], [0.248, 72], [0.248, 108], [0.238, 133.5], [0.208, 133]]),
      band([[0.27, 47], [0.35, 47], [0.361, 74], [0.361, 106], [0.35, 133], [0.27, 133]]),
      band([[0.155, 90], [0.19, 90]], 0.0026, 1, 2),
      band([[0.385, 90], [0.47, 90], [0.56, 90], [0.65, 90], [0.7, 90]], 0.0026, 1, 3, 0.0024),
    );
    // the zip of the side pocket, its pull hanging out at the lower end
    more.add(strap(over, ZIP, 0.012, 0.0028, C.cargo), over.band(ZIP, 0.0034, C.steel, { steps: 2, lift: 0.0036 }));
    const { p: end, n: out } = over.on(...ZIP[ZIP.length - 1]);
    const [x, y, z] = mad(v3(), end, out, 0.0055);
    more.add(box(0.005, 0.01, 0.008, C.steel).move(x, y - 0.004, z), box(0.0024, 0.024, 0.0058, C.steel).move(0, -0.024, 0).turnZ(16).move(x + 0.001, y, z));
    for (const spots of PULLS) over.line(more, spots, { w: 0.6, taper: 0.4 });
    for (const f of folds) if (f.ink === 2) more.add(band(f.at.map(([t, deg]): Pair => [t - 0.009, deg]), 0.0044, 0.05, f.at.length > 3 ? 3 : 4, 0.0028));
    creased(more, over, folds.filter((f) => f.ink).map((f) => ({ ...f, ink: 0.7 })));
    m.add(mirror ? more.mirrored('x') : more);
  }
  // the fly and the seams in the middle
  const middle = new Skin(m.clone(), TRUNK, 0.3);
  middle.line(m, [[0.1, 0], [0.04, 0], [-0.03, 0]], { w: 0.6, taper: 0.15, steps: 2 });
  middle.line(m, [[0.1, 180], [0.03, 180], [-0.035, 180]], { w: 0.6, taper: 0.2, steps: 2 });
  m.add(middle.band([[0.1, 17], [0.045, 17], [0.012, 12], [-0.006, 2]], 0.0026, C.cargoSeam, { steps: 2, lift: 0.0016 }));
  return m.bind(both(legSkin));
};

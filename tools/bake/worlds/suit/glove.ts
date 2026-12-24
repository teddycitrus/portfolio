// The left glove of the visitor's suit, closed round an upright grip. Its own axes: the grip stands along +Y with its
// foot at the origin, the fingers point away along -Z, the palm looks to +X and the wrist lies toward +Z.
import { type Vec3, DEG, cross, dot, mad, norm, sub } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Sdf, melt, sCapsule, sculpt } from '../../sdf.ts';
import { type Vec2, tube } from '../../shapes.ts';
import { hoop, turned } from './sleeve.ts';

const v = (): Vec3 => [0, 0, 0];

interface Finger {
  joints: readonly Vec3[];
  r: number;
  /** joints with a fold drawn over them, and the side it is on */
  folds?: readonly number[];
  out?: Vec3;
  /** thickness at the root */
  root?: number;
}
/** A finger as a pipe through its joints: stuffed links, drawn in at every fold, with a rubber cap over the tip. */
const finger = ({ joints, r, folds = [], out = [0, 1, 0], root = 1 }: Finger, sides = 9): Mesh => {
  const path: Vec3[] = [];
  const wide: number[] = [];
  const n = joints.length - 1;
  /** first point of the ring at each joint */
  const bends: number[] = [];
  for (let i = 1; i <= n; i += 1) {
    const [a, b] = [joints[i - 1], joints[i]];
    bends.push(path.length * sides);
    const steps = [[0, i > 1 ? 0.9 : root], ...(i < n ? [[0.33, 1.05], [0.72, 1.05]] : [[0.3, 1.04], [0.51, 0.97], [0.55, 1.06], [0.86, 0.95], [1, 0.62], [1.07, 0]])];
    for (const [t, k] of steps) {
      path.push(mad(v(), a, sub(v(), b, a), t));
      wide.push(r * k);
    }
  }
  const m = tube(path, (t) => wide[Math.round(t * (wide.length - 1))], sides, C.glove, { smooth: 75, caps: false });
  const [a, b] = [joints[n - 1], joints[n]];
  const along = norm(v(), sub(v(), b, a));
  const rim = path.length - 4;
  m.paint(C.suitDeep, (p) => dot(sub(v(), p, path[rim]), along) > 0 && dot(sub(v(), p, a), along) > 0);
  m.line(Array.from({ length: sides }, (_, s) => m.at(rim * sides + s)), { w: 0.6, closed: true });
  for (const i of folds) {
    // the points of the ring that look toward `out`, in order
    const side = norm(v(), cross(v(), norm(v(), sub(v(), joints[i + 1], joints[i - 1])), out));
    const over = Array.from({ length: sides }, (_, s) => m.at(bends[i] + s)).filter((p) => dot(sub(v(), p, joints[i]), out) > 0.05 * r);
    m.line(over.sort((p, q) => dot(p, side) - dot(q, side)), { w: 0.6, taper: r * 0.8 });
  }
  return m;
};

/** Joints of the four fingers in plan, from the knuckle round the grip to the tip. */
const ROUND: readonly Vec2[] = [[-0.034, 0.002], [-0.012, -0.0385], [0.0275, -0.0235], [0.033, 0.0125]];
/** height on the grip, thickness, length, how far the knuckle stands back, how much the finger drops on its way round */
const FOUR: readonly [number, number, number, number, number][] = [
  [0.1135, 0.0146, 0.99, 0.001, 0.003],
  [0.0876, 0.0151, 1.05, -0.003, 0.0015],
  [0.0616, 0.0147, 1.02, 0, 0],
  [0.037, 0.0134, 0.93, 0.006, -0.001],
];
const THUMB: Finger = { joints: [[-0.009, 0.104, 0.056], [-0.0005, 0.1315, 0.034], [0.0038, 0.1518, 0.004], [0.0025, 0.1495, -0.027]], r: 0.0167, out: [0.25, 1, 0.2], folds: [1, 2], root: 0.7 };
/** Middle of the wrist, and where the glove ends in its hem. */
export const WRIST: Vec3 = [-0.026, 0.077, 0.07];
export const HEM = 0.032;

export const glove = (): Mesh => {
  const m = new Mesh();
  const roots: Vec3[] = [];
  FOUR.forEach(([y, r, k, back, drop], i) => {
    const joints = ROUND.map(([x, z], j): Vec3 => [j ? x * k : x, y - (j / 3) * drop, z * k + back]);
    roots.push(joints[0]);
    m.add(finger({ joints, r, out: [0.3, 1, -0.6], folds: i ? [] : [1, 2] }));
  });
  m.add(finger(THUMB));
  // the hand itself: four bones under one padded skin, the ball of the thumb, the heel, and a gauntlet that opens to the hem
  const [x, y, z] = WRIST;
  const flesh = melt(
    0.026,
    ...roots.map((p, i) => sCapsule([x, y + (p[1] - y) * 0.4, z], [p[0], p[1], p[2] + 0.002], 0.022, [0.0155, 0.016, 0.0158, 0.0146][i])),
    sCapsule([x + 0.008, y + 0.01, z - 0.004], [-0.001, 0.117, 0.046], 0.021, 0.0168),
    sCapsule([x + 0.006, y - 0.012, z - 0.006], [-0.016, 0.044, 0.026], 0.021, 0.0148),
    sCapsule([x, y, z - 0.004], [x, y, z + HEM + 0.01], 0.031, 0.043),
  );
  const body: Sdf = (p) => Math.max(flesh(p), p[2] - z - HEM);
  m.add(sculpt(body, { min: [-0.09, -0.002, -0.03], max: [0.04, 0.15, 0.13], cell: 0.0042, color: C.glove, smooth: 80, error: 0.0006 }));
  // its rolled end, and the seam where the gauntlet is sewn on
  m.add(turned([[0.036, -0.0095], [0.0438, -0.0095], [0.0462, -0.006], [0.0462, -0.0015], [0.0438, 0.002], [0.034, 0.002]], 18, C.glove, 50).line(hoop(0.044, -0.0097, 13), { w: 0.7 }).move(x, y, z + HEM));
  m.line(Array.from({ length: 13 }, (_, i): Vec3 => skin(flesh, [x, y, z + 0.001], (20 + i * 20) * DEG)), { w: 0.6 });
  return m;
};

/** Point on the skin beside `from`, looking square to the wrist. The angle runs from the bottom by way of the palm. */
const skin = (s: Sdf, from: Vec3, a: number): Vec3 => {
  const at = (r: number): Vec3 => [from[0] + Math.sin(a) * r, from[1] - Math.cos(a) * r, from[2]];
  let [lo, hi] = [0, 0.08];
  for (let i = 0; i < 20; i += 1) {
    const r = (lo + hi) / 2;
    if (s(at(r)) < 0) lo = r;
    else hi = r;
  }
  return at(hi + 0.0003);
};

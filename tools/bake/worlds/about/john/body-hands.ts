// The hands, half open the way they hang when nobody thinks of them. Built flat, then put on the wrist.
import { skin } from '../../../../../src/bones.ts';
import { type V, type Vec3, DEG, add, clamp, cross, dot, len, mad, norm, scale, smooth, sub, v3 } from '../../../../../src/math.ts';
import { Bvh } from '../../../bvh.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { curve2 } from '../../../shapes.ts';
import { Net, round } from './body-cloth.ts';
import { joint, other } from './body-plan.ts';

/* In the hand's own measure: a from the wrist toward the fingertips, c across toward the thumb, h out of its back. */
/** Back and palm at the five lines that run between the fingers: a, c, h of the back, then a and h of the palm. */
type Row = readonly (readonly [number, number, number, number, number])[];
const PALM: readonly Row[] = [
  [[-0.03, 0.025, 0.0065, -0.03, -0.0075], [-0.03, 0.0135, 0.0165, -0.03, -0.017], [-0.03, 0, 0.0185, -0.03, -0.0185], [-0.03, -0.0135, 0.016, -0.03, -0.0165], [-0.03, -0.025, 0.0065, -0.03, -0.0075]],
  [[0.006, 0.028, 0.0055, 0.004, -0.0105], [0.006, 0.0145, 0.0155, 0.006, -0.0185], [0.006, 0, 0.0178, 0.006, -0.0178], [0.006, -0.014, 0.015, 0.006, -0.017], [0.006, -0.027, 0.0055, 0.006, -0.0095]],
  [[0.03, 0.034, 0.002, 0.026, -0.018], [0.03, 0.0175, 0.0135, 0.03, -0.0245], [0.03, 0, 0.016, 0.03, -0.018], [0.03, -0.0175, 0.013, 0.03, -0.0185], [0.03, -0.0335, 0.003, 0.03, -0.0125]],
  [[0.066, 0.039, 0.003, 0.062, -0.0135], [0.064, 0.0195, 0.0105, 0.064, -0.0165], [0.063, -0.0005, 0.0125, 0.063, -0.0125], [0.061, -0.0205, 0.0095, 0.061, -0.0145], [0.057, -0.0385, 0.0005, 0.057, -0.0135]],
  [[0.09, 0.0405, 0.0015, 0.091, -0.0135], [0.0935, 0.02, 0.007, 0.097, -0.0135], [0.0945, -0.001, 0.0085, 0.098, -0.013], [0.0895, -0.0215, 0.0055, 0.093, -0.014], [0.08, -0.0395, -0.004, 0.082, -0.0165]],
];
const WEB: Row = [[0.106, 0.0405, -0.002, 0.107, -0.0165], [0.1065, 0.0205, 0.0005, 0.1155, -0.0165], [0.1085, -0.001, 0.001, 0.1175, -0.0175], [0.1025, -0.0215, -0.002, 0.111, -0.0195], [0.0925, -0.0395, -0.0095, 0.094, -0.023]];

interface Finger {
  /** the knuckle */
  at: Vec3;
  /** degrees toward the thumb */
  lean: number;
  long: Vec3;
  bend: Vec3;
  /** half its width */
  w: number;
}
const FINGERS: readonly Finger[] = [
  { at: [0.0925, 0.0305, -0.0045], lean: 3, long: [0.042, 0.025, 0.02], bend: [20, 26, 14], w: 0.0093 },
  { at: [0.0955, 0.0095, -0.003], lean: 0, long: [0.047, 0.029, 0.021], bend: [24, 30, 15], w: 0.0095 },
  { at: [0.091, -0.0115, -0.005], lean: -2.5, long: [0.044, 0.027, 0.021], bend: [28, 33, 16], w: 0.009 },
  { at: [0.082, -0.0308, -0.01], lean: -6, long: [0.035, 0.02, 0.0185], bend: [31, 34, 16], w: 0.0079 },
];
/** Middle, half width, half thickness, and how far it is rolled over. */
const THUMB: readonly [Vec3, number, number, number][] = [
  [[0.056, 0.0505, -0.0115], 0.0125, 0.0125, 30],
  [[0.071, 0.0565, -0.017], 0.0108, 0.0105, 38],
  [[0.0855, 0.0605, -0.0215], 0.011, 0.0095, 42],
  [[0.1065, 0.063, -0.0275], 0.0088, 0.0062, 45],
];

/** Four corners of a ring at a point, seen along `way`; `up` is where the nail is. */
const corners = (mid: V, way: V, up: V, w: number, k: number, roll = 0): Vec3[] => {
  const d = norm(v3(), way);
  const s0 = norm(v3(), cross(v3(), d, up));
  const u0 = cross(v3(), s0, d);
  const [cs, sn] = [Math.cos(roll * DEG), Math.sin(roll * DEG)];
  const u = add(v3(), scale(v3(), u0, cs), scale(v3(), s0, -sn));
  const s = add(v3(), scale(v3(), s0, cs), scale(v3(), u0, sn));
  // toward the thumb on the back and on the palm side, then away from it on the palm side and the back
  return [[-1, 1], [-1, -1], [1, -1], [1, 1]].map(([x, y]) => mad(v3(), mad(v3(), mid, s, x * w * 0.74), u, y * k * 0.74));
};

/** The three joints and the tip of a finger, and the ways each piece of it points. */
const bones = ({ at, lean, long, bend }: Finger) => {
  const way = (deg: number): Vec3 => [Math.cos(deg * DEG) * Math.cos(lean * DEG), Math.cos(deg * DEG) * Math.sin(lean * DEG), -Math.sin(deg * DEG)];
  const up = (deg: number): Vec3 => [Math.sin(deg * DEG), 0, Math.cos(deg * DEG)];
  const deg = [bend[0], bend[0] + bend[1], bend[0] + bend[1] + bend[2]];
  const p1 = mad(v3(), at, way(deg[0]), long[0]);
  const p2 = mad(v3(), p1, way(deg[1]), long[1]);
  const p3 = mad(v3(), p2, way(deg[2]), long[2]);
  return { way, up, deg, joints: [at, p1, p2, p3] };
};

/**
 * The net of the left hand. Its axes are a left-handed set: faces that look inward here look outward on the arm.
 * `tips` are the faces at the ends of the fingers, with how far to push out their middles.
 */
const flat = (): { net: Net; tips: [number, Vec3][] } => {
  const net = new Net();
  const tips: [number, Vec3][] = [];
  const rows = [...PALM, WEB].map((row) => ({
    back: net.points(row.map(([a, c, h]): Vec3 => [a, c, h])),
    palm: net.points(row.map(([, c, , a, h]): Vec3 => [a, c, h])),
  }));
  for (let r = 1; r < rows.length; r += 1) {
    const [p, q] = [rows[r - 1], rows[r]];
    for (let i = 0; i < 4; i += 1) {
      net.face([p.back[i], q.back[i], q.back[i + 1], p.back[i + 1]], C.skin);
      net.face([p.palm[i + 1], q.palm[i + 1], q.palm[i], p.palm[i]], C.skin);
    }
    net.face([p.back[4], q.back[4], q.palm[4], p.palm[4]], C.skin);
    if (r !== 3) net.face([p.palm[0], q.palm[0], q.back[0], p.back[0]], C.skin);
  }
  const tube = (loops: number[][], out: Vec3): void => {
    net.weave(loops, C.skin, { loop: true });
    tips.push([net.f.length, out]);
    net.face(loops[loops.length - 1], C.skin);
  };
  const web = rows[rows.length - 1];
  FINGERS.forEach((f, i) => {
    const { bend, w } = f;
    const { way, up, deg: [b1, b2, b3], joints: [at, p1, p2, p3] } = bones(f);
    const ring = (from: V, deg: number, far: number, ww: number, k: number): number[] => net.points(corners(mad(v3(), from, way(deg), far), way(deg), up(deg), ww, k));
    tube(
      [
        [web.back[i], web.palm[i], web.palm[i + 1], web.back[i + 1]],
        ring(at, b1, f.long[0] * 0.66, w * 0.98, w * 1.02),
        ring(p1, b1 + bend[1] * 0.3, -0.005, w * 1.03, w * 0.99),
        ring(p1, b1 + bend[1] * 0.75, 0.007, w, w * 0.92),
        ring(p2, b2 + bend[2] * 0.5, 0, w * 0.94, w * 0.83),
        ring(p3, b3, -0.0045, w * 0.84, w * 0.7),
      ],
      scale(v3(), way(b3 + 12), 0.003),
    );
  });
  const [p, q] = [rows[2], rows[3]];
  const line = [[0.04, 0.036, -0.008] as Vec3, ...THUMB.map((t) => t[0])];
  tube(
    [
      [p.back[0], p.palm[0], q.palm[0], q.back[0]],
      ...THUMB.map(([mid, w, k, roll], i) => net.points(corners(mid, sub(v3(), line[Math.min(line.length - 1, i + 2)], line[i]), [0, 0, 1], w, k, roll))),
    ],
    scale(v3(), norm(v3(), sub(v3(), line[4], line[3])), 0.004),
  );
  return { net, tips };
};

/** Nails, the creases over the joints and the lines of the palm, drawn while the hand is still flat. */
const lines = (m: Mesh): void => {
  const tree = new Bvh(m);
  const lay = (p: V, up: V): Vec3 => {
    const from = mad(v3(), p, up, 0.03);
    const hit = tree.ray(from, scale(v3(), up, -1), 0.06);
    return hit < 0 ? mad(v3(), p, up, 0.006) : mad(v3(), from, up, 0.0004 - hit);
  };
  const nail = (tip: V, way: V, up: V, w: number): void => {
    const side = norm(v3(), cross(v3(), way, up));
    const at = (x: number, s: number): Vec3 => lay(mad(v3(), mad(v3(), tip, way, x), side, s * w), up);
    m.line([at(-0.0015, -0.6), at(-0.0098, -0.64), at(-0.0125, 0), at(-0.0098, 0.64), at(-0.0015, 0.6)], { w: 0.5, taper: 0.12 });
  };
  for (const f of FINGERS) {
    const { way, up, deg, joints } = bones(f);
    nail(joints[3], way(deg[2]), up(deg[2]), f.w);
    const mid = up(deg[0] + f.bend[1] / 2);
    const side = norm(v3(), cross(v3(), way(deg[0]), up(deg[0])));
    m.line([-0.55, 0.05, 0.5].map((s) => lay(mad(v3(), mad(v3(), joints[1], side, s * f.w), way(deg[0]), s * s * 0.004), mid)), { w: 0.42, taper: 0.3 });
    // the folds on the inside of the first two joints
    const under = scale(v3(), mid, -1);
    m.line([-0.8, 0.8].map((s) => lay(mad(v3(), joints[1], side, s * f.w), under)), { w: 0.4, taper: 0.3 });
  }
  const [t2, t3] = [THUMB[2][0], THUMB[3][0]];
  const way = norm(v3(), sub(v3(), t3, t2));
  const out = Math.sin(THUMB[3][3] * DEG);
  const up: Vec3 = [0, out, Math.cos(THUMB[3][3] * DEG)];
  mad(up, up, way, -(up[0] * way[0] + up[1] * way[1] + up[2] * way[2]));
  nail(mad(v3(), t3, way, 0.0045), way, norm(up, up), THUMB[3][1]);
  const palm = (spots: [number, number][], w: number): void => void m.line(curve2(spots, 3).map(([a, c]) => lay([a, c, -0.012], [0, 0, -1])), { w, taper: 0.35 });
  palm([[0.083, 0.036], [0.07, 0.014], [0.045, 0.001], [0.014, 0.003]], 0.6);
  palm([[0.079, 0.032], [0.071, 0.004], [0.056, -0.024]], 0.45);
  palm([[0.094, 0.013], [0.085, -0.012], [0.078, -0.035]], 0.45);
};

/** The palm's axes on the left arm as it hangs: along the fingers, toward the thumb, out of the back of the hand. */
const [WRIST, KNUCKLES] = [joint('handL'), joint('fingersL')];
const A = norm(v3(), sub(v3(), KNUCKLES, WRIST));
const H: Vec3 = (() => {
  const h: Vec3 = [0.752, 0.534, 0.386];
  mad(h, h, A, -(h[0] * A[0] + h[1] * A[1] + h[2] * A[2]));
  return norm(h, h);
})();
const T = cross(v3(), A, H);
const onHand = (p: V): Vec3 => mad(v3(), mad(v3(), mad(v3(), WRIST, A, p[0]), T, p[1]), H, p[2]);

const near = (p: V, line: readonly V[]): number =>
  Math.min(...line.slice(1).map((q, i) => {
    const d = sub(v3(), q, line[i]);
    const k = clamp(dot(sub(v3(), p, line[i]), d) / dot(d, d));
    return len(sub(v3(), p, mad(v3(), line[i], d, k)));
  }));

export const hands = (): Mesh => {
  const { net, tips } = flat();
  const soft = round(net);
  // the middle of every face is among the last points
  for (const [f, out] of tips) add(soft.p[soft.p.length - net.f.length + f], soft.p[soft.p.length - net.f.length + f], out);
  // knuckles, and the end of the bone beside the wrist
  soft.warp((p) => {
    if (p[2] < -0.004 || p[0] > 0.115) return p;
    const lump = (a: number, c: number, r: number): number => Math.exp(-((p[0] - a) ** 2 + (p[1] - c) ** 2) / (r * r));
    const up = FINGERS.reduce((s, f, i) => s + (i === 1 ? 0.0028 : 0.0024) * lump(f.at[0] - 0.003, f.at[1], 0.0085), 0.0026 * lump(-0.004, -0.017, 0.011));
    return [p[0], p[1], p[2] + up];
  });
  const m = soft.mesh(89);
  lines(m);
  const pointer: V[] = bones(FINGERS[0]).joints;
  const thumb: V[] = [[0.04, 0.036, -0.008], ...THUMB.map((t) => t[0])];
  m.bind((p) => {
    if (p[0] < 0.03) return skin('handL', 1 - smooth(-0.035, 0.012, p[0]));
    if (p[1] > 0.036 && near(p, thumb) < near(p, pointer)) return skin('handL');
    return skin('fingersL', 1 - smooth(0.074, 0.108, p[0]));
  });
  const left = m.clone().warp(onHand);
  const right = left.mirrored('x');
  const swap = (id: number): number => other(() => id)([0, 0, 0]);
  right.b = left.b.map(swap);
  for (const s of right.s) [s.ba, s.bb] = [swap(s.ba!), swap(s.bb!)];
  return new Mesh().add(left, right);
};

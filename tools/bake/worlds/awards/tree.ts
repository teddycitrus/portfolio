// Canadian Computing Competition: a search tree hung as a mobile and balanced on one point. The way from the root to the
// answer is gold, the rest is bone, the answer an amethyst. Light is painted as coming from the left.
import { type Vec3, DEG, cross, dot, norm, sub } from '../../../../src/math.ts';
import type { StopView } from '../../model.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { curve3 } from '../../shapes.ts';
import { point } from './crystal.ts';
import { cutGem, outward, side } from './ledge.ts';

const PIVOT = 8.35;
/** Where the arms of each level end, counted from the node they start at. */
const WIDE: [Vec3, Vec3] = [[-2.85, -2.05, 0], [3.15, -1.7, 0]];
const A: [Vec3, Vec3] = [[-1.65, -2.15, 0], [1.3, -2.45, 0]];
const B: [Vec3, Vec3] = [[-1.35, -2.0, 0], [1.6, -2.3, 0]];

/** Light, middle and dark tone. */
type Tones = readonly [Color, Color, Color];
const GOLD: Tones = [C.hot, C.gold, C.pennant];
const BONE: Tones = [C.dish, C.bone, C.ringCream];
const GEM: Tones = [C.amethystPale, C.amethyst, C.amethystDeep];
const SUN = norm([0, 0, 0] as Vec3, [-0.62, 0.5, 0.6]);
const toned = (m: Mesh, [light, mid, dark]: Tones, hi = 0.86, lo = 0.12): Mesh =>
  m.paint((_, n) => {
    const l = dot(n, SUN);
    return l > hi ? light : l > lo ? mid : dark;
  });

/** A node: a ball cut in two rows of flat faces, the lower set between the upper. */
const node = (r: number, tones: Tones): Mesh => {
  const sides = [side([0, 1, 0], [0, r * 0.93, 0]), side([0, -1, 0], [0, -r * 0.93, 0])];
  for (let i = 0; i < 12; i += 1) {
    const a = (i * 30 + 10) * DEG;
    const n = norm([0, 0, 0] as Vec3, [Math.cos(a), i % 2 ? 0.42 : -0.42, Math.sin(a)]);
    sides.push(side(n, [n[0] * r * 0.95, n[1] * r * 0.95, n[2] * r * 0.95]));
  }
  return toned(cutGem(sides, 9), tones).ink({ angle: 12, w: 0.45 });
};
/** An arm with four flat sides that leaves level and comes down on the next node. */
const arm = (to: Vec3, r: number, tones: Tones): Mesh => {
  const path = curve3([[0, 0, 0], [to[0] * 0.42, to[1] * 0.03, 0], [to[0] * 0.8, to[1] * 0.27, 0], [to[0] * 0.98, to[1] * 0.68, 0], to], 3);
  const m = new Mesh();
  const rings = path.map((p, i) => {
    const t = sub([0, 0, 0] as Vec3, path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]);
    const u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, [0, 0, 1], t));
    const w = r * (1.35 - (0.55 * i) / (path.length - 1));
    return [[u[0] * w, u[1] * w, 0], [0, 0, w], [-u[0] * w, -u[1] * w, 0], [0, 0, -w]].map((q) => m.vertex(p[0] + q[0], p[1] + q[1], p[2] + q[2]));
  });
  for (let j = 1; j < rings.length; j += 1) for (let i = 0; i < 4; i += 1) m.quad(rings[j - 1][i], rings[j - 1][(i + 1) % 4], rings[j][(i + 1) % 4], rings[j][i], 0, 25);
  const last = rings[rings.length - 1];
  m.quad(rings[0][3], rings[0][2], rings[0][1], rings[0][0], 0, 0).quad(last[0], last[1], last[2], last[3], 0, 0);
  // the upper side of an arm is light, the lower dark
  outward(m).paint((_, n) => (n[1] + 0.35 * -Math.sign(to[0]) * n[0] > 0 ? tones[1] : tones[2]));
  return m.ink({ angle: 40, w: 0.45 });
};
/** The answer: a six-sided stone, pointed above and below. */
const jewel = (r: number): Mesh => {
  const sides = [];
  for (let i = 0; i < 6; i += 1) {
    const [x, z] = [Math.cos((i * 60 + 12) * DEG), Math.sin((i * 60 + 12) * DEG)];
    for (const s of [1, -1]) sides.push(side([x, 0.72 * s, z], [x * r * 0.8, r * 0.3 * s, z * r * 0.8]));
    sides.push(side([x, 0, z], [x * r * 0.86, 0, z * r * 0.86]));
  }
  return toned(cutGem(sides, 20), GEM, 0.45, -0.15).ink({ angle: 12, w: 0.55 });
};

/** The first level with its root. */
export const top = (): Mesh => arm(WIDE[0], 0.22, BONE).add(arm(WIDE[1], 0.22, GOLD), node(0.82, GOLD));
const small = (at: Vec3): Mesh => node(0.48, BONE).move(...at);
export const left = (): Mesh => arm(A[0], 0.17, BONE).add(arm(A[1], 0.17, BONE), node(0.62, BONE), small(A[0]), small(A[1]));
export const right = (): Mesh => arm(B[0], 0.17, GOLD).add(arm(B[1], 0.17, BONE), node(0.66, GOLD), jewel(0.86).move(...B[0]), small(B[1]));

/** The needle it stands on, with amethyst round its foot. */
export const needle = (): Mesh => {
  const m = point({ r: 0.95, h: PIVOT - 0.74, seed: 61, tip: 6.8, side: [C.bone, C.crustPale, C.bone, C.crustPale], top: [C.bone, C.crustPale], root: C.crustPale, deep: 0.02 });
  m.paint((_, n) => (n[0] < 0.25 ? C.bone : C.crustPale)).ink({ angle: 14, w: 0.6 });
  const foot: [r: number, h: number, at: number, out: number, lean: number][] = [[0.55, 2.3, 300, 1.15, 16], [0.5, 1.7, 75, 1.2, 20], [0.42, 1.25, 20, 1.35, 30], [0.4, 1.15, 200, 1.2, 28], [0.36, 0.95, 345, 1.7, 34], [0.4, 1.1, 120, 1.5, 32]];
  foot.forEach(([r, h, at, out, lean], i) => {
    m.add(point({ r, h, seed: 70 + i }).ink({ angle: 12, w: 0.5, where: (q) => q[1] > 0.15 }).turnX(lean).turnY(at).move(Math.sin(at * DEG) * out, 0, Math.cos(at * DEG) * out));
  });
  return m;
};

/** The moving parts, for a needle standing at the origin. `flip` mirrors them, for light from the right. */
export const mobile = (flip = false): Part[] => {
  const turned = (m: Mesh): Mesh => (flip ? m.mirrored('x') : m);
  const at = (p: Vec3): Vec3 => [flip ? -p[0] : p[0], p[1], p[2]];
  return [
    { name: 'awards-tree', mesh: turned(top()), pos: [0, PIVOT, 0], motion: { kind: 'swing', axis: [0, 1, 0], degrees: 14, period: 38 } },
    { name: 'awards-tree-left', mesh: turned(left()), pos: at(WIDE[0]), on: 'awards-tree', motion: { kind: 'swing', axis: [0, 1, 0], degrees: 30, period: 27 } },
    { name: 'awards-tree-right', mesh: turned(right()), pos: at(WIDE[1]), on: 'awards-tree', motion: { kind: 'swing', axis: [0, 1, 0], degrees: 26, period: 31, phase: 0.3 } },
  ];
};
export const parts = (): Part[] => [{ name: 'awards-needle', mesh: needle() }, ...mobile()];
export const stop: StopView = { pos: [0, 5.2, 15.5], look: [0, 4.6, 0], up: [0, 1, 0] };

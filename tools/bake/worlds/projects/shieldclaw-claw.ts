// The claw itself, after a lobster's crusher: swollen palm running on into the fixed finger, a hinged finger opposite,
// blunt teeth along both, spines down the free edge of the palm, and the knuckle and wrist behind.
import { type Quat, type V, type Vec3, clamp, cross, norm, qbetween, sub } from '../../../../src/math.ts';
import { Bvh, contact, drop } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Sdf, carve, carveSoft, melt, sBox, sCapsule, sCylinder, sEllipsoid, sMove, sTurn, sculpt } from '../../sdf.ts';
import { type Vec2, ball, curve3, lathe } from '../../shapes.ts';
import { HINGE, type Swell, depth, finger, palm, swell } from './shieldclaw-form.ts';

/** Spine: root (sunk in the shell), point, thickness at the root. */
type Spine = [Vec3, Vec3, number];
/** Tooth: place on the edge, size, lean of the edge there in degrees from upright. */
type Tooth = [number, number, number, number];

const PALM_SPINES: Spine[] = [
  [[4.3, -5.9, 0], [6.9, -6.0, 0.3], 0.7],
  [[5.5, -3.9, 0], [8.4, -3.5, 0.3], 0.8],
  [[6.1, -1.8, 0], [9.0, -1.0, 0.3], 0.8],
  [[6.2, 0.2, 0], [8.7, 1.4, 0.3], 0.7],
];
const PALM_TEETH: Tooth[] = [[-2.55, 3.0, 0.75, 38], [-3.55, 4.6, 0.95, 22], [-4.0, 6.5, 1.05, 2], [-3.75, 8.4, 0.85, -16], [-3.05, 9.8, 0.6, -32]];
const PALM_TIP: Vec3 = [-0.2, 12.6, 0.6];
const PITS: Vec2[] = [[3.6, -1.3], [2.8, -1.7], [3.4, -2.4], [2.4, -2.9], [3.3, -3.5], [2.1, -4.1]];
const FINGER_SPINES: Spine[] = [[[2.6, 1.8, 0], [4.5, 2.9, 0.2], 0.55]];
const FINGER_TEETH: Tooth[] = [[0.2, 2.6, 0.7, -22], [0.6, 4.1, 0.85, -8], [0.6, 5.8, 0.9, 6], [0.15, 7.4, 0.75, 28], [-0.75, 8.7, 0.55, 40]];
const FINGER_TIP: Vec3 = [-3.9, 11.2, 0.6];
const WRIST_SPINES: Spine[] = [
  [[3.9, -9.4, 0.6], [6.0, -8.7, 0.9], 0.75],
  [[2.2, -9.4, 2.4], [3.3, -8.7, 4.2], 0.7],
  [[-2.8, -9.5, 0.8], [-4.6, -9.0, 1.2], 0.65],
];

/** A thorn of shell with a pale point. */
const spine = ([a, b, r]: Spine, color: Color): Mesh => {
  const d = sub([0, 0, 0] as Vec3, b, a);
  const l = Math.hypot(...d);
  const m = lathe([[r, -0.6], [r * 0.82, l * 0.25], [r * 0.45, l * 0.62], [0, l]], 8, [color, color, C.bone], { smooth: 80 });
  m.line(Array.from({ length: 8 }, (_, i): Vec3 => [Math.sin((i / 4) * Math.PI) * r * 0.46, l * 0.62, Math.cos((i / 4) * Math.PI) * r * 0.46]), { w: 0.5, closed: true });
  return m.spin(qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], norm([0, 0, 0] as Vec3, d))).move(...a);
};
const tooth = (s: Swell) => ([x, y, r, lean]: Tooth): Mesh => ball(r, 10, 6, C.bone).scale(0.78, 1.02, 1.15).turnZ(lean).move(x, y, s.mid(x, y));

/** A pit in the shell: a dark dot laid on the front. */
const pit = (tree: Bvh) => ([x, y]: Vec2): Mesh => {
  const [c, a, b] = [[x, y], [x + 0.2, y], [x, y + 0.2]].map(([u, v]) => drop(tree, [u, v, 0], [0, 0, -1]));
  const up = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, a, c), sub([0, 0, 0] as Vec3, b, c)));
  return lathe([[0.12, 0.01], [0, 0.04]], 7, C.plum, { smooth: 60 }).outline(0).spin(qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], up)).move(...c);
};

/** Colours the shell: pale below, a paler hem all round, a pale point at the end. */
const shell = (m: Mesh, s: Swell, tip: Vec3): Mesh => {
  const deep = depth(s.outline);
  const belly: Sdf = (p) => p[2] - s.mid(p[0], p[1]) + s.thick(p[0], p[1]) * 0.35;
  m.cut(belly, { inside: C.blush, w: 0.6 });
  m.cut((p) => deep(p[0], p[1]) - 0.8, { inside: C.rose, w: 0.5, where: (p) => belly(p) > 0 });
  return m.cut((p) => Math.hypot(p[0] - tip[0], p[1] - tip[1], p[2] - tip[2]) - 1.8, { inside: C.bone, w: 0.5 });
};

/** Draws on the front of a mesh: points in its own plane, dropped onto what the viewer sees. */
const engrave = (m: Mesh, lines: readonly { at: readonly V[]; w: number; taper?: number }[]): Mesh => {
  const tree = new Bvh(m);
  for (const l of lines) m.line(curve3(l.at.map((p): Vec3 => [p[0], p[1], 0]), 4).map((p) => drop(tree, p, [0, 0, -1])), { w: l.w, taper: l.taper ?? 0.5 });
  return m;
};

/** The hollow between the swelling of the palm and the root of the fixed finger, on the front and on the back. */
const furrow = (z: number): Sdf => {
  const line = curve3([[0.9, 1.6, 0], [-0.1, -0.6, 0], [-0.4, -2.8, 0], [0, -5.2, 0]], 5);
  return (p) => {
    let near = Infinity;
    for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1], line[i]];
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y));
      const width = 1.5 * (1 - (i - 1 + t) / (line.length - 1)) + 0.1;
      near = Math.min(near, Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t, (p[2] - z) * 0.8) - width);
    }
    return near;
  };
};

export const palmMesh = (): Mesh => {
  // the slot the finger turns in, open toward what the claw holds
  const slot = [sMove(sTurn(sCylinder(2.3, 2.9), [1, 0, 0], 90), HINGE[0], HINGE[1], 0), sMove(sBox(8, 5, 2.9), HINGE[0] + 0.6, HINGE[1] + 2.3, 0)];
  const body = carveSoft(1.2, carve(swell(palm), ...slot), furrow(4.3), furrow(-4.3));
  const m = shell(sculpt(body, { min: [-9.6, -9, -4.6], max: [7.8, 14, 5], cell: 0.42, color: C.deepRose, smooth: 60, error: 0.045 }), palm, PALM_TIP);
  // the skin inside the joint
  const inSlot = (p: Vec3): boolean => Math.min(...slot.map((s) => s(p))) < 0.1;
  m.paint(C.plum, (p, n) => inSlot(p) && (p[2] * n[2] < -0.2 || (p[0] - HINGE[0]) * n[0] + (p[1] - HINGE[1]) * n[1] < -0.3));
  m.ink({ angle: 50, w: 0.6, min: 1, taper: 0.5, tol: 0.03, where: inSlot });
  engrave(m, [
    { at: [[-3.8, 11.0], [-5.6, 8.7], [-6.5, 5.6], [-6.7, 2.4], [-6.1, -0.6]], w: 0.7 },
    { at: [[-5.3, 5.2], [-5.5, 2.8], [-5.1, 0.4]], w: 0.5 },
  ]);
  const extra = [...PALM_TEETH.map(tooth(palm)), ...PALM_SPINES.map((s) => spine(s, C.deepRose))];
  m.add([...extra.map((e) => contact(e, m, 0.5)), ...PITS.map(pit(new Bvh(m)))]);
  // soft skin that fills the joint round the root of the finger
  m.add(ball(1, 12, 6, C.plum).scale(1.15, 0.62, 1.62).turnZ(30).move(2.75, 0.8, 0.05));
  m.add(ball(1, 16, 6, C.plum).turnX(90).scale(2.1, 2.1, 1.05).move(HINGE[0], HINGE[1], 0));
  // the knuckles the finger turns on
  const tree = new Bvh(m);
  for (const z of [1, -1]) {
    const face = drop(tree, [...HINGE, 0], [0, 0, -z]);
    m.add(lathe([[1.15, -0.5], [1.12, 0.3], [0.86, 0.42], [0.8, 0.36], [0.5, 0.56], [0, 0.62]], 18, z > 0 ? C.rose : C.blush, { smooth: 50 }).ink({ angle: 45, w: 0.5, only: 'in' }).turnX(90 * z).move(...face));
  }
  return m;
};

export const fingerMesh = (): Mesh => {
  const m = shell(sculpt(swell(finger), { min: [-4.6, -2.2, -2.6], max: [5, 12.6, 3.4], cell: 0.42, color: C.deepRose, smooth: 60, error: 0.045 }), finger, FINGER_TIP);
  engrave(m, [
    { at: [[2.0, 2.8], [2.2, 4.8], [1.7, 6.8], [0.7, 8.4]], w: 0.7 },
  ]);
  const extra = [...FINGER_TEETH.map(tooth(finger)), ...FINGER_SPINES.map((s) => spine(s, C.deepRose))];
  return m.add(extra.map((e) => contact(e, m, 0.5)));
};

export const wristMesh = (): Mesh => {
  const cup = melt(0.8, sMove(sEllipsoid(4.3, 1.9, 3.5), 0.6, -9.5, 0), sCapsule([0.8, -10.4, 0], [1.6, -14, 0], 2.7, 2.9));
  const m = sculpt(cup, { min: [-4.6, -14.5, -4.4], max: [5.8, -7, 4.4], cell: 0.5, color: C.deepRose, smooth: 60, error: 0.05 });
  m.cut((p) => -8.75 + 0.012 * (p[0] * p[0] + p[2] * p[2]) - p[1], { inside: C.rose, w: 0.5 });
  m.add(WRIST_SPINES.map((s) => contact(spine(s, C.deepRose), m, 0.5)));
  // the skin of the joint, seen in the crease
  return m.add(lathe([[2.0, 0], [2.2, 0.5], [2.0, 1.0]], 14, C.plum, { smooth: 60 }).move(0.2, -8.3, 0));
};

// From the end of the glove up the arm: bellows that take the bend of the wrist, the locking ring, and the padded sleeve
// that runs out of the picture. Modelled along +Z with the end of the glove at the origin.
import { type Vec3, DEG, TAU, add, cross, norm, qaxis, rotate, scale } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, box, lathe, loft } from '../../shapes.ts';

const v = (): Vec3 => [0, 0, 0];

/** A turned shape along +Z: pairs of radius and place on the axis. */
export const turned = (profile: readonly Vec2[], seg: number, color: Color, smooth = 40): Mesh => lathe(profile, seg, color, { smooth }).turnX(90);
/** Points round the axis at one place on it, over the side the eye can see. Degrees run from the bottom by way of the inner side. */
export const hoop = (r: number, z: number, n = 11, from = 10, to = 260): Vec3[] =>
  Array.from({ length: n }, (_, i): Vec3 => {
    const a = (from + ((to - from) * i) / (n - 1)) * DEG;
    return [Math.sin(a) * r, -Math.cos(a) * r, z];
  });

const FOLDS = { n: 3, step: 0.0125, low: 0.0362, high: 0.042 };
const END = FOLDS.n * FOLDS.step;
const bellows = (): Mesh => {
  const { n, step, low, high } = FOLDS;
  const profile: Vec2[] = [[low, -0.004]];
  for (let i = 0; i < n; i += 1) for (const [k, t] of [[0, 0], [0.85, 0.22], [1, 0.5], [0.85, 0.78]]) profile.push([low + (high - low) * k, (i + t) * step]);
  profile.push([low, END]);
  const m = turned(profile, 16, C.suitJoint, 70);
  for (let i = 1; i < n; i += 1) m.line(hoop(low + 0.0006, i * step), { w: 0.7 });
  return m;
};

/** The ring both halves of the suit lock into. */
const ring = (): Mesh => turned([[0.034, END - 0.002], [0.0462, END - 0.002], [0.0488, END + 0.001], [0.0488, END + 0.0125], [0.0462, END + 0.0155], [0.034, END + 0.0155]], 18, C.suitBand, 50).line(hoop(0.049, END + 0.0068, 12), { w: 0.5 });

/** The sleeve: a firm hem, then cloth that lies in folds, deeper on the inside of the arm. */
const FROM = END + 0.014;
const N = 16;
/** Ring by ring from the hem on. Crests and valleys take turns at even steps, so the light runs on straight over the folds. */
const HEM = 0.018;
const FOLD = 0.0165;
const COUNT = 9;
/** Radius at a ring, `a` round the arm: valleys are deeper on its inside. */
const wide = (i: number, a: number): number => 0.0553 + 0.0005 * i + (i % 2 ? 0.0009 : -0.0009 * (1 + Math.sin(a - 0.6)));
const sleeve = (side: Side): Mesh => {
  const at = (r: number, a: number, s: number): Vec3 => [Math.sin(a) * r, -Math.cos(a) * r, FROM + s];
  const round = (s: number, r: (a: number) => number): Vec3[] => Array.from({ length: N }, (_, k) => at(r((k / N) * TAU), (k / N) * TAU, s));
  const folds = Array.from({ length: COUNT }, (_, i) => round(HEM + i * FOLD, (a) => wide(i, a)));
  const m = loft([round(0, () => 0.0508), round(0.004, () => 0.0549), ...folds, round(0.175, () => 0.0595), round(0.2, () => 0.0598), round(0.42, () => 0.06)], C.suit, { smooth: 40 });
  if (side === 'right') m.paint(C.suitBand, (p) => p[2] > FROM + HEM + FOLD && p[2] < FROM + HEM + 2 * FOLD);
  m.line(hoop(0.0555, FROM + 0.014, 12), { w: 0.6 });
  // creases run along the valleys and lose themselves
  const crease = (i: number, from: number, to: number, w = 0.65): void => {
    m.line(Array.from({ length: 6 }, (_, k): Vec3 => {
      const a = (from + ((to - from) * k) / 5) * DEG;
      return at(wide(i, a) + 0.0005, a, HEM + i * FOLD);
    }), { w, taper: 0.035 });
  };
  crease(4, 30, 140);
  crease(4, 195, 250, 0.5);
  crease(6, 20, 105);
  crease(8, 60, 160);
  return m;
};

/** The list of jobs strapped to the left arm: a few stiff pages on a spine. */
const list = (): Mesh => {
  const m = box(0.042, 0.005, 0.038, C.suitDeep).move(0, 0, 0.002);
  m.add(box(0.038, 0.002, 0.036, C.tee).outline(0).move(0, 0.005, 0.001));
  m.add(box(0.047, 0.0095, 0.009, C.suitJoint).move(0, -0.0008, -0.019));
  [0.024, 0.028, 0.017].forEach((l, i) => m.line([[-0.014, 0.0073, -0.006 + i * 0.009], [-0.014 + l, 0.0073, -0.006 + i * 0.009]], { w: 0.3, taper: 0 }));
  return m;
};

/** Bends what runs along +Z toward `way`, all of it between `from` and `from + long`. */
const curl = (m: Mesh, way: Vec3, from: number, long: number): Mesh => {
  const d = norm(v(), way);
  const to = norm(v(), [d[0], d[1], 0]);
  const angle = Math.acos(d[2]);
  const axis = cross(v(), [0, 0, 1], to);
  const r = long / angle;
  return m.warp((p) => {
    const s = p[2] - from;
    if (s <= 0) return p;
    const a = (Math.min(s, long) / long) * angle;
    const mid = add(v(), scale(v(), to, r * (1 - Math.cos(a))), [0, 0, from + r * Math.sin(a)]);
    return add(v(), mid, rotate(v(), [p[0], p[1], Math.max(0, s - long)], qaxis([0, 0, 0, 1], axis, a)));
  });
};

export type Side = 'left' | 'right';
export const arm = (side: Side): Mesh => {
  const m = new Mesh().add(bellows(), ring(), sleeve(side));
  if (side === 'left') m.add(list().move(0, 0.0535, FROM + 0.05).turnZ(2));
  // past the edge of the picture the elbow turns outward, so a sleeve long enough for every tilt stays clear of the eye
  curl(m, [-0.55, -0.32, 0.77], FROM + 0.15, 0.05);
  // the wrist is bent: the forearm comes from the side and lies nearly level
  return curl(m, [-0.24, 0.24, 0.94], 0, END);
};

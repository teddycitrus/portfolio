// The ship on the slip: keel laid, ribs up, planked to about half. Bow at +X, the middle of the cradle at the origin.
import { type Vec3, DEG } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, curve2, extrude, lathe, sheet } from '../../shapes.ts';
import { strap } from './strap.ts';

const LONG = 15;
const BEAM = 18.6;
const TALL = 18.4;
/** Underside of the planks, amidships. */
const FLOOR = -2.5;

/** Lines of the hull at eleven stations from stern to bow, for a hull of length 1. */
const LINES = {
  beam: [0.078, 0.095, 0.108, 0.118, 0.126, 0.13, 0.128, 0.121, 0.106, 0.077, 0.012],
  keel: [0.064, 0.029, 0.012, 0.01, 0.01, 0.01, 0.01, 0.012, 0.026, 0.067, 0.179],
  rail: [0.25, 0.23, 0.216, 0.208, 0.205, 0.206, 0.212, 0.224, 0.243, 0.272, 0.312],
  full: [0.8, 0.68, 0.57, 0.55, 0.55, 0.6, 0.7, 0.82, 0.98, 1.16, 1.3],
};
const line = (row: keyof typeof LINES, s: number): number => {
  const v = LINES[row];
  const at = (i: number): number => v[Math.max(0, Math.min(10, i))];
  const i = Math.max(0, Math.min(9, Math.floor(s * 10)));
  const t = s * 10 - i;
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
};
const high = (y: number): number => (y - 0.01) * TALL + FLOOR;

/** Point on the hull: station 0..1, angle from the keel (0) to the rail (90, either side), `out` from the skin. */
const skin = (s: number, deg: number, out = 0): Vec3 => {
  const f = Math.abs(deg) * DEG;
  const [b, k, r] = [line('beam', s) * BEAM + out, high(line('keel', s)) - out, high(line('rail', s))];
  return [(s - 0.5) * LONG, r - (r - k) * Math.cos(f) ** 0.92, Math.sign(deg) * b * Math.sin(f) ** line('full', s)];
};

/** Strakes from the keel up: where each one ends, and its colour. */
const STRAKES: readonly { end: number; color: Color }[] = [
  { end: 0.6, color: C.bone },
  { end: 0.5, color: C.bone },
  { end: 0.67, color: C.bone },
  { end: 0.43, color: C.mint },
  { end: 0.55, color: C.bone },
  { end: 0.37, color: C.bone },
];

/** One side of the planking. Each strake lies over the one below it. */
const planks = (): Mesh => {
  const m = new Mesh();
  const span = 86 / STRAKES.length;
  STRAKES.forEach(({ end, color }, j) => {
    const [f0, f1] = [4 + span * j, 4 + span * (j + 1)];
    const at = (u: number, v: number): Vec3 => skin(u * end, f0 + (f1 - f0) * v, 0.22 - 0.1 * v);
    const n = Math.round(end * 16);
    const s = sheet(at, n, 1, color, { smooth: 30, solid: 0.12 });
    s.paint(C.steel, (_, q) => q[2] - q[1] < -0.2);
    const lift = (u: number, v: number): Vec3 => skin(u * end, f0 + (f1 - f0) * v, 0.23 - 0.1 * v);
    s.line(Array.from({ length: n + 1 }, (_, i) => lift(i / n, 0)), { w: 0.6, taper: 0 });
    s.line([lift(1, 0), lift(1, 1)], { w: 0.8, taper: 0 });
    if (j === STRAKES.length - 1) s.line(Array.from({ length: n + 1 }, (_, i) => lift(i / n, 1)), { w: 0.7, taper: 0 });
    m.add(s);
  });
  return m;
};

const RIBS = 12;
const ribs = (): Mesh => {
  const m = new Mesh();
  const steps = [8, 28, 48, 68, 90];
  for (let i = 0; i < RIBS; i += 1) {
    const s = 0.065 + (i / (RIBS - 1)) * 0.865;
    const above = 0.34 + 0.24 * Math.abs(Math.sin(i * 2.4)) + (s > 0.6 ? (s - 0.6) * 1.2 : 0);
    const half = steps.map((f) => skin(s, f, -0.02));
    const top = half[half.length - 1];
    half.push([top[0], top[1] + above, top[2] + 0.02]);
    const path = [...half.map((p): Vec3 => [p[0], p[1], -p[2]]).reverse(), ...half];
    /** Is this step of the rib behind the planks? */
    const covered = (step: number): boolean => {
      const j = step > half.length ? step - half.length - 1 : half.length - 1 - step;
      if (step === half.length) return STRAKES[0].end > s;
      if (j >= steps.length - 1) return false;
      return [steps[j], steps[j + 1]].some((f) => STRAKES[Math.min(5, Math.max(0, Math.floor(((f - 4) / 86) * 6)))].end > s);
    };
    m.add(strap(path, [1, 0, 0], 0.27, 0.24, s > 0.44 ? C.burnt : C.steel, { ink: 0.6, skip: (step, inner) => !inner && covered(step) }));
  }
  return m;
};

/** Keel and stem in one sweep, a little proud of the planks. */
const keel = (): Mesh => {
  const p: Vec2[] = [[-0.035, 0.085], [0.0, 0.055], [0.06, 0.03], [0.14, 0.006], [0.25, -0.003], [0.45, -0.004], [0.65, -0.004], [0.77, 0.007], [0.87, 0.041], [0.945, 0.097], [0.99, 0.165], [1.018, 0.24], [1.045, 0.315], [1.085, 0.385]];
  const path = curve2(p, 2).map(([s, y]): Vec3 => [(s - 0.5) * LONG, high(y), 0]);
  return strap(path, [0, 0, 1], (k) => 0.44 - 0.14 * k, (k) => 0.48 - 0.14 * k, C.orange, { ink: 0.7 });
};

/** Thin battens that show where the next planks will go. */
const battens = (): Mesh => {
  const m = new Mesh();
  for (const [f, from] of [[46, 0.6], [82, 0.33]]) {
    const path = Array.from({ length: 10 }, (_, i) => skin(from + ((0.965 - from) * i) / 9, f, 0.12));
    m.add(strap(path, [0, 1, 0], 0.2, 0.1, C.mint, { ink: 0.5 }));
  }
  return m;
};

const transom = (): Mesh => {
  const half = [90, 74, 58, 42, 26, 10].map((f): Vec2 => { const p = skin(0, f, 0.2); return [p[2], p[1]]; });
  const outline: Vec2[] = [...half.map(([z, y]): Vec2 => [-z, y]), ...half.slice().reverse()];
  const m = extrude(outline, 0.24, C.mint, { bevel: 0.05, smooth: 20 }).ink({ angle: 55, w: 0.7 });
  const port = lathe([[0, 0], [0.62, 0], [0.62, 0.1], [0.46, 0.16], [0.44, 0.08], [0, 0.08]], 18, [C.bone, C.bone, C.bone, C.bone, C.deepTeal], { smooth: 30 }).ink({ angle: 40, w: 0.5 });
  m.add(port.turnX(-90).move(0, 0.35, -0.12));
  return m.turnY(90).move(-LONG / 2 + 0.02, 0, 0);
};

/** Screw at the stern: a boss and three broad blades. */
const screw = (): Mesh => {
  const m = lathe([[0, -0.3], [0.34, -0.3], [0.36, 0.1], [0.2, 0.55], [0, 0.72]], 14, C.steel, { smooth: 50 }).ink({ angle: 50, w: 0.5 });
  const blade = extrude([[-0.16, 0.2], [0.16, 0.2], [0.5, 0.95], [0.44, 1.35], [0.1, 1.55], [-0.24, 1.4], [-0.36, 1.0]], 0.1, C.orange, { smooth: 40 }).ink({ angle: 60, w: 0.6 });
  blade.turnY(28);
  for (let i = 0; i < 3; i += 1) m.add(blade.clone().turnZ(i * 120).turnX(90));
  return m.turnZ(90).move((-0.045 - 0.5) * LONG, high(0.02), 0);
};

export const ship = (): Mesh => {
  const side = planks();
  const lines = battens();
  return keel().add(ribs(), side, side.mirrored('z'), lines, lines.mirrored('z'), transom(), screw());
};

export const asset = ship;
export const space = true;

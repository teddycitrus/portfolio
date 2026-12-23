// PEO Competitive Programming Challenge: a numeral 1 inside a laurel wreath, hung on an iron ring hammered in flats like
// the one Canadian engineers wear. Light is painted as coming from the left.
import { type Vec3, DEG, TAU, dot, norm } from '../../../../src/math.ts';
import type { StopView } from '../../model.ts';
import { Mesh } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import { type Vec2, extrude } from '../../shapes.ts';
import { cutGem, outward, side } from './ledge.ts';

/** Middle of the ring, and its radius to the middle of the band. */
const MID = 4.7;
const R = 3.55;

const SUN = norm([0, 0, 0] as Vec3, [-0.62, 0.5, 0.6]);

/** The ring stands on edge. Its outside is struck in flats of uneven length, its inside is smooth. */
export const iron = (): Mesh => {
  const rand = rng(5);
  const m = new Mesh();
  const n = 26;
  const [wide, thick] = [0.62, 0.3];
  const rows = Array.from({ length: n }, (_, i) => {
    const a = ((i + (rand() - 0.5) * 0.5) / n) * TAU;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const bulge = thick * (0.85 + rand() * 0.35);
    return [[R - thick, wide], [R + bulge * 0.55, wide], [R + bulge, wide * 0.55], [R + bulge, -wide * 0.55], [R + bulge * 0.55, -wide], [R - thick, -wide]].map(([r, z]) => m.vertex(s * r, c * r, z));
  });
  for (let i = 0; i < n; i += 1) {
    const [a, b] = [rows[i], rows[(i + 1) % n]];
    for (let k = 0; k < 6; k += 1) {
      const l = (k + 1) % 6;
      m.quad(a[k], b[k], b[l], a[l], C.steel, 0);
    }
  }
  outward(m).paint((_, q) => {
    const l = dot(q, SUN);
    return l > 0.55 ? C.steel : C.mast;
  });
  return m.ink({ angle: 9, w: 0.5, where: (p) => Math.hypot(p[0], p[1]) > R + 0.05 }).ink({ angle: 60, w: 0.6, where: (p) => Math.hypot(p[0], p[1]) <= R + 0.05 });
};

/** One laurel leaf along +Y, folded along its middle, pointed at both ends. */
const blade = (l: number, w: number, light: number, dark: number): Mesh => {
  const m = new Mesh();
  const out: Vec2[] = [[0.0, 0], [0.62, 0.2], [1, 0.48], [0.72, 0.78], [0, 1]];
  const rib = out.map(([, t]) => m.vertex(0, t * l, 0.1 * w + 0.16 * l * Math.sin(t * Math.PI) * 0.5));
  const under = out.map(([, t]) => m.vertex(0, t * l, -0.12 * w + 0.16 * l * Math.sin(t * Math.PI) * 0.5));
  const rim = [1, -1].map((s) => out.map(([x, t], i) => (i === 0 || i === out.length - 1 ? rib[i] : m.vertex(s * x * w, t * l, -0.2 * w * x + 0.16 * l * Math.sin(t * Math.PI) * 0.5))));
  for (let i = 1; i < out.length; i += 1) {
    const f = (a: number, b: number, c: number, d: number, color: number) => {
      if (a !== b && b !== c && a !== c) m.tri(a, b, c, color, 0);
      if (a !== d && d !== c && a !== c) m.tri(a, c, d, color, 0);
    };
    f(rib[i - 1], rim[0][i - 1], rim[0][i], rib[i], dark);
    f(rib[i - 1], rib[i], rim[1][i], rim[1][i - 1], light);
    f(under[i - 1], under[i], rim[0][i], rim[0][i - 1], dark);
    f(under[i - 1], rim[1][i - 1], rim[1][i], under[i], light);
  }
  return m.line(rib.map((i): Vec3 => [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2] + 0.015]), { w: 0.55, taper: 0.4 });
};
/** One branch, from the bottom of the ring up its right side, leaves pointing the way it grows. */
const branch = (seed: number): Mesh => {
  const rand = rng(seed);
  const m = new Mesh();
  const steps = 10;
  for (let i = 0; i < steps; i += 1) {
    const a = (166 - (i / (steps - 1)) * 128) * DEG;
    const run = Math.atan2(Math.sin(a), -Math.cos(a)) / DEG;
    const size = 2.05 - 0.6 * (i / (steps - 1)) ** 2;
    // a pair of leaves and one between them, each set tucked under the tips of the one before
    for (const [lean, lift, z, k] of [[-42, 16, 0.36, 1], [40, 16, 0.36, 0.86], [0, 13, 0.62, 1]] as const) {
      const leaf = blade(size * k, 0.27 * size * k, C.gold, C.pennant);
      leaf.turnX(lift).turnZ(run - 90 + lean + (rand() - 0.5) * 9);
      m.add(leaf.move(Math.sin(a) * R, Math.cos(a) * R, z));
    }
  }
  return m;
};
/** The stone the two branches meet behind. */
const clasp = (): Mesh => {
  const sides = [side([0, 0, 1], [0, 0, 0.42], C.amethystPale), side([0, 0, -1], [0, 0, -0.3], C.amethystDeep)];
  for (let i = 0; i < 6; i += 1) {
    const [x, y] = [Math.cos((i * 60 + 30) * DEG), Math.sin((i * 60 + 30) * DEG)];
    const light = -0.62 * x + 0.5 * y;
    sides.push(side([x, y, 0.95], [x * 0.62, y * 0.62, 0.3], light > 0.3 ? C.amethystPale : light > -0.4 ? C.amethyst : C.amethystDeep), side([x, y, 0], [x * 0.8, y * 0.8, 0], C.amethyst));
  }
  return cutGem(sides, 9).ink({ angle: 12, w: 0.55 });
};

/** The numeral, with a flag at its head and a slab for a foot. */
export const one = (): Mesh => {
  const o: Vec2[] = [[-1.3, 0], [1.3, 0], [1.3, 0.62], [0.62, 0.74], [0.62, 4.75], [0.05, 4.75], [-1.25, 3.95], [-1.25, 3.2], [-0.52, 3.5], [-0.52, 0.74], [-1.3, 0.62]];
  const m = extrude(o, 1.1, C.bone, { bevel: 0.15, smooth: 0 });
  m.paint((_, n) => (Math.abs(n[2]) > 0.9 ? C.bone : dot(n, SUN) > 0.35 ? C.dish : C.crustPale));
  return m.ink({ angle: 24, w: 0.6 });
};

export const wreath = (): Mesh => {
  const m = iron();
  // a block on the inside of the ring carries the numeral
  const block = extrude([[-1.05, -3.35], [1.05, -3.35], [0.85, -2.45], [-0.85, -2.45]], 1.05, C.steel, { bevel: 0.1, smooth: 0 }).ink({ angle: 24, w: 0.55 });
  m.add(branch(3), branch(9).mirrored('x'), block, clasp().move(0, -R - 0.05, 1.05), one().move(0.05, -2.45, 0.2));
  return m.move(0, MID, 0);
};
export const asset = wreath;
export const stop: StopView = { pos: [0, 5.2, 15.5], look: [0, 4.6, 0], up: [0, 1, 0] };

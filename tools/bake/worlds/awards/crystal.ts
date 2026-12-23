// Amethyst: six-sided points cut from planes, grown together into a few clusters that are used again and again.
import { type Vec3, DEG, TAU, cross, dot, norm } from '../../../../src/math.ts';
import { type Color, Mesh, blend } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';

/** One flat side of a convex solid: everything with p . n below d is inside. */
export interface Side {
  n: Vec3;
  d: number;
  color: Color;
}

/** The solid left between flat sides. Every face is exactly flat, neighbours share their corners. */
export const cutGem = (sides: readonly Side[], size = 100): Mesh => {
  const m = new Mesh();
  const ids = new Map<string, number>();
  const id = (p: Vec3): number => {
    const key = p.map((x) => Math.round(x * 2e4)).join();
    let i = ids.get(key);
    if (i === undefined) ids.set(key, (i = m.vertex(...p)));
    return i;
  };
  for (const s of sides) {
    const u = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, Math.abs(s.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], s.n));
    const v = cross([0, 0, 0] as Vec3, s.n, u);
    let face = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Vec3 => [0, 1, 2].map((i) => s.n[i] * s.d + (u[i] * a + v[i] * b) * size) as Vec3);
    for (const o of sides) {
      if (o === s) continue;
      const next: Vec3[] = [];
      face.forEach((p, i) => {
        const q = face[(i + 1) % face.length];
        const [a, b] = [dot(p, o.n) - o.d, dot(q, o.n) - o.d];
        if (a <= 0) next.push(p);
        if (a < 0 !== b < 0 && Math.abs(a - b) > 1e-12) next.push([0, 1, 2].map((k) => p[k] + ((q[k] - p[k]) * a) / (a - b)) as Vec3);
      });
      face = next;
      if (face.length < 3) break;
    }
    const loop = face.map(id).filter((x, i, l) => x !== l[(i + 1) % l.length]);
    for (let i = 2; i < loop.length; i += 1) m.tri(loop[0], loop[i - 1], loop[i], s.color, 0);
  }
  return m;
};

export interface Point {
  /** radius and full height; the root goes a little below y = 0 */
  r: number;
  h: number;
  seed: number;
  /** length of the tip in radii */
  tip?: number;
  /** colours: sides, tip, root */
  side?: readonly Color[];
  top?: readonly Color[];
  root?: Color;
  /** share of the height over which the root colour gives way */
  deep?: number;
}

/** Dark, but not so dark that the foot is lost against the wall. */
const ROOT = blend(C.amethystDeep, C.amethyst, 0.3);
/** One crystal standing on y = 0: six uneven sides, a tip whose faces come in large and small ones, a dark root. */
export const point = ({ r, h, seed, tip = 1.7, side = [C.amethyst], top = [C.amethystPale, C.amethystPale, blend(C.amethyst, C.amethystPale, 0.45)], root = ROOT, deep = 0.5 }: Point): Mesh => {
  const rand = rng(seed * 7919 + 13);
  const turn = rand() * TAU;
  const sides: Side[] = [];
  const lift = 2.2 * DEG;
  const peak: Vec3 = [(rand() - 0.5) * r * 0.35, h, (rand() - 0.5) * r * 0.35];
  const steep = Math.atan2(0.87, tip);
  for (let i = 0; i < 6; i += 1) {
    const a = turn + (i / 6) * TAU + (rand() - 0.5) * 0.12;
    const n: Vec3 = [Math.cos(a) * Math.cos(lift), Math.sin(lift), Math.sin(a) * Math.cos(lift)];
    sides.push({ n, d: r * (0.8 + rand() * 0.16), color: side[i % side.length] });
    // large and small faces take turns round the tip, as they do on quartz
    const small = i % 2 ? r * (0.06 + rand() * 0.16) : 0;
    const t: Vec3 = [Math.cos(a) * Math.cos(steep), Math.sin(steep), Math.sin(a) * Math.cos(steep)];
    sides.push({ n: t, d: dot(t, peak) + small * Math.cos(steep), color: top[i % top.length] });
  }
  sides.push({ n: [0, -1, 0], d: r * 0.6, color: root });
  const m = cutGem(sides, h * 3);
  // the root is dark: light does not get down between them
  const to = h * deep;
  for (let i = 0; i < m.c.length; i += 1) {
    const y = m.p[m.t[i] * 3 + 1];
    if (y < to) m.c[i] = blend(root, m.c[i], Math.max(0, y / to));
  }
  return m;
};

/** Points that share a root, the tallest upright, the rest leaning away from it. */
export interface Lean extends Omit<Point, 'seed'> {
  /** degrees off upright, on which bearing, and how far out the root sits */
  lean: number;
  at: number;
  out: number;
}
export const cluster = (seed: number, list: readonly Lean[], { ink = 0.6, outline = 1 } = {}): Mesh => {
  const m = new Mesh();
  list.forEach((l, i) => {
    const p = point({ ...l, seed: seed * 31 + i });
    if (ink) p.ink({ angle: 12, w: ink, where: (q) => q[1] > l.h * 0.12 });
    m.add(p.turnX(l.lean).turnY(l.at).move(Math.sin(l.at * DEG) * l.out, 0, Math.cos(l.at * DEG) * l.out));
  });
  return m.outline(outline);
};

/** The clusters the hollow is lined with: a giant with company, and a handful of middling ones. */
export const burst = (): Mesh =>
  cluster(1, [
    { r: 1.5, h: 9.5, lean: 4, at: 20, out: 0 },
    { r: 1.15, h: 6.6, lean: 22, at: 75, out: 1.0 },
    { r: 1.25, h: 5.8, lean: 20, at: 200, out: 1.1 },
    { r: 0.95, h: 4.6, lean: 36, at: 140, out: 1.4 },
    { r: 0.9, h: 4.1, lean: 38, at: 310, out: 1.2 },
    { r: 0.75, h: 3.3, lean: 50, at: 30, out: 1.5 },
  ]);
export const fan = (): Mesh =>
  cluster(2, [
    { r: 1.15, h: 5.6, lean: 7, at: 0, out: 0.1 },
    { r: 1.05, h: 4.5, lean: 25, at: 100, out: 0.9 },
    { r: 0.95, h: 3.8, lean: 28, at: 230, out: 0.95 },
    { r: 0.85, h: 2.9, lean: 42, at: 160, out: 1.2 },
    { r: 0.85, h: 3.1, lean: 40, at: 320, out: 1.1 },
  ]);

export const asset = (): Mesh => burst().move(-6, 0, 0).add(fan().move(3, 0, 2), point({ r: 1, h: 6, seed: 4 }).ink({ angle: 12, w: 0.6 }).move(10, 0.4, 0));
export const space = true;

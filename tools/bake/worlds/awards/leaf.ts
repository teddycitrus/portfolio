// Hack Canada: a gold maple leaf standing on its stem. Outline from the flag's construction sheet, eleven points, with a
// vein running to each. The faces fall away from the veins on both sides, as on a folded leaf.
import earcut from 'earcut';
import { type Vec3, clamp, dot, norm } from '../../../../src/math.ts';
import type { StopView } from '../../model.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, offset, tube } from '../../shapes.ts';
import { type Side, cutGem } from './crystal.ts';

export const HEIGHT = 9;
/** Sheet units: 400 from the middle up to the top point, 406 down to the end of the stem. */
const K = HEIGHT / 806;

type Kind = 'tip' | 'dip' | 'foot';
/** Right half, from the top point down to the stem. Between the points lie small round notches: two ends and the centre. */
const TIPS: Vec2[] = [[0, 400], [150, 302], [216, 171], [360, 137], [372, -13], [203, -244]];
const NOTCHES: [Vec2, Vec2, Vec2, number][] = [
  [[66.46, 269.565], [84.543, 264.208], [78.043, 275.467], 13],
  [[109.101, 91.591], [131.369, 80.245], [121.862, 89.111], 13],
  [[236.968, 121.603], [251.637, 113.967], [248.934, 126.683], 13],
  [[322.808, 22.534], [329.678, 6.735], [335.172, 18.517], 13],
  [[183.74, -165.45], [179.705, -179.999], [191.921, -175.553], 13],
  [[31.229, -213.712], [8.955, -233.418], [27.929, -232.423], 19],
];
/** Where veins part: the foot of the blade, one on the middle vein, two on the side vein. */
const FOOT: Vec2 = [0, -196];
const MID: Vec2 = [0, 128];
const SIDE1: Vec2 = [150, -55];
const SIDE2: Vec2 = [232, 17];

interface Node {
  at: Vec2;
  kind: Kind;
}
const half: Node[] = TIPS.flatMap((t, i) => {
  const [a, b, c, r] = NOTCHES[i];
  const m = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]];
  const l = Math.hypot(m[0], m[1]);
  const kind: Kind = i === 5 ? 'foot' : 'dip';
  return [{ at: t, kind: 'tip' as Kind }, { at: a, kind }, { at: [c[0] + (m[0] / l) * r, c[1] + (m[1] / l) * r] as Vec2, kind }, { at: b, kind }];
});

/** Half thickness of the leaf in sheet units: thick along the veins, thinner at the points. */
const THICK: Record<Kind, number> = { tip: 21, dip: 28, foot: 30 };
const VEIN = { foot: 46, mid: 80, side1: 70, side2: 60 };

/** Every vein, as straight runs in the sheet's plane (right half; the left mirrors it). */
const VEINS: [Vec2, Vec2][] = [[FOOT, TIPS[0]], [FOOT, SIDE1], [SIDE1, SIDE2], [SIDE2, TIPS[3]], [MID, TIPS[1]], [SIDE1, TIPS[2]], [SIDE2, TIPS[4]], [FOOT, TIPS[5]]];
/** The side of a vein that looks up and to the left is light, the other dark. */
const tone = (x: number, y: number, face: number): Color => {
  let best = Infinity;
  let light = 0;
  for (const s of [1, -1])
    for (const [a, b] of VEINS) {
      const [ex, ey] = [(b[0] - a[0]) * s, b[1] - a[1]];
      const [wx, wy] = [x - a[0] * s, y - a[1]];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
      const [dx, dy] = [wx - ex * t, wy - ey * t];
      const d = Math.hypot(dx, dy);
      if (d < best) [best, light] = [d, dx * -0.6 * face + dy * 0.8];
    }
  return light > 0 ? C.gold : C.pennant;
};

export const leaf = (): Mesh => {
  const m = new Mesh();
  // the whole outline, clockwise from the top
  const ring: Node[] = [...half, ...half.slice(1).reverse().map((n) => ({ at: [-n.at[0], n.at[1]] as Vec2, kind: n.kind }))];
  const outer = ring.map((n) => n.at);
  // `offset` works counter-clockwise, so the ring is turned round for it and back
  const inner = offset([...outer].reverse(), -9).reverse();
  const front = (face: 1 | -1) => {
    const edge = ring.map((n, i) => m.vertex(inner[i][0], inner[i][1], THICK[n.kind] * face));
    const v = (p: Vec2, h: number) => m.vertex(p[0], p[1], h * face);
    const foot = v(FOOT, VEIN.foot);
    const mid = v(MID, VEIN.mid);
    // both halves are cut into the same triangles, mirrored
    const cuts = new Map<string, number[]>();
    const fill = (name: string, loop: number[]): void => {
      const cap = cuts.get(name) ?? (earcut(loop.flatMap((i) => [m.p[i * 3], m.p[i * 3 + 1]]), [], 2) as number[]);
      cuts.set(name, cap);
      for (let i = 0; i < cap.length; i += 3) {
        const [a, b, c] = [loop[cap[i]], loop[cap[i + 1]], loop[cap[i + 2]]];
        const turn = (m.p[b * 3] - m.p[a * 3]) * (m.p[c * 3 + 1] - m.p[a * 3 + 1]) - (m.p[c * 3] - m.p[a * 3]) * (m.p[b * 3 + 1] - m.p[a * 3 + 1]);
        if (turn * face > 0) m.tri(a, b, c, C.gold, 0);
        else m.tri(a, c, b, C.gold, 0);
      }
    };
    const n = ring.length;
    for (const s of [1, -1]) {
      const at = (i: number) => edge[s > 0 ? i : (n - i) % n];
      const side1 = v([SIDE1[0] * s, SIDE1[1]], VEIN.side1);
      const side2 = v([SIDE2[0] * s, SIDE2[1]], VEIN.side2);
      const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
      fill('top', [mid, ...run(0, 4)]);
      fill('gap', [foot, mid, ...run(4, 8), side1]);
      fill('side', [side1, ...run(8, 12), side2]);
      fill('end', [side2, ...run(12, 16)]);
      fill('low', [foot, side1, side2, ...run(16, 20)]);
      fill('base', [foot, ...run(20, 23)]);
    }
    fill('stem', [foot, edge[23], edge[n - 23]]);
    return edge;
  };
  const [f, b] = [front(1), front(-1)];
  // the rim: a bevel on each side and the edge between
  const rim = ([1, -1] as const).map((face) => ring.map((n) => m.vertex(n.at[0], n.at[1], (THICK[n.kind] - 9) * face)));
  ring.forEach((_, i) => {
    const j = (i + 1) % ring.length;
    m.quad(f[i], f[j], rim[0][j], rim[0][i], C.hot, 0);
    m.quad(rim[0][i], rim[0][j], rim[1][j], rim[1][i], C.ochre, 0);
    m.quad(rim[1][i], rim[1][j], b[j], b[i], C.hot, 0);
  });
  const bevel = m.triangles - ring.length * 6;
  for (let t = 0; t < bevel; t += 1) {
    const q = m.center(t);
    m.c[t * 3] = m.c[t * 3 + 1] = m.c[t * 3 + 2] = tone(q[0], q[1], Math.sign(q[2]));
  }
  for (let t = bevel; t < m.triangles; t += 1) {
    const n = m.faceNormal(t);
    const lit = dot(n, norm([0, 0, 0] as Vec3, [-0.6, 0.8, 0]));
    if (m.c[t * 3] === C.hot) m.c[t * 3] = m.c[t * 3 + 1] = m.c[t * 3 + 2] = lit > 0.15 ? C.hot : C.ochre;
  }
  m.ink({ angle: 60, w: 0.6, only: 'out' });
  // veins drawn from the foot outward, thinning as they go
  for (const face of [1, -1]) {
    const vein = (pts: Vec2[], hs: number[], w: number) => m.line(pts.map((p, i): Vec3 => [p[0], p[1], (hs[i] + 0.4) * face]), { w, taper: 0.5 });
    for (const s of [1, -1]) {
      const q = (p: Vec2): Vec2 => [p[0] * s, p[1]];
      const end = (i: number): Vec2 => q(inner[i * 4]);
      if (s > 0) vein([FOOT, MID, end(0)], [VEIN.foot, VEIN.mid, THICK.tip], 0.95);
      vein([FOOT, q(SIDE1), q(SIDE2), end(3)], [VEIN.foot, VEIN.side1, VEIN.side2, THICK.tip], 0.9);
      vein([MID, end(1)], [VEIN.mid, THICK.tip], 0.8);
      vein([q(SIDE1), end(2)], [VEIN.side1, THICK.tip], 0.8);
      vein([q(SIDE2), end(4)], [VEIN.side2, THICK.tip], 0.8);
      vein([FOOT, end(5)], [VEIN.foot, THICK.tip], 0.85);
    }
  }
  m.scale(K);
  // the stem, swelling where it was joined to the twig
  const y = (u: number) => u * K;
  const stem = tube([[0, y(-186), 0], [0, y(-238), 0], [0, y(-300), 0], [0, y(-372), 0], [0, y(-406), 0]], (t) => [0.5, 0.47, 0.22, 0.27, 0.38][Math.round(t * 4)], 10, C.pennant, { smooth: 50 }).ink({ angle: 50, w: 0.6 });
  m.add(stem).move(0, y(406), 0);
  // a leaf is never flat: the side lobes fall back, the top point leans forward
  return m.warp((p) => {
    const up = Math.max(0, p[1] - 4.6);
    return [p[0], p[1], p[2] - 0.05 * p[0] * p[0] + 0.035 * up * up];
  });
};

/** Broken stumps of six-sided crystal, flat on top, for things to stand on. `top` is the height of the middle one. */
export const stumps = (list: readonly { x: number; z: number; r: number; h: number; turn: number; tilt?: number }[], side: Color = C.amethyst, cap: Color = C.amethystPale): Mesh => {
  const m = new Mesh();
  for (const s of list) {
    const sides: Side[] = Array.from({ length: 6 }, (_, i) => {
      const a = ((s.turn + i * 60) * Math.PI) / 180;
      return { n: [Math.cos(a), 0, Math.sin(a)] as Vec3, d: s.r * (0.82 + 0.1 * ((i * 7 + s.turn) % 3)), color: side };
    });
    const t = s.tilt ?? 0;
    const up = norm([0, 0, 0] as Vec3, [Math.cos(s.turn) * t, 1, Math.sin(s.turn) * t]);
    sides.push({ n: up, d: s.h * up[1], color: cap }, { n: [0, -1, 0], d: 0.35, color: side });
    const p = cutGem(sides, 30);
    for (let i = 0; i < p.c.length; i += 1) if (p.c[i] === side && p.p[p.t[i] * 3 + 1] < 0) p.c[i] = C.amethystDeep;
    m.add(p.ink({ angle: 20, w: 0.6 }).move(s.x, 0, s.z));
  }
  return m;
};
export const PLINTH = 1.7;
export const plinth = (): Mesh =>
  stumps([
    { x: 0, z: 0, r: 1.45, h: PLINTH, turn: 12 },
    { x: 2.05, z: 0.7, r: 1.05, h: 1.0, turn: 40, tilt: 0.12 },
    { x: -1.95, z: 0.9, r: 1.1, h: 0.7, turn: 5, tilt: -0.1 },
    { x: 0.3, z: 2.0, r: 1.0, h: 0.55, turn: 28, tilt: 0.1 },
    { x: -1.05, z: -1.45, r: 1.1, h: 1.15, turn: 50, tilt: 0.14 },
    { x: 1.25, z: -1.45, r: 0.95, h: 0.6, turn: 18, tilt: -0.12 },
  ]);

export const parts = (): Part[] => [
  { name: 'awards-leaf', mesh: leaf(), pos: [0, PLINTH - 0.15, 0], motion: { kind: 'swing', axis: [0, 1, 0], degrees: 24, period: 46 } },
  { name: 'awards-leaf-plinth', mesh: plinth() },
];
export const stop: StopView = { pos: [0, PLINTH + HEIGHT * 0.52, 15.5], look: [0, PLINTH + HEIGHT * 0.47, 0], up: [0, 1, 0] };

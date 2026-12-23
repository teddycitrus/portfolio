// Education: the memorial tower of the university, alone in the desert, with a stretch of its arcade half under sand.
import { type Vec3, DEG, smooth } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import { rng } from '../../noise.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, ball, box, circle, extrude, lathe, loft, sheet, tube } from '../../shapes.ts';

/* ---------- measures ---------- */

/** Half the width of the plain shaft. */
const W = 1.9;
/** How far the walls go into the ground. */
const DEEP = -0.6;
/** Buttress strips, two at every corner, from `A` to `B` off the middle of a wall. */
const [A, B] = [1.08, 1.68];
/** Buttress stages: where each ends and how far out it stands. */
const STAGES = [
  { top: 4.9, out: 2.64 },
  { top: 6.9, out: 2.46 },
  { top: 11.0, out: 2.28 },
  { top: 12.6, out: 2.12 },
];
/** They start inside the wall, clear of the bell chamber behind it. */
const BACK = 1.64;
/** Thickness of the walls with windows in them. */
const T = 0.34;
/** Floor of the bell chamber. */
const LOFT = 9.75;
const EDGE = 0.7;
const FINE = 0.5;

/* ---------- small makers ---------- */

const solid = (o: readonly Vec2[], depth: number, color: Color, holes: Vec2[][] = []): Mesh => extrude(o, depth, color, { smooth: 0, holes });
const path = (m: Mesh, points: readonly Vec3[], w = EDGE): Mesh => m.line(points, { w, taper: 0 });
/** An outline given as (z, y), pushed along X: `w` wide, centred. `lines` picks the corners that get an edge drawn. */
const run = (o: readonly Vec2[], w: number, color: Color, lines: readonly number[] = []): Mesh => {
  const m = solid(o, w, color).turnY(-90);
  for (const i of lines) path(m, [[-w / 2, o[i][1], o[i][0]], [w / 2, o[i][1], o[i][0]]]);
  return m;
};
/**
 * Pointed arch: feet at `foot`, curve from `spring` up. `c` is how far past the middle each side is struck, so two
 * arches with the same `c` run parallel.
 */
interface Arch {
  half: number;
  c: number;
  spring: number;
  foot: number;
}
const lancet = ({ half, c, spring, foot }: Arch, n = 5): Vec2[] => {
  const r = half + c;
  const end = Math.acos(c / r);
  const side = Array.from({ length: n + 1 }, (_, i): Vec2 => [r * Math.cos((i / n) * end) - c, spring + r * Math.sin((i / n) * end)]);
  return [[-half, foot], [half, foot], ...side, ...side.slice(0, -1).reverse().map(([x, y]): Vec2 => [-x, y])];
};
const wider = (a: Arch, by: number, foot = a.foot): Arch => ({ ...a, half: a.half + by, foot });
/** Moulding round an arch from `z0` to `z1`. `edges` picks the front edges that get drawn: 0 the outer one, 1 the inner. */
const hood = (a: Arch, inner: number, outer: number, foot: number, z0: number, z1: number, n = 5, edges = [0, 1]): Mesh => {
  const [o, i] = [lancet(wider(a, outer, foot), n), lancet(wider(a, inner, foot), n)];
  const m = solid([...o.slice(1), o[0], i[0], ...i.slice(2).reverse(), i[1]], z1 - z0, C.bone).move(0, 0, (z0 + z1) / 2);
  const round = (l: Vec2[]): Vec3[] => [...l.slice(1), l[0]].map(([x, y]): Vec3 => [x, y, z1]);
  for (const e of edges) path(m, round([o, i][e]));
  return m;
};
/** Pyramid on a square foot, its four edges drawn. */
const spike = (w: number, y0: number, y1: number, color: Color, ink = FINE): Mesh => {
  const m = new Mesh();
  const v = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, z]) => m.vertex((x * w) / 2, y0, (z * w) / 2));
  const t = m.vertex(0, y1, 0);
  for (let i = 0; i < 4; i += 1) {
    m.tri(v[i], v[(i + 1) % 4], t, color, 0);
    path(m, [m.at(v[i]), [0, y1, 0]], ink);
  }
  return m.quad(v[3], v[2], v[1], v[0], color, 0);
};
/** Square post with its corners drawn. */
const post = (w: number, y0: number, y1: number, color: Color, ink = EDGE): Mesh => {
  const m = box(w, y1 - y0, w, color).move(0, y0, 0);
  for (const x of [-w / 2, w / 2]) for (const z of [-w / 2, w / 2]) path(m, [[x, y0, z], [x, y1, z]], ink);
  return m;
};
/** Eight-sided bead: carved leaves and knobs. */
const bead = (r: number, h: number, color: Color): Mesh => lathe([[0, -h], [r, 0], [0, h]], 4, color, { smooth: 0 });
/** Steep little gable `w` wide, front at z = 0, running back by `d`. */
const gable = (w: number, h: number, d: number): Mesh => {
  const [x, lip] = [w / 2, 0.09];
  const m = solid([[-x, 0], [x, 0], [x, lip], [0, h], [-x, lip]], d, C.bone).move(0, 0, -d / 2);
  path(m, [[-x, lip, 0], [0, h, 0], [x, lip, 0]]);
  return path(m, [[0, h, 0], [0, h, -d]]);
};
/** Short dashes in a loose group on a wall facing `turn`: the only sign of the rubble it is built of. */
const courses = (m: Mesh, x: number, y: number, z: number, turn: number, seed: number, n = 4): void => {
  const rand = rng(seed);
  const l = new Mesh();
  for (let i = 0; i < n; i += 1) {
    const [at, long] = [x + (rand() - 0.5) * 0.24, 0.13 + rand() * 0.17];
    path(l, [[at - long / 2, y + i * 0.17, z + 0.006], [at + long / 2, y + i * 0.17, z + 0.006]], 0.45);
  }
  m.add(l.turnY(turn));
};

/* ---------- masonry ---------- */

const GATE: Arch = { half: 0.86, c: 0.6, spring: 1.55, foot: DEEP };
const GREAT: Arch = { half: 0.66, c: 0.46, spring: 5.7, foot: 4.3 };
const BELL: Arch = { half: 0.7, c: 0.48, spring: 11.05, foot: 10.0 };

const walls = (): Mesh => {
  const m = new Mesh();
  const gate = lancet(GATE, 6);
  m.add(solid([[-W, DEEP], gate[0], ...gate.slice(2).reverse(), gate[1], [W, DEEP], [W, 3.8], [-W, 3.8]], W * 2, C.sand));
  m.add(box(W * 2, LOFT - 3.8, (W - T) * 2, C.sand).move(0, 3.8, 0));
  const front = solid([[-W, 3.8], [W, 3.8], [W, 13.1], [-W, 13.1]], T, C.sand, [lancet(GREAT), lancet(BELL)]);
  const flank = solid([[T - W, LOFT], [W - T, LOFT], [W - T, 13.1], [T - W, 13.1]], T, C.sand, [lancet(BELL)]);
  m.add(front.move(0, 0, W - T / 2).ring(2), flank.move(0, 0, W - T / 2).ring(2, 90));
  // the bell chamber is dark, and so is the roof over it from below
  m.add(spike((W - T / 2) * 2, 13.05, 13.8, C.terracotta));
  const r = W - T + 0.01;
  m.paint(C.hollow, (p, n) => Math.abs(p[0]) < r && Math.abs(p[2]) < r && p[1] > LOFT - 0.01 && (p[1] < 13.04 || n[1] < 0));
  for (const x of [-W, W]) for (const z of [-W, W]) path(m, [[x, 0.5, z], [x, 13, z]]);
  return m;
};

/** One strip on the front wall, right of the middle. */
const buttress = (): Mesh => {
  const m = new Mesh();
  const mid = (A + B) / 2;
  const foot = (g: number, y: number): Vec3[] => [[A - g, y, STAGES[0].out + g], [B + g, y, STAGES[0].out + g], [B + g, y, BACK], [A - g, y, BACK]];
  const [base, low, high] = [foot(0.12, DEEP), foot(0.12, 0.45), foot(-0.01, 0.78)];
  m.add(loft([base, low, high], C.bone, { smooth: 0 }));
  path(m, [low[3], low[0], low[1], low[2]]);
  for (const i of [0, 1]) path(m, [base[i], low[i], high[i]]);
  let from = DEEP;
  STAGES.forEach(({ top, out }, i) => {
    m.add(box(B - A, top - from, out - BACK, i < 2 ? C.sand : C.bone).move(mid, from, (out + BACK) / 2));
    for (const x of [A, B]) path(m, [[x, Math.max(from, 0.75), out], [x, top, out]]);
    // a steep little gable on every step
    const [y, front, back] = [top - 0.08, out + 0.07, (STAGES[i + 1]?.out ?? W) - 0.12];
    m.add(gable(0.74, 0.86, front - back).move(mid, y, front));
    path(m, [[A - 0.07, y, back], [A - 0.07, y, front], [B + 0.07, y, front], [B + 0.07, y, back]]);
    from = top;
  });
  return m;
};

/** Corner spire with carved leaves up its edges, two small ones standing over the buttresses. */
const pinnacle = (): Mesh => {
  // starts above the bell chamber, or it would show in its corners
  const m = post(0.6, 13.06, 14.45, C.bone);
  for (const a of [0, 90, 180, 270]) m.add(gable(0.74, 0.76, 0.4).move(0, 14.3, 0.37).turnY(a));
  const needle = (w: number, y0: number, y1: number, rows: number, leaf: number): Mesh => {
    const s = spike(w, y0, y1, C.bone);
    for (let i = 0; i < rows; i += 1) {
      const t = (i + 0.7) / (rows + 0.6);
      const r = (w / 2) * (1 - t);
      const k = leaf * (1 - 0.35 * t);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.add(bead(k, k * 1.1, C.bone).move(x * r, y0 + (y1 - y0) * t, z * r));
    }
    return s.add(bead(leaf, leaf * 1.6, C.bone).move(0, y1, 0));
  };
  m.add(needle(0.6, 14.6, 17, 4, 0.12));
  for (const [x, z] of [[0.42, 0], [0, 0.42]]) {
    m.add(post(0.28, 13, 14.05, C.bone, FINE).move(x, 0, z));
    m.add(needle(0.36, 14.0, 15.05, 1, 0.08).move(x, 0, z));
  }
  return m;
};

const MERLONS = [[-1.3, 0.22], [-0.76, 0.46], [0, 0.52], [0.76, 0.46], [1.3, 0.22]];
/** Everything between the corner spires on one side: frieze, cornice, battlement. `lost` is a merlon time has taken. */
const crown = (lost = -1): Mesh => {
  const m = run([[W - 0.3, 12.5], [W + 0.06, 12.5], [W + 0.06, 12.88], [W + 0.17, 12.96], [W + 0.17, 13.07], [W - 0.08, 13.3], [W - 0.3, 13.3]], 2.7, C.bone, [1, 3, 4, 5]);
  const [z, d, y] = [W - 0.24, 0.3, 13.84];
  m.add(box(2.7, y - 13.1, d, C.bone).move(0, 13.1, z));
  MERLONS.forEach(([x, w], i) => {
    const front = z + d / 2;
    const next = MERLONS[i + 1];
    if (next) path(m, [[x + w / 2, y, front], [next[0] - next[1] / 2, y, front]]);
    if (i === lost) {
      m.add(solid([[-w / 2, 0], [w / 2, 0], [w / 2, 0.24], [0.04, 0.1], [-w / 2, 0.17]], d, C.bone).ink({ w: EDGE, where: (p) => p[1] > 0.02 && p[2] > -0.1 }).move(x, y, z));
      return;
    }
    m.add(run([[-d / 2, 0], [d / 2, 0], [d / 2, 0.42], [0, 0.6], [-d / 2, 0.42]], w, C.bone, [2, 3]).move(x, y, z));
    for (const e of [x - w / 2, x + w / 2]) path(m, [[e, y, front], [e, y + 0.42, front], [e, y + 0.6, z]]);
  });
  for (const x of [-0.88, -0.44, 0, 0.44, 0.88]) {
    m.add(solid(lancet({ half: 0.085, c: 0.06, spring: 13.6, foot: 13.38 }, 2), 0.05, C.hollow).outline(0).move(x, 0, z + d / 2));
    m.add(solid(circle(0.13, 4), 0.05, C.teal).outline(0).move(x, 12.69, W + 0.06));
  }
  return m;
};

/** Sticks out far enough to throw a clean shadow: the shadow sheet loses anything thinner than 0.2. */
const string = (y: number, up: number): Mesh => run([[W - 0.2, y], [W + 0.27, y], [W + 0.27, y + 0.14], [W - 0.2, y + 0.14 + up]], A * 2, C.bone, [1, 2]);

/** Bars of a window: upright mullions that branch into arcs parallel to its head. */
const tracery = (a: Arch, lights: number, r: number): Mesh => {
  const m = new Mesh();
  const s = (a.half * 2) / lights;
  const big = a.half + a.c;
  for (let k = 1; k < lights; k += 1) {
    m.add(box(r * 2, a.spring - a.foot + 0.05, r * 2, C.bone).move(a.half - k * s, a.foot - 0.05, 0));
    const end = Math.acos((a.c + (k * s) / 2) / big);
    const arc = Array.from({ length: 5 }, (_, i): Vec3 => [big * Math.cos((i / 4) * end) - a.c - k * s, a.spring + big * Math.sin((i / 4) * end), 0]);
    m.add(tube(arc, r * 1.2, 4, C.bone, { smooth: 0, caps: false }), tube(arc.map((p): Vec3 => [-p[0], p[1], p[2]]), r * 1.2, 4, C.bone, { smooth: 0, caps: false }));
  }
  return m;
};

const slit = (lit = true): Mesh => {
  const o = lancet({ half: 0.17, c: 0.12, spring: 0.6, foot: 0 }, 3);
  const m = path(solid(o, 0.12, C.bone), [...o, o[0]].map(([x, y]): Vec3 => [x, y, 0.06]), FINE);
  return m.add(solid(lancet({ half: 0.08, c: 0.05, spring: 0.6, foot: 0.12 }, 2), 0.16, lit ? C.lampPale : C.hollow).glow(lit ? 0.9 : 0).outline(0));
};

const clock = (): Mesh => {
  const rim = circle(1, 26);
  const m = path(solid(rim, 0.2, C.bone, [circle(0.86, 26)]), [...rim, rim[0]].map(([x, y]): Vec3 => [x, y, 0.1]));
  m.add(solid(circle(0.88, 26), 0.08, C.teal).outline(0));
  for (let i = 0; i < 12; i += 1) {
    const big = i % 3 === 0;
    m.add(box(big ? 0.1 : 0.065, big ? 0.2 : 0.14, 0.05, C.brassPale).outline(0).move(0, big ? 0.6 : 0.65, 0.05).turnZ(-30 * i));
  }
  const hand = (l: number, w: number, at: number): Mesh => solid([[-w, -0.14], [w, -0.14], [w * 0.8, l * 0.75], [0, l], [-w * 0.8, l * 0.75]], 0.05, C.brassPale).outline(0.8).turnZ(-at);
  return m.add(hand(0.42, 0.065, 304).move(0, 0, 0.09), hand(0.66, 0.05, 48).move(0, 0, 0.14), solid(circle(0.09, 6), 0.2, C.brass).outline(0.8).move(0, 0, 0.08));
};

/** What sits on one wall. The clock and the way through are on the front and the back. */
const face = (main: boolean, lost?: number): Mesh => {
  const m = crown(lost).add(string(9.52, 0.36), string(3.7, 0.36));
  m.add(hood(BELL, -0.02, 0.21, BELL.foot - 0.12, W - 0.26, W + 0.08));
  m.add(tracery(BELL, 2, 0.05).move(0, 0, W - 0.16));
  for (let i = 0; i < 3; i += 1) m.add(box(BELL.half * 2, 0.05, 0.3, C.teal).turnX(38).move(0, BELL.foot + 0.08 + i * 0.22, W - 0.28));
  if (!main) return m;
  // the way through: two orders of moulding, the outer one far enough forward to throw a clean shadow
  m.add(hood(GATE, 0.16, 0.42, DEEP, W - 0.3, W + 0.38, 6), hood(GATE, -0.03, 0.18, DEEP, W - 0.4, W + 0.08, 6, [1]));
  // the great window
  m.add(hood(GREAT, -0.02, 0.2, GREAT.foot - 0.3, W - 0.3, W + 0.1));
  m.add(solid(lancet(wider(GREAT, 0.05, GREAT.foot - 0.1)), 0.1, C.teal).outline(0).move(0, 0, W - T + 0.04));
  m.add(tracery(GREAT, 3, 0.035).move(0, 0, W - T + 0.12));
  m.add(box(GREAT.half * 2, 0.06, 0.06, C.bone).move(0, 5.05, W - T + 0.12));
  return m.add(clock().move(0, 8.3, W));
};

/* ---------- stair turret ---------- */

const turret = (): Mesh => {
  const profile: Vec2[] = [[1.12, DEEP], [1.12, 0.45], [0.98, 0.78], [0.98, 8.1], [1.14, 8.28], [1.14, 8.42], [0.95, 8.56], [0.95, 9.5], [1.16, 9.6], [1.16, 9.72], [0.64, 10.5], [0.3, 11.4], [0.06, 12.4], [0, 12.4]];
  const m = lathe(profile, 8, [C.bone, C.bone, C.sand, C.bone, C.bone, C.bone, C.bone, C.bone, C.bone, C.terracotta], { smooth: 0, from: 22.5 });
  const on = (i: number, a: number): Vec3 => [Math.sin(a * DEG) * profile[i][0], profile[i][1], Math.cos(a * DEG) * profile[i][0]];
  for (let k = 0; k < 8; k += 1) {
    const a = 22.5 + 45 * k;
    path(m, [on(0, a), on(1, a), on(2, a), on(3, a)]);
    path(m, [on(6, a), on(7, a)]);
    path(m, [on(9, a), on(10, a), on(11, a), on(12, a)], FINE);
    for (const i of [1, 3, 5, 9]) path(m, [on(i, a), on(i, a + 45)]);
  }
  m.add(bead(0.13, 0.22, C.brass).move(0, 12.5, 0));
  const flat = Math.cos(22.5 * DEG);
  for (const a of [0, 45, 90, 135, 180]) m.add(solid(lancet({ half: 0.12, c: 0.08, spring: 0.44, foot: 0 }, 3), 0.06, C.lampPale).glow(0.9).outline(0).move(0, 8.72, 0.95 * flat).turnY(a));
  for (const [a, y] of [[45, 2.1], [90, 3.6], [45, 5.0], [90, 6.5]]) m.add(slit().move(0, y, 0.98 * flat).turnY(a));
  return m.move(2.46, 0, -0.5);
};

/* ---------- the arcade ---------- */

/** The ground falls away toward the far end. */
const LOW = -1.4;
const BAY = 1.55;
const PIERS = [-2.75, -4.3, -5.85];
const LINE = 0.98;
const ARC: Arch = { half: 0.56, c: 0.4, spring: 1.35, foot: 1.35 };
const THICK = 0.76;

/** Clustered column: four shafts round a core. */
const column = (top = 1.12): Mesh => {
  const lobes = [0, 90, 180, 270].flatMap((q) => [-75, -25, 25, 75].map((d): Vec2 => [Math.cos(q * DEG) * 0.13 + Math.cos((q + d) * DEG) * 0.11, Math.sin(q * DEG) * 0.13 + Math.sin((q + d) * DEG) * 0.11]));
  const m = solid(lobes, top - LOW, C.bone).turnX(-90).move(0, (top + LOW) / 2, 0);
  for (const q of [45, 135, 225, 315]) path(m, [[Math.cos(q * DEG) * 0.135, LOW, Math.sin(q * DEG) * 0.135], [Math.cos(q * DEG) * 0.135, top, Math.sin(q * DEG) * 0.135]], FINE);
  return m;
};
/** Eight-sided turned stone; `lines` picks the steps of the profile that get a ring drawn. */
const ringed = (profile: Vec2[], lines: readonly number[]): Mesh => {
  const m = lathe(profile, 8, C.bone, { smooth: 0, from: 22.5 });
  for (const i of lines) path(m, Array.from({ length: 9 }, (_, k): Vec3 => [Math.sin((22.5 + 45 * k) * DEG) * profile[i][0], profile[i][1], Math.cos((22.5 + 45 * k) * DEG) * profile[i][0]]), FINE);
  return m;
};

const arcade = (): Mesh => {
  const m = new Mesh();
  const mids = PIERS.map((x) => x - BAY / 2);
  const head = (i: number): Vec2[] => lancet(ARC).slice(2).reverse().map(([x, y]): Vec2 => [x + mids[i], y]);
  // the third arch has fallen: what is left of it reaches out over the sand
  const top: Vec2[] = [[-2.4, 2.78], [-5.02, 2.78], [-5.08, 2.6], [-5.42, 2.63], [-5.5, 2.44], [-5.95, 2.48], [-6.02, 2.36], [-6.33, 2.37]];
  m.add(solid([...head(2).slice(-5), ...head(1), ...head(0), [-2.4, ARC.spring], ...top], THICK, C.sand).ink({ angle: 30, w: EDGE, where: (p) => p[1] > 2.3 && p[0] < -4.6 }));
  // band for the inscription, and a coping
  const slab = (x1: number, o: Vec2[], lines: number[]): Mesh => run(o, -2.4 - x1, C.bone, lines).move((x1 - 2.4) / 2, 0, 0);
  const [d, e] = [THICK / 2 + 0.05, THICK / 2 + 0.13];
  m.add(slab(-4.86, [[-d, 2.74], [d, 2.74], [d, 3.0], [-d, 3.0]], [0, 1]), slab(-4.5, [[-e, 3.0], [e, 3.0], [e, 3.1], [0, 3.27], [-e, 3.1]], [0, 1, 2, 3, 4]));
  path(m, [[-4.86, 2.74, -d], [-4.86, 2.74, d], [-4.86, 3.0, d], [-4.86, 3.0, -d]]);
  path(m, [[-4.5, 3.0, e], [-4.5, 3.1, e], [-4.5, 3.27, 0], [-4.5, 3.1, -e]]);
  // moulded rings
  const [o, i] = [lancet(wider(ARC, 0.17)).slice(2), lancet(wider(ARC, -0.02)).slice(2)];
  const z = THICK / 2 + 0.06;
  mids.forEach((x, k) => {
    const n = k < 2 ? o.length : 5;
    m.add(solid([...o.slice(0, n), ...i.slice(0, n).reverse()], z * 2, C.bone).move(x, 0, 0));
    for (const s of [z, -z]) for (const l of [o, i]) path(m, l.slice(0, n).map(([a, y]): Vec3 => [a + x, y, s]), 0.6);
    if (k === 2) path(m, [[o[4][0] + x, o[4][1], z], [i[4][0] + x, i[4][1], z], [i[4][0] + x, i[4][1], -z]], 0.6);
  });
  for (const x of PIERS) {
    m.add(column().move(x, 0, 0));
    m.add(ringed([[0.24, 1.06], [0.36, 1.24], [0.36, 1.4], [0, 1.4]], [0, 1]).move(x, 0, 0), ringed([[0.38, LOW], [0.38, 0.06], [0.25, 0.26]], [1, 2]).move(x, 0, 0));
  }
  return m.move(0, 0, LINE);
};

/* ---------- sand ---------- */

/** How far the ground of the planet has dropped at x, z. */
const fall = (x: number, z: number): number => 58 - Math.sqrt(58 * 58 - x * x - z * z);
/** Height of the drift: a long back to the wind, a crest, and a short steep front that has run in under the arches. */
const heap = (x: number, z: number): number => {
  const [u, v] = [(x + 6.2) * 0.86 + (z - 0.95) * 0.5, (z - 0.95) * 0.86 - (x + 6.2) * 0.5];
  const crest = 1.75 * Math.exp(-(v * v) / 3.2);
  const side = u < 0 ? 1 - smooth(0, 3.4, -u) : 1 - smooth(0, 1, u / 1.9);
  return crest * side - fall(x, z) - 0.25 - 0.75 * smooth(1.6, 4.2, Math.hypot(u * 0.8, v * 1.1));
};
/** The next column stands on, broken off. The head of its arch and two stones lie half sunk. */
const ruins = (): Mesh => {
  const m = column(0.75).turnX(9).turnZ(7).move(-7.35, -0.5, LINE);
  const [o, i] = [lancet(wider(ARC, 0.17)).slice(4, 11), lancet(wider(ARC, -0.02)).slice(4, 11)];
  m.add(solid([...o, ...i.reverse()], THICK, C.bone).ink({ angle: 30, w: 0.6 }).move(0, -2.12, 0).turnZ(9).turnY(8).move(-6.65, heap(-6.65, 2.8) - 0.12, 2.8));
  const rand = rng(12);
  for (const [x, z, r] of [[-5.85, 2.95, 0.34], [-5.25, 3.0, 0.2]]) {
    const cut = (k: number, h: number): Vec3[] => Array.from({ length: 5 }, (_, j): Vec3 => [Math.sin(j * 72 * DEG) * k * (0.9 + 0.3 * rand()) * 1.35, h * (0.9 + 0.25 * rand()), Math.cos(j * 72 * DEG) * k * (0.9 + 0.3 * rand())]);
    m.add(loft([cut(r, -r), cut(r * 0.84, r * 0.5)], C.bone, { smooth: 0 }).ink({ angle: 30, w: 0.6, where: (p) => p[1] > -r * 0.4 }).turnY(rand() * 90).turnZ(9).move(x, Math.max(heap(x, z), -fall(x, z)) + r * 0.25, z));
  }
  return m;
};
const drift = (): Mesh => sheet((u, v) => [-10 + v * 8, heap(-10 + v * 8, -2.4 + u * 6.6), -2.4 + u * 6.6], 14, 17, C.sand, { smooth: 50 });

/* ---------- the bell ---------- */

const bell = (): Mesh => {
  const m = lathe([[0, -0.42], [0.3, -0.5], [0.45, -0.88], [0.54, -0.88], [0.5, -0.76], [0.37, -0.52], [0.32, -0.22], [0.24, -0.05], [0, 0]], 16, [C.hollow, C.hollow, C.brassPale, C.brass, C.brassPale, C.brass], { smooth: 40 }).glow(0.35);
  path(m, Array.from({ length: 17 }, (_, i): Vec3 => [Math.sin(i * 22.5 * DEG) * 0.545, -0.88, Math.cos(i * 22.5 * DEG) * 0.545]), 0.6);
  // the clapper hangs well below the rim: level with it, it made an eye of the bell
  return m.add(box(0.14, 0.2, 0.5, C.wood).move(0, -0.06, 0), box(0.05, 0.7, 0.05, C.brass).move(0, -1.12, 0), ball(0.1, 6, 4, C.brass).move(0, -1.16, 0));
};

export const parts = (): Part[] => {
  const m = walls();
  const b = buttress();
  m.add(b.ring(4), b.mirrored('x').ring(4));
  m.add(pinnacle().move(1.6, 0, 1.6).ring(4));
  m.add(face(true, 1), face(true).turnY(180), face(false).ring(2, 90));
  m.add(slit(false).move(0, 6.4, W).turnY(-90));
  for (const a of [90, -90]) m.add(run([[W - 0.3, DEEP], [W + 0.12, DEEP], [W + 0.12, 0.45], [W, 0.78], [W - 0.3, 0.78]], A * 2, C.bone, [2]).turnY(a));
  m.add(turret(), arcade(), ruins());
  const rubble = [[-1.38, 1.7, 2.64, 0], [1.42, 3.2, 2.64, 0], [-1.36, 5.75, 2.46, 0], [1.36, 2.1, 2.64, 90], [-1.4, 3.0, 2.64, 90], [-1.38, 2.2, 2.64, -90], [1.36, 3.4, 2.64, -90], [0.2, 5.0, W, -90], [-0.4, 7.6, W, -90], [-1.4, 3.1, 2.64, 180], [1.36, 1.6, 2.64, 180], [1.38, 5.8, 2.46, 180]];
  rubble.forEach(([x, y, z, a], i) => courses(m, x, y, z, a, i + 1));
  return [
    { name: 'about-tower', mesh: m },
    { name: 'about-tower-sand', mesh: contact(drift(), m, 0.6) },
    { name: 'about-tower-bell', mesh: bell(), pos: [0, 12.2, 0.75], motion: { kind: 'swing', axis: [0, 0, 1], degrees: 14, period: 7 } },
  ];
};

export const stop: StopView = { pos: [5.4, 2.75, 24.6], look: [-0.6, 6.9, 0], up: [0, 1, 0] };

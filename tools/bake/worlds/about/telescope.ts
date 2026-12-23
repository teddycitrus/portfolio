// Focus: a great refractor in the open air, its dome folded back behind it, looking up for what comes next.
import { type Vec3, DEG, TAU, cross, norm } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, bar, box, circle, extrude, lathe, loft, sheet, shift } from '../../shapes.ts';

/* ---------- directions and places ---------- */

const EDGE = 0.7;
const FINE = 0.5;
const ZERO: Vec3 = [0, 0, 0];
const unit = (x: number, y: number, z: number): Vec3 => norm([0, 0, 0] as Vec3, [x, y, z]);
/** The axis the instrument turns on: raised by the latitude of the city, leaning away from the visitor. */
const POLE = unit(0.247, 0.691, -0.679);
/** Where the tube looks: up, away from the sun and a little toward the visitor, so its lit side and its lens are seen. */
const LOOK = unit(0.4985, 0.53, 0.686);
/** The cross axis: the tube on this end, the weights on the other. */
const ARM = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, LOOK, POLE));
/** Level, square to the polar axis. */
const LEVEL = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, [0, 1, 0], POLE));
/** Middle of the great worm wheel at the low end of the polar axis. */
const WHEEL: Vec3 = [-0.35, 4.64, 1.75];
/** Top of the platform. */
const FLOOR = 0.9;

const go = (o: Vec3, ...steps: [Vec3, number][]): Vec3 => steps.reduce<Vec3>((p, [v, n]) => [p[0] + v[0] * n, p[1] + v[1] * n, p[2] + v[2] * n], o);
/** Where the cross axis meets the polar one: the point everything turns about. */
const HEAD = go(WHEEL, [POLE, 2.7]);
/** From there to the middle of the tube. */
const TUBE = go(ZERO, [ARM, 1.2]);
/** Moves a thing built round the Y axis to `o`, its axis along `up` and its X toward `side`. */
const set = (m: Mesh, o: Vec3, up: Vec3, side: Vec3): Mesh => {
  const n = cross([0, 0, 0] as Vec3, side, up);
  return m.warp((p) => go(o, [side, p[0]], [up, p[1]], [n, p[2]]));
};

/* ---------- small makers ---------- */

const path = (m: Mesh, points: readonly Vec3[], w = EDGE): Mesh => m.line(points, { w, taper: 0 });
/** Part of a level circle: angles in degrees from +Z toward +X. */
const round = (r: number, y: number, a0 = 0, a1 = 360, n = 36): Vec3[] => Array.from({ length: n + 1 }, (_, k): Vec3 => [Math.sin((a0 + ((a1 - a0) * k) / n) * DEG) * r, y, Math.cos((a0 + ((a1 - a0) * k) / n) * DEG) * r]);
/** Turned piece round Y; `lines` picks the steps of the profile that get a ring drawn. */
const turned = (profile: readonly Vec2[], seg: number, color: Color | Color[], lines: readonly number[] = [], w = EDGE, smooth = 40): Mesh => {
  const m = lathe(profile, seg, color, { smooth });
  for (const i of lines) path(m, round(profile[i][0], profile[i][1], 0, 360, seg), w);
  return m;
};
/** Flat wheel round Y with spokes; `teeth` cuts its rim into a gear. */
const wheel = (r: number, rim: number, hub: number, spokes: number, depth: number, color: Color, teeth = 0): Mesh => {
  const at = (a: number, q: number): Vec2 => [Math.cos(a) * q, Math.sin(a) * q];
  const edge = teeth ? Array.from({ length: teeth * 4 }, (_, i): Vec2 => at((((i >> 2) + [0, 0.14, 0.46, 0.6][i % 4]) / teeth) * TAU, i % 4 === 1 || i % 4 === 2 ? r + 0.09 : r)) : circle(r, 20);
  const half = 0.05 + r * 0.02;
  const holes = Array.from({ length: spokes }, (_, k): Vec2[] => {
    const [a, b] = [(k / spokes) * TAU, ((k + 1) / spokes) * TAU];
    const [o, i] = [Math.asin(half / (r - rim)), Math.asin(half / hub)];
    return [...[0, 1, 2, 3].map((j) => at(a + o + ((b - a - 2 * o) * j) / 3, r - rim)), at(b - i, hub), at(a + i, hub)];
  });
  return extrude(edge, depth, color, { smooth: 0, holes }).turnX(-90);
};
/**
 * Curved beam in the XY plane from angle `a0` to `a1` (degrees from +X), radius `r0` to `r1`, `d` thick. `lines` picks
 * edges to draw: 1 or 0 for the outer or inner side, then 1 or -1 for the front or back.
 */
const beam = (r0: number, r1: number | ((t: number) => number), a0: number, a1: number, n: number, d: number, color: Color, lines: [number, number][] = []): Mesh => {
  const outer = typeof r1 === 'number' ? () => r1 : r1;
  const arc = (r: (t: number) => number): Vec2[] => Array.from({ length: n + 1 }, (_, i) => [Math.cos((a0 + ((a1 - a0) * i) / n) * DEG) * r(i / n), Math.sin((a0 + ((a1 - a0) * i) / n) * DEG) * r(i / n)]);
  const sides = [arc(() => r0), arc(outer)];
  const m = extrude([...sides[1], ...sides[0].slice().reverse()], d, color, { smooth: 0 });
  for (const [r, z] of lines) path(m, sides[r].map(([x, y]): Vec3 => [x, y, (z * d) / 2]));
  return m;
};

/* ---------- platform ---------- */

const platform = (): Mesh => {
  const m = turned([[6.95, -1.2], [6.95, 0.28], [6.5, 0.3], [6.5, 0.58], [6.05, 0.6], [6.05, FLOOR], [0, FLOOR]], 36, [C.bone, C.bone, C.bone, C.bone, C.bone, C.sandPale], [1, 3, 5]);
  path(m, round(6.5, 0.3), FINE);
  path(m, round(6.05, 0.6), FINE);
  // joints of the paving, broken off here and there
  [[8, 2.6, 4.9], [47, 3.4, 5.2], [-31, 1.9, 4.3], [-66, 3.2, 5.2], [96, 2.4, 4.4], [-108, 2.2, 5.0], [140, 2.0, 4.6], [-160, 3.0, 5.2]].forEach(([a, r0, r1]) => m.line([...round(r0, FLOOR + 0.006, a, a, 1).slice(0, 1), ...round(r1, FLOOR + 0.006, a, a, 1).slice(0, 1)], { w: FINE, taper: 0 }));
  m.line(round(3.4, FLOOR + 0.006, -28, 5, 4), { w: FINE });
  m.line(round(3.4, FLOOR + 0.006, 50, 92, 5), { w: FINE });
  // the rail the dome runs on
  return m.add(turned([[R - 0.3, FLOOR - 0.05], [R + 0.02, FLOOR - 0.05], [R + 0.02, FLOOR + 0.07], [R - 0.3, FLOOR + 0.07], [R - 0.3, FLOOR - 0.05]], 36, C.brass, [], 0, 0));
};

/* ---------- dome ---------- */

/** Radius, height of its middle, half the width of the slit, and the radius of the shell where the slit cuts it. */
const R = 5.7;
const MID = 2.0;
const S = 1.5;
const CUT = Math.sqrt(R * R - S * S);

/** Bearings of the ribs, from the back toward the open side. */
const RIBS = [36, 54, 72];
/** Point of a shell of radius `r`: bearing `a` from the back toward side `s`, height `b`, both in radians. */
const on = (r: number, s: number, a: number, b: number): Vec3 => [s * r * Math.cos(b) * Math.sin(a), MID + r * Math.sin(b), -r * Math.cos(b) * Math.cos(a)];
/** Bearing of the slit's edge at height `b`. */
const slit = (r: number, b: number): number => Math.asin(Math.min(1, S / (r * Math.cos(b))));

/** Outside of one half. The ribs are painted on: real ones stand out so little that a low sun throws ragged shadows off them. */
const skin = (s: number): Mesh => {
  const m = new Mesh();
  // bearing of every border at height `b`, and the height at which it meets the slit
  const borders: ((b: number) => number)[] = [(b) => slit(R, b), ...RIBS.flatMap((a) => [-1, 1].map((side) => (b: number): number => a * DEG + (side * 0.095) / R / Math.cos(b))), () => Math.PI / 2];
  const tops = borders.map((at) => {
    let b = 1;
    for (let i = 0; i < 40; i += 1) b = Math.acos(S / (R * Math.sin(at(b))));
    return b;
  });
  tops[0] = tops[1];
  for (let k = 0; k + 1 < borders.length; k += 1) {
    const rib = k % 2 === 1;
    const at = (u: number, v: number): Vec3 => {
      const middle = Math.acos(S / (R * Math.sin((borders[k](tops[k]) + borders[k + 1](tops[k + 1])) / 2)));
      const b = v * (k === 0 || u === 0 ? tops[k] : u === 1 ? tops[k + 1] : middle);
      return on(R, s, borders[k](b) * (1 - u) + borders[k + 1](b) * u, b);
    };
    m.add(sheet((u, v) => at(s > 0 ? 1 - u : u, v), rib ? 1 : 2, 10, rib ? C.terracotta : C.bone, { smooth: 60 }));
    if (rib) for (const u of [0, 1]) path(m, Array.from({ length: 11 }, (_, i) => at(u, i / 10)), FINE);
  }
  return m;
};
/** Inside of one half. */
const lining = (s: number): Mesh => {
  const r = R - 0.14;
  const top = Math.acos(S / r);
  return sheet(
    (u, v) => {
      const a = slit(r, v * top);
      return on(r, s, a + (Math.PI / 2 - a) * (s > 0 ? u : 1 - u), v * top);
    },
    7,
    9,
    C.terracotta,
    { smooth: 60 },
  );
};

const dome = (): Mesh => {
  const m = new Mesh();
  const sill = 14;
  for (const s of [1, -1]) {
    const out = skin(s);
    // seams between the ribs
    for (const [b, a0, a1] of [[34, 37, 53], [20, 55, 71], [46, 73, 88]]) path(out, round(R * Math.cos(b * DEG) + 0.008, MID + R * Math.sin(b * DEG), 180 - s * a0, 180 - s * a1, 4), FINE);
    m.add(out, lining(s));
    for (const a of RIBS) {
      const end = Math.acos(S / (R * Math.sin(a * DEG))) / DEG;
      // drawn along +X, turned so that 90 degrees is the open side and 0 the back
      m.add(beam(R - 0.36, R - 0.1, 0, end, 7, 0.15, C.bone, [[0, 1], [0, -1]]).turnY(90 - s * a).move(0, MID, 0));
    }
    // the rim of the open side, and the arch along the slit
    m.add(beam(R - 0.4, R + 0.14, 0, Math.acos(S / R) / DEG, 11, 0.36, C.bone, [[0, 1], [1, 1], [0, -1]]).turnY(s > 0 ? 0 : 180).move(0, MID, 0));
    const rail = beam(CUT - 0.36, (t) => CUT + 0.14 + 0.18 * Math.min(1, (1 - t) * 3), 1, 91.9, 13, 0.26, C.bone, [[0, -s], [1, 1], [1, -1]]);
    path(rail, Array.from({ length: 13 }, (_, i): Vec3 => [Math.cos(i * 7.4 * DEG) * (CUT - 0.03), Math.sin(i * 7.4 * DEG) * (CUT - 0.03), s * 0.137]), FINE);
    m.add(rail.turnY(90).move(s * S, MID, 0));
  }
  // the shell is whole below the slit
  for (const [r, back] of [[R, true], [R - 0.14, false]] as const) m.add(sheet((u, v) => [(back ? 1 - 2 * u : 2 * u - 1) * S, MID + Math.sin(v * sill * DEG) * r, -Math.sqrt((Math.cos(v * sill * DEG) * r) ** 2 - ((2 * u - 1) * S) ** 2)], 3, 1, back ? C.bone : C.terracotta));
  m.add(box(S * 2, 0.26, 0.68, C.bone).ink({ w: EDGE, where: (p) => Math.abs(p[0]) < 1 }).move(0, MID + Math.sin(sill * DEG) * R - 0.18, -Math.cos(sill * DEG) * R + 0.13));
  // the ring it stands on, and its wheels
  const ring: Vec2[] = [[R - 0.48, 1.54], [R + 0.2, 1.54], [R + 0.2, MID], [R - 0.48, MID], [R - 0.48, 1.54]];
  m.add(lathe(ring, 18, C.terracotta, { smooth: 40, sweep: 180, from: 90 }));
  for (const [r, y] of ring.slice(0, 3)) path(m, round(r, y, 90, 270, 18));
  path(m, round(R - 0.48, MID, 90, 270, 18));
  for (const s of [1, -1]) m.add(box(0.82, 0.62, 0.5, C.bone).ink({ w: EDGE }).move(s * (R - 0.14), 1.47, 0.1));
  for (const a of [-84, -56, -28, 0, 28, 56, 84]) {
    const roller = lathe([[0, -0.12], [0.3, -0.12], [0.3, 0.12], [0, 0.12]], 12, C.brass, { smooth: 0 }).add(lathe([[0.09, -0.19], [0.09, 0.19], [0, 0.19]], 6, C.rust, { smooth: 0 }));
    m.add(set(roller, round(R - 0.14, FLOOR + 0.36, 180 - a, 180 - a, 1)[0], [-Math.sin(a * DEG), 0, Math.cos(a * DEG)], [Math.cos(a * DEG), 0, Math.sin(a * DEG)]));
  }
  return m;
};

/* ---------- the mount ---------- */

const pier = (): Mesh => {
  /** Square of half width `h` with its corners cut. */
  const cut = (h: number, y: number): Vec3[] => {
    const [a, b] = [h * 0.76, h * 0.64];
    return ([[h, b], [a, h], [-a, h], [-h, b], [-h, -b], [-a, -h], [a, -h], [h, -b]] as Vec2[]).map(([x, z]): Vec3 => [x, y, z]).reverse();
  };
  const s = [cut(1.2, 0.5), cut(1.2, 1.24), cut(0.98, 1.4), cut(0.72, 3.4)];
  const cap = [cut(0.86, 3.36), cut(0.86, 3.6)];
  const m = loft(s, C.bone, { smooth: 0 }).add(loft(cap, C.bone, { smooth: 0 }));
  for (const l of [s[1], s[2], ...cap]) path(m, [...l, l[0]]);
  for (let k = 0; k < 8; k += 1) path(m, [s[2][k], s[3][k]]);
  return m.move(0, 0, 0.6);
};

/** The fixed part of the mount: housing of the polar axis, its knee on the pier, and the worm that drives the great wheel. */
const mount = (): Mesh => {
  const m = pier();
  // the knee, drawn in the upright plane of the axis
  const back = unit(POLE[0], 0, POLE[2]);
  const knee = extrude([[0.05, 3.58], [0.74, 3.58], [0.6, 6.1], [-0.72, 4.9], [-0.72, 4.45]], 0.62, C.teal, { smooth: 0, holes: [shift(circle(0.3, 10), 0.2, 4.62)] }).ink({ angle: 40, w: EDGE });
  m.add(knee.warp((p) => [back[0] * p[0] - LEVEL[0] * p[2], p[1], 0.6 + back[2] * p[0] - LEVEL[2] * p[2]]));
  m.add(set(turned([[0, 0.12], [0.5, 0.12], [0.5, 0.36], [0.42, 0.44], [0.38, 1.9], [0.5, 1.98], [0.5, 2.2], [0, 2.2]], 16, C.teal, [1, 2, 5, 6]), WHEEL, POLE, LEVEL));
  // the worm under it, between two bearings
  const low = unit(POLE[0] * POLE[1], POLE[1] * POLE[1] - 1, POLE[2] * POLE[1]);
  const w = go(WHEEL, [low, 1.24]);
  const worm = turned([[0, -0.62], [0.15, -0.62], [0.15, 0.62], [0, 0.62]], 10, C.brassPale, [], 0, 0);
  for (let i = -3; i < 3; i += 1) path(worm, [-40, 20, 80, 140].map((a, k): Vec3 => [Math.sin(a * DEG) * 0.155, i * 0.15 + 0.05 + k * 0.05, Math.cos(a * DEG) * 0.155]), FINE);
  m.add(set(worm, w, LEVEL, [0, 1, 0]));
  for (const s of [1, -1]) m.add(box(0.2, 0.42, 0.44, C.rust).ink({ w: EDGE }).turnY(Math.atan2(-LEVEL[2], LEVEL[0]) / DEG).move(w[0] + LEVEL[0] * 0.62 * s, 3.58, w[2] + LEVEL[2] * 0.62 * s));
  // hand wheel of the clock drive on the pier
  const hand = wheel(0.42, 0.08, 0.1, 5, 0.08, C.brass).add(lathe([[0.08, -0.25], [0.08, 0.09], [0, 0.09]], 6, C.rust, { smooth: 0 }));
  return m.add(set(hand, [0, 2.3, 1.62], unit(0, 0.13, 1), [1, 0, 0]));
};

/** Steps up to the eyepiece. */
const ladder = (): Mesh => {
  const m = new Mesh();
  const [foot, head]: Vec3[] = [[-3.0, FLOOR, -1.7], [-3.25, 3.1, -2.75]];
  const at = (t: number, x: number): Vec3 => [foot[0] + (head[0] - foot[0]) * t + x, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t];
  for (const x of [-0.36, 0.36]) m.add(bar(at(0, x), at(1.32, x), 0.065, 4, C.sandPale), bar(at(1, x), [head[0] + x, FLOOR, head[2] - 0.85], 0.055, 4, C.sandPale));
  for (let i = 1; i < 7; i += 1) m.add(box(0.72, 0.07, i === 6 ? 0.6 : 0.24, C.sandPale).move(...go(at(i / 6, 0), [[0, 0, -1], i === 6 ? 0.2 : 0])));
  return m;
};

/** Hidden inside the moving parts, never beyond them: throws the shadow they cannot. */
const core = (): Mesh => {
  const m = set(lathe([[0, -3.2], [0.12, -2.5], [0.3, -1], [0.44, 0], [0.28, 1.8], [0.08, 3.8], [0.26, 4.4], [0.2, 5.8], [0, 5.8]], 8, C.bone, { smooth: 0 }), TUBE, LOOK, ARM);
  m.add(set(lathe([[0, -2.6], [0.14, -2.6], [0.14, -2.3], [0.28, -2.15], [0.28, -1.8], [0.05, -1.75], [0.05, -0.9], [0.3, -0.8], [0.36, 0.4], [0, 0.6]], 8, [C.teal, C.teal, C.teal, C.teal, C.teal, C.brassPale, C.teal, C.teal, C.teal], { smooth: 0 }), ZERO, ARM, LOOK));
  m.add(set(lathe([[0.88, -0.05], [0.97, -0.05], [0.97, 0.05], [0.88, 0.05], [0.88, -0.05]], 16, C.brass, { smooth: 0 }), go(ZERO, [POLE, -2.7]), POLE, LEVEL));
  return m.outline(0).move(...HEAD);
};

/* ---------- the instrument, round the point it turns about ---------- */

const FRONT = 6.1;
const tube = (): Mesh => {
  const n = 20;
  const m = turned(
    [[0, -3.5], [0.42, -3.5], [0.42, -3.3], [0.35, -3.28], [0.45, -1.6], [0.5, 0], [0.48, 1.9], [0.42, 4.2], [0.68, 4.26], [0.74, 5.68], [0.9, 5.73], [0.9, FRONT], [0.76, FRONT - 0.06]],
    n,
    [C.brass, C.brass, C.brass, C.bone, C.bone, C.bone, C.bone, C.bone, C.bone, C.brass, C.brass, C.brass],
    [1, 2, 8, 10, 11],
  );
  for (const [s, r, w] of [[-2.3, 0.42, 0.09], [-0.62, 0.49, 0.1], [0.62, 0.5, 0.1], [2.25, 0.48, 0.09], [3.75, 0.44, 0.09]]) m.add(turned([[r - 0.03, s - w], [r + 0.03, s - w], [r + 0.03, s + w], [r - 0.03, s + w]], n, C.brass, [1, 2], FINE, 100));
  // the lens is an eye: pale ring, iris, pupil, and the light it catches
  const rings = [0.78, 0.66, 0.52, 0.36, 0.18, 0].map((r): Vec2 => [r, FRONT - 0.605 + Math.sqrt(0.96 * 0.96 - r * r)]);
  m.add(turned(rings, n, [C.tealPale, C.teal, C.teal, C.hollow, C.hollow], [0, 1, 3], FINE));
  /** Point on the iris: `k` counts the facets round it, `r` is the distance from the middle. */
  const iris = (k: number, r: number, up: number): Vec3 => {
    const [a, b] = r > rings[2][0] ? [rings[1], rings[2]] : [rings[2], rings[3]];
    return [Math.sin((k / n) * TAU) * r, a[1] + ((b[1] - a[1]) * (r - a[0])) / (b[0] - a[0]) + up, Math.cos((k / n) * TAU) * r];
  };
  for (const k of [2, 3, 4, 5, 6, 13, 14, 15, 16, 17, 18, 19]) path(m, [iris(k, 0.41, 0.004), iris(k, k % 3 ? 0.48 : 0.52, 0.004)], 0.4);
  for (const [k, wide, r0, r1] of [[7, 3, 0.36, 0.61], [11, 1, 0.45, 0.6]]) m.add(sheet((u, v) => iris(k + (1 - u) * wide, [r0, 0.52, r1][Math.round(v * 2)], 0.012), wide, 2, C.dial, { smooth: 0 }).glow(1).outline(0));
  return m;
};

const instrument = (): Mesh => {
  const m = set(tube(), TUBE, LOOK, ARM);
  // the great wheel sits on the low end of the axis and turns with it
  const gear = wheel(1.02, 0.2, 0.3, 7, 0.2, C.brass, 26).add(turned([[0, -0.34], [0.17, -0.34], [0.24, -0.27], [0.24, 0]], 12, C.rust, [2]));
  path(gear, round(0.93, -0.1, 0, 360, 24), FINE);
  m.add(set(gear, go(ZERO, [POLE, -2.7]), POLE, LEVEL));
  /** Straight out from the tube on the side the visitor sees. */
  const face = go(ZERO, [POLE, -1]);
  // saddle, cross axis, setting circles
  m.add(set(box(0.2, 1.7, 0.56, C.teal).ink({ w: EDGE }).move(0, -0.85, 0), go(ZERO, [ARM, 0.72]), LOOK, ARM));
  m.add(set(turned([[0, -1.0], [0.34, -1.0], [0.38, -0.9], [0.38, -0.5], [0.47, -0.42], [0.47, 0.42], [0.4, 0.5], [0.4, 0.66], [0, 0.66]], 16, C.teal, [1, 4, 5, 7]), ZERO, ARM, LOOK));
  m.add(set(turned([[0, -0.44], [0.72, -0.44], [0.72, -0.34], [0.4, -0.34], [0.4, 0]], 18, [C.brass, C.brass, C.brass, C.teal], [1, 2], FINE), ZERO, POLE, ARM));
  m.add(set(wheel(0.82, 0.09, 0.14, 6, 0.09, C.brass), go(ZERO, [ARM, -1.1]), ARM, LOOK));
  m.add(set(turned([[0, -2.95], [0.1, -2.95], [0.1, -1], [0, -1]], 8, C.brassPale, [], 0, 0), ZERO, ARM, LOOK));
  m.add(set(turned([[0, -2.2], [0.5, -2.2], [0.5, -1.74], [0, -1.74]], 16, C.teal, [1, 2]), ZERO, ARM, LOOK));
  m.add(set(turned([[0, -2.66], [0.38, -2.66], [0.38, -2.3], [0, -2.3]], 16, C.teal, [1, 2]), ZERO, ARM, LOOK));
  // finder
  const f = go(TUBE, [ARM, 0.64], [face, 0.3]);
  m.add(set(turned([[0, -3.35], [0.07, -3.35], [0.07, -3.1], [0.1, -3.05], [0.1, -1.5], [0.14, -1.45], [0.14, -1.2], [0, -1.2]], 10, [C.brass, C.brass, C.brass, C.bone, C.brass], [4, 6], FINE), f, LOOK, ARM));
  for (const s of [-2.75, -1.75]) m.add(set(box(0.5, 0.1, 0.12, C.brass).move(-0.25, -0.05, 0), go(f, [LOOK, s]), LOOK, ARM));
  // eye end
  m.add(set(turned([[0, -4.35], [0.08, -4.35], [0.1, -4.1], [0.15, -4.08], [0.15, -3.8], [0.22, -3.78], [0.22, -3.5]], 12, [C.hollow, C.brass, C.brass, C.rust, C.brass, C.brass], [2, 4, 5], FINE), TUBE, LOOK, ARM));
  return m.add(set(wheel(0.58, 0.08, 0.15, 4, 0.06, C.brass), go(TUBE, [LOOK, -3.64]), LOOK, ARM));
};

export const parts = (): Part[] => {
  return [
    { name: 'about-scope', mesh: platform().add(dome(), mount(), ladder(), core()) },
    { name: 'about-scope-tube', mesh: instrument(), pos: HEAD, motion: { kind: 'swing', axis: POLE, degrees: 5, period: 80 } },
  ];
};

export const stop: StopView = { pos: [0.6, 2.75, 21], look: [0, 5, 0], up: [0, 1, 0] };

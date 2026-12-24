// The face as a mesh: fine where the form turns, coarse where hair lies over it, with painted brows and lips, eyes set in
// their sockets and the few lines a pen would draw.
import { type Vec3, DEG, dist, norm, sub } from '../../../../../src/math.ts';
import { type Color, Mesh, blend } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { type Vec2, lathe, loft } from '../../../shapes.ts';
import { tidied, trim } from './head-cut.ts';
import { nape, scalp } from './head-hair.ts';
import { BALL, BROW_IN, CORNER, EYE, INNER, NECK, OUTER, beard, brow, browTop, curve, face, lidLow, lidTop, lower, meet, opening, step, upper } from './head-field.ts';

/** Everything is seen from here: no part of the surface hides another from this point. */
const HEART: Vec3 = [0, -15, 5];

/* ---------- from distances to points ---------- */

/** Where a ray from the heart leaves the head. */
const reach = (d: Vec3): number => {
  const at = (r: number): number => face(HEART[0] + d[0] * r, HEART[1] + d[1] * r, HEART[2] + d[2] * r);
  let hi = 150;
  let lo = hi;
  while (lo > 20) {
    const f = at(lo);
    if (f < 0) break;
    hi = lo;
    lo -= Math.max(0.35, Math.min(6, f * 0.45));
  }
  for (let i = 0; i < 22; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
};
const onSkin = (p: Vec3): Vec3 => {
  const d = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, p, HEART));
  const r = reach(d);
  return [HEART[0] + d[0] * r, HEART[1] + d[1] * r, HEART[2] + d[2] * r];
};
/** The skin straight behind a point of the picture seen from the front. */
const front = (x: number, y: number): Vec3 => {
  let hi = 140;
  let lo = hi;
  while (lo > 40 && face(x, y, lo) > 0) (hi = lo), (lo -= 0.4);
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2;
    if (face(x, y, mid) < 0) lo = mid;
    else hi = mid;
  }
  return [x, y, (lo + hi) / 2];
};

/** A ball of twenty faces, each split in four `n` times. */
const seed = (n: number): Mesh => {
  const m = new Mesh();
  const g = (1 + Math.sqrt(5)) / 2;
  for (const [x, y, z] of [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]]) m.vertex(x, y, z);
  for (const [a, b, c] of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) m.tri(a, b, c, C.skin, 80);
  return m.divide(n);
};

/** How long an edge may be here, and how far the surface may turn along it. */
const grain = (x: number, y: number, z: number): [number, number] => {
  const ax = Math.abs(x);
  // the line of the part
  if (ax < 7 && y > 60 && z > -46) return [5, 0.7];
  if (scalp(x, y, z) < -9 || z < -30) return [40, 1];
  if (z < 24) return [28, 0.75];
  if (z > 34 && ax < 62 && Math.abs(brow(ax, y)) < 2.5) return [ax < 17 || ax > 48 ? 4 : 8, 0.7];
  if (z > 70) {
    if (ax < 14 && y > -47 && y < -34 && z > 99) return [2.7, 0.4];
    if (ax < 60 && Math.abs(opening(ax, y)) < 3) return [4, 0.65];
    if (ax < 29 && y > -75 && y < -52) return [ax > 16 && y > -70 ? 4 : 5.2, 0.62];
    if (ax < 21 && y > -47 && y < -23) return [4, 0.44];
    if (ax > 14 && ax < 57 && y > -28 && y < 6) return [6, 0.48];
    if (ax < 17 && y < 0) return [7.5, 0.45];
  }
  if (y < -84 && z > 78) return [8, 0.5];
  if (y < -84) return [16, 0.9];
  if (z > 46 && y > 18 && y < 78) return [7, 0.6];
  if (y > 24 && z > 66) return [15, 0.6];
  return [12, 0.55];
};
const skull = (): Mesh =>
  seed(2)
    .warp((p) => onSkin([HEART[0] + p[0], HEART[1] + p[1], HEART[2] + p[2]]))
    .refine(
      (a, b) => {
        const l = dist(a, b);
        if (l < 2.9) return false;
        const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        const [longest, turn] = grain(...mid);
        return l > longest || (8 * Math.abs(face(...mid))) / l > turn;
      },
      onSkin,
      14,
    );

/* ---------- lines ---------- */

/** A line on the skin through points of the picture from the front, `w` its width from start to end. */
const pen = (m: Mesh, at: readonly Vec2[], w: (t: number) => number, side = 1): void => {
  const n = at.length - 1;
  const pts = at.map(([x, y]) => front(x * side, y));
  for (let i = 0; i < n; i += 1) m.s.push({ a: pts[i], b: pts[i + 1], wa: w(i / n), wb: w((i + 1) / n) });
};
const span = (n: number, a: number, b: number, y: (x: number) => number): Vec2[] => Array.from({ length: n + 1 }, (_, i) => [a + ((b - a) * i) / n, y(a + ((b - a) * i) / n)]);
/** Thin, thick, thin. */
const swell = (w: number, peak = 0.5) => (t: number): number => w * (0.12 + 0.88 * Math.sin(Math.PI * (t < peak ? (t / peak) * 0.5 : 0.5 + ((t - peak) / (1 - peak)) * 0.5)) ** 0.8);

/* ---------- eyes ---------- */

const eyeball = (side: number): Mesh => {
  const iris = Math.asin(5.9 / BALL) / DEG;
  const rings = [72, iris, 12.4, 0];
  const profile = rings.map((a): Vec2 => [Math.sin(a * DEG) * BALL, Math.cos(a * DEG) * BALL]);
  const m = lathe(profile, 14, [C.eyeWhite, C.iris, C.brow], { smooth: 180 });
  // a spark of light
  const spark = lathe([[0.95, 0], [0, 0.12]], 7, C.eyeWhite, { smooth: 180 }).move(0, BALL + 0.03, 0).glow(1).turnX(-15).turnZ(9);
  return m.add(spark).turnX(90).outline(0).move(EYE[0] * side, EYE[1], EYE[2]);
};
/** Upper lid, turned about X by 47 degrees to close the eye. Its dark edge is the line of the lashes, open or shut. */
const lid = (side: number): Mesh => {
  const m = new Mesh();
  const r = BALL + 0.7;
  const n = 10;
  const at = [0, 17, 36, 64].map((up) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const dx = (0.94 * r * (i - n / 2)) / (n / 2);
      const x = Math.max(INNER, Math.min(OUTER, EYE[0] + dx));
      const low = lidTop(x) - 1.5 * step(INNER, INNER + 9, x) * (1 - 0.5 * step(40, OUTER, x));
      const deep = Math.sqrt(r * r - dx * dx);
      const a = Math.asin(Math.max(-0.9, Math.min(0.9, low / deep))) + up * DEG;
      return m.vertex(dx * side, deep * Math.sin(a), deep * Math.cos(a));
    }),
  );
  for (let j = 1; j < at.length; j += 1) for (let i = 0; i < n; i += 1) m.quad(at[j - 1][i], at[j - 1][i + 1], at[j][i + 1], at[j][i], j === 1 ? C.brow : C.skin, 90);
  if (side < 0) m.flip();
  return m.outline(0).move(EYE[0] * side, EYE[1], EYE[2]);
};
/** Gives the edge of the opening its thickness, down to the ball. */
const rims = (m: Mesh): void => {
  const sides = new Map<string, [number, number]>();
  for (let i = 0; i < m.t.length; i += 1) {
    const [a, b] = [m.t[i], m.t[i % 3 === 2 ? i - 2 : i + 1]];
    if (!sides.delete(`${b},${a}`)) sides.set(`${a},${b}`, [a, b]);
  }
  const above = (i: number): boolean => {
    const [x, y] = m.at(i);
    return y > (lidTop(Math.abs(x)) + lidLow(Math.abs(x))) / 2;
  };
  const low = new Map<number, number>();
  const under = (i: number): number => {
    const p = m.at(i);
    const r = BALL - 0.3;
    const [x, y, z] = [p[0] - EYE[0] * Math.sign(p[0]), p[1] - EYE[1], p[2] - EYE[2]];
    const k = r / Math.hypot(x, y, z);
    // above it runs level, so that from the front the lashes come right after the skin
    const level = above(i) ? step(11, 8.5, Math.abs(x)) : 0;
    const deep = Math.sqrt(Math.max(4, r * r - x * x - y * y));
    return low.get(i) ?? (low.set(i, m.vertex(p[0] + (k - 1) * x * (1 - level), p[1] + (k - 1) * y * (1 - level), EYE[2] + z * k * (1 - level) + deep * level)), low.get(i)!);
  };
  for (const [a, b] of sides.values()) {
    const ax = Math.abs(m.p[a * 3] + m.p[b * 3]) / 2;
    m.quad(b, a, under(a), under(b), above(a) && above(b) && (ax > 41 || ax < 22) ? C.brow : C.skinDeep, 180);
  }
};

/* ---------- the neck ---------- */

/** On the neck, `off` degrees round from the front. */
const throat = (off: number, y: number, over = 0): Vec3 => {
  const { mid, deep, wide } = NECK(y);
  const a = Math.abs(off);
  // the two muscles from behind the ears to the pit of the throat, and the apple between them
  const cord = 2.4 * Math.exp(-(((a - (22 + 78 * step(-226, -112, y))) / 13) ** 2)) * step(-100, -130, y);
  const apple = 5 * Math.exp(-((a / 13) ** 2) - ((y + 154) / 9) ** 2);
  const k = 1 + (cord + apple + over) / deep;
  return [Math.sin(off * DEG) * wide * k, y, mid + Math.cos(off * DEG) * deep * k];
};
const neck = (): Mesh => {
  const m = loft(
    [-236, -212, -193, -177, -165, -154, -143, -126, -92, -28].map((y) => Array.from({ length: 18 }, (_, i) => throat(i > 9 ? i * 20 - 360 : i * 20, y))),
    C.skin,
    { smooth: 180 },
  );
  // what the jaw keeps the light from
  const under = curve([[0, -141], [25, -138], [55, -126], [85, -106], [112, -84], [130, -40]]);
  trim(m, (p) => under(Math.min(130, Math.abs(Math.atan2(p[0] / NECK(p[1]).wide, (p[2] - NECK(p[1]).mid) / NECK(p[1]).deep) / DEG))) - p[1], { inside: C.skinDeep, held: new Set() });
  trim(m, (p) => nape(...p) - 5, { inside: FADE, held: new Set() });
  trim(m, (p) => nape(...p), { inside: C.hair, held: new Set() });
  for (const s of [-1, 1]) {
    const cord = Array.from({ length: 8 }, (_, i) => throat(s * (11 + 78 * step(-226, -112, -150 - i * 8)), -150 - i * 8, 0.2));
    cord.slice(1).forEach((b, i) => m.s.push({ a: cord[i], b, wa: 0.45 * Math.sin((Math.PI * i) / 7) + 0.05, wb: 0.45 * Math.sin((Math.PI * (i + 1)) / 7) + 0.05 }));
  }
  return m.outline(0.8);
};

/* ---------- putting it together ---------- */

const near = (p: Vec3): boolean => p[2] > 60;
const NOSTRIL = 0x55302c;
const STUBBLE = blend(blend(C.skin, C.skinDeep, 0.36), C.hair, 0.04);
/** The darker skin round the eyes, and hair cut so short that the skin shows. */
const TIRED = blend(C.skin, C.skinDeep, 0.6);
const FADE = blend(C.skin, C.hair, 0.55);
/** Lower edge of the shade the fringe throws on the forehead, wherever the sun is. */
const FRINGE = curve([[-62, 27.5], [-47, 29.5], [-38, 36], [-28, 50], [-18, 61], [-8, 67], [0, 70], [8, 67], [17, 61], [27, 50], [37, 36], [46, 29.5], [62, 27.5]]);
/** Face and skull without hair and ears, in millimetres from the middle between the eyes. */
export const visage = (): { skin: Mesh; neck: Mesh; balls: [Mesh, Mesh]; lids: Mesh } => {
  const m = skull();
  const held = new Set<number>();
  const paint = (field: (ax: number, y: number, z: number) => number, color: Color, where: (p: Vec3) => boolean = near): void => {
    trim(m, (p) => field(Math.abs(p[0]), p[1], p[2]), { inside: color, where, held, place: onSkin });
  };
  trim(m, (p) => FRINGE(p[0]) + 0.9 * Math.sin(p[0] * 0.42) - p[1], { inside: C.skinDeep, where: (p) => p[2] > 40 && p[1] > 12, held, place: onSkin });
  trim(m, (p) => scalp(...p) - 5, { inside: FADE, where: (p) => p[2] < 34, held, place: onSkin });
  trim(m, (p) => scalp(...p), { inside: C.hair, held, place: onSkin });
  paint((ax, y) => {
    const t = Math.max(0, Math.min(1, (ax - INNER) / (OUTER - INNER)));
    const round = Math.sin(Math.PI * (0.12 + 0.8 * t));
    return Math.max(y - lidTop(ax) - 4.6 * round, lidLow(ax) - 5.6 * round * (1.15 - 0.4 * t) - y, INNER - 1.4 - ax, ax - OUTER - 2.4);
  }, TIRED);
  paint(brow, C.brow, (p) => p[2] > 34);
  paint(beard, STUBBLE);
  // each lip by itself, so that the edges run along the crease between them
  paint((ax, y) => Math.max(y - upper(ax), meet(ax) - y, ax - CORNER), C.lipsDeep);
  paint((ax, y) => Math.max(y - meet(ax), lower(ax) - y, ax - CORNER), C.lips);
  // nostrils, under the wings, open enough to be seen from in front
  paint((ax, y, z) => Math.max((Math.hypot((ax - 7.6 + (z - 108) * 0.32) / 3.2, (z - 108.5) / 4.6) - 1) * 3, -43.3 - y, y + 37), NOSTRIL, (p) => p[1] < -34 && p[1] > -47 && p[2] > 98 && p[2] < 117 && Math.abs(p[0]) < 16);
  trim(m, (p) => opening(Math.abs(p[0]), p[1]), { drop: true, where: near, held, place: onSkin });
  tidied(m);
  rims(m);
  m.outline(0.8);

  // where the lips meet, with the start of a smile
  pen(m, span(26, -CORNER - 1.6, CORNER + 1.6, (x) => (Math.abs(x) > CORNER ? meet(CORNER) + (Math.abs(x) - CORNER) * 0.7 : meet(Math.abs(x)))), (t) => 0.2 + 0.7 * Math.sin(Math.PI * t) ** 0.6);
  pen(m, span(8, -11, 11, (x) => -78.4 + x * x * 0.016), swell(0.4));
  for (const s of [1, -1]) {
    pen(m, span(18, INNER + 0.4, OUTER + 2.6, (x) => (x > OUTER ? lidTop(OUTER) + (x - OUTER) * 0.1 : lidTop(x))), (t) => 0.25 + 0.65 * step(0, 0.45, t) - 0.75 * step(0.82, 1, t), s);
    pen(m, span(12, 20, 46.5, (x) => lidTop(x) + 3.4 - 1.6 * step(36, 47, x) - 1.2 * step(26, 19, x)), swell(0.32, 0.6), s);
    pen(m, span(8, 30, OUTER, (x) => lidLow(x)), swell(0.25, 0.7), s);
    // the trough under the eye
    pen(m, span(8, 19.5, 35, (x) => -9.4 - 3.4 * Math.sin(((x - 19.5) / 15.5) * Math.PI * 0.62)), swell(0.26, 0.35), s);
    // the smile sits in the left corner
    if (s > 0) pen(m, [[27.2, -54.4], [28.9, -56.6], [29.4, -59.2], [28.7, -61.8]], swell(0.5), s);
    // round the wing of the nose, and the shadowed edge of the nostril
    pen(m, [[13, -26.4], [15.4, -28.2], [16.9, -31], [17.3, -34.4], [16.4, -37.8], [14.2, -40]], swell(0.45, 0.6), s);
    pen(m, [[5, -41], [7.2, -39.7], [9.8, -39.1], [12.2, -39.5], [14, -40.4]], swell(0.75, 0.55), s);
    // the edges of the groove over the lip
    pen(m, [[3.4, -44.8], [3.9, -48], [4.8, -51.6]], swell(0.16), s);
    // single hairs along the top of the brow, upright at its inner end, then lying down
    for (let i = 0; i < 7; i += 1) {
      const x = BROW_IN + 1.2 + i * 3.4;
      const lie = Math.min(1, 0.25 + i / 4);
      const y = browTop(x);
      pen(m, [[x - 1.2 * lie, y - 1.8], [x + 0.4 + 1.8 * lie, y + 0.2 - 0.2 * lie], [x + 0.6 + 4.2 * lie, browTop(x + 0.6 + 4.2 * lie) + 1.5 - 0.9 * lie]], (t) => 0.8 * (1 - t) + 0.06, s);
    }
  }
  // the left corner of the mouth is up, the right one level
  m.warp((p) => {
    const k = p[2] < 50 ? 0 : step(7, 24, p[0]) * step(44, 28, p[0]) * Math.exp(-(((p[1] + 60) / 11) ** 2));
    return [p[0] + 0.8 * k, p[1] + 2.3 * k, p[2] - 0.6 * k];
  });
  return { skin: m, neck: neck(), balls: [eyeball(1), eyeball(-1)], lids: lid(1).add(lid(-1)) };
};

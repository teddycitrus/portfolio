// Where the crystals grow: clusters on the wall of the hollow, in groups with dark wall between them.
import type { Quat, Vec3 } from '../../../../src/math.ts';
import { DEG, clamp, dist, dot, norm, sub } from '../../../../src/math.ts';
import type { Bvh } from '../../bvh.ts';
import { rng } from '../../noise.ts';
import type { Part } from '../../pack.ts';
import type { Sdf } from '../../sdf.ts';
import { burst, fan } from './crystal.ts';
import { out, outQ, standing } from './frame.ts';
import { DEN, HEART, den, fromRear, hollow, wound } from './stone.ts';

interface Spot {
  pos: Vec3;
  quat: Quat;
  scale: number;
}
/** Ground nothing may grow on: round the relics and the light. */
export interface Keep {
  pos: Vec3;
  r: number;
}
/** A relic as seen from its stop. The wall behind it stays dark and calm, `half` degrees round its middle. */
export interface Sight {
  eye: Vec3;
  look: Vec3;
  half: number;
}
/** A group: degrees to the right and up (0, 0 is straight ahead), and how large. */
type Group = [side: number, up: number, size: number];
/** Seen from the middle of the hollow, looking at its back. */
const GROUPS: readonly Group[] = [
  // the back, left and right of the light
  [-30, 14, 1.6], [34, 0, 1.35], [6, 40, 1.2], [-24, -34, 1.1], [30, -42, 1.1],
  // walls
  [-86, 34, 1.2], [-88, -18, 1.4], [-120, 8, 1], [86, 36, 1.4], [92, -24, 1.2], [120, 4, 1],
  // floor and ceiling
  [8, -74, 1.4], [-100, -60, 1], [110, -60, 1], [-20, 68, 1.4], [80, 68, 1], [-120, 60, 1], [170, 62, 0.9], [175, -62, 0.9],
];
/** Seen from the four stops, beside the relics: which stop, then the same. */
const FRAMES: readonly [stop: number, ...Group][] = [
  [0, -25, 3, 1.25],
  [1, 27, 7, 1.2],
  [2, 34, -11, 0.9],
  [3, -26, -3, 1.25],
];
/** The two clusters: how tall and how thick. */
const TALL = [9.5, 5.4];
const THICK = [2.4, 1.9];
const SEED = 500;

interface Ground {
  pos: Vec3;
  n: Vec3;
}

export const lining = (tree: Bvh, keep: readonly Keep[], sights: readonly Sight[]): Part[] => {
  const lists: Spot[][] = [[], []];
  const free = (p: Vec3, r: number): boolean => keep.every((t) => dist(t.pos, p) > t.r + r);
  /** True behind a relic, for a thing `r` in radius. */
  const hides = (p: Vec3, r: number): boolean =>
    sights.some(({ eye, look, half }) => {
      const [a, b] = [sub([0, 0, 0] as Vec3, p, eye), sub([0, 0, 0] as Vec3, look, eye)];
      const l = Math.hypot(...a);
      return Math.acos(clamp(dot(a, b) / (l * Math.hypot(...b)), -1, 1)) < half * DEG + r / l;
    });
  /** Where a line from `from` meets the wall of the room `field` describes, and which way that wall faces. */
  const wall = (from: Vec3, d: Vec3, field: Sdf): Ground | null => {
    const t = tree.ray(from, d, 80);
    if (t < 0) return null;
    const pos: Vec3 = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (field(pos) > 0.6) return null;
    const g = (i: number): number => {
      const [q, r]: [Vec3, Vec3] = [[...pos], [...pos]];
      q[i] += 1.5;
      r[i] -= 1.5;
      return field(r) - field(q);
    };
    return { pos, n: norm([0, 0, 0] as Vec3, [g(0), g(1), g(2)]) };
  };
  /** The wall seen from `from` when looking along `ahead` and turning `side` to the right and `up`. */
  const seen = (side: number, up: number, from: Vec3 = HEART, ahead: Vec3 = [0, 0, -1]): Ground | null => {
    const [a, b] = [Math.atan2(ahead[0], -ahead[2]) + side * DEG, Math.asin(ahead[1] / Math.hypot(...ahead)) + up * DEG];
    const w = wall(from, [Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)], hollow);
    return w && wound(w.pos) > 3 ? w : null;
  };
  /** What stands already: root, tip and thickness. */
  const grown: { a: Vec3; b: Vec3; r: number }[] = [];
  const crowded = (p: Vec3, r: number): boolean =>
    grown.some((g) => {
      const [ab, ap] = [sub([0, 0, 0] as Vec3, g.b, g.a), sub([0, 0, 0] as Vec3, p, g.a)];
      const k = clamp(dot(ap, ab) / dot(ab, ab));
      return Math.hypot(ap[0] - ab[0] * k, ap[1] - ab[1] * k, ap[2] - ab[2] * k) < g.r + r;
    });
  const plant = (kind: 0 | 1, w: Ground, scale: number, turn: number, up: Vec3): void => {
    const deep = 0.55 * scale;
    const root: Vec3 = [w.pos[0] - w.n[0] * deep, w.pos[1] - w.n[1] * deep, w.pos[2] - w.n[2] * deep];
    lists[kind].push({ pos: out(root), quat: outQ(standing(up, turn)), scale });
    const tall = TALL[kind] * scale;
    grown.push({ a: w.pos, b: [w.pos[0] + up[0] * tall, w.pos[1] + up[1] * tall, w.pos[2] + up[2] * tall], r: THICK[kind] * scale });
  };
  /** Plants a cluster if there is room for it. They stand up from the wall, those on the ceiling hang. */
  const grow = (kind: 0 | 1, w: Ground, scale: number, turn: number, away: Vec3 = [0, 0, 0]): boolean => {
    const rise = w.n[1] < -0.45 ? 0 : 0.62;
    const up = norm([0, 0, 0] as Vec3, [w.n[0] * 0.7 + away[0], w.n[1] * 0.7 + rise + away[1], w.n[2] * 0.7 + away[2]]);
    const tip = TALL[kind] * scale;
    // none may reach out through the rind
    const along = [0.35, 0.7, 1].map((k): Vec3 => [w.pos[0] + up[0] * tip * k, w.pos[1] + up[1] * tip * k, w.pos[2] + up[2] * tip * k]);
    if (!free(w.pos, 2) || crowded(w.pos, THICK[kind] * scale * 0.6)) return false;
    if ([w.pos, ...along].some((p) => hides(p, THICK[kind] * scale))) return false;
    if (along.some((p) => hollow(p) > -0.2 || !free(p, 0.5 * scale) || crowded(p, 0.3))) return false;
    plant(kind, w, scale, turn, up);
    return true;
  };
  for (const [stop, side, up, size] of FRAMES) {
    const rand = rng(SEED + stop);
    const { eye, look } = sights[stop];
    const ahead = sub([0, 0, 0] as Vec3, look, eye);
    // a little to the side or lower, if there is no room
    for (const [a, b] of [[0, 0], [0, -5], [-3, 3], [3, -4], [-3, -10], [4, 5], [0, -14]] as const) {
      const w = seen(side + a, up + b, eye, ahead);
      if (!w || !grow(0, w, size, rand() * 360)) continue;
      const v = seen(side * 1.05 + a, up + b - 13, eye, ahead);
      if (v) grow(1, v, size * 0.85, rand() * 360);
      break;
    }
  }
  // every group has its own chance, so a change to one leaves the others as they are
  const chance = GROUPS.map((_, i) => rng(SEED + 10 + i));
  const middles = GROUPS.map(([side, up, size], i) => {
    const w = seen(side, up);
    if (w) grow(0, w, size, chance[i]() * 360);
    return w;
  });
  GROUPS.forEach(([side, up, size], i) => {
    const c = middles[i];
    if (!c) return;
    const rand = chance[i];
    const k = 1 / Math.max(0.35, Math.cos(up * DEG));
    const turn = rand() * 360;
    const n = size > 1.3 ? 2 : 1;
    let done = 0;
    for (let j = 0; j < 9 && done < n; j += 1) {
      const a = (turn + j * 137 + rand() * 40) * DEG;
      const far = (10 + rand() * 6) * size;
      const w = seen(side + Math.cos(a) * far * k, up + Math.sin(a) * far);
      if (!w) continue;
      const away: Vec3 = [(w.pos[0] - c.pos[0]) * 0.03, (w.pos[1] - c.pos[1]) * 0.03, (w.pos[2] - c.pos[2]) * 0.03];
      if (grow(1, w, size * (0.7 + rand() * 0.45), rand() * 360, away)) done += 1;
    }
  });
  // in the room at the back, looking out of the break
  const [o, z] = [fromRear([0, 0, 0]), fromRear([0, 0, 1])];
  const sky = sub([0, 0, 0] as Vec3, z, o);
  for (const [x, y, d, scale, turn] of [[-6, 2.6, -5.5, 0.95, 40], [5, 5.6, -5.5, 0.85, 200], [6.4, -3, -5, 0.8, 110], [-4, -8, -5, 0.8, 300], [-1.5, 9, -4.5, 0.75, 160]] as const) {
    const to = sub([0, 0, 0] as Vec3, fromRear([x, y, d]), o);
    const w = wall(fromRear(DEN), norm([0, 0, 0] as Vec3, to), den);
    if (w) plant(1, w, scale, turn, norm([0, 0, 0] as Vec3, [w.n[0] * 0.5 + sky[0], w.n[1] * 0.5 + sky[1], w.n[2] * 0.5 + sky[2]]));
  }
  if (lists[1].length > 40) throw new Error(`${lists[1].length} places`);
  return [
    { name: 'awards-burst', mesh: burst(), places: lists[0], lines: 240 },
    { name: 'awards-fan', mesh: fan(), places: lists[1], lines: 200 },
  ];
};

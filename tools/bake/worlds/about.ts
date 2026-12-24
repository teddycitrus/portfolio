// About: a small terracotta desert under a teal and peach sky. Home, the school tower and the telescope stand on it.
import { BALL } from '../../../src/john.ts';
import { type Quat, type Vec3, add as plus, clamp, dist, dot, norm, qbasis, qmul, rotate, smooth, sub } from '../../../src/math.ts';
import { SUN, placeOf } from '../../../src/layout.ts';
import { Bvh, contact, drop } from '../bvh.ts';
import type { Walk } from '../land.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, View } from '../model.ts';
import { fbm, noise, rng } from '../noise.ts';
import type { Part } from '../pack.ts';
import { C } from '../palette.ts';
import { type Site, beside, from, litSite, settle, site, stand } from '../place.ts';
import { type Height, dune, duneFold, ground } from '../terrain.ts';
import { bars, net, volleyball } from './about/court.ts';
import { house } from './about/house.ts';
import { body } from './about/john/body.ts';
import { head } from './about/john/head.ts';
import { TOP, inside, mesa } from './about/mesa.ts';
import { agave, barrel, saguaro } from './about/plants.ts';
import { ARCH_BALLS, arch, boulder, fort, hoodoos, needle } from './about/rocks.ts';
import * as telescope from './about/telescope.ts';
import * as tower from './about/tower.ts';

const { pos: MIDDLE, radius: R } = placeOf('about');
const Y: Vec3 = [0, 1, 0];
export const sun = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, SUN, MIDDLE));

/* ---------- the shape: a ball of rock with a broad level top, so that everything on it stands upright ---------- */

/** The level top; past its rim there is no sand to stand on. */
const shape = (d: Vec3): number => Math.min(R * 1.1, TOP / Math.max(1e-6, d[1]));
const bare = (d: Vec3): Vec3 => {
  const h = shape(d);
  return [d[0] * h, d[1] * h, d[2] * h];
};

/** Toward whoever arrives, and to the right as they see it. */
const NEAR = norm([0, 0, 0] as Vec3, [-MIDDLE[0], 0, -MIDDLE[2]]);
const RIGHT: Vec3 = [NEAR[2], 0, -NEAR[0]];
/** A spot on the level top: steps to the right of its middle, and toward whoever arrives. */
const on = (right: number, near: number): Vec3 => norm([0, 0, 0] as Vec3, plus([0, 0, 0] as Vec3, [RIGHT[0] * right, TOP, RIGHT[2] * right], [NEAR[0] * near, 0, NEAR[2] * near]));

/** Steps inward from the rim. */
const rim = (p: Vec3): number => inside(dot(p, RIGHT), dot(p, NEAR));

/** The landmarks side by side, none in front of another, and the arch in the gap between two of them. */
export const HOME = on(-4, 16);
export const TOWER = on(-27, -12);
export const SCOPE = on(31, -5);
const ARCH = on(14, -31);
const FORT = on(-13, -38);
const PADS: readonly (readonly [Vec3, number])[] = ([[HOME, 15], [TOWER, 13], [SCOPE, 13], [ARCH, 8], [FORT, 8], [on(-7, 33), 7], [on(-30, 13), 8], [on(24, 15), 8]] as const).map(([d, r]) => [bare(d), r]);

/* ---------- the ground ---------- */

const WIND = norm([0, 0, 0] as Vec3, [0.75, 0.12, -0.62]);
const CREST = 0.7;
const phase = (d: Vec3): number => (Math.asin(clamp(dot(d, WIND), -1, 1)) * R) / 19 + 0.95 * noise(d[0] * 1.5, d[1] * 1.5, d[2] * 1.5, 11);
/** 0 on the pads, 1 in the open, and calmer toward the rim. */
const open = (d: Vec3): number => {
  const p = bare(d);
  return PADS.reduce((k, [q, r]) => k * smooth(r * 0.75, r * 1.7, dist(p, q)), 0.25 + 0.75 * smooth(0, 7, rim(p)));
};
const swell = (d: Vec3): number => fbm(d[0] * 1.5, d[1] * 1.5, d[2] * 1.5, 2, 21);
export const height: Height = Object.assign(
  (d: Vec3): number => {
    if (d[1] < 0.5) return R;
    const free = open(d);
    // crests swell and sink along their length, so dunes begin and end
    const crest = smooth(-0.35, 0.3, noise(d[0] * 2.2, d[1] * 2.2, d[2] * 2.2, 31));
    return shape(d) + swell(d) * 2.6 * (0.15 + 0.85 * free) + dune(phase(d), CREST) * 4.2 * crest * free;
  },
  { up: () => Y },
);

const terrain = (): Mesh => {
  const m = ground(height, {
    color: C.sand,
    folds: [(d) => duneFold(phase(d), CREST)],
    places: PADS.map(([p, r]) => ({ dir: norm([0, 0, 0] as Vec3, p), radius: r })),
    error: 0.16,
    fine: 0.04,
    smooth: 26,
  });
  // harder ground shows through where the sand is thin
  const plate = (p: Vec3): number => {
    const d = norm([0, 0, 0] as Vec3, p);
    return 0.16 - noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, 41) - 0.1 * noise(d[0] * 7, d[1] * 7, d[2] * 7, 42) + 0.5 * (1 - open(d));
  };
  m.cut(plate, { inside: C.terracotta });
  // the sheet of sand ends at the rim and hangs over it a little
  m.cut((p) => -rim(p) - 0.3);
  m.keep((p) => p[1] > 20 && rim(p) > -0.3);
  hem(m, 1.3);
  return m.ink({ angle: 24, w: 0.85, min: 7, taper: 6, tol: 0.03, only: 'out' });
};

/** Turns the open edge of a sheet down. */
const hem = (m: Mesh, deep: number): void => {
  const sides = new Map<string, [number, number]>();
  for (let i = 0; i < m.t.length; i += 1) {
    const [a, b] = [m.t[i], m.t[i % 3 === 2 ? i - 2 : i + 1]];
    if (!sides.delete(`${b},${a}`)) sides.set(`${a},${b}`, [a, b]);
  }
  const low = new Map<number, number>();
  const under = (i: number): number => {
    const p = m.at(i);
    return low.get(i) ?? (low.set(i, m.vertex(p[0], p[1] - deep, p[2])), low.get(i)!);
  };
  for (const [a, b] of sides.values()) m.quad(b, a, under(a), under(b), C.sandPale, 26);
};

/* ---------- drawing on the sand ---------- */

/** Any spot on the top. */
const somewhere = (rand: () => number): Vec3 => {
  const [a, r] = [rand() * Math.PI * 2, Math.sqrt(rand()) * 42];
  return on(Math.cos(a) * r, Math.sin(a) * r);
};
/** Short dashes and dots in loose groups; the ground between them stays empty. */
const marks = (land: Mesh, tree: Bvh): void => {
  const rand = rng(77);
  const dash = (d: Vec3, along: Vec3, l: number, w: number): void => {
    const pts: Vec3[] = [];
    for (let k = 0; k <= 2; k += 1) {
      const t = (k / 2 - 0.5) * l;
      const q = norm([0, 0, 0] as Vec3, [d[0] * R + along[0] * t, d[1] * R + along[1] * t, d[2] * R + along[2] * t]);
      pts.push(drop(tree, [q[0] * R, q[1] * R, q[2] * R], [-q[0], -q[1], -q[2]], 12));
    }
    land.line(pts, { w, taper: 0.4 });
  };
  for (let g = 0; g < 80; g += 1) {
    const c = somewhere(rand);
    // across the wind, like the ripples they stand for
    const along = norm([0, 0, 0] as Vec3, [c[1] * WIND[2] - c[2] * WIND[1], c[2] * WIND[0] - c[0] * WIND[2], c[0] * WIND[1] - c[1] * WIND[0]]);
    const n = 4 + Math.floor(rand() * 7);
    for (let i = 0; i < n; i += 1) {
      const d = beside(c, rand() * 3, rand() * 360);
      if (rim(bare(d)) < 1 || (open(d) < 0.02 && rand() < 0.6)) continue;
      dash(d, along, rand() < 0.3 ? 0.08 : 0.25 + rand() * 0.6, 0.5);
    }
  }
};

/* ---------- putting it together ---------- */

/** Turned so that whoever arrives sees through it. */
const archSite = site(height, ARCH, -14, [-MIDDLE[0], 0, -MIDDLE[2]], 0.6);
export const posts: Ball[] = ARCH_BALLS.map((b) => ({ pos: from(archSite, b.pos), radius: b.radius }));

/** Where John stands and which way John looks, from the middle of the house. */
const JOHN = { x: 6.4, z: 6.3, turn: -4 };
const homeSite = (): Site => litSite(height, HOME, sun, 48);

export const walk: Walk = {
  ground: 'about-land',
  half: 46.8,
  cell: 0.6,
  within: (x, z) => rim([x, 0, z]) > 1.3,
  posts: [{ pos: from(homeSite(), [JOHN.x, 0, JOHN.z]), radius: 0.45 }],
};

export const model = (): Model => {
  const land = terrain();
  const tree = new Bvh(land);
  marks(land, tree);
  const parts: Part[] = [];
  const put = (name: string, m: Mesh, s: Site, more: Partial<Part> = {}): void => {
    parts.push({ name, mesh: m, pos: s.pos, quat: s.quat, ...more });
  };
  /** Ink where a thing meets the sand, drawn in the thing's own axes. */
  const grounded = (m: Mesh, s: Site, w = 0.8): Mesh => {
    const back: Quat = [-s.quat[0], -s.quat[1], -s.quat[2], s.quat[3]];
    const placed = stand(m, s);
    placed.s = [];
    contact(placed, land, w);
    for (const l of placed.s) {
      const local = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, p, s.pos), back);
      m.s.push({ a: local(l.a), b: local(l.b), wa: l.wa, wb: l.wb });
    }
    return m;
  };

  const home = homeSite();
  const camp = house();
  const add = (m: Mesh, x: number, z: number, turn = 0, sink = 0): void => void camp.add(settle(m, height, home, x, z, turn, sink));
  add(net(), 10, 0.6, -22);
  add(bars(), -10.4, 1.4, 26);
  add(agave(1, 1.1), -5.4, 4.4);
  add(barrel(2, 0.55), -3.9, 5.3);
  add(saguaro(5, 4.4), 5.4, -4.6);
  add(agave(9, 0.75), 4.3, 5.2);
  // stones to the door
  for (let i = 0; i < 6; i += 1) add(boulder(20 + (i % 3), 0.45).scale(1.35, 0.16, 1), 0.9 + Math.sin(i * 0.9) * 0.45, 7.2 + i * 1.2, i * 73, 0.02);
  put('about-home', grounded(camp, home), home);

  // both are moved by src/john.ts
  const mark = from(home, [JOHN.x, 0, JOHN.z]);
  const feet = site(height, norm([0, 0, 0] as Vec3, mark), JOHN.turn, from(home, [JOHN.x, 0, JOHN.z + 1]));
  feet.pos = drop(tree, [mark[0], TOP + 20, mark[2]], [0, -1, 0], 60);
  const alive = { live: true, reach: 170, lines: 22, step: 0.0001 };
  put('john', body().add(head()), feet, alive);
  put('john-ball', volleyball(BALL), feet, alive);

  /** A landmark of several parts, the first of which stands on the sand. */
  const raise = (list: Part[], s: Site): void =>
    list.forEach((p, i) => {
      parts.push({ ...p, mesh: i ? p.mesh : grounded(p.mesh, s), pos: from(s, p.pos ?? [0, 0, 0]), quat: qmul([0, 0, 0, 1] as Quat, s.quat, p.quat ?? [0, 0, 0, 1]) });
    });
  const school = litSite(height, TOWER, sun, 48);
  raise(tower.parts(), school);
  const hill = litSite(height, SCOPE, sun, 48);
  raise(telescope.parts(), hill);

  // rock in the gaps between the landmarks and along the far edge; the rest is dunes
  const lone = (dir: Vec3, turn: number, scale = 1, sink = 0.5) => ({ ...site(height, dir, turn, undefined, sink * scale), scale });
  /** A direction, given in the axes of a landmark. */
  const by = (s: Site, x: number, z: number): Vec3 => norm([0, 0, 0] as Vec3, from(s, [x, 0, z]));
  const cliff = { lines: 300 };
  put('about-arch', arch(), archSite, { ...cliff, open: true });
  parts.push(
    { name: 'about-fort', mesh: fort(), ...cliff, places: [lone(FORT, 30, 1.1)] },
    { name: 'about-hoodoos', mesh: hoodoos(), ...cliff, places: [lone(on(-34, -24), 0, 0.9)] },
    { name: 'about-needle', mesh: needle(), ...cliff, places: [lone(on(-1, -39), 20, 1.05), lone(on(33, -24), 210, 0.85)] },
  );

  // small things, each a few shapes used again and again, clear of the landmarks and of the view of them
  const clear: (readonly [Vec3, number])[] = [[bare(ARCH), 10], [bare(FORT), 12], [from(school, [-9, 0, 15]), 9]];
  for (const [s, stop] of [[home, [6, 0, 15]], [school, tower.stop.pos], [hill, telescope.stop.pos]] as [Site, Vec3][])
    for (const [k, r] of [[0, 14], [0.45, 9], [0.8, 7], [1.1, 6]]) clear.push([from(s, [stop[0] * k, 0, stop[2] * k]), r]);
  const rand = rng(5);
  const spot = (): Vec3 => {
    for (;;) {
      const d = somewhere(rand);
      if (rim(bare(d)) > 2 && clear.every(([p, r]) => dist(bare(d), p) > r)) return d;
    }
  };
  const scatter = (n: number, sink: number) => Array.from({ length: n }, () => lone(spot(), rand() * 360, 0.6 + rand() * 0.8, sink));
  const small = { reach: 230, lines: 110 };
  parts.push(
    { name: 'about-boulder', mesh: boulder(1, 1.3), ...small, places: scatter(6, 0.2) },
    { name: 'about-stone', mesh: boulder(6, 0.8), ...small, places: scatter(7, 0.15) },
    { name: 'about-saguaro', mesh: saguaro(3, 4), ...small, places: [lone(by(school, -1.4, 16), 150, 1.05, 0.1), ...scatter(5, 0.1)] },
    { name: 'about-agave', mesh: agave(8, 1), ...small, places: scatter(5, 0) },
  );
  parts.push({ name: 'about-land', mesh: land, lines: 420 });
  const crag = mesa((x, z) => {
    const d = on(x, z);
    return height(d) * d[1];
  });
  parts.push({ name: 'about-crag', mesh: crag, quat: qbasis([0, 0, 0, 1] as Quat, RIGHT, Y, NEAR), lines: 900 });

  return {
    parts,
    reach: R + 20,
    solid: TOP - 2,
    shadow: 2048,
    close: [
      { pos: from(home, [0, 3, 0]), reach: 17, size: 1024 },
      { pos: from(school, [0, 6, 0]), reach: 13, size: 1024 },
      { pos: from(hill, [0, 5, 0]), reach: 12, size: 1024 },
    ],
    stops: {
      'about-hello': { pos: from(home, [6, 0, 10]), look: from(home, [5.45, 1.25, 0]), up: Y, foot: true, mark: { pos: from(home, [2.5, 3, 2]), radius: 8.5 } },
      'about-education': { pos: from(school, tower.stop.pos), look: from(school, tower.stop.look), up: Y, foot: true, mark: { pos: from(school, [0, 6.5, 0]), radius: 8 } },
      'about-focus': { pos: from(hill, telescope.stop.pos), look: from(hill, telescope.stop.look), up: Y, foot: true, mark: { pos: from(hill, [0, 4, 0]), radius: 7 } },
    },
  };
};

const at = (d: Vec3, up: number): Vec3 => {
  const h = height(d);
  return [d[0] * h, d[1] * h + up, d[2] * h];
};
export const views: Record<string, View> = {
  gate: { pos: from(archSite, [3, 9, -30]), look: from(archSite, [-1, 6, 0]), up: Y },
  porch: (() => {
    const s = homeSite();
    return { pos: from(s, [-7, 2.0, 11]), look: from(s, [0.4, 2.6, 0]), up: Y };
  })(),
  plain: { pos: at(on(34, 26), 5), look: at(on(-10, -20), 5), up: Y },
  back: { pos: [0, 62, -90], look: [0, 30, 0], up: Y, air: false },
  side: { pos: [150, 50, 60], look: [0, 0, 0], up: Y, air: false },
  below: { pos: [40, -120, 110], look: [0, 0, 0], up: Y, air: false },
};

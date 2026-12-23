// Awards: a cracked-open geode with four relics standing in its light.
import { type Quat, type Vec3, DEG, qaxis, rotate } from '../../../src/math.ts';
import { Bvh } from '../bvh.ts';
import { Mesh } from '../mesh.ts';
import type { Ball, Model, StopView, View } from '../model.ts';
import type { Part } from '../pack.ts';
import type { Vec2 } from '../shapes.ts';
import { FALL, STAR, cross, pool, star } from './awards/cross.ts';
import { FACING, VISITOR, out, outQ } from './awards/frame.ts';
import { heart } from './awards/heart.ts';
import { wreath } from './awards/laurel.ts';
import { HEIGHT, PLINTH, leaf, plinth } from './awards/leaf.ts';
import { shelf } from './awards/ledge.ts';
import { type Sight, lining } from './awards/lining.ts';
import { LIGHT, stone } from './awards/stone.ts';
import { mobile, needle } from './awards/tree.ts';

/**
 * Where a relic stands, which way it faces and from where it is looked at, in the cavity's axes. The angles are degrees to
 * the right of straight out; the visitor stands a little to one side of its front.
 */
interface Place {
  base: Vec3;
  az: number;
  eye: number;
}
const PLACES = {
  leaf: { base: [-10.5, -17, 17], az: 30, eye: 41 },
  cross: { base: [10.6, -19, 14.6], az: -26, eye: -38 },
  tree: { base: [13, 1.8, 14], az: -30, eye: -41 },
  laurel: { base: [-12.5, 2.8, 13], az: 28, eye: 39 },
} satisfies Record<string, Place>;

const turnOf = (p: Place): Quat => qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], p.az * DEG);
/** From a relic's own axes to the cavity's, and back. */
const there = (p: Place, v: Vec3): Vec3 => {
  const q = rotate([0, 0, 0] as Vec3, v, turnOf(p));
  return [q[0] + p.base[0], q[1] + p.base[1], q[2] + p.base[2]];
};
const back = (p: Place, v: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, [v[0] - p.base[0], v[1] - p.base[1], v[2] - p.base[2]], qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], -p.az * DEG));

/** Shelf outlines, seen from above. */
const WIDE: Vec2[] = [[6.2, 0.4], [5.4, 2.8], [2.9, 4.2], [1.55, 4.05], [-0.85, 3.95], [-3.4, 4.3], [-5.9, 2.2], [-6.3, -1.4], [-3.4, -3.8], [1, -4.2], [5, -3]];
const SMALL: Vec2[] = [[4, 0.6], [3, 2.8], [0.4, 3.5], [-2.4, 2.9], [-3.8, 0.8], [-3.4, -1.9], [-1, -3.1], [2.2, -2.7]];

/** What the visitor sees at a stop: `middle` above the relic's foot, from `far` away and `up` degrees above that. */
const sight = (p: Place, middle: number, up: number, half: number, far = 15): Sight => {
  const flat = Math.cos(up * DEG) * far;
  const [x, y, z] = [p.base[0], p.base[1] + middle, p.base[2]];
  return { eye: [x + Math.sin(p.eye * DEG) * flat, y + Math.sin(up * DEG) * far, z + Math.cos(p.eye * DEG) * flat], look: [x, y, z], half };
};
const SIGHTS = {
  'award-hackcanada': sight(PLACES.leaf, PLINTH + HEIGHT * 0.5, 9, 15),
  'award-htv': sight(PLACES.cross, 4.7, 9, 15),
  'award-ccc': sight(PLACES.tree, 4.7, 4, 16),
  'award-peo': sight(PLACES.laurel, 4.7, 4, 14),
};
/** The relics as seen from the way in. */
const AFAR: Sight[] = Object.values(SIGHTS).map((s) => ({ ...s, eye: [VISITOR[0] * 95, VISITOR[1] * 95, VISITOR[2] * 95], half: 3.4 }));

export const model = (): Model => {
  const parts: Part[] = [];
  const put = (name: string, mesh: Mesh, more: Partial<Part> = {}): void => {
    parts.push({ name, mesh, pos: [0, 0, 0], quat: [...FACING] as Quat, ...more });
  };
  const rock = stone();
  put('awards-stone', rock, { lines: 620 });
  const tree = new Bvh(rock);
  /** Where a line from a relic's foot meets the wall, a little inside it, in the relic's own axes. */
  const root = (p: Place, way: Vec3): Vec3 => {
    const l = Math.hypot(...way);
    const d: Vec3 = [way[0] / l, way[1] / l, way[2] / l];
    const t = tree.ray(p.base, d, 60) + 1.2;
    return back(p, [p.base[0] + d[0] * t, p.base[1] + d[1] * t, p.base[2] + d[2] * t]);
  };
  const { leaf: a, cross: b, tree: c, laurel: d } = PLACES;

  /** Down and away from whoever looks at a relic, so the foot of its shelf stays out of sight. */
  const away = (p: Place): Vec3 => [-Math.sin(p.eye * DEG), -0.1, -Math.cos(p.eye * DEG)];

  // everything that stands still, in one mesh
  const still = new Mesh();
  const stand = (p: Place, ...m: Mesh[]): void => {
    for (const x of m) still.add(x.warp((v) => there(p, v)));
  };
  stand(a, shelf(SMALL, root(a, [-0.5, -0.8, -0.35]), 4), plinth());
  const [bx, by, bz] = root(b, [0.5, -0.75, -0.4]);
  // the river falls to the floor of the hollow; the cross and its shelf are mirrored, as its light comes from the right
  const fall = 1 + tree.ray(there(b, [-FALL.x, -0.6, FALL.z]), [0, -1, 0], 60);
  stand(b, shelf(WIDE, [-bx, by, bz], 3, { bare: (p) => Math.abs(p[0] - 0.35) < 1.25 && p[2] > 0 && p[1] > -1.2 }).add(cross(fall)).mirrored('x'));
  stand(c, shelf(SMALL, root(c, away(c)), 5, { foot: 0.45 }), needle().mirrored('x'));
  stand(d, shelf(SMALL, root(d, away(d)), 6, { foot: 0.45 }), wreath());
  const [px, , pz] = there(b, [-FALL.x, 0, FALL.z]);
  still.add(pool(px, pz, (x, z) => b.base[1] - tree.ray([x, b.base[1], z], [0, -1, 0], 60)));
  put('awards-relics', still, { lines: 260 });

  const ride = (p: Place, v: Vec3): Partial<Part> => ({ pos: out(there(p, v)), quat: outQ(turnOf(p)), lines: 240 });
  put('awards-leaf', leaf(), { ...ride(a, [0, PLINTH - 0.15, 0]), motion: { kind: 'swing', axis: [0, 1, 0], degrees: 24, period: 46 } });
  put('awards-star', star(), { ...ride(b, STAR), motion: { kind: 'spin', axis: [0, 0, 1], period: 60 } });
  const [first, ...rest] = mobile(true);
  parts.push({ ...first, ...ride(c, first.pos!) }, ...rest);

  const middle = (p: Place): Vec3 => there(p, [0, 4.6, 0]);
  parts.push(...lining(tree, [{ pos: LIGHT, r: 11 }, ...Object.values(PLACES).flatMap((p) => [{ pos: middle(p), r: 6 }, { pos: there(p, [0, 1, -1.5]), r: 4.5 }])], [...Object.values(SIGHTS), ...AFAR]));
  put('awards-heart', heart(rock, tree), { lines: 240 });

  const stops: Record<string, StopView> = {};
  for (const [id, { eye: from, look }] of Object.entries(SIGHTS)) stops[id] = { pos: out(from), look: out(look), up: [0, 1, 0] };
  // no cast shadows: the shell throws ragged ones over its own clean facets
  return { parts, reach: 60, solid: 0, shadow: 0, close: [], stops };
};

/** Open space for the boat, from the hollow out through the mouth. Every stop lies in it, and each ball overlaps the next. */
export const clear: Ball[] = ([
  [[0.5, -3, 17], 9],
  [[0.3, -9, 27.5], 13],
  [[0, 7.5, 26], 15],
  [[1, -2.6, 32.7], 18],
  [[0.8, -2.6, 46.8], 21],
  [[2.6, -4.9, 61.6], 26],
] as [Vec3, number][]).map(([p, radius]) => ({ pos: out(p), radius }));

const eye = (p: Vec3, look: Vec3, more: Partial<View> = {}): View => ({ pos: out(p), look: out(look), up: [0, 1, 0], ...more });
export const views: Record<string, View> = {
  mouth: eye([VISITOR[0] * 82, VISITOR[1] * 82, VISITOR[2] * 82], [0, 0, 10]),
  inside: eye([2, -2, 34], [0, -2, 0], { fov: 75 }),
  left: eye([-130, 20, 40], [0, 0, 0]),
  behind: eye([-86, 16, -98], [0, 0, 0]),
  back: eye([30, 30, -135], [0, 0, 0]),
  under: eye([20, -120, 60], [0, 0, 0]),
};

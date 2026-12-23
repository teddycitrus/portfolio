// Iris: a worn little moon that is a mechanical eye. The stone is split, and out of the split two armoured lids turn on
// side bolts. The iris between them is a camera diaphragm. It looks at whoever comes near, and it listens too: there is a
// microphone on one bolt and an aerial on top.
import { type Quat, type Vec3, DEG, clamp, cross, dist, norm, qaxis, qbetween, smooth } from '../../../../src/math.ts';
import { Bvh, drop } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import { noise } from '../../noise.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, ball, curve3, lathe, loft, tube } from '../../shapes.ts';

/** Radius of the stone. */
const STONE = 13.4;
/** The lids and the eye are drawn at these radii, then made smaller together to leave more stone round them. */
const LID = 11.9;
const EYE = 9.7;
const FIT = 0.92;

const polar = (r: number, deg: number): Vec2 => [Math.cos(deg * DEG) * r, Math.sin(deg * DEG) * r];
const unit = (v: Vec3): Vec3 => norm([0, 0, 0] as Vec3, v);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
/** Direction by degrees right of the front and up. */
const toward = (az: number, el: number): Vec3 => [Math.cos(el * DEG) * Math.sin(az * DEG), Math.sin(el * DEG), Math.cos(el * DEG) * Math.cos(az * DEG)];

/** Where the visitor stops, and the sun as it stands to the moon once it hangs in its place. */
const STOP = toward(-19, 3);
const SUN = toward(-52, 29);

/* ---------- the stone ---------- */

/** Pits: degrees right of the front, degrees up, how wide, how deep. */
const PITS = (
  [
    [-59, 44, 2.4, 0.42],
    [-74, -48, 1.9, 0.7],
    [12, 65, 1.8, 0.4],
    [54, 49, 2.3, 0.85],
    [60, -52, 1.9, 0.7],
    [140, 36, 4, 1.3],
    [-132, -38, 2.7, 0.95],
  ] as const
).map(([az, el, r, deep]) => ({ dir: toward(az, el), r, deep }));
/** Dents too small to model, in groups: the pen draws them as open rings. */
const DENTS = [[-35, 63, 0.8], [-22, 60, 0.4], [-30, 54, 0.3], [-72, 20, 0.45], [-66, 15, 0.25], [30, -66, 0.6], [38, -61, 0.3], [84, 34, 0.7], [90, 27, 0.35], [-112, -20, 0.6], [-118, -13, 0.3], [160, -42, 0.8], [152, -36, 0.4], [-120, 30, 0.7], [-150, 52, 0.8], [-158, 46, 0.4]] as const;
type Pit = (typeof PITS)[number];

/** Distance from the middle of a pit: 1 on its rim, FLOOR where its flat floor begins. */
const across = (d: Vec3, c: Pit): number => ((dist(d, c.dir) * STONE) / c.r) * (1 + 0.07 * noise(d[0] * 5, d[1] * 5, d[2] * 5, 7));
const FLOOR = 0.8;
const pit = (x: number): number => (x < FLOOR ? -1 : x < 1 ? -1 + (1.24 * (x - FLOOR)) / (1 - FLOOR) : 0.24 * (1 - smooth(1, 1.5, x)));

/** The hole in front that the lids look out of, seen flat on: below 0 inside, about units outside. */
const hole = (x: number, y: number): number => ((Math.abs(x / 10.5) ** 2.3 + Math.abs(y / (y > 0 ? 8.7 : 7.7)) ** 2.3) ** (1 / 2.3) - 1) * 8.6 + 0.16 * noise(x * 0.45, y * 0.45, 0, 9);

/** Points round the hole, closer together where it bends. */
const rim = (n: number): Vec2[] => {
  const fine = range(720).map((i) => {
    let r = 6;
    while (hole(...polar(r, i / 2)) < 0) r += 0.01;
    return polar(r, i / 2);
  });
  const run = [0];
  for (let i = 1; i <= 720; i += 1) {
    const [a, b, c] = [fine[i - 1], fine[i % 720], fine[(i + 6) % 720]];
    const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    run.push(run[i - 1] + Math.hypot(ux, uy) / 58 + Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) / 24);
  }
  return range(n).map((k) => fine[run.findIndex((x) => x >= (k / n) * run[720])]);
};

/** Distance of the ground from the middle in a direction. */
const ground = (d: Vec3): number => {
  let h = 0.4 * noise(d[0] * 2.1, d[1] * 2.1, d[2] * 2.1, 5);
  for (const c of PITS) if (dist(d, c.dir) * STONE < c.r * 1.7) h += c.deep * pit(across(d, c));
  // the ground swells a little round the hole, then rolls over its edge
  const lip = d[2] > 0 ? hole(d[0] * STONE, d[1] * STONE) : 9;
  if (lip < 3) h = h * smooth(0.2, 1.6, lip) + 0.26 * smooth(3, 1.2, lip) - (1 - Math.sqrt(1 - (1 - clamp(lip / 1.2)) ** 2));
  return STONE + h;
};
const out = (v: Vec3): Vec3 => {
  const d = unit(v);
  const r = ground(d);
  return [d[0] * r, d[1] * r, d[2] * r];
};
/** On the ground in front, by its place in the flat front view. */
const facing = (x: number, y: number): Vec3 => out([x, y, Math.sqrt(Math.max(1, STONE ** 2 - x * x - y * y))]);

const stone = (): Mesh => {
  const m = new Mesh();
  // rows of points from the edge of the hole, over the ball, to the back
  const around = 56;
  const edge = rim(around);
  const row = (fn: (j: number) => Vec3, every = 1): number[] => range(around / every).map((j) => m.vertex(...fn(j * every)));
  const away = (j: number, w: number): Vec2 => {
    const k = 1 + w / Math.hypot(...edge[j]);
    return [edge[j][0] * k, edge[j][1] * k];
  };
  // the wall of the hole goes in behind the lids
  const rows = [row((j) => [edge[j][0] * 0.98, edge[j][1] * 0.98, Math.sqrt(Math.max(0, (LID * FIT - 0.4) ** 2 - edge[j][0] ** 2 - edge[j][1] ** 2)) - 1])];
  for (const w of [0, 0.2, 0.6, 1.3, 2.6]) rows.push(row((j) => facing(...away(j, w))));
  const start = rows[rows.length - 1].map((i) => unit(m.at(i)));
  // fine where the limb shows from the front, coarser at the back
  for (const [t, every] of [[0.075, 1], [0.15, 1], [0.225, 1], [0.3, 1], [0.375, 1], [0.45, 1], [0.54, 1], [0.64, 2], [0.76, 2], [0.88, 2]])
    rows.push(
      row((j) => {
        const [from, spin] = [Math.acos(start[j][2]), Math.atan2(start[j][1], start[j][0])];
        const a = from + (Math.PI - from) * t;
        return out([Math.sin(a) * Math.cos(spin), Math.sin(a) * Math.sin(spin), Math.cos(a)]);
      }, every),
    );
  const smoothly = 44;
  for (let k = 1; k < rows.length; k += 1) {
    const [a, b] = [rows[k - 1], rows[k]];
    for (let j = 0; j < b.length; j += 1) {
      const next = (j + 1) % b.length;
      if (a.length === b.length) m.quad(a[j], b[j], b[next], a[next], C.blush, smoothly);
      else m.tri(a[j * 2], b[j], a[j * 2 + 1], C.blush, smoothly).tri(a[j * 2 + 1], b[j], b[next], C.blush, smoothly).tri(a[j * 2 + 1], b[next], a[next * 2], C.blush, smoothly);
    }
  }
  const back = m.vertex(...out([0, 0, -1]));
  const end = rows[rows.length - 1];
  for (let j = 0; j < end.length; j += 1) m.tri(end[j], back, end[(j + 1) % end.length], C.blush, smoothly);
  // pits get finer ground, and a clean circle where the floor meets the wall and along the rim
  m.refine((a, b) => {
    const d = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    return PITS.some((c) => dist(a, b) > Math.max(0.9, c.r * 0.72) && Math.abs(across(d, c) - 0.95) < 0.2);
  });
  for (const c of PITS) {
    const where = (p: Vec3): boolean => dist(unit(p), c.dir) * STONE < c.r * 2 && Math.hypot(...p) > STONE - 2;
    m.cut((p) => across(unit(p), c) - 1, { where }).cut((p) => across(unit(p), c) - FLOOR, { where, inside: C.rose });
  }
  // points of the wall stay where they are
  for (let i = 0; i < m.p.length / 3; i += 1) if (Math.hypot(...m.at(i)) > STONE - 1.3) [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]] = out(m.at(i));

  const tree = new Bvh(m);
  const onto = (p: Vec3): Vec3 => {
    // a hair off, because a ray that runs exactly along an edge finds nothing
    const d = unit([p[0] + 0.003, p[1] + 0.005, p[2] - 0.004]);
    return drop(tree, [d[0] * 16, d[1] * 16, d[2] * 16], [-d[0], -d[1], -d[2]], 6);
  };
  // the pen goes round the hole in three strokes
  const lip = range(around).map((j) => onto(facing(...away(j, 1.15))));
  for (const [a, b] of [[3, 26], [30, 41], [44, 54]]) m.line(range(b - a + 1).map((i) => lip[(a + i) % around]), { w: 0.7, taper: 0.15 });
  // it leaves the sunny side of every pit open, and marks the foot of the wall in the shade there
  const ringAt = (dir: Vec3, r: number, from: number, to: number, w: number): void => {
    const v = unit(cross([0, 0, 0] as Vec3, dir, SUN));
    const u = cross([0, 0, 0] as Vec3, v, dir);
    const n = Math.max(6, Math.ceil((to - from) / 16));
    const pts = range(n + 1).map((k) => {
      const [x, y] = polar(r, from + ((to - from) * k) / n);
      return onto([0, 1, 2].map((q) => dir[q] * STONE + u[q] * x + v[q] * y) as Vec3);
    });
    m.line(pts, { w, taper: 0.3 });
  };
  for (const c of PITS) {
    ringAt(c.dir, c.r * 0.98, 62, 298, 0.65);
    ringAt(c.dir, c.r * (FLOOR - 0.03), -62, 50, 0.5);
  }
  for (const [az, el, r] of DENTS) ringAt(toward(az, el), r, 70, 270, 0.5);
  // the split runs on round the back, stepping as it goes
  const split = (from: number, to: number): void => {
    const pts: Vec3[] = [];
    let el = 0;
    for (let az = from, i = 0; az <= to; i += 1) {
      pts.push(onto(toward(az, el)));
      if (i % 2) el = 2.2 * noise(az * 0.21, 3, 1, 4);
      else az += 5 + 3 * noise(az, 7, 2, 6);
    }
    m.line(pts, { w: 0.8, taper: 0.08 });
  };
  split(105, 168);
  split(192, 255);
  split(-75, -52);
  split(53, 75);
  return m;
};

/** Brass butterfly key let into the stone across the split, as masons mend a crack. */
const key = (az: number): Mesh => {
  const m = new Mesh();
  const loop = (rise: number, k: number): number[] =>
    [[-0.95, -7.5], [0.95, -7.5], [0.42, 0], [0.95, 7.5], [-0.95, 7.5], [-0.42, 0]].map(([x, el]) => {
      const d = toward(az, el * k);
      const r = STONE + rise;
      return m.vertex(d[0] * r + Math.cos(az * DEG) * x * k, d[1] * r, d[2] * r - Math.sin(az * DEG) * x * k);
    });
  const [low, high] = [loop(-0.5, 1), loop(0.42, 0.93)];
  for (let i = 0; i < 6; i += 1) m.quad(low[i], low[(i + 1) % 6], high[(i + 1) % 6], high[i], C.brass, 0);
  m.quad(high[0], high[1], high[2], high[5], C.brass, 0).quad(high[5], high[2], high[3], high[4], C.brass, 0);
  return m;
};

/* ---------- the lids ---------- */

/** A point over the hinge axis: `turn` degrees up from straight ahead, `side` degrees toward the right hinge. */
const over = (r: number, side: number, turn: number): Vec3 => [Math.sin(side * DEG) * r, Math.cos(side * DEG) * Math.sin(turn * DEG) * r, Math.cos(side * DEG) * Math.cos(turn * DEG) * r];

/**
 * A curved plate from bolt to bolt with a thick rim, and a second plate lying over its back like the fold of an eyelid.
 * `edge` is how far open it stands in the middle, in degrees; a larger `corner` draws the corners to a finer point; `lift`
 * is how far the rim stands out.
 */
const lid = (sign: 1 | -1, edge: number, back: number, corner: number, fold: number, lift: number): Mesh => {
  // across the lid, from the back inside round the rim to the back outside: units past the edge, distance from the middle
  const section: [number, number, Color][] = [
    [99, LID - 0.9, C.plum],
    [0.1, LID - 0.9, C.brass],
    [-0.12, LID - 0.6, C.brass],
    [-0.12, LID + 0.1, C.brass],
    [0.14, LID + lift, C.brass],
    [0.95, LID + lift, C.brass],
    [1.05, LID, C.violet],
    [fold, LID, C.violet],
    [fold + 0.02, LID + 0.34, C.violet],
    [99, LID + 0.34, C.plum],
  ];
  const at = (side: number): Vec3[] => {
    const c = Math.cos(side * DEG);
    const open = Math.asin(Math.sin(edge * DEG) * c ** corner) / DEG;
    return section.map(([past, r]) => {
      const p = over(r * FIT, side, past > 90 ? back : Math.min(back, open + (past * (0.45 + 0.55 * c)) / (r * c) / DEG));
      return [p[0], p[1] * sign, p[2]];
    });
  };
  const sides = range(25).map((i) => -76 + (i / 24) * 152);
  const m = loft(sides.map(at), C.violet, { smooth: 52, caps: false });
  if (sign > 0) m.flip();
  // loft lays its faces station by station: colour them by their place across the lid
  const n = section.length;
  for (let f = 0; f < (sides.length - 1) * n * 2; f += 1) m.c[f * 3] = m.c[f * 3 + 1] = m.c[f * 3 + 2] = section[Math.floor(f / 2) % n][2];
  for (const [k, w] of [[3, 0.55], [4, 0.55], [5, 0.7], [8, 0.75]] as const) m.line(sides.map((s) => at(s)[k]).filter((p) => hole(p[0], p[1]) < -0.25), { w, taper: 0 });
  return m;
};

/* ---------- bolts, microphone, nerve, aerial ---------- */

/** The bolt a lid turns on, made like the cup of a headset. Faces +X, its foot at the origin. */
const bolt = (): Mesh => {
  const m = lathe([[3.3, 0], [3.3, 1.4], [3.05, 1.65], [2.5, 1.65], [2.5, 2.15], [2.25, 2.4], [1.45, 2.4], [1.45, 2.15], [0, 2.15]], 20, [C.brass, C.brass, C.brass, C.violet, C.violet, C.violet, C.plum, C.brass], { smooth: 50 });
  for (const [r, h] of [[3.05, 1.65], [2.5, 1.66], [2.25, 2.4]]) m.line(range(20).map((i): Vec3 => [Math.cos(i * 18 * DEG) * r, h, Math.sin(i * 18 * DEG) * r]), { w: 0.6, closed: true });
  // six notches in the foot
  for (const a of range(6)) m.line([[Math.cos(a) * 2.62, 1.66, Math.sin(a) * 2.62], [Math.cos(a) * 2.98, 1.66, Math.sin(a) * 2.98]], { w: 0.9, taper: 0 });
  return m.turnZ(-90);
};

/** A microphone on a thin arm, from the left bolt round to under the eye. */
const microphone = (): Mesh => {
  const path = curve3([[-15, 0, 0.3], [-15.7, -1.4, 2.4], [-14.3, -4.4, 7], [-11, -6.4, 11], [-8, -7.1, 13.1], [-6.7, -7.1, 13.8]], 3);
  const m = tube(path, 0.24, 6, C.brass, { smooth: 180 });
  m.add(lathe([[1.05, 0], [1.05, 0.4], [0.6, 0.85], [0, 0.95]], 14, C.brass, { smooth: 60 }).turnZ(90).move(-14.6, 0, 0));
  // the head: a collar with a red ring, and a soft foam ball
  const foam = [-58, -36, -14, 8, 30, 52, 72, 90].map((a): Vec2 => [Math.cos(a * DEG) * 1.36, 1.85 + Math.sin(a * DEG) * 1.3]);
  const head = lathe([[0.24, 0], [0.5, 0.1], [0.5, 0.34], [0.68, 0.34], [0.68, 0.62], ...foam], 18, [C.brass, C.brass, C.red, C.red, ...foam.map(() => C.deepRose)], { smooth: 60 });
  const [p, q] = [path[path.length - 2], path[path.length - 1]];
  head.spin(qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]])));
  return m.add(head.move(...q));
};

/** The nerve: a ribbed cable from the back of the eye, over the split and into the lower half. */
const nerve = (): Mesh => {
  const socket = (r: number): Mesh =>
    lathe([[r * 1.55, -0.6], [r * 1.55, 0.45], [r * 1.35, 0.7], [r * 0.7, 0.7]], 16, C.brass, { smooth: 60 });
  const [a, b] = [toward(178, 17), toward(196, -29)];
  const stand = (s: Mesh, d: Vec3): Mesh => s.spin(qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], d)).move(d[0] * STONE, d[1] * STONE, d[2] * STONE);
  const at = (d: Vec3, r: number): Vec3 => [d[0] * r, d[1] * r, d[2] * r];
  const m = stand(socket(1.35), a).add(stand(socket(1.1), b));
  const path = curve3([at(a, STONE + 0.6), at(a, STONE + 2.2), at(toward(181, 4), STONE + 3.9), at(toward(191, -14), STONE + 3.4), at(b, STONE + 1.7), at(b, STONE + 0.5)], 4);
  // ribs: every other ring is thinner
  m.add(tube(path, (t) => (Math.round(t * (path.length - 1)) % 2 ? 1 : 0.78), 8, C.rose, { smooth: 180, caps: false }));
  return m;
};

/** A slim aerial, standing on the origin. */
const aerial = (): Mesh => {
  const path = curve3([[0, 0, 0], [0.1, 2, 0], [0.7, 4.2, 0], [1.9, 6.2, 0]], 3);
  const m = tube(path, (t) => 0.2 - 0.08 * t, 5, C.brass, { smooth: 180 });
  m.add(lathe([[0.75, -0.8], [0.75, 0.2], [0.35, 0.75], [0.2, 0.75]], 12, C.brass, { smooth: 40 }));
  const tip = path[path.length - 1];
  return m.add(lathe([[0, -0.6], [0.36, -0.48], [0.58, -0.16], [0.58, 0.16], [0.36, 0.48], [0, 0.6]], 14, C.rose, { smooth: 180 }).move(tip[0] + 0.2, tip[1] + 0.35, 0));
};

/* ---------- the eye ---------- */

/** Turned about the line of sight; profile lists [radius, distance forward]. */
const turned = (profile: readonly Vec2[], seg: number, color: Color | readonly Color[], smooth: number): Mesh => lathe(profile, seg, color, { smooth }).turnX(90);

/** Radius of the well the blades sit in, and how far forward they lie. */
const WELL = 4.95;
const LEAF = 7.55;

const eye = (): Mesh => {
  const m = turned([112, 96, 82, 68, 56, 45, 36].map((a) => [Math.sin(a * DEG) * EYE, Math.cos(a * DEG) * EYE]), 28, C.dish, 180);
  // the barrel: a flange on the ball, a raised collar, and the dark well, its floor closed right up to the lens
  const barrel = turned([[6.25, 7.2], [6.25, 7.9], [6.12, 8.02], [5.5, 8.02], [5.5, 8.46], [5.38, 8.58], [WELL, 8.58], [WELL, 6.9], [3.6, 5.95]], 36, [C.brass, C.brass, C.brass, C.violet, C.violet, C.violet, C.plum, C.hollow], 35).ink({ angle: 40, w: 0.6, borders: false });
  // the scale on the flange, as on any lens
  for (const a of [...range(9).map((i) => 186 + i * 9), ...range(6).map((i) => 12 + i * 9)]) barrel.line([[...polar(5.62, a), 8.03], [...polar(a % 27 === 21 || a % 27 === 12 ? 6.05 : 5.85, a), 8.03]], { w: 0.6, taper: 0 });
  m.add(barrel);
  // the lens: a dark glass dome behind the blades
  const z = (r: number): number => 7.42 - (r * r) / 9;
  m.add(turned([[3.7, z(3.7)], [2.5, z(2.5)], [1.3, z(1.3)], [0, z(0)]], 28, C.hollow, 180));
  // reflections, each a strip bent round the middle of the glass: a large one, a small one after it, light from below
  const gleam = (r: number, a: number, wide: number, long: number, n: number, color: Color): Mesh => {
    const g = new Mesh();
    const rows = range(n + 1).map((i) => {
      const t = (i / n) * 180 * DEG;
      return [-1, 1].map((k) => {
        const q = r + k * wide * Math.sin(t) ** 0.8;
        return g.vertex(...polar(q, a + Math.cos(t) * long), z(q) + 0.07);
      });
    });
    for (let i = 1; i <= n; i += 1) g.quad(rows[i - 1][0], rows[i - 1][1], rows[i][1], rows[i][0], color, 180);
    return g.flip().outline(0);
  };
  return m.add(gleam(1.3, 128, 0.42, 36, 12, C.dial).glow(1), gleam(1.32, 74, 0.2, 9, 6, C.dial).glow(1), gleam(1.62, 306, 0.13, 40, 12, C.violet));
};

/**
 * The diaphragm. As in a real lens, the inner edge of every blade is an arc round a point beside the line of sight, and
 * the blade turns on a pin at its thin end: a few degrees open or close the pupil.
 */
const BLADES = 8;
const ARC = 5.0;
const ASIDE = 2.6;
const PIN = polar(5.1, 122);
/** From the line of sight to the edge of blade 0, `d` degrees round from the middle of its side of the pupil. */
const reach = (d: number, arc = ARC): number => -ASIDE * Math.cos(d * DEG) + Math.sqrt(Math.max(0, arc * arc - (ASIDE * Math.sin(d * DEG)) ** 2));

const blade = (color: Color, shine: Color): Mesh => {
  const m = new Mesh();
  const steps = 16;
  const edge: Vec3[] = [];
  const cols = range(steps).map((i) => {
    const d = -42 + (i / (steps - 1)) * 154;
    // blades climb round the lens like a stair, so each lies on the next
    const z = LEAF + (d / (360 / BLADES)) * 0.17;
    const outer = 5.45;
    const put = (r: number, h: number): number => {
      const [x, y] = polar(Math.min(outer, r), d);
      return m.vertex(x - PIN[0], y - PIN[1], z + h);
    };
    const c = { a: put(reach(d), 0), b: put(reach(d, ARC + 0.3), 0), c: put(outer, 0), low: put(reach(d), -0.1), deep: put(outer, -0.1) };
    if (d > -24) edge.push(m.at(c.a));
    return c;
  });
  for (let i = 1; i < steps; i += 1) {
    const [p, q] = [cols[i - 1], cols[i]];
    m.quad(p.a, p.b, q.b, q.a, shine, 0).quad(p.b, p.c, q.c, q.b, color, 0);
    m.quad(p.low, q.low, q.deep, p.deep, C.plum, 0).quad(p.a, q.a, q.low, p.low, shine, 0);
  }
  m.quad(cols[0].a, cols[0].low, cols[0].deep, cols[0].b, color, 0);
  return m.line(edge, { w: 0.65, taper: 0 }).outline(0);
};

/* ---------- putting it together ---------- */

export const parts = (): Part[] => {
  const moon = stone();
  moon.add(lid(1, 31, 76, 0.66, 2.6, 0.34), lid(-1, 23.5, 72, 0.6, 2.2, 0.62));
  // the dark behind the eye, seen through the corners
  moon.add(lathe([[0, -10.5], [6.2, -8.5], [9.6, -4.2], [10.5, 0], [9.8, 3.8]], 16, C.hollow, { smooth: 180 }).flip().turnX(90).outline(0));
  for (const s of [1, -1]) moon.add(bolt().move(STONE - 0.85, 0, 0).scale(s, 1, 1));
  // a knuckle in each corner, where the rims of both lids meet
  for (const s of [1, -1]) moon.add(ball(1.5, 12, 7, C.brass).move(9.9 * s, 0.05, 3.5));
  for (const az of [122, 150, 231]) moon.add(key(az));
  moon.add(microphone(), nerve());
  const round = (from: number) =>
    range(BLADES / 2).map((i) => {
      const a = (from + (i * 720) / BLADES) * DEG;
      return { pos: [Math.cos(a) * PIN[0] - Math.sin(a) * PIN[1], Math.sin(a) * PIN[0] + Math.cos(a) * PIN[1], 0] as Vec3, quat: qaxis([0, 0, 0, 1] as Quat, [0, 0, 1], a) };
    });
  const breathe = { kind: 'swing', axis: [0, 0, 1] as Vec3, degrees: 5, period: 13 } as const;
  const top = toward(70, 66);
  const foot = ground(top) - 0.1;
  return [
    { name: 'iris-moon', mesh: moon },
    { name: 'iris-aerial', mesh: aerial(), pos: [top[0] * foot, top[1] * foot, top[2] * foot], quat: qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], top), motion: { kind: 'swing', axis: [0, 0, 1], degrees: 3, period: 7 } },
    { name: 'iris-eye', mesh: eye(), places: [{ pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: FIT }], motion: { kind: 'watch', limit: 22 } },
    { name: 'iris-blade-a', mesh: blade(C.deepRose, C.rose), places: round(0), motion: breathe, on: 'iris-eye' },
    { name: 'iris-blade-b', mesh: blade(C.violet, C.lilac), places: round(360 / BLADES), motion: breathe, on: 'iris-eye' },
  ];
};

export const stop: StopView = { pos: [STOP[0] * 43, STOP[1] * 43, STOP[2] * 43], look: [-1.1, 0, -0.4], up: unit([-0.14, 1, -0.05]) };
export const space = true;

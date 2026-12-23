// The broken moonlet the claw has risen from: a small round moon of violet rock, its crust burst open at the top.
import { type Vec3, DEG, cross, lerp, norm } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { noise } from '../../noise.ts';
import { C } from '../../palette.ts';

const MID: Vec3 = [2.0, -13.25, -0.3];
const SIZE: Vec3 = [7.2, 5.0, 6.8];
const CRUST = 1.1;

/** A place on the moon: degrees round from the front toward the right, degrees up from the middle. */
type Spot = [number, number];
/** The broken edge, corner by corner. */
const EDGE: Spot[] = [
  [0, 17], [17, 31], [34, 5], [47, 22], [59, 16], [66, -9], [90, -12], [101, 24], [120, 35], [139, 12], [160, 34], [183, 25], [198, 4], [221, 31], [246, 35], [263, 13], [286, 34], [307, 6], [331, 28],
];
/** Craters: where, and how wide. Only one on the front: a pair there looks like eyes. */
const CRATERS: [Spot, number][] = [[[-29, -16], 1.25], [[-58, -31], 0.6], [[122, -9], 1.2], [[145, -23], 0.55], [[208, -20], 1.5], [[178, -32], 0.7], [[236, -36], 0.55]];
const CRACKS: { w: number; line: Spot[] }[] = [
  { w: 1, line: [[34, 5], [37, -4], [31, -11], [35, -21], [31, -29]] },
  { w: 0.6, line: [[31, -11], [25, -15], [22, -14]] },
  { w: 1, line: [[-53, 6], [-56, -3], [-50, -12], [-53, -22]] },
  { w: 0.9, line: [[198, 4], [202, -5], [197, -13]] },
  { w: 1, line: [[263, 13], [259, 3], [265, -7], [260, -18], [264, -27]] },
];
/** Pieces of crust that came away: outline round a middle, where they are now, how they have turned. */
const LOOSE: { from: Spot; shape: Spot[]; at: Vec3; turn: Vec3 }[] = [
  { from: [78, 9], shape: [[-13, -20], [11, -22], [17, 4], [8, 20], [-9, 17], [-17, 1]], at: [10.7, -10.9, 1.6], turn: [6, -38, -14] },
  { from: [70, -14], shape: [[-8, -8], [7, -10], [10, 3], [0, 10], [-9, 5]], at: [12.0, -7.9, 0.8], turn: [24, -30, 24] },
  { from: [84, 34], shape: [[-7, -5], [5, -7], [8, 4], [-3, 7]], at: [10.0, -13.3, 2.7], turn: [-30, -50, 30] },
];

/** The ground in direction `d`, or a place `deep` under it. */
const ground = (d: Vec3, deep = 0): Vec3 => {
  const k = 1 + noise(d[0] * 1.5, d[1] * 1.5, d[2] * 1.5, 11) * 0.09;
  return [d[0] * (SIZE[0] * k - deep), d[1] * (SIZE[1] * k - deep), d[2] * (SIZE[2] * k - deep)];
};
const on = ([a, u]: Spot, deep = 0): Vec3 => ground([Math.sin(a * DEG) * Math.cos(u * DEG), Math.sin(u * DEG), Math.cos(a * DEG) * Math.cos(u * DEG)], deep);
const between = (p: Spot, q: Spot, t: number): Spot => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];

/** Joins two rows of points. */
const strip = (m: Mesh, top: readonly Vec3[], foot: readonly Vec3[], color: Color, smooth: number, closed = true): void => {
  const [a, b] = [top, foot].map((row) => row.map((p) => m.vertex(...p)));
  for (let i = 0; i < a.length - (closed ? 0 : 1); i += 1) {
    const j = (i + 1) % a.length;
    m.quad(a[i], b[i], b[j], a[j], color, smooth);
  }
};

const loose = ({ from, shape, at, turn }: (typeof LOOSE)[number]): Mesh => {
  const m = new Mesh();
  const spots = shape.map(([a, u]): Spot => [from[0] + a, from[1] + u]);
  const [out, inn] = [spots.map((s) => on(s)), spots.map((s) => on(between(s, from, 0.1), CRUST * 1.5))];
  const fan = (ring: Vec3[], mid: Vec3, color: Color): void => {
    const [c, ids] = [m.vertex(...mid), ring.map((p) => m.vertex(...p))];
    ids.forEach((p, i) => m.tri(c, p, ids[(i + 1) % ids.length], color, 60));
  };
  fan(out, on(from), C.violet);
  fan([...inn].reverse(), on(from, CRUST * 1.5), C.plum);
  strip(m, out, inn, C.lilac, 0);
  const c = on(from, CRUST * 0.7);
  return m.ink({ angle: 35, w: 0.65 }).move(-c[0], -c[1], -c[2]).turnX(turn[0]).turnY(turn[1]).turnZ(turn[2]).move(...at);
};

/** A dent with a raised lip, laid over the round ground. */
const crater = ([spot, r]: (typeof CRATERS)[number]): Mesh => {
  const c = on(spot);
  const up = (p: Vec3): Vec3 => norm([0, 0, 0] as Vec3, [p[0] / SIZE[0] ** 2, p[1] / SIZE[1] ** 2, p[2] / SIZE[2] ** 2]);
  const east = norm([0, 0, 0] as Vec3, [c[2], 0, -c[0]]);
  const north = cross([0, 0, 0] as Vec3, up(c), east);
  const n = r > 1 ? 18 : 12;
  const ring = (k: number, h: number): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const [x, y] = [Math.cos((i / n) * 2 * Math.PI) * r * k, Math.sin((i / n) * 2 * Math.PI) * r * k];
      const g = ground(norm([0, 0, 0] as Vec3, [0, 1, 2].map((j) => (c[j] + east[j] * x + north[j] * y) / SIZE[j]) as Vec3));
      const u = up(g);
      return [g[0] + u[0] * h, g[1] + u[1] * h, g[2] + u[2] * h];
    });
  const m = new Mesh();
  // the slopes stay gentle: near the edge of the light a steep one shows as a dark tick
  const lip = ring(1, r * 0.17);
  const brow = ring(1.45, 0.03 + r * 0.03);
  const floor = ring(0.7, 0.04);
  strip(m, brow, ring(1.45 + 1.1 / r, -0.22), C.violet, 60);
  strip(m, lip, brow, C.violet, 60);
  strip(m, floor, lip, C.plum, 60);
  const [mid, ids] = [m.vertex(...on(spot, -0.03)), floor.map((p) => m.vertex(...p))];
  ids.forEach((p, i) => m.tri(mid, p, ids[(i + 1) % n], C.plum, 60));
  return m.line(lip, { w: 0.65, closed: true });
};

export const rock = (): Mesh => {
  const m = new Mesh();
  const rim: Spot[] = EDGE.flatMap((p, i) => {
    const q: Spot = i + 1 < EDGE.length ? EDGE[i + 1] : [EDGE[0][0] + 360, EDGE[0][1]];
    const n = Math.max(1, Math.round((q[0] - p[0]) / 11));
    return Array.from({ length: n }, (_, k) => between(p, q, k / n));
  });
  // outside, from the edge down to the foot
  const rows = [0, 0.2, 0.42, 0.64, 0.84].map((t) => rim.map(([a, u]) => on([a, lerp(u, -90, t)])));
  for (let j = 1; j < rows.length; j += 1) strip(m, rows[j - 1], rows[j], C.violet, 60);
  const foot = m.vertex(...on([0, -90]));
  const last = rows[rows.length - 1].map((p) => m.vertex(...p));
  last.forEach((p, i) => m.tri(p, foot, last[(i + 1) % last.length], C.violet, 60));
  // the break, and the dark inside
  const lip = rim.map(([a, u]) => on([a, u + 6 + noise(a / 30, 7, 0, 3) * 8], CRUST * (1.1 + noise(a / 40, 0, 0, 3) * 0.5)));
  const floor = rim.map(([a]) => on([a, 2 + noise(a / 25, 4, 0, 3) * 9], CRUST * 2.6));
  strip(m, lip, rows[0], C.lilac, 0);
  strip(m, floor, lip, C.plum, 0);
  const mid = m.vertex(0, 0.4, 0);
  const near = floor.map((p) => m.vertex(...p));
  near.forEach((p, i) => m.tri(mid, p, near[(i + 1) % near.length], C.plum, 0));
  m.line(rows[0], { w: 0.75, closed: true }).line(lip, { w: 0.5, closed: true });
  EDGE.forEach((_, i) => {
    const k = rim.indexOf(rim.find((s) => s[0] === EDGE[i][0])!);
    m.line([rows[0][k], lip[k]], { w: 0.5, taper: 0 });
  });
  for (const { w, line } of CRACKS) {
    const fine = line.flatMap((p, i) => (i + 1 < line.length ? [0, 0.34, 0.67].map((t) => between(p, line[i + 1], t)) : [p]));
    m.line(fine.map((s) => on(s, -0.03)), { w, taper: 0.8 });
  }
  return m.add(CRATERS.map(crater)).move(...MID).add(LOOSE.map(loose));
};

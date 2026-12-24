// The brown zip hoodie, worn open: shell, woolly lining, lapels turned out by its thickness, sleeves, pockets, zip.
import { skin } from '../../../../../src/bones.ts';
import { type Vec3, DEG, add, cross, dist, mad, norm, scale, smooth, sub, v3 } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { box, curve3 } from '../../../shapes.ts';
import { type Fold, Net, type Pair, Skin, creased, curls, folded, hump, round, strap, thick } from './body-cloth.ts';
import { ARM, HOLE, TRUNK, both, coatSkin, sleeveSkin } from './body-plan.ts';

/* The left half from the middle of the back to the front edge, row by row from the hem up. The last two columns are the
   crease of the lapel and its free edge. */
const LOWER: Vec3[][] = [
  [[0, 1.012, -0.148], [0.05, 1.012, -0.149], [0.098, 1.013, -0.142], [0.142, 1.014, -0.122], [0.18, 1.015, -0.078], [0.198, 1.016, -0.012], [0.186, 1.015, 0.062], [0.158, 1.012, 0.112], [0.124, 1.008, 0.14], [0.148, 1.008, 0.156]],
  [[0, 1.045, -0.15], [0.05, 1.045, -0.151], [0.099, 1.045, -0.144], [0.144, 1.045, -0.124], [0.183, 1.045, -0.08], [0.201, 1.045, -0.012], [0.189, 1.045, 0.064], [0.16, 1.045, 0.115], [0.123, 1.045, 0.142], [0.15, 1.045, 0.16]],
  [[0, 1.11, -0.148], [0.05, 1.11, -0.15], [0.099, 1.11, -0.144], [0.144, 1.11, -0.124], [0.182, 1.11, -0.08], [0.199, 1.11, -0.014], [0.187, 1.11, 0.062], [0.157, 1.11, 0.115], [0.119, 1.11, 0.14], [0.15, 1.11, 0.16]],
  [[0, 1.175, -0.149], [0.05, 1.175, -0.152], [0.1, 1.175, -0.147], [0.146, 1.175, -0.127], [0.183, 1.175, -0.084], [0.199, 1.175, -0.018], [0.186, 1.175, 0.06], [0.153, 1.175, 0.116], [0.114, 1.175, 0.139], [0.147, 1.175, 0.16]],
  [[0, 1.24, -0.153], [0.05, 1.24, -0.157], [0.101, 1.24, -0.152], [0.148, 1.24, -0.131], [0.185, 1.24, -0.088], [0.201, 1.24, -0.022], [0.185, 1.24, 0.058], [0.149, 1.24, 0.115], [0.107, 1.24, 0.138], [0.145, 1.24, 0.158]],
  [[0, 1.305, -0.157], [0.05, 1.305, -0.161], [0.101, 1.305, -0.156], [0.147, 1.305, -0.135], [0.184, 1.307, -0.093], [0.2, 1.305, -0.026], [0.18, 1.307, 0.056], [0.146, 1.305, 0.113], [0.1, 1.305, 0.134], [0.142, 1.306, 0.154]],
];
/** Above the armhole: the back up to the seam on the shoulder, and the front panel. */
const BACK: Vec3[][] = [
  [[0, 1.375, -0.156], [0.048, 1.375, -0.159], [0.093, 1.375, -0.152], [0.134, 1.375, -0.132], [0.171, 1.378, -0.102]],
  [[0, 1.455, -0.137], [0.045, 1.456, -0.137], [0.088, 1.457, -0.128], [0.134, 1.456, -0.109], [0.184, 1.455, -0.082]],
];
const FRONT: Vec3[][] = [
  [[0.174, 1.375, 0.052], [0.141, 1.375, 0.098], [0.094, 1.376, 0.12], [0.136, 1.38, 0.139]],
  [[0.183, 1.45, 0.039], [0.14, 1.456, 0.071], [0.085, 1.456, 0.09], [0.124, 1.462, 0.106]],
];
// what lies under the hood stays low, so a raised shoulder does not come through it
const TOP: Vec3[] = [[0, 1.52, -0.1], [0.043, 1.523, -0.09], [0.088, 1.527, -0.036], [0.146, 1.523, -0.032], [0.2, 1.507, -0.022]];
const LAPEL_TOP: Vec3 = [0.12, 1.53, 0.005];

/** Loops of the sleeve: how far along on top and under the arm, and how wide there. */
const LOOPS: readonly [number, number, number, number][] = [
  [0.044, 0.188, 0.063, 0.085], [0.1, 0.217, 0.069, 0.079], [0.168, 0.24, 0.0705, 0.074], [0.231, 0.262, 0.069, 0.07], [0.279, 0.287, 0.067, 0.067], [0.318, 0.318, 0.066, 0.066],
  [0.36, 0.36, 0.066, 0.066], [0.405, 0.405, 0.066, 0.066], [0.45, 0.45, 0.065, 0.065], [0.488, 0.488, 0.062, 0.062], [0.517, 0.517, 0.056, 0.056], [0.54, 0.54, 0.051, 0.051], [0.558, 0.558, 0.049, 0.049],
];
/** Depth of the wool. */
const wool = (p: Vec3): number => 0.013 + 0.008 * smooth(0.1, 0.15, p[2]);

/** Folds of the sleeves: [along, angle], 0 outside, 90 in front, 180 toward the body. The left arm, then the right. */
const SLEEVES: Record<'l' | 'r', Fold[]> = {
  l: [
    { at: [[0.082, 190], [0.1, 148], [0.132, 105], [0.158, 68]], wide: 0.026, deep: 0.009, ink: 0.81 },
    { at: [[0.128, 205], [0.158, 160], [0.19, 125]], wide: 0.02, deep: 0.006, ink: 0.61 },
    { at: [[0.11, 222], [0.128, 258], [0.165, 295]], wide: 0.026, deep: 0.008, ink: 0.74 },
    { at: [[0.268, 175], [0.262, 125], [0.243, 72], [0.212, 28]], wide: 0.024, deep: 0.009, ink: 0.81 },
    { at: [[0.297, 195], [0.302, 130], [0.309, 78], [0.312, 38]], wide: 0.022, deep: 0.01, ink: 0.94 },
    { at: [[0.328, 180], [0.34, 120], [0.366, 70], [0.4, 22]], wide: 0.024, deep: 0.008, ink: 0.74 },
    { at: [[0.27, 262], [0.262, 300], [0.236, 338]], wide: 0.024, deep: 0.006, ink: 0.54 },
    { at: [[0.418, 200], [0.428, 145], [0.452, 92], [0.476, 48]], wide: 0.024, deep: 0.007, ink: 0.68 },
    { at: [[0.462, -78], [0.486, -25], [0.502, 28]], wide: 0.02, deep: 0.007, ink: 0.68 },
    { at: [[0.5, 105], [0.512, 160], [0.508, 222]], wide: 0.019, deep: 0.007, ink: 0.68 },
  ],
  r: [
    { at: [[0.08, 195], [0.095, 155], [0.12, 112], [0.142, 72]], wide: 0.026, deep: 0.009, ink: 0.81 },
    { at: [[0.12, 210], [0.146, 168], [0.182, 130], [0.21, 100]], wide: 0.022, deep: 0.007, ink: 0.68 },
    { at: [[0.1, 225], [0.12, 262], [0.15, 300]], wide: 0.026, deep: 0.008, ink: 0.68 },
    { at: [[0.272, 185], [0.256, 128], [0.228, 78], [0.192, 40]], wide: 0.024, deep: 0.009, ink: 0.81 },
    { at: [[0.292, 190], [0.294, 135], [0.29, 82], [0.276, 40]], wide: 0.02, deep: 0.009, ink: 0.88 },
    { at: [[0.316, 190], [0.332, 128], [0.35, 75], [0.36, 30]], wide: 0.024, deep: 0.009, ink: 0.74 },
    { at: [[0.31, 255], [0.33, 298], [0.366, 335]], wide: 0.024, deep: 0.006, ink: 0.54 },
    { at: [[0.43, 175], [0.422, 125], [0.44, 78], [0.462, 40], [0.47, 5]], wide: 0.024, deep: 0.007, ink: 0.68 },
    { at: [[0.496, -60], [0.49, -10], [0.505, 45], [0.51, 90]], wide: 0.019, deep: 0.007, ink: 0.68 },
    { at: [[0.476, 150], [0.492, 200], [0.488, 255]], wide: 0.02, deep: 0.007, ink: 0.61 },
  ],
};
/** Folds of the body: [height above 0.9, angle], 0 in front, 90 the left side, 180 behind. The ones with ink 2 lie in the shade and catch the light. */
const BODY: Fold[] = [
  { at: [[0.39, 90], [0.34, 82], [0.28, 76], [0.215, 73]], wide: 0.03, deep: 0.009, ink: 0.74 },
  { at: [[0.385, 118], [0.32, 134], [0.265, 158]], wide: 0.034, deep: 0.009, ink: 2 },
  { at: [[0.32, 108], [0.25, 118], [0.205, 138], [0.19, 160]], wide: 0.03, deep: 0.008, ink: 2 },
  { at: [[0.175, 60], [0.165, 85], [0.182, 112]], wide: 0.024, deep: 0.007, ink: 0.61 },
  { at: [[0.385, 270], [0.33, 279], [0.265, 285], [0.2, 284]], wide: 0.03, deep: 0.009, ink: 0.74 },
  { at: [[0.375, 243], [0.315, 222], [0.27, 202], [0.25, 184]], wide: 0.034, deep: 0.009, ink: 2 },
  { at: [[0.29, 250], [0.225, 238], [0.19, 215], [0.18, 192]], wide: 0.03, deep: 0.008 },
  { at: [[0.19, 298], [0.172, 276], [0.18, 250]], wide: 0.024, deep: 0.007, ink: 0.61 },
];

const shell = (): { net: Net; sleeve: number; edges: number[][] } => {
  const net = new Net();
  /** the same points on the right; those in the middle are shared */
  const twin = new Map<number, number>();
  const put = (row: readonly Vec3[]): number[] =>
    row.map((p) => {
      const i = net.point(p);
      twin.set(i, p[0] ? net.point([-p[0], p[1], p[2]]) : i);
      return i;
    });
  const halves = (rows: number[][]): void => {
    net.weave(rows, C.hoodie, { flip: true });
    net.weave(rows.map((r) => r.map((i) => twin.get(i)!)), C.hoodie);
  };
  const lower = LOWER.map(put);
  const back = BACK.map(put);
  const front = FRONT.map(put);
  const top = put(TOP);
  const [lapel] = put([LAPEL_TOP]);
  const under = lower[lower.length - 1];
  halves(lower);
  halves([under.slice(0, 5), ...back, top]);
  halves([under.slice(6), ...front, [top[4], top[3], top[2], lapel]]);
  const sleeve = net.f.length;
  // the armhole, from the top over the front
  const hole = [top[4], front[1][0], front[0][0], under[6], under[5], under[4], back[0][4], back[1][4]];
  hole.forEach((i, k) => dist(net.p[i], HOLE[k]) > 1e-6 && console.warn('body-plan.ts has another armhole'));
  const loops = LOOPS.map(([over, below, r0, r1]) =>
    put(hole.map((_, k) => {
      const low = 0.5 - 0.5 * Math.cos((k * Math.PI) / 4);
      return ARM.spot(over + (below - over) * low, k * 45, r0 + (r1 - r0) * low);
    })),
  );
  // the cloth turns in at the cuff and goes dark
  const cuff = put(hole.map((_, k) => ARM.spot(0.556, k * 45, 0.043)));
  const inside = put(hole.map((_, k) => ARM.spot(0.525, k * 45, 0.042)));
  for (const left of [true, false]) {
    const side = (l: readonly number[]): number[] => l.map((i) => (left ? i : twin.get(i)!));
    net.weave([hole, ...loops].map(side), C.hoodie, { loop: true, flip: !left });
    net.weave([loops[loops.length - 1], cuff, inside].map(side), C.hoodieDeep, { loop: true, flip: !left });
    net.close(side(inside), C.brow, !left);
  }
  // the free edges of the two fronts, from the hem up
  const edge = [...lower.map((r) => r[9]), ...front.map((r) => r[3])];
  return { net, sleeve, edges: [edge, edge.map((i) => twin.get(i)!)] };
};

/** A little lump of its own at every point, for things that are never quite straight. */
const lump = (p: Vec3): number => Math.sin(p[1] * 97 + p[0] * 41) * 0.6 + Math.sin(p[1] * 151 - p[2] * 83 + 1.3) * 0.4;

/** Teeth on the tape along one front, with the slider and its pull at the bottom of the left one. */
const zip = (soft: Net, edge: readonly number[], side: number): Mesh => {
  const own = new Set(edge);
  const n = soft.normals();
  const tape = soft.f
    .filter((f, i) => own.has(f[0]) && soft.c[i] === C.hoodieDeep)
    .map((f) => {
      const p = f.map((i) => soft.p[i]);
      const mid = scale(v3(), p.reduce((s, q) => add(s, s, q), v3()), 1 / f.length);
      const out = norm(v3(), f.reduce((s, i) => add(s, s, n[i]), v3()));
      return { p: mad(v3(), mid, out, 0.0016), out };
    })
    .sort((a, b) => a.p[1] - b.p[1]);
  const path = curve3(tape.map((t) => t.p), 3);
  const m = new Mesh();
  const rows = path.map((p, i) => {
    const { out } = tape[Math.min(tape.length - 1, Math.round(i / 3))];
    const d = norm(v3(), sub(v3(), path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
    const across = norm(v3(), cross(v3(), out, d));
    return { p, d, out, across };
  });
  const ids = rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1).map(({ p, across }) => [m.vertex(...mad(v3(), p, across, -0.0021)), m.vertex(...mad(v3(), p, across, 0.0021))]);
  for (let i = 1; i < ids.length; i += 1) m.quad(ids[i - 1][0], ids[i][0], ids[i][1], ids[i - 1][1], C.steel, 40);
  m.outline(0);
  let run = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const [a, b] = [rows[i - 1], rows[i]];
    const l = dist(a.p, b.p);
    for (; run < l; run += 0.0135) {
      const p = mad(v3(), mad(v3(), a.p, sub(v3(), b.p, a.p), run / l), b.out, 0.0005);
      m.line([mad(v3(), p, b.across, -0.0024), mad(v3(), p, b.across, 0.0024)], { w: 0.4, taper: 0 });
    }
    run -= l;
  }
  if (side > 0) {
    const { p, out } = rows[0];
    const [x, y, z] = mad(v3(), p, out, 0.002);
    m.add(box(0.009, 0.013, 0.007, C.steel).move(x, y - 0.003, z), box(0.0055, 0.022, 0.0026, C.steel).move(0, -0.022, 0).turnZ(9).move(x, y, z + 0.003));
  }
  return m;
};

export const jacket = (): Mesh => {
  const { net, sleeve, edges } = shell();
  // the lining is there where somebody can see it: along the hem, down the front and the sides, and round the neck
  const seen = net.f.map((f, i) => {
    const mid = scale(v3(), f.reduce((s, k) => add(s, s, net.p[k]), v3()), 1 / f.length);
    return i < sleeve && (mid[1] < 1.1 || mid[2] > -0.06);
  });
  const full = thick(net, wool, C.wool, { rim: (p) => (p[1] < 1.02 && p[2] < 0.13 ? C.hoodieDeep : C.wool), both: (f) => seen[f] });
  const soft = round(full);
  const wooly = new Set(soft.f.flatMap((f, i) => (soft.c[i] === C.wool ? f : [])));
  soft.push((p, _, i) => (wooly.has(i) && p[2] > 0.1 ? 0.0035 * lump(p) : 0));
  // the left panel swings out toward the hem; the right one is turned out wide on the chest and hangs closed below
  soft.warp((p) => {
    const [x, y, z] = p;
    if (x > 0) {
      const k = smooth(0.09, 0.15, x) * smooth(0.02, 0.11, z) * smooth(1.32, 1.02, y);
      return [x + 0.016 * k, y, z - 0.004 * k];
    }
    const edge = smooth(0.118, 0.142, -x) * smooth(0.128, 0.146, z);
    return [x - edge * (0.014 * hump(y, 1.37, 0.15) - 0.012 * smooth(1.2, 1.05, y)), y, z];
  });
  // the strip of the edge next to the outer cloth is the tape of the zip
  const taped = new Set(edges.flat());
  soft.f.forEach((f, i) => taped.has(f[0]) && soft.c[i] === C.wool && (soft.c[i] = C.hoodieDeep));
  /** which faces belong to the sleeves, and which points */
  const arm = soft.from.map((f) => f >= sleeve && f < net.f.length);
  const sleeved = new Set(soft.f.flatMap((f, i) => (arm[i] ? f : [])));
  const bodied = new Set(soft.f.flatMap((f, i) => (arm[i] ? [] : f)));
  const turn = (): Net => soft.warp((p) => [-p[0], p[1], p[2]]);
  const onArm = (p: Vec3, i: number): boolean => p[0] > 0 && sleeved.has(i) && !bodied.has(i) && ARM.find(p).t < 0.53;
  folded(soft, TRUNK, BODY, { where: (p, i) => !sleeved.has(i) && p[1] < 1.36, snap: 0.008 });
  folded(soft, ARM, SLEEVES.l, { where: onArm });
  turn();
  folded(soft, ARM, SLEEVES.r, { where: onArm });
  turn();
  const m = soft.mesh(88);

  /* ink */
  const [sleeves, trunk] = [soft.mesh(80, (f) => arm[f]), soft.mesh(80, (f) => !arm[f])];
  const extra = new Mesh();
  const cloth = new Skin(trunk, TRUNK, 0.3);
  creased(extra, cloth, BODY.filter((f) => f.ink !== 2));
  for (const f of BODY) if (f.ink === 2) extra.add(cloth.band(f.at.map(([t, deg]): Pair => [t + 0.008, deg]), 0.0036, C.wool, { ends: 0.05, steps: 2, lift: 0.0034 }));
  const [l, r] = sleeves.split((p) => p[0] > 0);
  for (const [piece, folds, mirror] of [[l, SLEEVES.l, false], [r.mirrored('x'), SLEEVES.r, true]] as const) {
    const on = new Skin(piece, ARM, 0.1);
    const ink = creased(new Mesh(), on, folds);
    // the seam round the armhole and the stitching of the cuff
    const hole = (deg: number): Pair => [0.074 - 0.081 * Math.cos(deg * DEG), deg];
    on.line(ink, [-75, -45, -10, 25, 60, 90, 120].map(hole), { w: 0.55, taper: 0.3, steps: 2 });
    on.line(ink, [-100, -50, 0, 50, 100, 150, 200].map((d): Pair => [0.532, d]), { w: 0.4, taper: 0.25, steps: 2 });
    extra.add(mirror ? ink.mirrored('x') : ink);
  }
  // the stitching of the hem, light where it runs behind
  const hem = (from: number, to: number, n: number): Pair[] => Array.from({ length: n }, (_, i): Pair => [0.135, from + ((to - from) * i) / (n - 1)]);
  cloth.line(extra, hem(46, 104, 4), { w: 0.4, taper: 0.12, steps: 2 });
  cloth.line(extra, hem(256, 314, 4), { w: 0.4, taper: 0.12, steps: 2 });
  extra.add(cloth.band(hem(108, 252, 9), 0.0018, C.wool, { ends: 0.4, steps: 1, lift: 0.003 }));

  /* a slanted pocket on each side, its opening edged with wool */
  for (const s of [1, -1]) {
    const line: Pair[] = [[0.285, 49 * s], [0.235, 54 * s], [0.185, 60 * s], [0.15, 65 * s]];
    extra.add(strap(cloth, line, 0.017, 0.0045, C.hoodie));
    const edge = line.map(([t, d]): Pair => [t, d - 4.6 * s]);
    extra.add(cloth.band(edge, 0.0065, C.wool, { lift: 0.0022, ends: 0.3 }));
    cloth.line(extra, edge.map(([t, d]): Pair => [t, d - 1.3 * s]), { w: 0.55, taper: 0.25 });
  }

  curls(extra, m, (p, n, color) => color === C.wool && n[2] > 0.25 && p[2] > 0.1, { gap: 0.052, seed: 5 });
  extra.add(zip(soft, edges[0], 1), zip(soft, edges[1], -1));
  // the lining, and what is sewn on or drawn on, goes with the nearest point of the outer cloth
  const outer = new Set(soft.f.flatMap((f, i) => (soft.from[i] < net.f.length ? f : [])));
  const cloths = [...outer].map((i) => ({ p: soft.p[i], bones: both(sleeved.has(i) ? sleeveSkin : coatSkin)(soft.p[i]) }));
  const like = (p: Vec3): number => {
    let [best, bones] = [Infinity, 0];
    for (const o of cloths) {
      const d = (p[0] - o.p[0]) ** 2 + (p[1] - o.p[1]) ** 2 + (p[2] - o.p[2]) ** 2;
      if (d < best) [best, bones] = [d, o.bones];
    }
    return bones;
  };
  const own = soft.p.map(like);
  m.b = own;
  m.add(extra.bind(like));
  // the armholes are closed off inside, so nobody looks into an empty sleeve; every point goes with the cloth beside it
  for (const s of [1, -1]) {
    const ring = soft.p.flatMap((p, i) => (sleeved.has(i) && bodied.has(i) && p[0] * s > 0 ? [i] : []));
    const mid = scale(v3(), ring.reduce((a, i) => add(a, a, soft.p[i]), v3()), 1 / ring.length);
    const turnOf = (i: number): number => Math.atan2(soft.p[i][2] - mid[2], soft.p[i][1] - mid[1]) * s;
    ring.sort((a, b) => turnOf(a) - turnOf(b));
    const cap = new Mesh();
    const c = cap.vertex(...mid);
    const rim = ring.map((i) => cap.vertex(...mad(v3(), mid, sub(v3(), soft.p[i], mid), 0.86)));
    rim.forEach((r, i) => cap.tri(c, r, rim[(i + 1) % rim.length], C.wool, 180));
    cap.b = [both(() => skin('armL', 0.5))(mid), ...ring.map((i) => own[i])];
    m.add(cap.outline(0));
  }
  return m;
};

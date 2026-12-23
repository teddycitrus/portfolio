// Home: a mud-brick dome with a rank of organ pipes growing out of its roof.
import type { Vec3 } from '../../../../src/math.ts';
import { DEG } from '../../../../src/math.ts';
import { Bvh, contact } from '../../bvh.ts';
import { Mesh } from '../../mesh.ts';
import { noise } from '../../noise.ts';
import { C } from '../../palette.ts';
import { arch, ball, bar, box, circle, curve2, drum, extrude, lathe, offset, rounded, torus, tube } from '../../shapes.ts';
import { carve, melt, sBox, sCylinder, sEllipsoid, sMove, sTurn, sculpt } from '../../sdf.ts';

const DOOR: Vec3 = [0.7, 0, 4.62];
const WINDOWS: { turn: number; y: number; r: number; out: number }[] = [
  { turn: -38, y: 1.9, r: 0.78, out: 4.02 },
  { turn: 62, y: 1.8, r: 0.62, out: 4.05 },
  { turn: 150, y: 1.8, r: 0.62, out: 3.95 },
];

const shell = (): Mesh => {
  const body = melt(
    0.9,
    sMove(sEllipsoid(4.25, 4.35, 4.1), 0, 0.1, 0),
    sMove(sEllipsoid(2.5, 2.75, 2.45), -4.5, 0, 0.7),
    sMove(sBox(2.35, 3.0, 2.6, 1.15), DOOR[0], 1.15, 3.7),
    sMove(sCylinder(4.7, 0.7, 0.3), 0, 0, 0),
  );
  const doorway = (p: Vec3): number => {
    const [x, y] = [Math.abs(p[0] - DOOR[0]), p[1]];
    const d = y < 1.35 ? x - 0.62 : Math.hypot(x, y - 1.35) - 0.62;
    return Math.max(d, 4.45 - p[2]);
  };
  const holes = WINDOWS.map((w) => sTurn(sMove(sTurn(sCylinder(w.r, 1.1), [1, 0, 0], 90), 0, w.y, w.out + 0.35), [0, 1, 0], w.turn));
  const s = carve(body, doorway, ...holes, (p) => p[1] + 0.15);
  // mud laid by hand is never quite even
  const m = sculpt((p) => s(p) - noise(p[0] * 0.7, p[1] * 0.7, p[2] * 0.7, 3) * 0.05, { min: [-7.4, -0.4, -5.2], max: [5.2, 5.2, 6], cell: 0.15, color: C.bone, smooth: 46, error: 0.012 });
  const skirt = (p: Vec3) => p[1] - 0.62 - noise(p[0] * 0.5, 0, p[2] * 0.5, 5) * 0.12;
  m.cut(skirt, { w: 0.55, inside: C.terracotta });
  m.ink({ angle: 50, w: 0.8, min: 0.8, taper: 0.4 });
  // a few cracks where the plaster has settled
  const tree = new Bvh(m);
  const crack = (turn: number, y: number, dir: number, n: number) => {
    const pts: Vec3[] = [];
    let [a, h] = [turn, y];
    for (let i = 0; i < n; i += 1) {
      const o: Vec3 = [Math.sin(a * DEG) * 9, h, Math.cos(a * DEG) * 9];
      const d: Vec3 = [-Math.sin(a * DEG), 0, -Math.cos(a * DEG)];
      const t = tree.ray(o, d, 9);
      if (t > 0) pts.push([o[0] + d[0] * (t - 0.01), h, o[2] + d[2] * (t - 0.01)]);
      a += dir * (1.6 + ((i * 7) % 3));
      h -= 0.1 + ((i * 5) % 4) * 0.05;
    }
    m.line(pts, { w: 0.6, taper: 0.6 });
  };
  crack(26, 3.5, 1, 5);
  crack(-14, 3.0, -1, 4);
  crack(-62, 1.9, 1, 4);
  return m;
};

const doorAndFrame = (): Mesh => {
  const m = new Mesh();
  const leaf = extrude(arch(1.3, 2.0, 0, 9), 0.12, C.teal, { smooth: 40 }).ink({ angle: 40, w: 0.7 });
  for (const x of [-0.32, 0, 0.32]) leaf.line([[x, 0.06, 0.066], [x, 1.86 - Math.abs(x) * 0.35, 0.066]], { w: 0.5, taper: 0 });
  leaf.add(torus(0.13, 0.028, 16, 6, C.brassPale).turnX(90).move(0.4, 0.95, 0.09), extrude(circle(0.24, 18), 0.06, C.lampPale).glow(0.85).move(0, 1.5, 0.05), torus(0.25, 0.04, 20, 6, C.brassPale).turnX(90).move(0, 1.5, 0.08));
  m.add(leaf.move(DOOR[0], 0.02, 4.5));
  // frame proud of the wall
  const inner = arch(1.24, 1.98, 0, 10);
  const outer = offset(inner, 0.2).map(([x, y]) => [x, Math.max(0, y)] as [number, number]);
  m.add(extrude(outer, 0.34, C.terracotta, { holes: [inner.map(([x, y]) => [x, y + 0.001] as [number, number])], smooth: 40, bevel: 0 }).ink({ angle: 40, w: 0.8 }).move(DOOR[0], 0, 5.0));
  // two worn steps
  m.add(extrude(rounded(2.7, 1.5, 0.45, 6), 0.2, C.terracotta, { bevel: 0.05 }).turnX(-90).ink({ angle: 40, w: 0.8 }).move(DOOR[0], 0.1, 5.7));
  m.add(extrude(rounded(2.0, 0.9, 0.35, 6), 0.2, C.terracotta, { bevel: 0.05 }).turnX(-90).ink({ angle: 40, w: 0.8 }).move(DOOR[0], 0.3, 5.42));
  return m;
};

const window = (r: number): Mesh => {
  const m = new Mesh();
  m.add(extrude(circle(r + 0.17, 32), 0.3, C.terracotta, { holes: [circle(r - 0.02, 32)], bevel: 0.05, smooth: 40 }).ink({ angle: 60, w: 0.7, borders: false }));
  m.add(extrude(circle(r, 32), 0.06, C.lampPale, { smooth: 30 }).glow(0.8).move(0, 0, -0.04));
  for (const a of [0, 90]) m.add(box(0.07, r * 2, 0.08, C.wood).move(0, -r, 0).turnZ(a).move(0, 0, 0.03));
  return m;
};

/** One flue pipe standing on y = 0: foot, mouth, body, open top. */
const pipe = (r: number, h: number): Mesh => {
  const foot = 0.95;
  const m = lathe(
    [[r * 0.34, 0], [r, foot], [r, h - 0.36], [r, h - 0.18], [r, h], [r * 0.78, h], [r * 0.78, h - 0.4]],
    14,
    [C.brass, C.brassPale, C.teal, C.brassPale, C.brass, C.hollow],
    { smooth: 40 },
  ).ink({ angle: 40, w: 0.7, borders: false, colors: true });
  // the mouth: a dark slot under a leaf-shaped lip
  m.add(box(r * 1.15, 0.17, 0.1, C.hollow).move(0, foot + 0.06, r * 0.86));
  const lip = extrude([[-r * 0.62, 0], [r * 0.62, 0], [r * 0.5, 0.35], [0, 0.78], [-r * 0.5, 0.35]], 0.05, C.brass, { smooth: 20 }).ink({ angle: 40, w: 0.5 });
  m.add(lip.move(0, foot + 0.24, r * 0.98));
  return m;
};

const organ = (): Mesh => {
  const m = new Mesh();
  // wind chest, bowed like the pipes standing on it
  const bow = (x: number) => 0.55 - x * x * 0.085;
  const front = Array.from({ length: 15 }, (_, i) => -2.75 + (i / 14) * 5.5);
  const plan = [...front.map((x) => [x, bow(x) + 0.5] as [number, number]), ...front.reverse().map((x) => [x, bow(x) - 0.75] as [number, number])];
  const slab = (grow: number, h: number, color: number) => extrude(offset(plan, grow), h, color, { smooth: 25 }).turnX(-90).move(0, h / 2, 0).scale(1, 1, -1).ink({ angle: 40, w: 0.8 });
  m.add(slab(0, 1.0, C.wood), slab(0.12, 0.16, C.terracotta).move(0, 1.0, 0), slab(0.1, 0.14, C.terracotta));
  const heights = [3.1, 3.9, 4.9, 5.9, 6.9, 5.9, 4.9, 3.9, 3.1];
  heights.forEach((h, i) => {
    const x = (i - 4) * 0.585;
    const r = 0.2 + (h - 3.1) * 0.022;
    m.add(pipe(r, h).move(x, 1.16, bow(x)));
  });
  // the rail that keeps them upright
  const rail = Array.from({ length: 13 }, (_, i): Vec3 => {
    const x = -2.6 + (i / 12) * 5.2;
    return [x, 3.62, bow(x) + 0.33];
  });
  m.add(tube(rail, 0.075, 8, C.wood).ink({ angle: 50, w: 0.6 }));
  return m;
};

export const house = (): Mesh => {
  const m = shell();
  const back = contact(organ().move(0, 2.7, -2.15), m, 0.8);
  m.add(back, doorAndFrame());
  for (const w of WINDOWS) m.add(window(w.r).move(0, w.y, w.out + 0.02).turnY(w.turn));
  // chimney pot on the small dome, and an aerial
  m.add(lathe(curve2([[0.36, 0], [0.33, 0.5], [0.42, 0.62], [0.42, 0.74]], 4), 18, C.terracotta, { smooth: 40 }).ink({ angle: 40, w: 0.7 }).add(drum(0.3, 0.3, 0.08, 14, C.hollow).move(0, 0.62, 0)).move(-4.6, 2.62, 0.6));
  m.add(bar([-3.1, 3.0, -1.6], [-3.1, 7.2, -1.6], 0.045, 6, C.hollow), bar([-3.75, 6.5, -1.6], [-2.45, 6.5, -1.6], 0.03, 5, C.hollow), bar([-3.55, 6.85, -1.6], [-2.65, 6.85, -1.6], 0.03, 5, C.hollow), ball(0.12, 12, 8, C.red).glow(1).move(-3.1, 7.3, -1.6));
  return m;
};

export const asset = house;

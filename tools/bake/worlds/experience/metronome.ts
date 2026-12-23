// The landmark: a Maelzel metronome twenty units tall on a round stage, the yard's heartbeat. The stage is y = 0, the
// open front faces +Z. The rod and its weight are a part of their own, so they can swing.
import { type Quat, type Vec3, DEG, qaxis } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Motion } from '../../../../src/gl/world.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, box, circle, drum, extrude, lathe, rect, rounded, shift, torus } from '../../shapes.ts';

/** The case stands on its plinth at BASE and loses TAPER of its half width per unit of height, up to the cap at TOP. */
const BASE = 2.7;
const TOP = 18.4;
const WIDE = 5.2;
const TAPER = 0.227;
const LEAN = Math.atan(TAPER) / DEG;
const SLOPE = Math.hypot(1, TAPER);
const half = (y: number): number => WIDE - (y - BASE) * TAPER;
/** The same for a height measured up the sloping side. */
const across = (v: number): number => WIDE - (v / SLOPE) * TAPER;
/** Height of the closed lower part of the front. Above it the frame lies back by the thickness of the missing cover. */
const APRON = 8.3;
const BACK = 1.0;
const up = (y: number): number => (y - BASE) * SLOPE;
/** Where the rod turns: up the slope, and out from the front so it clears the frame when it swings wide. */
const PIVOT = { v: 2.0, out: -0.5 };

/** From the plane of a sloping side (x across, y up the slope, z out of it) to the case. `turn` picks the side. */
const lay = (m: Mesh, turn = 0): Mesh => m.turnX(-LEAN).move(0, BASE, WIDE).turnY(turn);
const spot = (x: number, v: number, out: number): Vec3 => [x, BASE + (v + out * TAPER) / SLOPE, WIDE + (out - v * TAPER) / SLOPE];

/** Square turning: `profile` lists half widths and heights. */
const four = (profile: readonly Vec2[], color: Color | readonly Color[]): Mesh => lathe(profile.map(([w, y]): Vec2 => [w * Math.SQRT2, y]), 4, color, { from: 45, smooth: 0 });
/** Ink on the front rim of a plate only, so a thin plate gets one line and not two. */
const rim = (m: Mesh, z: number, w = 0.6): Mesh => m.ink({ angle: 40, w, where: (p) => p[2] > z });

const NICHE = { low: up(APRON) + 0.05, high: 14.9, x0: 3.1, x1: 0.96, deep: 1.5 };

const body = (): Mesh => {
  const m = new Mesh();
  const add = (p: Vec3): number => m.vertex(...p);
  const face = (color: Color, ...q: number[]) => m.quad(q[0], q[1], q[2], q[3], color, 0);
  const set = BACK * SLOPE;
  /** the four corners at a height, the front ones set back by `s` */
  const level = (y: number, s: number): number[] => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, z]) => add([x * half(y), y, z * half(y) - (z > 0 ? s : 0)]));
  const a = level(BASE, 0);
  const e = level(APRON, 0);
  const f = [...level(APRON, set).slice(0, 2), e[2], e[3]];
  const b = level(TOP, set);
  const hole: Vec2[] = [[-NICHE.x0, NICHE.low], [NICHE.x0, NICHE.low], [NICHE.x1, NICHE.high], [-NICHE.x1, NICHE.high]];
  const o = hole.map(([x, v]) => add(spot(x, v, -BACK)));
  const n = hole.map(([x, v]) => add(spot(x, v, -BACK - NICHE.deep)));
  for (const i of [0, 1, 2, 3]) {
    const j = (i + 1) % 4;
    face(C.bone, a[i], a[j], e[j], e[i]);
    if (i) face(C.bone, f[i], f[j], b[j], b[i]);
    face(C.jade, o[i], o[j], n[j], n[i]);
  }
  face(C.bone, e[0], e[1], f[1], f[0]);
  for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) face(C.bone, [f[0], f[1], b[1], b[0]][i], [f[0], f[1], b[1], b[0]][j], o[j], o[i]);
  face(C.deepTeal, ...n);
  face(C.bone, a[0], a[3], a[2], a[1]);
  face(C.bone, ...b);
  return m.ink({ angle: 20, w: 0.8 });
};

/** Tempo marks as on a real scale, 0 at the top and 1 at the bottom: close together at the slow end, wide at the fast. */
const MARKS = [0, 0.03, 0.062, 0.096, 0.132, 0.17, 0.21, 0.254, 0.302, 0.354, 0.41, 0.47, 0.534, 0.602, 0.674, 0.75, 0.83, 0.914, 1];

/** Pale strip with the marks ruled in from its two edges by turns. */
const scale = (): Mesh => {
  const [lo, hi] = [NICHE.low + 0.1, 14.1];
  const width = (y: number): number => 0.7 + ((hi - y) / (hi - lo)) * 0.26;
  const m = rim(extrude([[-width(lo), lo], [width(lo), lo], [width(hi), hi], [-width(hi), hi]], 0.12, C.bone, { smooth: 0 }), 0);
  const z = 0.07;
  MARKS.forEach((k, i) => {
    const y = hi - 0.4 - (hi - lo - 0.95) * k;
    const s = i % 2 ? 1 : -1;
    m.line([[s * (width(y) - 0.03), y, z], [s * (i % 6 < 2 ? -0.12 : 0.16), y, z]], { w: i % 6 < 2 ? 0.7 : 0.5, taper: 0 });
  });
  return m.move(0, 0, -BACK - NICHE.deep + 0.06);
};

const front = (): Mesh => {
  const m = scale();
  // the clip that holds the rod when it rests
  const clip = rim(extrude([[-0.9, 0], [-0.3, 0], [-0.3, 0.34], [0.3, 0.34], [0.3, 0], [0.9, 0], [0.76, 0.8], [-0.76, 0.8]], 0.2, C.steel, { smooth: 0 }), 0);
  m.add(clip.move(0, 14.25, -BACK - 0.1));
  // raised field on the closed part, with the maker's plate
  const [low, high, side] = [0.75, up(APRON) - 0.7, 0.85];
  m.add(rim(extrude([[-across(low) + side, low], [across(low) - side, low], [across(high) - side, high], [-across(high) + side, high]], 0.24, C.mint, { smooth: 0 }), 0));
  const plate: Vec2[] = [[0, -1.2], [0.86, 0], [0, 1.2], [-0.86, 0]];
  m.add(rim(extrude(plate, 0.2, C.bone, { smooth: 0 }), 0, 0.7).move(0, 3.6, 0.2));
  m.add(rim(extrude(plate.map(([x, y]): Vec2 => [x * 0.52, y * 0.52]), 0.12, C.orange, { smooth: 0 }), 0).move(0, 3.6, 0.32));
  return m;
};

/** Raised fields on a plain side, divided like the front. `near` and `far` are the margins at the edges -X and +X. */
const fields = (near = 0.85, far = 0.85): Mesh => {
  const m = new Mesh();
  for (const [low, high, a, b] of [[0.75, up(APRON) - 0.4, 0.85, 0.85], [up(APRON) + 0.4, 15.0, near, far]])
    m.add(rim(extrude([[-across(low) + a, low], [across(low) - b, low], [across(high) - b, high], [-across(high) + a, high]], 0.24, C.mintPale, { smooth: 0 }), 0));
  return m;
};

/** Winding key: a stem and a flat bow with two finger holes. Stands along +Z. */
const key = (): Mesh => {
  const m = lathe([[0, 0], [0.75, 0], [0.75, 0.12], [0.5, 0.26], [0.19, 0.3], [0.19, 1.9], [0, 1.9]], 16, C.steel, { smooth: 30 }).ink({ angle: 40, w: 0.6 });
  const eye = circle(0.32, 12);
  const bow = extrude(rounded(2.7, 1.32, 0.66, 6), 0.28, C.burnt, { smooth: 40, holes: [shift(eye, -0.66, 0), shift(eye, 0.66, 0)] }).ink({ angle: 60, w: 0.7 });
  return m.add(bow.move(0, 2.3, 0)).turnY(90).turnX(90);
};

const plinth = (): Mesh => {
  const m = four(
    [[0, 0.8], [5.98, 0.8], [6.12, 0.94], [6.12, 1.62], [5.96, 1.78], [5.74, 1.84], [5.56, 2.04], [5.48, 2.32], [5.48, 2.52], [5.32, 2.7], [0, 2.7]],
    [C.jade, C.mint, C.mint, C.mint, C.mint, C.jade, C.jade, C.orange, C.bone, C.bone],
  ).ink({ angle: 50, w: 0.8, colors: true });
  const foot = lathe([[0, 0], [0.8, 0], [1.05, 0.25], [1.05, 0.52], [0.8, 0.82], [0, 0.82]], 14, C.burnt, { smooth: 50 }).ink({ angle: 50, w: 0.6 });
  m.add(foot.each([[4.7, 0, 4.7], [-4.7, 0, 4.7], [4.7, 0, -4.7], [-4.7, 0, -4.7]]));
  // the windows of whoever lives in it, which tell its true size
  const pane = new Mesh();
  const q = [[-0.17, 1.08], [0.17, 1.08], [0.17, 1.48], [-0.17, 1.48]].map(([x, y]): Vec3 => [x, y, 6.135]);
  pane.quad(pane.vertex(...q[0]), pane.vertex(...q[1]), pane.vertex(...q[2]), pane.vertex(...q[3]), C.lampPale, 0).glow(1).outline(0).ink({ w: 0.6 });
  const row = pane.each([-3.6, -2.4, -1.2, 1.2, 2.4, 3.6].map((x): Vec3 => [x, 0, 0]));
  for (const turn of [0, 90, 180, 270]) m.add(row.clone().turnY(turn));
  return m;
};

/** The low hipped cap; its lip hangs over the front, where the cover would be. */
const cap = (): Mesh => four([[0, TOP - 0.15], [1.95, TOP - 0.15], [2.08, TOP], [2.08, TOP + 0.5], [1.92, TOP + 0.66], [0, TOP + 1.85]], C.mint).ink({ angle: 30, w: 0.8 });

export const metronome = (): Mesh => {
  const m = body().add(plinth(), cap(), lay(front()));
  // the slot the rod comes out of
  m.add(box(3.9, 0.04, 0.5, C.hollow).outline(0).move(0, APRON - 0.028, half(APRON) - 0.56));
  // on the sides the upper field keeps clear of the frame, which lies back
  m.add(lay(fields(1.75), 90), lay(fields(), 180), lay(fields(0.85, 1.75), 270));
  return m.add(lay(key().move(0, 3.1, 0.1), 90));
};

/** Rod and sliding weight, turning about the origin, in the plane of the leaning front. */
export const pendulum = (): Mesh => {
  const long = 12.9;
  const m = extrude([[-0.2, 0], [0.2, 0], [0.17, long - 0.14], [0.08, long], [-0.08, long], [-0.17, long - 0.14]], 0.2, C.burnt, { smooth: 0 }).ink({ angle: 40, w: 0.6 });
  for (let i = 0; i < 9; i += 1) m.line([[-0.16, 5.0 + i * 0.36, 0.105], [0.16, 5.0 + i * 0.36, 0.105]], { w: 0.45, taper: 0 });
  for (let i = 0; i < 4; i += 1) m.line([[-0.16, 11 + i * 0.36, 0.105], [0.16, 11 + i * 0.36, 0.105]], { w: 0.45, taper: 0 });
  const weight = extrude([[-0.85, -0.95], [0.85, -0.95], [1.36, 0.95], [-1.36, 0.95]], 0.8, C.orange, { bevel: 0.1, smooth: 0 }).ink({ angle: 60, w: 0.8 });
  weight.add(rim(extrude(rect(0.66, 2.1), 0.94, C.steel, { smooth: 0 }), 0));
  for (const x of [-0.8, 0.8]) weight.add(drum(0.2, 0.17, 0.1, 12, C.bone).turnX(90).ink({ angle: 40, w: 0.5 }).move(x, 0.35, 0.39));
  return m.add(weight.move(0, 9.2, 0));
};

/** In time with the music: far left, seen from the front, at 0 s and every 4.8 s after. */
export const BEAT: Motion = { kind: 'swing', axis: [0, 0, 1], degrees: 22, period: 4.8, phase: 0.25 };
export const PENDULUM: { pos: Vec3; quat: Quat } = { pos: spot(0, PIVOT.v, PIVOT.out), quat: qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], -LEAN * DEG) };

/** Middle of the ball joint below the stage; the ring turns about it. */
export const JOINT = -6.2;

/** Round stage on a turned bowl, down to the ball that carries the spokes of the ring. */
export const stage = (): Mesh => {
  const m = lathe(
    [[1.2, -4.2], [1.9, -4.1], [2.1, -3.8], [1.9, -3.5], [2.7, -3.2], [4.6, -2.75], [6.7, -2.05], [8.3, -1.2], [9.0, -0.7], [9.7, -0.7], [10.1, -0.5], [10.1, -0.1], [9.9, 0], [9.0, 0], [8.7, 0], [0, 0]],
    44,
    [C.bone, C.bone, C.bone, C.jade, C.jade, C.jade, C.jade, C.deepTeal, C.mint, C.mint, C.mint, C.mint, C.mintPale, C.jade, C.mintPale],
    { smooth: 40 },
  ).ink({ angle: 45, w: 0.75, colors: true, where: (p) => p[1] > -3.4 || p[1] < -4 });
  const bowl: Vec2[] = [[2.7, -3.2], [4.6, -2.75], [6.7, -2.05], [8.3, -1.2]];
  const pane = lathe([[0, 0], [0.24, 0]], 9, C.lampPale).glow(1).outline(0).ink({ w: 0.5 });
  for (let i = 0; i < 10; i += 1) {
    const a = i * 36 * DEG;
    m.line(bowl.map(([r, y]): Vec3 => [Math.sin(a) * r, y - 0.012, Math.cos(a) * r]), { w: 0.5, taper: 0.2 });
    m.add(pane.clone().turnX(-28).move(0, -1.68, 7.48).turnY(i * 36 + 18));
  }
  const joint = lathe([...Array.from({ length: 11 }, (_, i): Vec2 => [i ? Math.cos((-90 + i * 14) * DEG) * 2.3 : 0, JOINT + Math.sin((-90 + i * 14) * DEG) * 2.3]), [1.2, -4.2]], 22, C.steel, { smooth: 60 });
  const finial = lathe([[0, -10.4], [0.3, -10.3], [0.5, -9.8], [0.35, -9.4], [0.85, -9.1], [1.0, -8.75], [0.8, -8.3]], 14, [C.orange, C.orange, C.orange, C.bone, C.bone, C.bone], { smooth: 50 }).ink({ angle: 50, w: 0.6, colors: true });
  return m.add(joint, torus(2.3, 0.15, 26, 5, C.burnt).move(0, JOINT, 0), finial);
};

export const parts = (): Part[] => [
  { name: 'dock-metronome', mesh: metronome().add(stage()) },
  { name: 'dock-pendulum', mesh: pendulum(), ...PENDULUM, motion: BEAT },
];
export const space = true;
export const stop: StopView = { pos: [9.5, 10, 31], look: [0, 9.4, 0], up: [0, 1, 0] };

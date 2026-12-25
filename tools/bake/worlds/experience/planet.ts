// The landmark: a smooth round planet with cloud bands, and the T of Tempo standing out of the broad belt round its
// middle, once on the front (+Z) and once on the far side.
import { type Vec3, DEG, TAU, lerp } from '../../../../src/math.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import { C } from '../../palette.ts';
import { type Vec2, extrude } from '../../shapes.ts';

export const RADIUS = 27;

/** A spot `r` from the middle; longitude 0 is the front, and grows to the right as seen from there. */
const at = (lon: number, lat: number, r = RADIUS): Vec3 => [Math.sin(lon * DEG) * Math.cos(lat * DEG) * r, Math.sin(lat * DEG) * r, Math.cos(lon * DEG) * Math.cos(lat * DEG) * r];

/* ---------- the bands ---------- */

/** A border between two bands: its latitude, and the waves in it: how many go round, how high in degrees, where they begin. */
interface Border {
  lat: number;
  waves: readonly [number, number, number][];
}
/** From the north pole down: a colour, then the border under it. */
const BANDS: readonly [Color, Border?][] = [
  [C.jade, { lat: 72, waves: [[3, 1.6, 0], [5, 0.8, 70]] }],
  [C.mintPale, { lat: 61, waves: [[4, 1.5, 40], [7, 0.6, 0]] }],
  [C.mint, { lat: 46, waves: [[3, 1.4, 150], [8, 0.8, 30]] }],
  [C.mintPale, { lat: 41, waves: [[2, 1.0, 100], [7, 0.7, 60]] }],
  [C.orange, { lat: 39, waves: [[2, 1.0, 100], [7, 0.7, 60]] }],
  [C.jade, { lat: -37, waves: [[3, 1.1, 20], [6, 0.8, 90]] }],
  [C.mintPale, { lat: -42, waves: [[3, 1.4, 60], [7, 0.6, 10]] }],
  [C.mint, { lat: -56, waves: [[4, 1.6, 0], [6, 0.7, 45]] }],
  [C.jade, { lat: -65, waves: [[3, 1.4, 80], [8, 0.5, 0]] }],
  [C.mintPale, { lat: -75, waves: [[2, 1.5, 30], [5, 0.7, 0]] }],
  [C.jade],
];
const height = (b: Border | undefined, lon: number, pole: number): number => (b ? b.lat + b.waves.reduce((s, [n, h, from]) => s + h * Math.sin((n * lon + from) * DEG), 0) : pole);

const ball = (): Mesh => {
  const m = new Mesh();
  const [around, tall] = [84, 5];
  /** one row of points all the way round, or the pole */
  let last: number[] = [m.vertex(...at(0, 90))];
  BANDS.forEach(([color, low], i) => {
    const high = BANDS[i - 1]?.[1];
    const rows = Math.ceil(((high?.lat ?? 90) - (low?.lat ?? -90)) / tall);
    for (let row = 1; row <= rows; row += 1) {
      const end = !low && row === rows;
      const next = end ? [m.vertex(...at(0, -90))] : Array.from({ length: around }, (_, k) => ((lon) => m.vertex(...at(lon, lerp(height(high, lon, 90), height(low, lon, -90), row / rows))))((k * 360) / around));
      for (let k = 0; k < around; k += 1) {
        const l = (k + 1) % around;
        if (last.length === 1) m.tri(last[0], next[k], next[l], color, 180);
        else if (end) m.tri(last[k], next[0], last[l], color, 180);
        else m.quad(last[k], next[k], next[l], last[l], color, 180);
      }
      last = next;
    }
    if (low) m.line(Array.from({ length: around }, (_, k) => at((k * 360) / around, height(low, (k * 360) / around, 0), RADIUS + 0.02)), { w: 0.55, closed: true, taper: 0 });
  });
  return m;
};

/** Where the wind goes: strokes along the bands, in groups. Degrees: middle, latitude, half the length. */
const WIND: readonly [number, number, number][] = [
  [-52, 27, 13], [-60, 22, 9], [-49, 18, 5],
  [55, -20, 14], [62, -25, 9], [50, -15.5, 5],
  [-62, -24, 8], [-55, -28.5, 12],
  [60, 24, 9], [52, 29, 12],
  [-20, 53, 12], [-6, 50, 7], [40, 54, 9],
  [18, -50, 13], [30, -47, 6], [-38, -48, 9],
];
const wind = (m: Mesh): Mesh => {
  for (const half of [0, 180]) for (const [lon, lat, far] of WIND) m.line(Array.from({ length: 13 }, (_, i) => at(half + lon + lerp(-far, far, i / 12), lat + 0.7 * Math.sin((i / 12) * TAU), RADIUS + 0.02)), { w: 0.6, taper: 0.5 });
  return m;
};

/* ---------- the logo ---------- */

/** The three pieces of the mark, measured on the icon of the Tempo app; the whole is 2 wide and 2 high. */
const STEM: readonly Vec2[] = [[-1, 1], [-0.842, 0.787], [-0.11, 0.787], [-0.11, -0.877], [0, -1.004], [0.11, -0.877], [0.11, 0.787], [0.842, 0.787], [1, 1]];
const HOOK: readonly Vec2[] = [[0.181, 0.718], [0.181, -0.793], [0.365, -0.589], [0.365, 0.535], [0.661, 0.535], [0.792, 0.718]];
/** Half its width along the ground, and how far it stands out. */
const HALF = 13;
export const HIGH = 0.9;

/** The bands lean, the logo stands upright. */
const LEAN = -13;

/** Lays what is flat round the front on the ball: straight lines from the middle keep their direction and length. */
const laid = ([x, y, z]: Vec3): Vec3 => {
  const l = Math.hypot(x, y);
  const k = l ? Math.sin(l / RADIUS) / l : 0;
  const r = RADIUS + z;
  return [x * k * r, y * k * r, Math.cos(l / RADIUS) * r];
};
const logo = (): Mesh => {
  const m = new Mesh();
  for (const o of [STEM, HOOK, HOOK.map(([x, y]): Vec2 => [-x, y])]) {
    const p = extrude(o.map(([x, y]): Vec2 => [x * HALF, y * HALF]), 2, C.bone, { smooth: 0 });
    for (let f = 0; f < p.triangles; f += 1) if (Math.abs(p.faceNormal(f)[2]) < 0.5) p.c[f * 3] = p.c[f * 3 + 1] = p.c[f * 3 + 2] = C.deepTeal;
    p.refine((a, b) => Math.abs(a[2] - b[2]) < 0.5 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 3);
    m.add(p.warp(([x, y, z]) => laid([x, y, z > 0 ? HIGH : -0.4])).ink({ angle: 50, w: 0.8, where: (q) => Math.hypot(...q) > RADIUS + HIGH / 2 }));
  }
  return m;
};

export const planet = (): Mesh => {
  const t = logo();
  return wind(ball()).turnZ(LEAN).add(t, t.clone().turnY(180));
};

export const asset = planet;
export const space = true;
export const stop: StopView = { pos: [11, 7, 74], look: [0, 0, 0], up: [0, 1, 0] };

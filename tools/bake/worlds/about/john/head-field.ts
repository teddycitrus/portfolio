// The form of the head as distances: skull, jaw and features. Millimetres, counted from the middle between the eyes,
// x to the left, y up, z forward. Rows give the outline from the front and from the side, so both can be drawn by hand.
import type { Vec3 } from '../../../../../src/math.ts';

type Row = readonly [at: number, value: number];
/** Smooth curve through rows in rising order that never swings past them. */
export const curve = (rows: readonly Row[]): ((x: number) => number) => {
  const n = rows.length;
  const step = rows.slice(1).map((r, i) => (r[1] - rows[i][1]) / (r[0] - rows[i][0]));
  const slope = rows.map((_, i) => {
    if (i === 0) return step[0];
    if (i === n - 1) return step[n - 2];
    const [a, b] = [step[i - 1], step[i]];
    if (a * b <= 0) return 0;
    const [ha, hb] = [rows[i][0] - rows[i - 1][0], rows[i + 1][0] - rows[i][0]];
    const [wa, wb] = [2 * hb + ha, hb + 2 * ha];
    return (wa + wb) / (wa / a + wb / b);
  });
  return (x) => {
    if (x <= rows[0][0]) return rows[0][1];
    if (x >= rows[n - 1][0]) return rows[n - 1][1];
    let i = 0;
    while (x > rows[i + 1][0]) i += 1;
    const h = rows[i + 1][0] - rows[i][0];
    const t = (x - rows[i][0]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * rows[i][1] + (t3 - 2 * t2 + t) * h * slope[i] + (3 * t2 - 2 * t3) * rows[i + 1][1] + (t3 - t2) * h * slope[i + 1];
  };
};
/** The same, looked up from a table, as it is asked for very often. */
const quick = (rows: readonly Row[]): ((x: number) => number) => {
  const f = curve(rows);
  const [lo, hi] = [rows[0][0], rows[rows.length - 1][0]];
  const n = Math.ceil((hi - lo) / 0.25);
  const t = Float64Array.from({ length: n + 2 }, (_, i) => f(lo + ((hi - lo) * i) / n));
  return (x) => {
    const u = Math.max(0, Math.min(n, ((x - lo) / (hi - lo)) * n));
    const i = Math.floor(u);
    return t[i] + (t[i + 1] - t[i]) * (u - i);
  };
};

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
/** Ellipsoid round a middle, by its three half sizes. */
const egg = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number => {
  const [px, py, pz] = [x - cx, y - cy, z - cz];
  const k0 = Math.hypot(px / rx, py / ry, pz / rz);
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
/** Round bar whose thickness changes from end to end. */
const bone = (p: Vec3, a: Vec3, b: Vec3, ra: number, rb: number): number => {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [x, y, z] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const h = Math.max(0, Math.min(1, (x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(x - bx * h, y - by * h, z - bz * h) - (ra + (rb - ra) * h);
};
const bell = (x: number): number => Math.exp(-x * x);
export const step = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------- rows of the face, from the chin up ---------- */

const LOW = -112;
/** How far the face comes forward in the middle, without nose and lips. */
const FRONT = quick([[LOW, 80], [-110.5, 88.5], [-107.5, 95], [-102.5, 99.5], [-96, 101.5], [-89, 100.5], [-81, 100], [-71, 103.5], [-61, 105.5], [-50, 105], [-40, 102], [-28, 99], [-16, 97], [0, 97], [8, 99.5], [20, 102.5], [40, 101.5], [60, 96.5], [76, 87], [92, 66]]);
/** Where its slices end at the back: under the jaw this is the way from the chin to its corner. */
const BACK = quick([[LOW, 70], [-110.5, 64], [-107.5, 55], [-102.5, 41], [-96.5, 27], [-90.5, 15], [-84.5, 6], [-76, -2], [-66, -7], [-43, -14], [-18, -40], [0, -60], [92, -50]]);
/** Half its width, and how far forward it is widest. */
const WIDE = quick([[LOW, 11], [-110.5, 19], [-107.5, 26], [-102.5, 34], [-96, 40.8], [-90, 45], [-84, 48], [-76, 50.6], [-66, 52.8], [-55, 55], [-42, 57.6], [-30, 60.2], [-16, 62.2], [0, 63], [20, 64], [40, 64.5], [60, 62], [76, 53], [92, 37]]);
const AT = quick([[LOW, 75], [-110.5, 73], [-107.5, 67], [-102.5, 56], [-96.5, 44], [-90.5, 33], [-84.5, 25], [-76, 18], [-66, 15], [-55, 16], [-42, 20], [-16, 23], [0, 10], [20, 4], [92, 0]]);
/** How square its front is: 2 is an ellipse. */
const SQUARE = quick([[LOW, 2.1], [-102.5, 2.45], [-94, 2.3], [-82, 2.05], [-63, 1.95], [-43, 2.15], [-18, 2.55], [0, 2.6], [20, 2.7], [40, 2.5], [92, 2.1]]);

const slice = (x: number, y: number, z: number): number => {
  const at = Math.max(LOW, Math.min(92, y));
  const [w, m] = [WIDE(at), AT(at)];
  const ahead = z > m;
  const d = ahead ? FRONT(at) - m : m - BACK(at);
  const n = ahead ? SQUARE(at) : 2;
  const rho = (Math.abs(x / w) ** n + Math.abs((z - m) / d) ** n) ** (1 / n);
  const far = rho < 1e-6 ? -Math.min(w, d) : Math.hypot(x, z - m) * (1 - 1 / rho);
  return y < LOW ? Math.hypot(Math.max(far, 0), LOW - y) : y > 92 ? Math.max(far, y - 92) : far;
};

/* ---------- the nose ---------- */

/** The line of its ridge, a little hollow at the root and full above the tip, the lean of its sides and how round the ridge is. */
const RIDGE = quick([[-47.8, 92], [-45.9, 99], [-44.1, 106.5], [-42.4, 113.5], [-40.3, 119.2], [-37.5, 122.6], [-34.2, 123.6], [-30.4, 122.6], [-25.8, 120], [-20.4, 116.3], [-15, 112.3], [-9.6, 107.8], [-4, 103.3], [1, 100.6], [7, 98.8], [15, 95.5]]);
const LEAN = quick([[-47, 1.9], [-40, 2.2], [-31, 2.15], [-25, 1.9], [-13, 1.6], [4, 1.5]]);
const BLUNT = quick([[-43, 7], [-34, 8], [-26, 5.8], [-16, 5], [4, 4.6]]);
const nose = (ax: number, y: number, z: number): number => {
  const s = LEAN(y);
  const a = BLUNT(y);
  const ridge = RIDGE(y) - s * (Math.sqrt(ax * ax + a * a) - a);
  const body = (z - ridge) / Math.sqrt(1 + s * s);
  // the wings lean in toward the tip
  const wing = egg(ax + (z - 106) * 0.2, y + (z - 106) * 0.08, z, 10.9, -35.8, 101.5, 5, 6, 9);
  // the round of the tip, which hangs a little lower than they do
  const tip = egg(ax, y, z, 0, -34, 112.4, 9, 7.7, 11.6);
  return smin(smin(Math.max(body, ax - 26, y - 22, -50.5 - y), wing, 5.5), tip, 5);
};

/* ---------- the mouth ---------- */

/** By the distance from the middle: where the lips meet, and their upper and lower edges. */
export const CORNER = 25;
export const meet = curve([[0, -62.2], [3, -61.9], [8, -60.9], [14, -61], [20, -60.9], [CORNER, -60.2]]);
export const upper = curve([[0, -55.4], [2.8, -54.8], [6, -54], [10.5, -54.9], [17.5, -57.6], [CORNER, -60.2]]);
export const lower = curve([[0, -72.2], [7, -71.9], [12.5, -70.2], [18.5, -66.4], [CORNER, -60.2]]);
const lips = (ax: number, y: number): number => {
  if (ax > CORNER || y > -49 || y < -78) return 0;
  const [m, u, l] = [meet(ax), upper(ax), lower(ax)];
  const side = step(22, 10, ax);
  if (y > m) {
    const t = (y - m) / (u - m + 1e-6);
    return t > 1 ? 0 : 2.2 * side * Math.sin(Math.PI * (0.35 + 0.65 * t));
  }
  const t = (m - y) / (m - l + 1e-6);
  return t > 1 ? 0 : 3.5 * side * Math.sin(Math.PI * (0.2266 + 0.7734 * t));
};

/* ---------- the eyes ---------- */

/** Middle of the ball. */
export const EYE: Vec3 = [32, 0, 83];
export const BALL = 11.9;
/** Its opening from the inner corner to the outer one. */
export const [INNER, OUTER] = [18, 46.4];
export const lidTop = curve([[INNER, -2.6], [19.8, -0.2], [23, 2.5], [28, 4.6], [33, 4.9], [38.5, 4.1], [43, 2.2], [OUTER, 0]]);
export const lidLow = curve([[INNER, -2.6], [20.6, -3.6], [26, -4.5], [32, -4.7], [38.5, -3.9], [43, -2.1], [OUTER, 0]]);
/** Below zero inside the opening. */
export const opening = (ax: number, y: number): number => Math.max(y - lidTop(ax), lidLow(ax) - y, INNER - ax, ax - OUTER);

/* ---------- the brows ---------- */

export const [BROW_IN, BROW_OUT] = [12.5, 58.5];
export const browTop = curve([[BROW_IN, 18.4], [14.5, 21.2], [21, 23.6], [30, 25.4], [39.5, 25.6], [47, 23.8], [53.5, 20], [BROW_OUT, 15.4]]);
const browLow = curve([[BROW_IN, 16], [14.5, 14.4], [21, 14.4], [31, 16.2], [41, 17.4], [49, 16.9], [54.5, 15.6], [BROW_OUT, 14]]);
export const brow = (ax: number, y: number): number => Math.max(y - browTop(ax), browLow(ax) - y, BROW_IN - ax, ax - BROW_OUT);

/* ---------- shadow of a beard ---------- */

const over = curve([[2.6, -50.6], [5, -47], [9, -45.6], [15, -48], [21, -54.4], [25, -60.6]]);
const beside = curve([[2.6, -52], [6, -52.4], [10.5, -53.6], [17.5, -57.4], [22, -60.4], [26, -61.8]]);
/** Below zero over the lip. */
export const beard = (ax: number, y: number): number => Math.max(y - over(ax), beside(ax) - y, 2.6 - ax, ax - 25) * 0.8;

/* ---------- the neck ---------- */

const throat = curve([[-240, 36], [-210, 37], [-180, 38.5], [-150, 41], [-118, 43.5], [-90, 39], [-28, 6]]);
const nape = curve([[-240, -100], [-215, -88], [-180, -76], [-140, -69.5], [-100, -68], [-60, -71], [-28, -72]]);
const half = curve([[-240, 79], [-215, 66], [-190, 57], [-150, 51.5], [-110, 50], [-60, 46], [-28, 35]]);
/** Middle and half sizes of the neck at a height. */
export const NECK = (y: number): { mid: number; deep: number; wide: number } => ({ mid: (throat(y) + nape(y)) / 2, deep: (throat(y) - nape(y)) / 2, wide: half(y) });
/** Distance to head or neck, whichever is nearer: hair lies on both. */
export const bare = (x: number, y: number, z: number): number => {
  const d = face(x, y, z);
  if (y > -28) return d;
  const { mid, deep, wide } = NECK(y);
  const k = Math.hypot(x / wide, (z - mid) / deep);
  return Math.min(d, (k - 1) * Math.min(wide, deep));
};

/* ---------- all of it ---------- */

export const face = (x: number, y: number, z: number): number => {
  const ax = Math.abs(x);
  let d = slice(x, y, z);
  // the skull behind and above the face: long rather than wide
  d = smin(d, egg(x, y, z, 0, 36, -3, 68, 81, 95), 14);
  if (z < 20) return d;
  // ridge over the eyes, cheekbones, the round of the teeth, chin
  d = smin(d, bone([ax, y, z], [3, 14, 94], [47, 18, 82], 7, 5), 16);
  d = smin(d, egg(ax, y, z, 42.5, -19, 67, 16.5, 11, 19), 15);
  d = smin(d, egg(x, y, z, 0, -60.5, 72, 34, 22, 33.5), 12);
  d = smin(d, egg(x, y, z, 0, -96.5, 84, 21, 10, 19.5), 11);
  // hollows: beside the nose, under the cheekbones, between lip and chin
  d += 2 * bell((ax - 44) / 13) * bell((y + 48) / 15) * step(40, 62, z);
  d += 0.8 * bell((ax - 23) / 7) * bell((y + 42) / 9) * step(70, 90, z);
  d += 2 * bell(ax / 16) * bell((y + 79.5) / 5) * step(70, 90, z);
  // sockets, the cheek that fills their outer corner so the light runs on there, and the lids over the balls
  d = smax(d, -egg(ax, y, z, 30, 2, 109, 20, 12, 18), 9);
  d = smin(d, egg(ax, y, z, 41.5, -8, 70, 14, 13, 19.5), 8);
  d = smin(d, Math.hypot(ax - EYE[0], y - EYE[1], z - EYE[2]) - (BALL + 1.5), 3);
  // the trough that runs from the inner corner of the eye down over the cheek
  d += 0.9 * bell((y + 11 + 0.16 * (ax - 20)) / 2.6) * step(14, 19, ax) * step(42, 28, ax) * step(70, 84, z);
  d = smin(d, nose(ax, y, z), 2.6 + 6 * step(-31, -17, y));
  if (z > 80) {
    d -= lips(ax, y) + 0.7 * Math.max(0, Math.min(1, -brow(ax, y) / 2));
    // the groove from nose to lip
    d += (1.1 * bell(ax / 2.7) - 0.6 * bell((ax - 5.4) / 2.2)) * step(-55.5, -52, y) * step(-40.5, -44.5, y);
  }
  return d;
};

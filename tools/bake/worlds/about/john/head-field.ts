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

const LOW = -115.5;
/** How far the face comes forward in the middle, without nose and lips. */
const FRONT = quick([[LOW, 82], [-114, 90], [-111, 96], [-106, 100.5], [-100, 102], [-93, 101], [-86, 101.5], [-76, 104], [-66, 105.5], [-56, 104.5], [-45, 102], [-32, 99], [-18, 97.5], [0, 98], [8, 100], [20, 102.5], [40, 101.5], [60, 96.5], [76, 87], [92, 66]]);
/** Where its slices end at the back: under the jaw this is the way from the chin to its corner. */
const BACK = quick([[LOW, 72], [-114, 66], [-111, 57], [-106, 43], [-100, 29], [-94, 17], [-88, 8], [-80, 0], [-70, -5], [-45, -12], [-18, -40], [0, -60], [92, -50]]);
/** Half its width, and how far forward it is widest. */
const WIDE = quick([[LOW, 9], [-114, 16], [-111, 22.5], [-106, 29.8], [-100, 36.4], [-94, 41.6], [-88, 45.8], [-80, 49.8], [-70, 52.8], [-58, 55.4], [-45, 58], [-32, 61.5], [-18, 64], [0, 66.5], [20, 69], [40, 66.5], [60, 61.5], [76, 52], [92, 36]]);
const AT = quick([[LOW, 76], [-114, 74], [-111, 68], [-106, 57], [-100, 45], [-94, 34], [-88, 26], [-80, 19], [-70, 16], [-58, 17], [-45, 20], [-18, 23], [0, 10], [20, 4], [92, 0]]);
/** How square its front is: 2 is an ellipse. */
const SQUARE = quick([[LOW, 2], [-106, 2.3], [-98, 2.2], [-86, 2], [-66, 1.95], [-45, 2.15], [-18, 2.55], [0, 2.6], [20, 2.7], [40, 2.5], [92, 2.1]]);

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

/** The line of its ridge, the lean of its sides and how round the ridge is. */
const RIDGE = quick([[-55.5, 92], [-53.4, 99], [-51.9, 107.5], [-50.2, 116], [-47.6, 123.2], [-44.6, 126.8], [-41.6, 127.8], [-37, 126.2], [-29, 121.6], [-20, 116.2], [-12, 110.9], [-4, 104.9], [2, 101.4], [8, 99], [16, 95]]);
const LEAN = quick([[-54, 1.8], [-46, 2.3], [-36, 2.15], [-28, 1.7], [-14, 1.4], [4, 1.5]]);
const BLUNT = quick([[-50, 6.6], [-41, 7.4], [-31, 5.6], [-18, 4.6], [4, 4.4]]);
const nose = (ax: number, y: number, z: number): number => {
  const s = LEAN(y);
  const a = BLUNT(y);
  const ridge = RIDGE(y) - s * (Math.sqrt(ax * ax + a * a) - a);
  const body = (z - ridge) / Math.sqrt(1 + s * s);
  // the wings lean in toward the tip
  const wing = egg(ax + (z - 106) * 0.2, y + (z - 106) * 0.08, z, 11.6, -44, 102, 5.2, 6.4, 9.2);
  return smin(Math.max(body, ax - 26, y - 22, -58 - y), wing, 6);
};

/* ---------- the mouth ---------- */

/** By the distance from the middle: where the lips meet, and their upper and lower edges. */
export const CORNER = 24.5;
export const meet = curve([[0, -70.6], [4, -70.4], [9, -69.8], [15, -69.3], [20, -68], [CORNER, -65.9]]);
export const upper = curve([[0, -64.4], [3, -63.8], [6, -63.3], [11, -64.1], [17.5, -65.1], [CORNER, -65.9]]);
export const lower = curve([[0, -79], [7, -78.8], [12.5, -77.2], [18, -73.4], [CORNER, -65.9]]);
const lips = (ax: number, y: number): number => {
  if (ax > CORNER || y > -58 || y < -86) return 0;
  const [m, u, l] = [meet(ax), upper(ax), lower(ax)];
  const side = step(22, 10, ax);
  if (y > m) {
    const t = (y - m) / (u - m + 1e-6);
    return t > 1 ? 0 : 2.2 * side * Math.sin(Math.PI * (0.35 + 0.65 * t));
  }
  const t = (m - y) / (m - l + 1e-6);
  return t > 1 ? 0 : 3 * side * Math.sin(Math.PI * (0.2266 + 0.7734 * t));
};

/* ---------- the eyes ---------- */

/** Middle of the ball. */
export const EYE: Vec3 = [32, 0, 83];
export const BALL = 11.9;
/** Its opening from the inner corner to the outer one. */
export const [INNER, OUTER] = [16.4, 46.8];
export const lidTop = curve([[INNER, -2.7], [18.4, -0.2], [22, 2.9], [28, 5.2], [33.5, 5.5], [39, 4.4], [43.5, 2.5], [OUTER, 0.4]]);
export const lidLow = curve([[INNER, -2.7], [19.5, -3.6], [25.5, -4.3], [32, -4.4], [38.5, -3.6], [43.5, -1.7], [OUTER, 0.4]]);
/** Below zero inside the opening. */
export const opening = (ax: number, y: number): number => Math.max(y - lidTop(ax), lidLow(ax) - y, INNER - ax, ax - OUTER);

/* ---------- the brows ---------- */

const [BROW_IN, BROW_OUT] = [11, 57.5];
const browTop = curve([[BROW_IN, 20], [13.5, 21.4], [20, 22.5], [30, 23.3], [39, 23.3], [47, 21.4], [53, 18.4], [BROW_OUT, 14.9]]);
const browLow = curve([[BROW_IN, 16.4], [13, 15.4], [20, 14.9], [30, 15.4], [40, 16.3], [48, 16.1], [53, 15.2], [BROW_OUT, 14.1]]);
export const brow = (ax: number, y: number): number => Math.max(y - browTop(ax), browLow(ax) - y, BROW_IN - ax, ax - BROW_OUT);

/* ---------- shadow of a beard ---------- */

const over = curve([[2.6, -60.4], [5, -56.4], [9, -55.2], [15, -56.6], [21, -60.4], [25.5, -65.8]]);
const beside = curve([[2.6, -61.2], [6, -61.6], [11, -62.6], [17.5, -63.7], [22, -64.8], [25.5, -66.4]]);
/** Below zero over the lip. */
export const beard = (ax: number, y: number): number => Math.max(y - over(ax), beside(ax) - y, 2.6 - ax, ax - 25.5) * 0.8;

/* ---------- the neck ---------- */

const throat = curve([[-240, 36], [-210, 37], [-180, 38.5], [-150, 41], [-118, 43.5], [-90, 39], [-28, 6]]);
const nape = curve([[-240, -100], [-215, -88], [-180, -76], [-140, -69.5], [-100, -68], [-60, -71], [-28, -72]]);
const half = curve([[-240, 79], [-215, 66], [-190, 58], [-150, 54.5], [-110, 54], [-60, 49], [-28, 36]]);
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
  // the skull behind and above the face
  d = smin(d, egg(x, y, z, 0, 36, -3, 67, 84.5, 95), 14);
  if (z < 20) return d;
  // ridge over the eyes, cheekbones, the round of the teeth, chin
  d = smin(d, bone([ax, y, z], [3, 14, 93.5], [49, 18, 83], 7, 5), 16);
  d = smin(d, egg(ax, y, z, 45, -21, 66, 17, 11.5, 19), 15);
  d = smin(d, egg(x, y, z, 0, -68, 71, 34, 24, 34), 12);
  d = smin(d, egg(x, y, z, 0, -99.5, 82, 17, 9.5, 20), 12);
  // hollows: beside the nose, under the cheekbones, between lip and chin
  d += 1.6 * bell((ax - 46) / 13) * bell((y + 52) / 15) * step(40, 62, z);
  d += 1.7 * bell(ax / 15) * bell((y + 88) / 5.5) * step(70, 90, z);
  // sockets, the cheek that fills their outer corner so the light runs on there, and the lids over the balls
  d = smax(d, -egg(ax, y, z, 30, 2, 109, 20, 12, 17.5), 9);
  d = smin(d, egg(ax, y, z, 43, -8, 70, 14, 13, 19.5), 8);
  d = smin(d, Math.hypot(ax - EYE[0], y - EYE[1], z - EYE[2]) - (BALL + 1.5), 3);
  d = smin(d, nose(ax, y, z), 2.6 + 6 * step(-38, -22, y));
  if (z > 80) {
    d -= lips(ax, y) + 0.7 * Math.max(0, Math.min(1, -brow(ax, y) / 2));
    // the groove from nose to lip
    d += (0.9 * bell(ax / 2.6) - 0.5 * bell((ax - 5.4) / 2.2)) * step(-65, -61, y) * step(-49, -53, y);
  }
  return d;
};

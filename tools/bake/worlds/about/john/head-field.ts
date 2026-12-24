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

const LOW = -111;
/** How far the face comes forward in the middle, without nose and lips. */
const FRONT = quick([[LOW, 80], [-110.4, 88], [-108, 93.2], [-105, 96.8], [-101.5, 99.2], [-95, 100.7], [-89, 99.8], [-82, 98.4], [-77, 100.2], [-70, 103.2], [-64, 104.4], [-59, 107], [-52, 108], [-45, 107], [-32, 101], [-18, 98.5], [-4, 100], [6, 104.5], [14, 106.6], [28, 106.2], [36, 104.6], [48, 100.6], [61, 95.4], [70, 90], [76, 85.8], [92, 66]]);
/** Where its slices end at the back: under the jaw this is the way from the chin to its corner. */
const BACK = quick([[LOW, 77], [-110.4, 74], [-108, 67], [-105.5, 60], [-102, 52], [-97, 42], [-91, 32], [-85, 24], [-78, 16], [-68, 7], [-55, -3], [-45, -12], [-18, -40], [0, -60], [92, -50]]);
/** Half its width, and how far forward it is widest. */
const WIDE = quick([[LOW, 8], [-110.2, 14], [-108.2, 20], [-106, 25.4], [-103, 30.2], [-100, 34.2], [-97, 37.8], [-93, 42.2], [-88, 46], [-84.5, 48.2], [-76, 51.8], [-67, 54.6], [-58, 56.8], [-48, 58.6], [-39, 59.8], [-30, 60.4], [-18, 62.2], [0, 66], [20, 69], [40, 66.5], [60, 61.5], [76, 52], [92, 36]]);
const AT = quick([[LOW, 78], [-110.4, 77], [-108, 72], [-103, 61], [-97, 49], [-91, 38], [-85, 29], [-77, 20], [-68, 16], [-56, 17], [-45, 20], [-18, 23], [0, 10], [20, 4], [92, 0]]);
/** How square its front is: 2 is an ellipse. */
const SQUARE = quick([[LOW, 2.1], [-103, 2.3], [-95, 2.2], [-83, 2], [-64, 1.95], [-45, 2.15], [-18, 2.55], [0, 2.6], [20, 2.7], [40, 2.5], [92, 2.1]]);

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
const RIDGE = quick([[-50, 100], [-48.4, 107], [-47.6, 113], [-46.8, 118.4], [-45.4, 122.4], [-43.2, 125.4], [-39.6, 127.2], [-36.4, 127.5], [-32.7, 126.9], [-29, 125.5], [-23.8, 123.3], [-19.2, 121.4], [-13, 118.7], [-7.5, 115.8], [-3.2, 112.8], [0.9, 109.8], [5, 107.6], [10, 105.4], [16, 101]]);
const LEAN = quick([[-49, 1.8], [-41, 2.1], [-31, 1.8], [-24, 1.55], [-12, 1.4], [4, 1.5]]);
const BLUNT = quick([[-46, 7.4], [-37, 7.8], [-27, 6], [-15, 4.8], [4, 4.4]]);
const nose = (ax: number, up: number, z: number): number => {
  // from the front its lower edge climbs from the tip to the wings
  const y = up - 0.028 * Math.min(ax, 17) ** 2 * step(-26, -40, up);
  const s = LEAN(y);
  const a = BLUNT(y);
  const ridge = RIDGE(y) - s * (Math.sqrt(ax * ax + a * a) - a);
  const body = (z - ridge) / Math.sqrt(1 + s * s);
  // the wings lean in toward the tip
  const wing = egg(ax + (z - 106) * 0.2, up + (z - 106) * 0.14, z, 12.8, -36, 99.5, 4.8, 5.8, 8.6);
  return smin(Math.max(body, ax - 26, y - 22, -52 - y), wing, 9);
};

/** Its lower edge from the front, from the tip to the wings. */
export const base = (ax: number): number => -46.7 + 0.028 * ax * ax;

/* ---------- the mouth ---------- */

/** By the distance from the middle: where the lips meet, and their upper and lower edges. */
export const CORNER = 23.6;
export const meet = curve([[0, -64.4], [4, -64.3], [9, -63.8], [14, -63.3], [19, -62.7], [CORNER, -61.2]]);
export const upper = curve([[0, -59.5], [3.4, -58.5], [7.6, -57.8], [13, -58.5], [18.4, -60.4], [CORNER, -61.2]]);
export const lower = curve([[0, -74.5], [5, -74], [9.4, -72.7], [14, -70], [18.4, -66.3], [CORNER, -61.2]]);
const lips = (ax: number, y: number): number => {
  if (ax > CORNER || y > -52 || y < -80) return 0;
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
export const [INNER, OUTER] = [16.4, 46.2];
export const lidTop = curve([[INNER, -1.2], [18.4, 0.6], [21.5, 2.5], [26, 4.3], [31, 5.2], [36, 4.7], [41, 2.9], [44, 1.2], [OUTER, -0.4]]);
export const lidLow = curve([[INNER, -1.2], [20.5, -3], [25.6, -4.7], [31, -5.8], [36, -6], [41, -4.6], [44, -2.7], [OUTER, -0.4]]);
/** Below zero inside the opening. */
export const opening = (ax: number, y: number): number => Math.max(y - lidTop(ax), lidLow(ax) - y, INNER - ax, ax - OUTER);

/* ---------- the brows ---------- */

const [BROW_IN, BROW_OUT] = [11, 58.5];
const browTop = curve([[BROW_IN, 17.6], [12.4, 19.8], [15, 22.8], [19.5, 25.7], [26.5, 27.4], [33, 27], [40, 25.1], [46.5, 22], [52, 18], [56, 14.4], [BROW_OUT, 11.4]]);
const browLow = curve([[BROW_IN, 15.8], [13, 14.8], [20, 14.6], [27, 14.7], [34, 14.6], [41, 14], [48, 12.8], [54, 11.5], [BROW_OUT, 10.8]]);
export const brow = (ax: number, y: number): number => Math.max(y - browTop(ax), browLow(ax) - y, BROW_IN - ax, ax - BROW_OUT);

/* ---------- shadow of a beard ---------- */

const over = curve([[2.6, -54.4], [5, -50.4], [9, -48.8], [15, -49.2], [21, -51.6], [25.5, -57]]);
const beside = curve([[2.6, -56.4], [6, -56.4], [11, -56.8], [17.5, -58.6], [22, -59.9], [25.5, -61]]);
/** Below zero over the lip. */
export const beard = (ax: number, y: number): number => Math.max(y - over(ax), beside(ax) - y, 2.6 - ax, ax - 25.5) * 0.8;
const cheek = curve([[0, -90], [8, -91.4], [16, -89], [24, -82.6], [34, -72.5], [45, -59], [54, -42], [62, -24], [70, -8]]);
/** Below zero on chin and jaw, up to the hair before the ears, and in the patch under the lower lip. */
export const stubble = (ax: number, y: number, z: number): number => {
  const round = Math.atan2(ax, z - 20) * (180 / Math.PI);
  return Math.min(Math.max((y - cheek(round)) * 0.7, 31 - z), (Math.hypot(ax / 8.4, (y + 78.4) / 2.6) - 1) * 2.6);
};

/* ---------- round the eyes ---------- */

/** The fold over the upper lid, and the one under the lower lid. */
export const fold = curve([[INNER, 1.6], [18, 3.6], [21.5, 6.6], [26, 9], [31, 10], [37, 9], [43, 6.4], [47.6, 2.8]]);
export const bag = curve([[INNER + 1.4, -3.4], [21, -6.4], [26, -9], [31.5, -10.9], [37, -11.4], [42, -10.2], [46, -7]]);
/** Below zero on the upper lid. */
export const lidded = (ax: number, y: number): number => Math.max(y - fold(ax), lidTop(ax) - 1 - y, INNER - ax, ax - 47.6);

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
  d = smin(d, egg(ax, y, z, 44, -20, 67, 15.5, 11.5, 19), 15);
  d = smin(d, egg(x, y, z, 0, -62, 71, 34, 23, 33.5), 12);
  d = smin(d, egg(x, y, z, 0, -95.5, 81, 18, 8.6, 18.4), 12);
  // hollows: beside the nose, under the cheekbones, between lip and chin
  d += 1.6 * bell((ax - 46) / 13) * bell((y + 47) / 15) * step(40, 62, z);
  d += 1.7 * bell(ax / 15) * bell((y + 82) / 5.5) * step(70, 90, z);
  // sockets, the cheek that fills their outer corner so the light runs on there, and the lids over the balls
  d = smax(d, -egg(ax, y, z, 30, 2, 109, 20, 12, 17.5), 9);
  d = smin(d, egg(ax, y, z, 43, -8, 70, 14, 13, 19.5), 8);
  d = smin(d, Math.hypot(ax - EYE[0], y - EYE[1], z - EYE[2]) - (BALL + 1.5), 3);
  d = smin(d, nose(ax, y, z), 2.6 + 6 * step(-32, -18, y));
  if (z > 80) {
    d -= lips(ax, y) + 0.7 * Math.max(0, Math.min(1, -brow(ax, y) / 2));
    // the groove from nose to lip
    d += (0.9 * bell(ax / 2.6) - 0.5 * bell((ax - 5.4) / 2.2)) * step(-59.5, -56, y) * step(-46, -49.5, y);
  }
  return d;
};

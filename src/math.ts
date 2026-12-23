// Small vector, quaternion and matrix kit. Everything writes into `out` so frame code never allocates. For the same reason
// the busiest functions read their arguments one by one: taking an array apart makes an iterator each time.
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Anything indexable the functions can read. */
export type V = ArrayLike<number>;
/** Anything they can write. */
export type Out = { [i: number]: number };

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x: number, lo = 0, hi = 1): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach: the share of the gap closed in `dt` with time constant `tau`. */
export const ease = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);

/* ---------- vectors ---------- */

export const v3 = (x = 0, y = 0, z = 0): Vec3 => [x, y, z];
export const AXES: readonly Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const set = <T extends Out>(out: T, x: number, y: number, z: number): T => ((out[0] = x), (out[1] = y), (out[2] = z), out);
export const copy = <T extends Out>(out: T, a: V): T => ((out[0] = a[0]), (out[1] = a[1]), (out[2] = a[2]), out);
export const add = <T extends Out>(out: T, a: V, b: V): T => ((out[0] = a[0] + b[0]), (out[1] = a[1] + b[1]), (out[2] = a[2] + b[2]), out);
export const sub = <T extends Out>(out: T, a: V, b: V): T => ((out[0] = a[0] - b[0]), (out[1] = a[1] - b[1]), (out[2] = a[2] - b[2]), out);
export const scale = <T extends Out>(out: T, a: V, s: number): T => ((out[0] = a[0] * s), (out[1] = a[1] * s), (out[2] = a[2] * s), out);
/** a + b * s */
export const mad = <T extends Out>(out: T, a: V, b: V, s: number): T => ((out[0] = a[0] + b[0] * s), (out[1] = a[1] + b[1] * s), (out[2] = a[2] + b[2] * s), out);
export const mix = <T extends Out>(out: T, a: V, b: V, t: number): T => (
  (out[0] = a[0] + (b[0] - a[0]) * t), (out[1] = a[1] + (b[1] - a[1]) * t), (out[2] = a[2] + (b[2] - a[2]) * t), out
);
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a: V, b: V): number => {
  const x = a[0] - b[0];
  const y = a[1] - b[1];
  const z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};
export const cross = <T extends Out>(out: T, a: V, b: V): T => {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  return set(out, x, y, z);
};
/** Normalises; a zero vector stays zero instead of turning into NaN. */
export const norm = <T extends Out>(out: T, a: V): T => {
  const l = len(a);
  return scale(out, a, l > 1e-9 ? 1 / l : 0);
};

/* ---------- quaternions (x, y, z, w) ---------- */

export const quat = (): Quat => [0, 0, 0, 1];
export const qnorm = <T extends Out>(out: T, a: V): T => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3]);
  if (l < 1e-9) return ((out[0] = 0), (out[1] = 0), (out[2] = 0), (out[3] = 1), out);
  const s = 1 / l;
  return ((out[0] = a[0] * s), (out[1] = a[1] * s), (out[2] = a[2] * s), (out[3] = a[3] * s), out);
};
export const qmul = <T extends Out>(out: T, a: V, b: V): T => {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const aw = a[3];
  const bx = b[0];
  const by = b[1];
  const bz = b[2];
  const bw = b[3];
  out[0] = ax * bw + aw * bx + ay * bz - az * by;
  out[1] = ay * bw + aw * by + az * bx - ax * bz;
  out[2] = az * bw + aw * bz + ax * by - ay * bx;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
};
export const qaxis = <T extends Out>(out: T, axis: V, angle: number): T => {
  const s = Math.sin(angle / 2);
  return ((out[0] = axis[0] * s), (out[1] = axis[1] * s), (out[2] = axis[2] * s), (out[3] = Math.cos(angle / 2)), out);
};
/** Rotates vector `a` by quaternion `q`. */
export const rotate = <T extends Out>(out: T, a: V, q: V): T => {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  const vx = a[0];
  const vy = a[1];
  const vz = a[2];
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return set(out, vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx);
};
/** The other way round. */
export const unrotate = <T extends Out>(out: T, a: V, q: V): T => {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  const vx = a[0];
  const vy = a[1];
  const vz = a[2];
  const tx = 2 * (z * vy - y * vz);
  const ty = 2 * (x * vz - z * vx);
  const tz = 2 * (y * vx - x * vy);
  return set(out, vx + w * tx - y * tz + z * ty, vy + w * ty - z * tx + x * tz, vz + w * tz - x * ty + y * tx);
};
/** Shortest rotation taking unit vector `a` onto unit vector `b`. */
export const qbetween = <T extends Out>(out: T, a: V, b: V): T => {
  const d = dot(a, b);
  if (d < -0.999999) {
    // opposite: any axis square to `a`
    const [x, y, z] = [a[0], a[1], a[2]];
    const ax: Vec3 = Math.abs(x) > 0.6 ? [-y, x, 0] : [0, -z, y];
    return qaxis(out, norm(ax, ax), Math.PI);
  }
  const c: Vec3 = [0, 0, 0];
  cross(c, a, b);
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
  out[3] = 1 + d;
  return qnorm(out, out as unknown as V);
};
/** Orientation of a viewer looking along unit `dir` (its -Z) with `up` as close to +Y as it can be. */
export const qlook = <T extends Out>(out: T, dir: V, up: V): T => {
  const z: Vec3 = [-dir[0], -dir[1], -dir[2]];
  const x: Vec3 = [0, 0, 0];
  cross(x, up, z);
  if (len(x) < 1e-6) cross(x, Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z);
  norm(x, x);
  const y: Vec3 = [0, 0, 0];
  cross(y, z, x);
  return qbasis(out, x, y, z);
};
export const qbasis = <T extends Out>(out: T, x: V, y: V, z: V): T => {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    out[3] = s / 4;
    out[0] = (y[2] - z[1]) / s;
    out[1] = (z[0] - x[2]) / s;
    out[2] = (x[1] - y[0]) / s;
  } else if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    out[3] = (y[2] - z[1]) / s;
    out[0] = s / 4;
    out[1] = (y[0] + x[1]) / s;
    out[2] = (z[0] + x[2]) / s;
  } else if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    out[3] = (z[0] - x[2]) / s;
    out[0] = (y[0] + x[1]) / s;
    out[1] = s / 4;
    out[2] = (z[1] + y[2]) / s;
  } else {
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
    out[3] = (x[1] - y[0]) / s;
    out[0] = (z[0] + x[2]) / s;
    out[1] = (z[1] + y[2]) / s;
    out[2] = s / 4;
  }
  return qnorm(out, out as unknown as V);
};

/* ---------- 4x4 matrices, column major ---------- */

export const mat4 = (): Float32Array => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
};
export const mmul = (out: Float32Array, a: V, b: V): Float32Array => {
  for (let c = 0; c < 16; c += 4) {
    const x = b[c];
    const y = b[c + 1];
    const z = b[c + 2];
    const w = b[c + 3];
    for (let r = 0; r < 4; r += 1) out[c + r] = a[r] * x + a[r + 4] * y + a[r + 8] * z + a[r + 12] * w;
  }
  return out;
};
/** Perspective with a lens shift: `sx`, `sy` move the picture by that share of the half screen. */
export const perspective = (out: Float32Array, fovY: number, aspect: number, near: number, far: number, sx = 0, sy = 0): Float32Array => {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[8] = -sx;
  out[9] = -sy;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
};
/** World to eye matrix for an eye at `p` with orientation `q`. */
export const viewMatrix = (out: Float32Array, p: V, q: V): Float32Array => {
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]];
  // rows of the inverse rotation are the eye's axes
  const xx = 1 - 2 * (y * y + z * z);
  const xy = 2 * (x * y + z * w);
  const xz = 2 * (x * z - y * w);
  const yx = 2 * (x * y - z * w);
  const yy = 1 - 2 * (x * x + z * z);
  const yz = 2 * (y * z + x * w);
  const zx = 2 * (x * z + y * w);
  const zy = 2 * (y * z - x * w);
  const zz = 1 - 2 * (x * x + y * y);
  out[0] = xx;
  out[4] = xy;
  out[8] = xz;
  out[1] = yx;
  out[5] = yy;
  out[9] = yz;
  out[2] = zx;
  out[6] = zy;
  out[10] = zz;
  out[12] = -(xx * p[0] + xy * p[1] + xz * p[2]);
  out[13] = -(yx * p[0] + yy * p[1] + yz * p[2]);
  out[14] = -(zx * p[0] + zy * p[1] + zz * p[2]);
  out[3] = out[7] = out[11] = 0;
  out[15] = 1;
  return out;
};
/** Model matrix from position, orientation and uniform scale. */
export const modelMatrix = (out: Float32Array, p: V, q: V, s = 1): Float32Array => {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  out[0] = (1 - 2 * (y * y + z * z)) * s;
  out[1] = 2 * (x * y + z * w) * s;
  out[2] = 2 * (x * z - y * w) * s;
  out[4] = 2 * (x * y - z * w) * s;
  out[5] = (1 - 2 * (x * x + z * z)) * s;
  out[6] = 2 * (y * z + x * w) * s;
  out[8] = 2 * (x * z + y * w) * s;
  out[9] = 2 * (y * z - x * w) * s;
  out[10] = (1 - 2 * (x * x + y * y)) * s;
  out[12] = p[0];
  out[13] = p[1];
  out[14] = p[2];
  out[3] = out[7] = out[11] = 0;
  out[15] = 1;
  return out;
};

// John's skeleton. The model (tools/bake/worlds/about/john) is built round it, src/john.ts moves it.
//
// The figure stands with its feet on y = 0 and looks along +Z, so its left is +X. Every joint has the axes of the whole
// figure at rest: a turn is given in those, as the bone above it carries them.
import { type Quat, type V, type Vec3, add, cross, dot, len, mad, norm, qbasis, rotate, sub, v3 } from './math.ts';

/**
 * A point of the skin follows one bone, or is shared between that and the one listed before it. That is why the chest,
 * the pelvis and the head are in the list again wherever a limb leaves them.
 */
const LIST = [
  ['pelvis', '', 0, 0.99, 0],
  ['spine', 'pelvis', 0, 1.1, -0.01],
  ['chest', 'spine', 0, 1.27, -0.02],
  ['neck', 'chest', 0, 1.515, -0.025],
  ['head', 'neck', 0, 1.605, 0],
  ['chestL', 'chest', 0, 1.27, -0.02],
  ['collarL', 'chestL', 0.03, 1.49, 0.02],
  ['armL', 'collarL', 0.178, 1.475, -0.015],
  ['foreL', 'armL', 0.35, 1.229, -0.01],
  ['handL', 'foreL', 0.48, 1.006, 0.045],
  ['fingersL', 'handL', 0.526, 0.929, 0.062],
  ['tipsL', 'fingersL', 0.5267, 0.8854, 0.0597],
  ['chestR', 'chest', 0, 1.27, -0.02],
  ['collarR', 'chestR', -0.03, 1.49, 0.02],
  ['armR', 'collarR', -0.178, 1.475, -0.015],
  ['foreR', 'armR', -0.35, 1.229, -0.01],
  ['handR', 'foreR', -0.48, 1.006, 0.045],
  ['fingersR', 'handR', -0.526, 0.929, 0.062],
  ['tipsR', 'fingersR', -0.5267, 0.8854, 0.0597],
  ['pelvisL', 'pelvis', 0, 0.99, 0],
  ['thighL', 'pelvisL', 0.092, 0.965, 0],
  ['shinL', 'thighL', 0.112, 0.53, 0.018],
  ['footL', 'shinL', 0.125, 0.105, -0.015],
  ['pelvisR', 'pelvis', 0, 0.99, 0],
  ['thighR', 'pelvisR', -0.092, 0.965, 0],
  ['shinR', 'thighR', -0.112, 0.53, 0.018],
  ['footR', 'shinR', -0.125, 0.105, -0.015],
  ['headE', 'head', 0, 1.605, 0],
  ['eyeL', 'headE', 0.032, 1.705, 0.083],
  ['eyeR', 'headE', -0.032, 1.705, 0.083],
  ['lids', 'headE', 0, 1.705, 0.083],
  ['hood', 'chest', 0, 1.5, -0.09],
] as const;
export type BoneName = (typeof LIST)[number][0];

export const COUNT = LIST.length;
/** Number of a bone by its name. */
export const BONE = Object.fromEntries(LIST.map((b, i) => [b[0], i])) as Record<BoneName, number>;
/** Where each joint is at rest, and the number of the bone that carries it, -1 for the first. */
export const JOINTS: readonly Vec3[] = LIST.map((b) => [b[2], b[3], b[4]]);
/** The left hand at rest: along its fingers, toward the thumb, out of its back. */
export const HAND: readonly [along: Vec3, thumb: Vec3, back: Vec3] = (() => {
  const along = norm(v3(), sub(v3(), JOINTS[BONE.fingersL], JOINTS[BONE.handL]));
  const back: Vec3 = [0.752, 0.534, 0.386];
  norm(back, mad(back, back, along, -dot(back, along)));
  return [along, cross(v3(), along, back), back];
})();
export const ABOVE: readonly number[] = LIST.map((b) => (b[1] ? LIST.findIndex((o) => o[0] === b[1]) : -1));

/** How finely a point can be shared between two bones. */
const PARTS = 7;
/** What the file keeps for a point: its bone, and how much of it (0 to 1) goes with the one listed before that. */
export const skin = (bone: BoneName, before = 0): number => BONE[bone] | (Math.round(Math.min(1, Math.max(0, before)) * PARTS) << 5);

/** A turn for every bone and where the pelvis is. */
export interface Pose {
  root: Vec3;
  turns: Quat[];
}
export const rest = (): Pose => ({ root: [...JOINTS[0]], turns: LIST.map(() => [0, 0, 0, 1]) });

const by: Vec3 = v3();
const mul = (o: Quat, a: V, b: V): Quat => {
  const [ax, ay, az, aw, bx, by, bz, bw] = [a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
};
/** Where the joints are in a pose and how they are turned, both in the axes of the whole figure. */
export interface Placed {
  at: Vec3[];
  turn: Quat[];
}
export const placed = (): Placed => ({ at: JOINTS.map((p) => [...p]), turn: LIST.map(() => [0, 0, 0, 1]) });
/** Works a pose out from bone `from` on; the ones above it have to be up to date. */
export const place = (out: Placed, pose: Pose, from = 0, to = COUNT - 1): void => {
  for (let i = from; i <= to; i += 1) {
    const up = ABOVE[i];
    if (up < 0) {
      for (let k = 0; k < 3; k += 1) out.at[i][k] = pose.root[k];
      for (let k = 0; k < 4; k += 1) out.turn[i][k] = pose.turns[i][k];
      continue;
    }
    add(out.at[i], out.at[up], rotate(by, sub(by, JOINTS[i], JOINTS[up]), out.turn[up]));
    mul(out.turn[i], out.turn[up], pose.turns[i]);
  }
};
/** Three rows of four numbers per bone: what takes a point of the resting skin to where it is in the pose. */
export const rows = (out: Float32Array, p: Placed): Float32Array => {
  for (let i = 0; i < COUNT; i += 1) {
    const q = p.turn[i];
    const j = JOINTS[i];
    const [x, y, z, w] = [q[0], q[1], q[2], q[3]];
    const o = i * 12;
    out[o] = 1 - 2 * (y * y + z * z);
    out[o + 1] = 2 * (x * y - z * w);
    out[o + 2] = 2 * (x * z + y * w);
    out[o + 4] = 2 * (x * y + z * w);
    out[o + 5] = 1 - 2 * (x * x + z * z);
    out[o + 6] = 2 * (y * z - x * w);
    out[o + 8] = 2 * (x * z - y * w);
    out[o + 9] = 2 * (y * z + x * w);
    out[o + 10] = 1 - 2 * (x * x + y * y);
    for (let r = 0; r < 3; r += 1) out[o + r * 4 + 3] = p.at[i][r] - out[o + r * 4] * j[0] - out[o + r * 4 + 1] * j[1] - out[o + r * 4 + 2] * j[2];
  }
  return out;
};
/** Takes one point along: what the shader does, for tools. */
export const follow = (m: Float32Array, id: number, p: V): Vec3 => {
  const bone = id & 31;
  const share = (id >> 5) / PARTS;
  const out = v3();
  for (const [b, k] of [[bone, 1 - share], [bone - 1, share]]) {
    if (k <= 0) continue;
    const o = b * 12;
    for (let r = 0; r < 3; r += 1) out[r] += k * (m[o + r * 4] * p[0] + m[o + r * 4 + 1] * p[1] + m[o + r * 4 + 2] * p[2] + m[o + r * 4 + 3]);
  }
  return out;
};

/* ---------- reaching ---------- */

const u: Vec3 = v3();
const w: Vec3 = v3();
const h: Vec3 = v3();
const t: Quat = [0, 0, 0, 1];
const s: Quat = [0, 0, 0, 1];
/** The turn that takes one pair of directions at right angles to another. */
const frame = (o: Quat, x: V, y: V): Quat => qbasis(o, x, y, cross(w, x, y));
/** Upper bones of the limbs, with the lengths and axes of their two halves at rest. */
const LIMBS = (['armL', 'armR', 'thighL', 'thighR'] as const).map((name) => {
  const i = BONE[name];
  const one = sub(v3(), JOINTS[i + 1], JOINTS[i]);
  const two = sub(v3(), JOINTS[i + 2], JOINTS[i + 1]);
  const hinge = norm(v3(), cross(v3(), one, two));
  const back = (d: V): Quat => {
    const q = frame([0, 0, 0, 1], norm(v3(), d), hinge);
    return [-q[0], -q[1], -q[2], q[3]];
  };
  return { i, a: len(one), b: len(two), one: back(one), two: back(two) };
});
export type Limb = 0 | 1 | 2 | 3;
export const [ARM_L, ARM_R, LEG_L, LEG_R]: Limb[] = [0, 1, 2, 3];

/** Bends a limb so that its end (wrist or ankle) is at `goal` and the joint half way points toward `hint`. */
export const reach = (out: Placed, pose: Pose, limb: Limb, goal: V, hint: V): void => {
  const { i, a, b, one, two } = LIMBS[limb];
  place(out, pose, i, i);
  const from = out.at[i];
  sub(u, goal, from);
  const d = Math.min((a + b) * 0.9995, Math.max(Math.abs(a - b) * 1.02 + 1e-3, len(u)));
  norm(u, u);
  // the part of the hint at right angles to the line from end to end
  mad(h, hint, u, -dot(hint, u));
  norm(h, h);
  const c = (a * a + d * d - b * b) / (2 * a * d);
  const e = Math.sqrt(Math.max(0, 1 - c * c));
  const hinge = cross(v3(), h, u);
  const upper = v3(u[0] * c + h[0] * e, u[1] * c + h[1] * e, u[2] * c + h[2] * e);
  const lower = norm(v3(), v3(u[0] * d - upper[0] * a, u[1] * d - upper[1] * a, u[2] * d - upper[2] * a));
  for (const [n, dir, back] of [[i, upper, one], [i + 1, lower, two]] as const) {
    mul(t, frame(s, dir, hinge), back);
    turnTo(pose, out, n, t);
    place(out, pose, n, n);
  }
  place(out, pose, i + 2, i + 2);
};
/** Gives a bone a turn in the axes of the whole figure. What carries it has to be up to date. */
export const turnTo = (pose: Pose, out: Placed, bone: number, q: V): void => {
  const p = out.turn[ABOVE[bone]];
  mul(pose.turns[bone], [-p[0], -p[1], -p[2], p[3]], q);
};

// John at the net, passing a volleyball straight up on the beat of the music and stopping to greet whoever comes by.
//
// A few things that move smoothly say all there is to a pose: where the hips are, how far the back leans, where the hands
// go, what the eyes are on. The limbs follow by reaching. There is one set of those for passing, one for standing with the
// ball under an arm and one for having it in both hands, and John is always at one of them or on the way to another.
import { ARM_L, ARM_R, BONE, COUNT, HAND, JOINTS, LEG_L, LEG_R, place, placed, reach, rest, rows, turnTo } from './bones.ts';
import type { Item } from './gl/renderer.ts';
import { AXES, DEG, TAU, type Quat, type V, type Vec3, add, clamp, cross, dist, dot, ease, lerp, mad, mat4, mix, mmul, modelMatrix, norm, qaxis, qbasis, qmul, qnorm, rotate, scale, set, smooth, sub, unrotate, v3 } from './math.ts';

/** Seconds from one touch of the ball to the next: the beat of the music. */
const BEAT = 1.2;
const GRAVITY = 9.81;
export const BALL = 0.108;
/** Degrees the lids turn to close the eyes. */
const SHUT = 50;
/** Middle of the ball when it meets the forearms, and when it is in both hands. */
const TOUCH: Vec3 = [0, 1.17, 0.5];
const HANDS: Vec3 = [0, 1.2, 0.38];
/** Speed of the ball when it leaves the arms, and the share of the beat after which it is back at the hands. */
const UP = (GRAVITY * BEAT) / 2;
const CAUGHT = (UP + Math.sqrt(UP * UP + 2 * GRAVITY * (TOUCH[1] - HANDS[1]))) / GRAVITY / BEAT;
/** To begin again it is thrown up: when in the beat the push starts, when it is let go, and how fast it is then. */
const [PUSH, LOOSE] = [0.32, 0.42];
const AIR = (1 - LOOSE) * BEAT;
const THROWN = (TOUCH[1] - HANDS[1] + (GRAVITY * AIR * AIR) / 2) / AIR;

/** A visitor this near is greeted, once until they have been this far away. After so many passes John stops for them again. */
const [NEAR, GONE, PASSES] = [15, 30, 16];
/** Beats of standing and looking at them. */
const STAND = 7;

/** What a pose is made of, one number or three for each. */
const [ROOT, LEAN, BEND, HIP, WRIST_L, WRIST_R, ELBOW_L, ELBOW_R, FLEX_L, FLEX_R, TWIST_L, TWIST_R, CURL_L, CURL_R, HELD, FOOT_L, FOOT_R, SHRUG, GRIP, ALL] =
  [0, 3, 4, 5, 6, 9, 12, 15, 18, 19, 20, 21, 22, 23, 24, 27, 30, 33, 34, 35];
const put = (s: Float64Array, at: number, x: number, y: number, z: number): void => {
  s[at] = x;
  s[at + 1] = y;
  s[at + 2] = z;
};

/** A smooth line through [when, how much] that comes back to its start after one round. */
type Keys = readonly (readonly [number, number])[];
const along = (keys: Keys, t: number): number => {
  const n = keys.length;
  let i = n - 1;
  while (i > 0 && keys[i][0] > t) i -= 1;
  const when = (j: number): number => keys[(j + n) % n][0] + Math.floor(j / n);
  const much = (j: number): number => keys[(j + n) % n][1];
  const span = when(i + 1) - when(i);
  const u = (t - when(i)) / span;
  const m = ((much(i + 1) - much(i - 1)) / (when(i + 1) - when(i - 1))) * span;
  const k = ((much(i + 2) - much(i)) / (when(i + 2) - when(i))) * span;
  return ((2 * u - 3) * u * u + 1) * much(i) + ((u - 2) * u + 1) * u * m + (3 - 2 * u) * u * u * much(i + 1) + (u - 1) * u * u * k;
};
/* One beat of passing; the ball lands at 0. How low the hips are, how far the bow goes from them and from the back, and
   how far the wrists are above and in front of where they are then. */
const SINK: Keys = [[0, -0.115], [0.16, -0.03], [0.45, -0.035], [0.78, -0.12], [0.92, -0.145]];
const BOW: Keys = [[0, 13], [0.16, 6], [0.45, 7], [0.8, 14], [0.92, 15.5]];
const CURVE: Keys = [[0, 11], [0.16, 4], [0.5, 5], [0.9, 13]];
const RISE: Keys = [[0, 0], [0.14, 0.13], [0.4, -0.05], [0.7, -0.14], [0.9, -0.075]];
const REACH: Keys = [[0, 0], [0.14, -0.02], [0.45, -0.09], [0.8, -0.015]];

/* The grip for passing: the right hand is a fist, the left one lies round it, the thumbs side by side on top. All of it in
   axes of its own: to the left, up, and along the arms. */
/** From the middle between the wrists to the left one. */
const APART: Vec3 = [0.0574, -0.0015, 0.0037];
/** How straight the arms are, 1 is all the way, and from where on they get there ever slower. */
const [STRAIGHT, NEARLY] = [0.997, 0.95];
/** Length of an arm, from the shoulder to the wrist. */
const ARM = dist(JOINTS[BONE.armL], JOINTS[BONE.foreL]) + dist(JOINTS[BONE.foreL], JOINTS[BONE.handL]);
/** How much further than the arms the collarbones turn to take the shoulders along. */
const AIM = 1.1;
/** The turn of a hand, a mirror image for the right one, from degrees round the three axes, one after the other. */
const wrapped = (side: number, x: number, y: number, z: number): Quat => {
  const turn = (axis: number, deg: number): Quat => qaxis([0, 0, 0, 1], AXES[axis], deg * DEG);
  const [along, thumb, back] = HAND.map((v): Vec3 => [v[0] * side, v[1], v[2]]);
  const [a, b, c, w] = qbasis([0, 0, 0, 1], scale(v3(), back, side), thumb, along);
  return qmul([0, 0, 0, 1], qmul([0, 0, 0, 1], turn(2, z), qmul([0, 0, 0, 1], turn(1, y), turn(0, x))), [-a, -b, -c, w]);
};
/** Closes the fingers by so many degrees; `slant` is how much further out the joints of the first finger are. */
const closed = (side: number, deg: number, slant = 0): Quat => {
  const n = norm(v3(), mad(v3(), HAND[1], HAND[0], slant));
  return qaxis([0, 0, 0, 1], [-n[0], -n[1] * side, -n[2] * side], deg * DEG);
};
const FIST = [
  { hand: wrapped(1, 26.1, -11.5, 7.6), fingers: closed(1, 46.5), tips: closed(1, -20.4, 0.17) },
  { hand: wrapped(-1, 37.7, 9, 16.8), fingers: closed(-1, 57), tips: closed(-1, 64.9, 0.17) },
];
const OPEN_TIPS: Quat = [0, 0, 0, 1];

/** What takes the right hand from hanging down to a wave: the fingers up and the palm to the front. */
const OPEN = ((): Quat => {
  const frame = (fingers: Vec3, palm: Vec3): Quat => {
    const f = norm(v3(), fingers);
    const p = norm(v3(), mad(v3(), palm, f, -dot(palm, f)));
    return qbasis([0, 0, 0, 1], f, p, cross(v3(), f, p));
  };
  const [x, y, z, w] = frame(sub(v3(), JOINTS[BONE.fingersR], JOINTS[BONE.handR]), [1, 0, 0]);
  return qmul([0, 0, 0, 1], frame([-0.12, 1, 0.04], [0.1, 0, 1]), [-x, -y, -z, w]);
})();

/** Something between -1 and 1 for every whole number. */
const chance = (n: number, k = 0): number => {
  const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};
/** Where the ball lands on beat `n`: good, not perfect. */
const landing = (o: Vec3, n: number): Vec3 => set(o, TOUCH[0] + 0.075 * chance(n), TOUCH[1], TOUCH[2] + 0.05 * chance(n, 1));
/** Part of the way from one turn to another. */
const nlerp = (o: Quat, p: Quat, q: Quat, t: number): Quat => {
  const s = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -t : t;
  for (let i = 0; i < 4; i += 1) o[i] = p[i] * (1 - t) + q[i] * s;
  return qnorm(o, o);
};
/** The short way round. */
const wrap = (x: number): number => x - TAU * Math.round(x / TAU);

export interface John {
  /** `eye` is where the visitor's eyes are, `calm` that they asked for less motion. */
  step(time: number, dt: number, eye: V, calm: boolean): void;
  /** Waves to the visitor once more. */
  greet(): void;
}

export const createJohn = (body: Item, ball: Item): John => {
  const pose = rest();
  const { turns } = pose;
  const now = placed();
  body.bones = new Float32Array(COUNT * 12);
  const [passing, standing, front, mixed] = Array.from({ length: 4 }, () => new Float64Array(ALL));

  let act: 'pass' | 'catch' | 'stand' | 'fetch' | 'toss' = 'pass';
  /** the beat it is, and how many this act has had before it */
  let beat = -1;
  let count = 0;
  let [greeted, hello, again] = [false, false, false];
  /** the beat, and part of one, in which the last wave began */
  let waved = -9;
  /** which way John faces, and the turn from one way to another */
  let [face, from, to] = [0, 0, 0];
  /** where the ball was taken out of the air */
  const took = v3(...HANDS);
  /** the look in radians, to the left and down: of the head, and what the eyes add. `you` is how much of it is for the visitor */
  const gaze = new Float64Array(8);
  let you = 0;
  let [blink, shut] = [2, 0];
  const roll: Quat = [0, 0, 0, 1];
  let spin = 0;

  const [a, b, d, eyes, held] = [v3(), v3(), v3(), v3(), v3()];
  /** the axes of the grip, its middle, and the turn they make */
  const [level, over, ahead, clasp] = [v3(), v3(), v3(), v3()];
  const wrist = v3();
  const clasped: Quat = [0, 0, 0, 1];
  const [q, yaw] = [[0, 0, 0, 1] as Quat, [0, 0, 0, 1] as Quat];
  const local = mat4();

  /** What to do on the next beat, `n`. */
  const next = (n: number, near: number): void => {
    count += 1;
    if (near > GONE) greeted = false;
    const was = act;
    if (act === 'pass') {
      if (near < NEAR && (!greeted || again || count >= PASSES)) {
        act = 'catch';
        hello = !greeted || again;
        greeted = true;
        again = false;
        mix(took, landing(a, n), landing(b, n + 1), CAUGHT)[1] = HANDS[1];
      }
    } else if (act === 'catch') {
      act = 'stand';
      if (hello) waved = n + 0.5;
      again = false;
    } else if (act === 'stand') act = count >= STAND || near > GONE ? 'fetch' : act;
    else act = act === 'fetch' ? 'toss' : 'pass';
    if (act !== was) count = 0;
  };

  /** Passing, `t` of the way through beat `n`. */
  const pass = (n: number, t: number): void => {
    const s = passing;
    mix(d, landing(a, n), landing(b, n + 1), smooth(0.12, 0.88, t));
    const [x, z] = [d[0], d[2] - TOUCH[2]];
    put(s, ROOT, x * 0.55, JOINTS[0][1] + along(SINK, t), -0.07 + z * 0.6);
    s[LEAN] = along(BOW, t);
    s[BEND] = along(CURVE, t);
    s[HIP] = 0;
    s[SHRUG] = 14;
    // the wrists are past the spot where the ball lands on the forearms
    const [up, out] = [along(RISE, t), along(REACH, t)];
    put(s, WRIST_L, x - 0.005 + APART[0], TOUCH[1] - 0.184 + up, TOUCH[2] + 0.035 + z + out);
    put(s, WRIST_R, x - 0.005 - APART[0], TOUCH[1] - 0.184 + up, TOUCH[2] + 0.035 + z + out);
    put(s, ELBOW_L, 0.35, -1, 0);
    put(s, ELBOW_R, -0.35, -1, 0);
    s[FLEX_L] = s[FLEX_R] = 0;
    s[TWIST_L] = s[TWIST_R] = 0;
    s[CURL_L] = s[CURL_R] = 30;
    s[GRIP] = 1;
    put(s, HELD, x, TOUCH[1], TOUCH[2] + z);
    put(s, FOOT_L, 0.235, 0, 0.09);
    put(s, FOOT_R, -0.235, 0, -0.07);
  };
  /** Standing easy with the ball under the left arm, the right hand up by `wave`. */
  const stand = (time: number, wave: number): void => {
    const s = standing;
    const sway = Math.sin((time / 5.6) * TAU);
    const shake = Math.sin(time * TAU * 2.1);
    put(s, ROOT, 0.022 + 0.008 * sway, JOINTS[0][1] - 0.012, 0);
    s[LEAN] = 0;
    s[BEND] = -1.5;
    s[HIP] = 3 + 0.6 * sway;
    s[SHRUG] = 0;
    put(s, WRIST_L, 0.462, 0.919, 0.17);
    put(s, ELBOW_L, 0.8, -0.56, -0.23);
    put(s, WRIST_R, lerp(-0.262, -0.4 - 0.03 * shake, wave), lerp(0.945, 1.52, wave), lerp(0.045, 0.26, wave));
    put(s, ELBOW_R, lerp(-0.45, -0.7, wave), lerp(0, -1, wave), lerp(-1, -0.25, wave));
    s[FLEX_L] = 42;
    s[FLEX_R] = 0;
    s[TWIST_L] = -33;
    s[TWIST_R] = 0;
    s[CURL_L] = 1;
    s[CURL_R] = lerp(18, -15, wave);
    put(s, HELD, 0.284, 0.954, 0.165);
    put(s, FOOT_L, 0.128, 0, -0.03);
    put(s, FOOT_R, -0.165, 0, 0.075);
  };
  /** The ball in both hands in front, `drop` lower than where it is taken out of the air and let go. */
  const offer = (x: number, drop: number, z: number): void => {
    const s = front;
    const y = HANDS[1] - drop;
    put(s, ROOT, 0.3 * x, JOINTS[0][1] - 0.03 - 0.45 * Math.max(0, drop), -0.03);
    s[LEAN] = 3 + 30 * drop;
    s[BEND] = 4 + 20 * drop;
    s[HIP] = 0;
    s[SHRUG] = 6;
    put(s, WRIST_L, x + 0.113, y - 0.021, z - 0.073);
    put(s, WRIST_R, x - 0.113, y - 0.021, z - 0.073);
    put(s, ELBOW_L, 0.57, -0.56, -0.6);
    put(s, ELBOW_R, -0.57, -0.56, -0.6);
    s[FLEX_L] = s[FLEX_R] = -43;
    s[TWIST_L] = s[TWIST_R] = -61;
    s[CURL_L] = s[CURL_R] = -10;
    put(s, HELD, x, y, z);
    put(s, FOOT_L, 0.18, 0, 0.03);
    put(s, FOOT_R, -0.18, 0, -0.02);
  };

  /** Turns a bone, in degrees: a nod down, then to the left, then over to the right side. */
  const bend = (bone: number, x: number, y = 0, z = 0): void => {
    const o = qaxis(turns[bone], AXES[1], y * DEG);
    qmul(o, o, qaxis(q, AXES[0], x * DEG));
    if (z) qmul(o, o, qaxis(q, AXES[2], z * DEG));
  };
  /** The wrist, bent toward the palm and turned round the forearm, and the fingers. */
  const hand = (bone: number, side: number, flex: number, twist: number, curl: number): void => {
    // a hand at rest points along the forearm
    const o = qaxis(turns[bone], norm(d, sub(d, JOINTS[bone], JOINTS[bone - 1])), side * twist * DEG);
    qmul(o, o, qaxis(q, AXES[2], -side * flex * DEG));
    qaxis(turns[bone + 1], AXES[2], -side * curl * DEG);
  };
  /** Where the grip is when straight arms point to the middle of `goal`, which is between the wrists. */
  const grasp = (goal: V): void => {
    mix(b, now.at[BONE.armL], now.at[BONE.armR], 0.5);
    norm(ahead, sub(ahead, goal, b));
    rotate(level, AXES[0], yaw);
    norm(level, mad(level, level, ahead, -dot(level, ahead)));
    cross(over, ahead, level);
    qbasis(clasped, level, over, ahead);
    let far = 9;
    for (let i = 0; i < 2; i += 1) {
      sub(a, apart(i), sub(d, now.at[i ? BONE.armR : BONE.armL], b));
      const k = dot(a, ahead);
      far = Math.min(far, Math.sqrt(Math.max(0, k * k - dot(a, a) + (ARM * STRAIGHT) ** 2)) - k);
    }
    mad(clasp, b, ahead, far);
  };
  /** From the middle of the grip to a wrist. */
  const apart = (i: number): Vec3 => rotate(wrist, scale(wrist, APART, i ? -1 : 1), clasped);
  /** Keeps what a hand reaches for within reach, so that the elbow does not snap when the arm is straight. */
  const within = (o: Vec3, shoulder: V): Vec3 => {
    const far = dist(o, shoulder) / ARM;
    if (far < NEARLY) return o;
    const give = STRAIGHT - NEARLY;
    return mix(o, shoulder, o, (NEARLY + give * (1 - Math.exp((NEARLY - far) / give))) / far);
  };
  /** Critically damped, exact for any step. */
  const follow = (i: number, goal: number, tau: number, h: number): number => {
    const e = Math.exp(-h / tau);
    const gap = gaze[i] - goal;
    const push = (gaze[i + 1] + gap / tau) * h;
    gaze[i + 1] = (gaze[i + 1] - push / tau) * e;
    return (gaze[i] = goal + (gap + push) * e);
  };

  const step = (time: number, dt: number, eye: V, calm: boolean): void => {
    unrotate(eyes, sub(eyes, eye, body.pos), body.quat);
    const near = Math.hypot(eyes[0], eyes[2]);
    const side = wrap(Math.atan2(eyes[0], eyes[2]) - to);
    const n = Math.floor(time / BEAT);
    // half way through a beat of standing there
    const t = calm ? 0.5 : time / BEAT - n;
    if (n !== beat) {
      beat = n;
      from = to;
      if (calm) [act, count, hello] = ['stand', 2, false];
      else next(n, near);
      // turns round when the visitor has gone where the head cannot follow
      if (act === 'stand' && near < NEAR && Math.abs(side) > 50 * DEG && !calm) to = from + clamp(side, -75 * DEG, 75 * DEG);
    }
    face = lerp(from, to, smooth(0.08, 0.85, t));
    qaxis(yaw, AXES[1], face);

    /* ---------- the ball and what is done about it ---------- */

    const since = act === 'catch' ? t - CAUGHT : act === 'stand' ? count + t + 1 - CAUGHT : 9;
    if (act === 'toss') {
      const push = clamp((t - PUSH) / (LOOSE - PUSH));
      const after = clamp((t - LOOSE) / 0.09);
      offer(0, t < PUSH ? lerp(0.06, 0.2, smooth(0, PUSH - 0.08, t)) : t < LOOSE ? 0.2 * (1 - push * push) : -0.1 * (1 - (1 - after) ** 2), HANDS[2]);
    } else {
      const settled = smooth(0, 0.3, since);
      offer(took[0] * (1 - settled), 0.13 * smooth(-0.02, 0.13, since) - 0.07 * smooth(0.14, 0.45, since), lerp(took[2], HANDS[2], settled));
    }
    pass(n, t);
    // whoever asks while the hand is still up gets the next wave after this one
    if (again && act === 'stand' && count && time / BEAT > waved + 2.3) [waved, count, again] = [time / BEAT, 1, false];
    const hail = time / BEAT - waved;
    const wave = act === 'stand' && !calm ? smooth(0, 0.5, hail) * (1 - smooth(1.7, 2.3, hail)) : 0;
    stand(calm ? 0 : time, wave);
    let [still, both] = [0, 0];
    if (act === 'catch') both = smooth(0.42, CAUGHT - 0.03, t);
    else if (act === 'stand') [still, both] = [1, count ? 0 : 1 - smooth(0.2, 0.7, t)];
    else if (act === 'fetch') [still, both] = [1, smooth(0.25, 0.9, t)];
    else if (act === 'toss') both = 1 - smooth(LOOSE, 0.8, t);
    for (let i = 0; i < ALL; i += 1) mixed[i] = lerp(lerp(passing[i], standing[i], still), front[i], both);
    const m = mixed;

    const free = act === 'pass' || (act === 'catch' && t < CAUGHT) || (act === 'toss' && t > LOOSE);
    if (!free) set(held, m[HELD], m[HELD + 1], m[HELD + 2]);
    else if (act === 'toss') {
      const s = (t - LOOSE) * BEAT;
      mix(held, HANDS, landing(b, n + 1), s / AIR)[1] = HANDS[1] + THROWN * s - (GRAVITY * s * s) / 2;
    } else {
      const s = t * BEAT;
      mix(held, landing(a, n), landing(b, n + 1), t)[1] = TOUCH[1] + UP * s - (GRAVITY * s * s) / 2;
    }
    rotate(held, held, yaw);
    spin += ((free && !calm ? 4.4 : 0) - spin) * ease(dt, free ? 0.05 : 0.12);
    qmul(roll, qaxis(q, norm(a, set(a, 1, 0.2, 0.5 * chance(n))), spin * dt), roll);
    mmul(ball.model, body.model, modelMatrix(local, held, roll));

    /* ---------- hips, back and shoulders ---------- */

    const breath = calm ? 0 : Math.sin((time / 4.1) * TAU);
    rotate(pose.root, set(a, m[ROOT], 0, m[ROOT + 2]), yaw)[1] = m[ROOT + 1];
    bend(BONE.pelvis, m[LEAN], 0, m[HIP]);
    qmul(turns[BONE.pelvis], yaw, turns[BONE.pelvis]);
    bend(BONE.spine, m[BEND] * 0.6, 0, -m[HIP] * 0.6);
    bend(BONE.chest, m[BEND] * 0.4 - 0.7 * breath, 0, -m[HIP] * 0.6);
    place(now, pose, BONE.pelvis, BONE.neck);

    /* ---------- the look ---------- */

    you += ((act === 'stand' || (act === 'catch' && since > 0) ? (near < GONE && Math.abs(side) < 125 * DEG ? 1 : 0) : 0) - you) * ease(dt, 0.12);
    // from between the eyes, in the axes of the chest
    add(a, now.at[BONE.neck], rotate(a, set(a, 0, 0.19, 0.1), now.turn[BONE.chest]));
    // The ball goes up over the forehead, where a hand's breadth to the side is a quarter of a turn round the neck. So the head
    // only nods after it, and the eyes do the rest.
    unrotate(d, sub(d, held, a), now.turn[BONE.chest]);
    const across = Math.asin(clamp(d[0] / Math.max(0.1, Math.hypot(d[0], d[1], d[2])), -1, 1));
    const ballDown = -Math.atan2(d[1], d[2]);
    unrotate(d, sub(d, eyes, a), now.turn[BONE.chest]);
    const left = lerp(0, Math.atan2(d[0], d[2]), you);
    const down = lerp(ballDown, -Math.atan2(d[1], Math.hypot(d[0], d[2])), you);
    const lag = calm ? 1e-3 : lerp(0.075, 0.13, you);
    const headLeft = follow(0, clamp(left * 0.86, -72 * DEG, 72 * DEG), lag, dt);
    const headDown = follow(2, clamp(down * 0.72, -46 * DEG, 30 * DEG), lag, dt);
    const eyeLeft = follow(4, clamp(lerp(across, left, you) - headLeft, -26 * DEG, 26 * DEG), 0.02, dt) / DEG;
    const eyeDown = follow(6, clamp(down - headDown, -20 * DEG, 20 * DEG), 0.02, dt) / DEG;
    bend(BONE.neck, (headDown * 0.4) / DEG, (headLeft * 0.4) / DEG, 0);
    bend(BONE.head, (headDown * 0.6) / DEG, (headLeft * 0.6) / DEG, 3 * you);
    bend(BONE.eyeL, eyeDown, eyeLeft);
    bend(BONE.eyeR, eyeDown, eyeLeft);
    if ((blink -= dt) < 0) blink = 2.6 + 1.6 * chance(n, 2);
    shut = calm ? 0 : Math.max(0, 1 - Math.abs(blink - 0.08) / 0.08);
    bend(BONE.lids, SHUT * shut);

    /* ---------- arms and legs ---------- */

    const grip = smooth(0.3, 1, m[GRIP]);
    // the shoulders turn with the arms, and the left wrist is a little ahead of the right one
    const aim = (grip * AIM * Math.atan2((m[WRIST_L] + m[WRIST_R]) / 2 - m[ROOT], (m[WRIST_L + 2] + m[WRIST_R + 2]) / 2 - m[ROOT + 2])) / DEG;
    bend(BONE.collarL, 0, aim - m[SHRUG] - 3 * grip, 0.6 * breath);
    bend(BONE.collarR, 0, aim + m[SHRUG], -0.6 * breath - 12 * wave * still);
    hand(BONE.handL, 1, m[FLEX_L], m[TWIST_L], m[CURL_L]);
    hand(BONE.handR, -1, m[FLEX_R], m[TWIST_R], m[CURL_R]);
    place(now, pose, BONE.neck, BONE.pelvisR);
    if (grip) grasp(rotate(clasp, set(clasp, (m[WRIST_L] + m[WRIST_R]) / 2, (m[WRIST_L + 1] + m[WRIST_R + 1]) / 2, (m[WRIST_L + 2] + m[WRIST_R + 2]) / 2), yaw));
    for (let i = 0; i < 2; i += 1) {
      const [w, e] = [WRIST_L + i * 3, ELBOW_L + i * 3];
      rotate(a, set(a, m[w], m[w + 1], m[w + 2]), yaw);
      within(a, now.at[i ? BONE.armR : BONE.armL]);
      if (grip) mix(a, a, add(wrist, apart(i), clasp), grip);
      reach(now, pose, i ? ARM_R : ARM_L, a, rotate(b, set(b, m[e], m[e + 1], m[e + 2]), yaw));
      const palm = i ? BONE.handR : BONE.handL;
      if (grip) {
        turnTo(pose, now, palm, nlerp(q, now.turn[palm], qmul(q, clasped, FIST[i].hand), grip));
        nlerp(turns[palm + 1], turns[palm + 1], FIST[i].fingers, grip);
      }
      nlerp(turns[palm + 2], OPEN_TIPS, FIST[i].tips, grip);
      if (i && wave) {
        // rocks to and fro from the wrist
        qmul(q, yaw, qmul(q, qaxis(q, AXES[2], (4 + 15 * Math.sin((time * 2.1 - 0.09) * TAU)) * DEG), OPEN));
        turnTo(pose, now, BONE.handR, nlerp(q, now.turn[BONE.handR], q, wave));
      }
      // one foot after the other when turning round
      const go = i ? smooth(0.48, 0.92, t) : smooth(0.06, 0.5, t);
      const f = FOOT_L + i * 3;
      const out = i ? -1 : 1;
      qaxis(q, AXES[1], lerp(from, to, go));
      const lift = from === to ? 0 : 0.06 * Math.sin(go * Math.PI);
      reach(now, pose, i ? LEG_R : LEG_L, rotate(a, set(a, m[f], JOINTS[BONE.footL][1] + lift, m[f + 2] + JOINTS[BONE.footL][2]), q), rotate(b, set(b, out * 0.3, 0, 1), q));
      turnTo(pose, now, i ? BONE.footR : BONE.footL, qmul(q, q, qaxis([0, 0, 0, 1], AXES[1], out * 7 * DEG)));
    }
    place(now, pose);
    rows(body.bones!, now);
  };
  return { step, greet: () => void (again = true) };
};

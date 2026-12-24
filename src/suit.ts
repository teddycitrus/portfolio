// What visitors see of themselves: two gloves on the sticks of a jetpack, in the lower corners of the screen. The hands
// push the way the visitor wants to go, all of it hangs a little behind when the view turns, and the jets leave small
// clouds behind. On the ground and wherever there is something to read the arms are out of the way.
import type { Controls, Flight } from './flight.ts';
import { type Body, type Camera, type Item, type Renderer, itemsOf } from './gl/renderer.ts';
import type { Chunk } from './gl/world.ts';
import { AXES, DEG, TAU, type Quat, type Vec3, clamp, copy, mat4, mmul, modelMatrix, norm, qaxis, qmul, rotate, set, smooth, v3 } from './math.ts';

/** Where a stick turns: how far off, how far in from the side of the picture and up from the lower edge of it. */
const [DEEP, IN, UP] = [0.7, 0.24, 0.05];
/** Half the width of a picture, that far off, in which both hands have their full size, and the smallest they get. */
const [ROOMY, LEAST] = [0.5, 0.56];
/** How far down they go to be out of the picture, and the share of it they hang down when there is nothing to do, after so many seconds. */
const [DOWN, SLACK, IDLE] = [0.36, 0.22, 0.5];
/** The furthest a stick leans to the front or back, turns and leans to the side. */
const [PITCH, TWIST, ROLL] = [13 * DEG, 9 * DEG, 11 * DEG];
/** Light from the upper left, wherever the visitor looks. */
const LIGHT = norm(v3(), [-0.72, 0.4, 0.56]);

/** Clouds there can be at once, how long one lasts, and how large it gets. */
const CLOUDS = 18;
const LIFE = 0.55;
const WIDE = 0.066;
interface Cloud {
  item: Item;
  /** seconds until it comes out, and since then; one that is over waits for its next turn */
  age: number;
  at: Vec3;
  by: Vec3;
  size: number;
}

export interface Suit {
  /** how often the jets have fired */
  readonly bursts: number;
  /** `low` is the share of the picture that a bar along its lower edge takes, `away` puts the arms out of it, `calm` keeps them still. */
  step(dt: number, time: number, cam: Camera, flight: Flight, c: Controls, low: number, away: boolean, calm: boolean): void;
}

export const createSuit = (r: Renderer, chunks: readonly Chunk[]): Suit => {
  const body: Body = { id: 'suit', pos: v3(), reach: 1, solid: 0, shadow: 0, close: [], rim: [1, 0.9, 0.8, 0.12], front: true, sun: v3() };
  const mine = r.bodies.push(body) - 1;
  const items = itemsOf(chunks, mine, body.pos);
  const part = (name: string): Item => items.find((i) => i.chunk.name === name)!;
  const sides = [
    { sign: -1, seat: part('suit-left'), hand: part('suit-hand-left') },
    { sign: 1, seat: part('suit-right'), hand: part('suit-hand-right') },
  ];
  const puff = part('suit-puff');
  const clouds: Cloud[] = Array.from({ length: CLOUDS }, () => ({ item: { ...puff, model: mat4(), visible: false }, age: LIFE, at: v3(), by: v3(), size: 1 }));
  for (const s of sides) r.items.push(s.seat, s.hand);
  r.items.push(...clouds.map((c) => c.item));

  /** pairs of value and rate: the sticks to the front, to the side and up, and how far the arms are out of the picture */
  const soft = new Float64Array([0, 0, 0, 0, 0, 0, 1, 0]);
  const follow = (i: number, goal: number, tau: number, h: number): number => {
    const e = Math.exp(-h / tau);
    const gap = soft[i] - goal;
    const push = (soft[i + 1] + gap / tau) * h;
    soft[i + 1] = (soft[i + 1] - push / tau) * e;
    return (soft[i] = goal + (gap + push) * e);
  };
  /** which way the visitor was pushing a moment ago */
  const was = v3();
  let still = 0;
  let bursts = 0;
  let next = 0;

  const [whole, turn, lean, tmp] = Array.from({ length: 4 }, (): Quat => [0, 0, 0, 1]);
  const [at, spot] = [v3(), v3()];
  const [group, local] = [mat4(), mat4()];

  /** Lets a cloud out beside one of the sticks, on its way against the push; each one after the first is smaller. */
  const blow = (side: number, x: number, y: number, z: number, i: number): void => {
    const c = clouds[(next = (next + 1) % CLOUDS)];
    const [a, b] = [Math.sin(next * 2.4), Math.sin(next * 4.1)];
    // on the inner side, where no sleeve hides it
    set(c.at, -side * 0.05, -0.012, 0.012);
    set(c.by, -x * 0.5 - side * (0.12 + 0.05 * b), -y * 0.5 - 0.02 + 0.06 * a, z * 0.42);
    c.size = WIDE * (1 - 0.24 * i);
    c.age = -0.055 * i;
    c.item.visible = false;
  };

  const step = (dt: number, time: number, cam: Camera, f: Flight, c: Controls, low: number, away: boolean, calm: boolean): void => {
    still = f.busy || c.ahead || c.side || c.lift || c.turn ? 0 : still + dt;
    // where a bar leaves little room they only come up while there is something to do
    const hidden = follow(6, away || (low && still > IDLE) ? 1 : still > IDLE ? SLACK : 0, away ? 0.13 : still ? 0.4 : 0.16, dt);
    // on its own the pack pushes off, and brakes at the end
    const ahead = f.busy ? 1 - 1.8 * smooth(0.3, 0.85, f.progress) : c.ahead;
    const aside = clamp(c.side + (calm ? c.turn : f.swayX * 9), -1, 1);
    const fore = follow(0, ahead, 0.085, dt);
    const over = follow(2, aside, 0.085, dt);
    const lift = follow(4, c.lift, 0.1, dt);
    const shown = hidden < 0.995;

    // the jets fire when the push changes, and let go of a visitor who lets go of them
    const [px, py, pz] = [f.busy ? 0 : c.side + c.turn, f.busy ? 0 : c.lift, Math.abs(ahead) < 0.35 ? 0 : Math.sign(ahead)];
    if (px !== was[0] || py !== was[1] || pz !== was[2]) {
      if (!away && !calm) {
        const stop = !px && !py && !pz;
        const [x, y, z] = stop ? [-was[0], -was[1], -was[2]] : [px, py, pz];
        for (const s of sides) for (let i = 0; i < (stop ? 2 : 3); i += 1) blow(s.sign, x, y, z, i);
        if (!stop) bursts += 1;
      }
      set(was, px, py, pz);
    }

    copy(body.pos, cam.pos);
    rotate(body.sun!, LIGHT, cam.quat);
    for (const s of sides) s.seat.visible = s.hand.visible = shown;
    if (!shown) {
      for (const k of clouds) k.item.visible = false;
      return;
    }

    /* ---------- where the whole of it hangs ---------- */

    const high = Math.tan(cam.fov / 2) * DEEP;
    const side = high * (r.width / r.height);
    const edge = high * (2 * low - 1 - cam.shiftY);
    const size = clamp(side / ROOMY, LEAST, 1);
    const float = calm ? 0 : 1;
    // behind the view in a turn, and further over than the view in a bank
    qmul(whole, cam.quat, qaxis(turn, AXES[1], calm ? 0 : f.swayX * 0.45));
    qmul(whole, whole, qaxis(turn, AXES[0], calm ? 0 : -f.swayY * 0.45));
    qmul(whole, whole, qaxis(turn, AXES[2], calm ? 0 : -f.bank * 0.3));
    modelMatrix(group, cam.pos, whole);

    for (const s of sides) {
      const own = s.sign * 0.7;
      set(
        at,
        s.sign * (side - IN * size) - side * cam.shiftX + float * 0.0025 * Math.sin((time / 7.3) * TAU),
        edge + (UP - DOWN * hidden) * size + 0.012 * lift + float * 0.0035 * Math.sin((time / 5.1) * TAU + own),
        -DEEP + float * 0.014 * f.speed,
      );
      mmul(s.seat.model, group, modelMatrix(local, at, qaxis(lean, AXES[2], float * 0.012 * Math.sin((time / 6.1) * TAU + own)), size));
      // both hands push the same way, and in a turn one goes ahead and the other comes back
      qaxis(lean, AXES[1], -over * TWIST);
      qmul(lean, lean, qaxis(tmp, AXES[0], -(fore - s.sign * over * 0.45) * PITCH));
      qmul(lean, lean, qaxis(tmp, AXES[2], -over * ROLL));
      mmul(s.hand.model, group, modelMatrix(local, at, lean, size));
    }

    /* ---------- the clouds ---------- */

    for (const k of clouds) {
      if (k.age >= LIFE) continue;
      k.age += dt;
      const t = k.age / LIFE;
      k.item.visible = t > 0 && t < 1;
      if (!k.item.visible) continue;
      // quick out of the nozzle, then it hangs there and is gone
      const way = LIFE * 0.45 * (1 - (1 - t) ** 3);
      const s = -Math.sign(k.at[0]);
      set(
        spot,
        s * (side - IN * size) - side * cam.shiftX + (k.at[0] + k.by[0] * way) * size,
        edge + (UP + k.at[1] + k.by[1] * way - DOWN * hidden) * size,
        -DEEP + (k.at[2] + k.by[2] * way) * size,
      );
      mmul(k.item.model, group, modelMatrix(local, spot, qaxis(lean, AXES[2], k.by[0] * 9 + t), k.size * size * smooth(0, 0.35, t) * (1 - smooth(0.55, 1, t))));
    }
  };
  return {
    get bursts() {
      return bursts;
    },
    step,
  };
};

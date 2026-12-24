// How the visitor gets about: looking round, flying by hand with the jets of a spacesuit, walking where there is ground
// to walk on, and the autopilot that takes them somewhere.
//
// Three rules keep it plain. The view turns only when the visitor turns it, or on the way to something they chose. It is
// two angles, left-right and up-down; it leans into a turn like anything that flies, and is level again after it. And
// nothing is ever hit: speed falls with the distance to the nearest surface, and whatever closes in on a surface faster
// than the distance left allows is taken out of the velocity (a control barrier function), so one slides along instead.
import type { Land } from './land.ts';
import { AXES, DEG, TAU, add, clamp, copy, dist, dot, ease, len, lerp, mad, norm, qaxis, qmul, scale, set, smooth, sub, v3, type Quat, type V, type Vec3 } from './math.ts';

/** Height of the visitor's eyes over the ground they stand on. */
export const EYE = 1.75;

export interface Body {
  id: string;
  pos: Vec3;
  /** nominal radius */
  radius: number;
  /** highest ground distance from the centre, for quick rejection; when it equals `radius` the body is a plain ball */
  top: number;
  /** ground distance from the centre along a unit direction, hills and landmarks included */
  ground(dir: V): number;
}
export interface Stop {
  id: string;
  pos: Vec3;
  /** unit view direction */
  dir: Vec3;
  /** on the ground, at the height of the visitor's eyes */
  foot?: boolean;
}
export interface Controls {
  /** -1..1: forward along the view, to its right, up, and the turn a key asks for */
  ahead: number;
  side: number;
  lift: number;
  turn: number;
  /** radians the view was dragged since the last step: to the left and up */
  lookX: number;
  lookY: number;
}
/** What a line of sight meets first where there is ground to walk on. */
export interface Met {
  at: Vec3;
  far: number;
  /** something that stands there, and not the open ground */
  thing: boolean;
  land: Land;
}
export interface Flight {
  readonly pos: Vec3;
  /** the view, level, and with the lean of a turn in it */
  readonly quat: Quat;
  readonly tilt: Quat;
  readonly vel: Vec3;
  /** 0..1 of the top speed, smoothed */
  readonly speed: number;
  /** lean into a turn, positive to the right, and how far the view is ahead of the body, right and up positive */
  readonly bank: number;
  readonly swayX: number;
  readonly swayY: number;
  /** standing on the ground or jumping; how much higher the eyes are than when standing still, and the steps taken so far */
  readonly afoot: boolean;
  readonly bob: number;
  readonly steps: number;
  /** speed at which the feet met the ground the last time they did, and how often that was */
  readonly thud: number;
  readonly landings: number;
  /** extra vertical field of view in radians */
  readonly lens: number;
  /** where the autopilot is going or has arrived; null when flying by hand */
  readonly target: Stop | null;
  /** 0..1 along its way, and whether it is still going */
  readonly progress: number;
  readonly busy: boolean;
  /** this trip was planned past the shy bodies as they stood: they must not move until it is over */
  readonly among: boolean;
  step(dt: number, c: Controls): void;
  goTo(stop: Stop, opts?: { instant?: boolean }): void;
  /** A short trip toward whatever lies along a unit direction, ending in front of it, or on the ground where it meets that. */
  glide(dir: V): void;
  place(pos: V, dir: V, foot?: boolean): void;
  /** What lies along a unit direction, up to `most` away; the answer is good until the next question. */
  meets(dir: V, most: number): Met | undefined;
}

/** Everything that shapes the feel. Units, seconds and radians. */
export const TUNING = {
  /** the view reaches where it was dragged this quickly, and cannot tip over */
  look: 0.045,
  steepest: 84 * DEG,
  /** turn rate of a held key, and how gently it starts and stops */
  turn: 74 * DEG,
  turnEase: 0.2,

  /** speed close to a surface, what every unit of distance adds, and the most there is */
  creep: 5,
  reach: 1.05,
  top: 115,
  /** how quickly speed builds up and dies away: enough weight to drift through a turn, and to a stop */
  rise: 0.42,
  fall: 0.6,

  /** distance kept from every surface, and the least time to get there */
  clearance: 2.6,
  brake: 0.35,
  /** how far past the outermost ground one can fly */
  margin: 60,

  /** a click into the open: how far it leads, plus a share of the distance to the nearest surface, where it stops short of one, and how much of the way up or down the view keeps, so that it never ends up on the ground */
  hop: 40,
  leap: 1.1,
  short: 7,
  tip: 0.4,

  /** autopilot: seconds for a hop and for the longest trip, distance scale between them, its usual turn rate */
  quick: 1.3,
  haul: 3,
  stretch: 260,
  swing: 60 * DEG,
  /** distance it keeps from everything on the way */
  berth: 10,

  /** lean at the full turn rate, the share of it without any speed, how gently it comes and goes, and the lens at full speed */
  bank: 15 * DEG,
  still: 0.3,
  bankEase: 0.22,
  lens: 5 * DEG,

  /** on foot: pace at first and after a while without a stop, how quickly it changes on the ground and off it, room kept from walls */
  walk: 5.2,
  run: 9.5,
  foot: 0.11,
  air: 0.7,
  elbow: 0.55,
  /** pull of the ground, push of a jump and of the jets while the key is held, and the fastest climb and fall */
  gravity: 6.5,
  jump: 4.4,
  jets: 15,
  climb: 9,
  drop: 12,
  /** the ground takes over below the first height over it (of the eyes), this far ahead, and lets go above the second height */
  catch: 5.2,
  stride: 3,
  free: 6.4,
  /** how quickly the eyes follow the ground up and down, length of a step, and how far they go up and down with it */
  knee: 0.09,
  step: 1.35,
  bob: 0.03,
};
export type Tuning = typeof TUNING;

/** how far around the visitor the ground is felt, and the spacing of the samples: under them, and for planning a trip */
const SENSE = 12;
const FINE = 1.4;
const ROUGH = 2.4;
/** dents that keep an autopilot trip clear, spread over all but the ends of its time */
const DENTS = 13;

/* Smoothed values live in one typed array as pairs of value and rate, so nothing is boxed. */
const BANK = 0;
const SWAY_X = 2;
const SWAY_Y = 4;
const LENS = 6;
const SPEED = 8;
const DIP = 10;
const TREAD = 12;

/** Critically damped approach of pair `i` to `goal`, exact for any step. */
const follow = (a: Float64Array, i: number, goal: number, tau: number, h: number): void => {
  const e = Math.exp(-h / tau);
  const gap = a[i] - goal;
  const push = (a[i + 1] + gap / tau) * h;
  a[i] = goal + (gap + push) * e;
  a[i + 1] = (a[i + 1] - push / tau) * e;
};
/** Far cheaper than `**`, which is a call to a power function. */
const square = (x: number): number => x * x;
/** The short way round. */
const wrap = (a: number): number => a - TAU * Math.round(a / TAU);
/** Unit direction of a view turned `yaw` to the left and `pitch` up from looking along -Z. */
const aim = (o: Vec3, yaw: number, pitch: number): Vec3 => set(o, -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const yawOf = (d: V): number => Math.atan2(-d[0], -d[2]);
const pitchOf = (d: V): number => Math.asin(clamp(d[1], -1, 1));

/** Quick off the line, soft at the end: the integral of 12 x (1 - x)^2. */
const settle = (x: number): number => x * x * (6 - 8 * x + 3 * x * x);
/** Seconds spent on the motion the autopilot took over: starts at full rate, and has died away after `span`. */
const coast = (t: number, span: number): number => (t < span ? t * (1 - t / span) ** 3 * (1 + (3 * t) / span) : 0);

/** `shy` are bodies that only the autopilot keeps away from: where something else may be by the time it comes past. */
export const createFlight = (bodies: readonly Body[], opts: { tuning?: Partial<Tuning>; shy?: readonly Body[]; lands?: readonly Land[] } = {}): Flight => {
  const k: Tuning = { ...TUNING, ...opts.tuning };
  const shy = opts.shy ?? [];
  const lands = opts.lands ?? [];

  /* ---------- the ground, felt as one smooth distance ---------- */

  // Each body is sampled on a grid of directions fixed to it. A sample stands for a post from the
  // centre up to the ground. The distances to all posts around the visitor melt into one smooth
  // minimum (a sum of 1/d^8), which has a clean gradient at walls, edges and canyons alike.
  // Plain balls need no samples: their distance is exact.
  const probe: Vec3 = [0, 0, 0];
  let first = 0;
  const cover = (list: readonly Body[], grain: number) =>
    list.map((body) => {
      const sense = body.top > body.radius ? Math.min(SENSE, 6 + body.radius * 0.15) : 0;
      const rows = Math.ceil((Math.PI * (body.radius + body.top)) / 2 / grain);
      first += rows;
      return {
        body, sense, far: Math.max(1e-4, sense ** 8), rows, cell: Math.PI / rows,
        /** its first row in the cache of samples */
        first: first - rows,
        /** outward normal where the visitor is */
        n: v3(),
      };
    });
  const near = cover(bodies, FINE);
  const open = cover(bodies, ROUGH);
  const full = [...open, ...cover(shy, ROUGH)];
  const slots = new Int32Array(4096).fill(-1);
  const heights = new Float64Array(4096);
  const dirs = new Float64Array(4096 * 3);

  // where the system ends: round the middle of the box that holds all bodies, however many a place is made of
  const middle = v3();
  for (let i = 0; i < 3; i += 1) {
    const all = bodies.map((b) => b.pos[i]);
    middle[i] = (Math.min(...all) + Math.max(...all)) / 2;
  }
  let limit = 0;
  for (const b of bodies) limit = Math.max(limit, dist(b.pos, middle) + b.top + k.margin);

  const field = {
    /** smooth distance to the nearest surface, and its gradient */
    gap: 0.1,
    n: v3(),
    /** what counts */
    shells: near,
  };

  const feel = (p: V): void => {
    let sum = 0;
    let deep = 0;
    let inside = 0;
    set(field.n, 0, 0, 0);
    const { shells } = field;
    for (let n = 0; n < shells.length; n += 1) {
      const s = shells[n];
      const { body, sense, cell, rows } = s;
      const { top } = body;
      const x = p[0] - body.pos[0];
      const y = p[1] - body.pos[1];
      const z = p[2] - body.pos[2];
      const r = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z));
      const ny = y / r;
      set(s.n, x / r, ny, z / r);
      // outside the sensed range only the highest point counts
      const over = Math.max(0, r - top);
      const far = square(square(over));
      let own = 1 / (s.far + far * far);
      const fall = over > 0 ? (8 * far * far * own * own) / over / r : 0;
      let ax = x * fall;
      let ay = y * fall;
      let az = z * fall;
      if (over < sense) {
        const s2 = r * r - sense * sense;
        const reach = s2 < top * top ? (r > sense ? Math.asin(sense / r) : Math.PI) : Math.acos((s2 + top * top) / (2 * r * top));
        const range = sense * sense;
        const cosReach = Math.cos(reach);
        const lat = Math.asin(clamp(ny, -1, 1));
        const lon = Math.atan2(z, x);
        const flank = Math.sqrt(Math.max(1e-12, 1 - ny * ny));
        const last = Math.min(rows - 1, Math.floor((lat + reach) / cell + rows / 2 - 0.5));
        for (let i = Math.max(0, Math.ceil((lat - reach) / cell + rows / 2 - 0.5)); i <= last; i += 1) {
          const phi = (i + 0.5 - rows / 2) * cell;
          const sy = Math.sin(phi);
          const ring = Math.cos(phi);
          const cols = Math.max(4, Math.round((TAU * ring) / cell));
          const c = (cosReach - sy * ny) / (ring * flank);
          if (c >= 1) continue;
          const turn = TAU / cols;
          const half = c <= -1 ? Math.PI : Math.acos(c);
          const from = Math.ceil((lon - half) / turn);
          const to = c <= -1 ? from + cols - 1 : Math.floor((lon + half) / turn);
          for (let j = from; j <= to; j += 1) {
            const col = ((j % cols) + cols) % cols;
            const slot = ((i & 63) << 6) | (col & 63);
            const id = (s.first + i) * 4096 + col;
            if (slots[slot] !== id) {
              slots[slot] = id;
              heights[slot] = 0;
              // a post stands for the highest of five spots in its cell, so thin things are not missed; the middle comes last
              for (let spot = 4; spot >= 0; spot -= 1) {
                const north = phi + (spot && (spot & 1) - 0.5) * cell;
                const east = (j + (spot && (spot & 2) / 2 - 0.5)) * turn;
                set(probe, Math.cos(east) * Math.cos(north), Math.sin(north), Math.sin(east) * Math.cos(north));
                heights[slot] = Math.max(heights[slot], body.ground(probe));
              }
              dirs.set(probe, slot * 3);
            }
            const sx = dirs[slot * 3];
            const sz = dirs[slot * 3 + 2];
            const tall = heights[slot];
            const along = x * sx + y * sy + z * sz;
            const t = Math.max(0, Math.min(tall, along));
            const dx = x - sx * t;
            const dy = y - sy * t;
            const dz = z - sz * t;
            const inv = 1 / (dx * dx + dy * dy + dz * dz + 1e-4);
            // samples fade in at the rim of the sensed range
            const edge = 4 * (1 - 1 / (range * inv));
            if (edge > 0) {
              // a post touched from the side stands for a wall, which has fewer posts near than flat ground
              const side = square(1 - square(along - t) * inv);
              const w = square(cell * t * inv * inv) * inv * (0.8 + 32 * side * side);
              const slope = 10 * w * inv * Math.min(1, edge) + (edge < 1 ? (8 * w) / range : 0);
              own += w * Math.min(1, edge);
              ax += dx * slope;
              ay += dy * slope;
              az += dz * slope;
            }
          }
        }
      }
      // bodies melt into each other more softly than samples: 1/d^4
      const share = Math.sqrt(own);
      sum += share;
      mad(field.n, field.n, set(probe, ax, ay, az), 1 / (8 * share));
      // inside the ground the way out is straight up
      const under = r < top ? r - body.ground(s.n) : 0;
      if (under < deep) [deep, inside] = [under, n];
    }
    field.gap = 1 / Math.sqrt(Math.sqrt(sum));
    scale(field.n, field.n, field.gap / sum);
    if (deep < 0) {
      field.gap = deep;
      copy(field.n, shells[inside].n);
    }
  };

  /* ---------- state ---------- */

  const pos: Vec3 = [0, 0, 0];
  const vel: Vec3 = [0, 0, 0];
  /** where the view points, and where it was dragged to */
  const view = { yaw: 0.1, pitch: 0.1, toYaw: 0.1, toPitch: 0.1, spin: 0.1 };
  const soft = new Float64Array(14);
  const way: Vec3 = [0, 0, 0];
  const probeAt: Vec3 = [0, 0, 0];

  const flight = {
    pos,
    quat: [0, 0, 0, 1] as Quat,
    tilt: [0, 0, 0, 1] as Quat,
    vel,
    speed: 0,
    bank: 0,
    swayX: 0,
    swayY: 0,
    afoot: false,
    bob: 0,
    steps: 0,
    thud: 0,
    landings: 0,
    lens: 0,
    target: null as Stop | null,
    progress: 0,
    among: false,
    get busy() {
      return !trip.done;
    },
  };

  /* ---------- by hand ---------- */

  const wish: Vec3 = [0, 0, 0];
  const out: Vec3 = [0, 0, 0];

  /** The walkable ground that a point is over, whatever stands there. */
  const under = (p: V): Land | undefined => {
    for (const l of lands) if (l.room(p[0], p[2]) > 0 && p[1] > l.pos[1]) return l;
    return undefined;
  };
  /** The distance kept from every surface. Whoever takes off close to something gets it bit by bit. */
  let berth = k.clearance;
  const walking = {
    land: undefined as Land | undefined,
    /** both feet on the ground */
    down: false,
    /** seconds of walking without a stop, and steps taken, in parts of a step */
    since: 0.1,
    way: 0.1,
  };
  /** Puts the visitor on their feet: standing, or about to come down. */
  const stand = (land: Land, down: boolean): void => {
    flight.afoot = true;
    walking.land = land;
    walking.down = down;
    walking.since = 0;
  };

  /** Walks, jumps and comes down for a moment as short as `h` seconds. */
  const walk = (h: number, c: Controls, land: Land): void => {
    const go = Math.min(1, Math.hypot(c.ahead, c.side));
    walking.since = go > 0.1 ? walking.since + h : 0;
    const pace = lerp(k.walk, k.run, smooth(0.7, 2.4, walking.since)) * (c.ahead < 0 ? 0.6 : 1);
    // slopes take their time
    const fast = Math.hypot(vel[0], vel[2]) + 1e-6;
    const [ux, uz] = [(vel[0] / fast) * 0.4, (vel[2] / fast) * 0.4];
    const tilt = (land.floor(pos[0] + ux, pos[2] + uz) - land.floor(pos[0] - ux, pos[2] - uz)) / 0.8;
    const share = pace / Math.max(1, Math.hypot(c.ahead, c.side)) / Math.hypot(1, 1.2 * tilt);
    const [sy, cy] = [Math.sin(view.yaw), Math.cos(view.yaw)];
    const grip = ease(h, walking.down ? k.foot : k.air);
    vel[0] += ((-sy * c.ahead + cy * c.side) * share - vel[0]) * grip;
    vel[2] += ((-cy * c.ahead - sy * c.side) * share - vel[2]) * grip;

    // the same barrier as in the air, on the map of free room
    const room = land.room(pos[0], pos[2]);
    const e = 0.3;
    // someone who came down beside the edge is brought in over it
    const nx = room > 0 ? land.room(pos[0] + e, pos[2]) - land.room(pos[0] - e, pos[2]) : land.pos[0] - pos[0];
    const nz = room > 0 ? land.room(pos[0], pos[2] + e) - land.room(pos[0], pos[2] - e) : land.pos[2] - pos[2];
    const steep = Math.hypot(nx, nz);
    if (steep > 1e-3) {
      const close = -(vel[0] * nx + vel[2] * nz) / steep - (room - k.elbow) / 0.1;
      if (close > 0) {
        vel[0] += (nx / steep) * close;
        vel[2] += (nz / steep) * close;
      }
    }
    pos[0] += vel[0] * h;
    pos[2] += vel[2] * h;

    const eyes = land.floor(pos[0], pos[2]) + EYE;
    if (walking.down && c.lift > 0) {
      walking.down = false;
      vel[1] = k.jump;
    }
    if (walking.down) {
      // steps are taken softly
      vel[1] = ((eyes - pos[1]) * ease(h, k.knee)) / h;
      pos[1] += vel[1] * h;
      walking.way += (Math.hypot(vel[0], vel[2]) * h) / k.step;
      flight.steps = Math.floor(walking.way);
      return;
    }
    vel[1] = clamp(vel[1] + ((c.lift > 0 ? k.jets : 0) - k.gravity) * h, -k.drop, k.climb);
    if (vel[1] > 0 && land.roof) {
      // one slides along what hangs overhead
      const { roof } = land;
      for (let i = 0; i < 3; i += 1) way[i] = pos[i] - land.pos[i] - roof[i];
      const far = len(way);
      const close = -dot(vel, way) / far - (far - roof[3] - 1) / k.brake;
      if (close > 0) mad(vel, vel, way, close / far);
    }
    pos[1] += vel[1] * h;
    if (pos[1] <= eyes) {
      flight.thud = -vel[1];
      // a step off something low is not a landing
      if (flight.thud > 1) flight.landings += 1;
      // the knees give way a little
      soft[DIP + 1] -= Math.min(2.6, 0.5 * Math.max(0, flight.thud));
      vel[1] = 0;
      walking.down = true;
    } else if (pos[1] - eyes > k.free - EYE) {
      flight.afoot = false;
      feel(pos);
      berth = Math.max(0, field.gap);
    }
  };

  /** Moves the visitor for a moment as short as `h` seconds. */
  const move = (h: number, c: Controls): void => {
    // over ground, or beside it and about to be over it, one comes down on it
    for (let far = 0; far <= k.stride && !flight.afoot && c.lift <= 0; far += k.stride / 2) {
      const [sy, cy] = [Math.sin(view.yaw) * far, Math.cos(view.yaw) * far];
      const p = set(probeAt, pos[0] - sy * c.ahead + cy * c.side, pos[1], pos[2] - cy * c.ahead - sy * c.side);
      const land = under(p);
      if (!land) continue;
      if (p[1] - land.floor(p[0], p[2]) < k.catch && land.room(p[0], p[2]) > k.elbow / 3) stand(land, false);
      // not over anything that stands there
      break;
    }
    if (flight.afoot) walk(h, c, walking.land!);
    else fly(h, c);
  };
  const fly = (h: number, c: Controls): void => {
    feel(pos);
    berth = Math.min(k.clearance, Math.max(berth, field.gap));
    aim(wish, view.yaw, view.pitch);
    scale(wish, wish, c.ahead);
    wish[0] += Math.cos(view.yaw) * c.side;
    wish[1] += c.lift;
    wish[2] -= Math.sin(view.yaw) * c.side;
    const much = len(wish);
    scale(wish, wish, Math.min(k.top, k.creep + k.reach * Math.max(0, field.gap)) / Math.max(1, much));
    const grip = ease(h, much > 0 ? k.rise : k.fall);
    for (let i = 0; i < 3; i += 1) vel[i] += (wish[i] - vel[i]) * grip;

    // The barrier. In the middle of a gap that is too narrow the distance has no slope, so one can leave as one came.
    norm(way, field.n);
    const close = -dot(vel, way) - (field.gap - berth) / k.brake;
    if (close > 0) mad(vel, vel, way, close * smooth(0, 0.5, len(field.n)));
    // the end of the system is a wall as well, only softer
    sub(out, pos, middle);
    const away = Math.max(1e-6, len(out));
    const leaving = dot(vel, out) / away - (limit - away) / (3 * k.brake);
    if (leaving > 0) mad(vel, vel, out, -leaving / away);
    mad(pos, pos, vel, h);
  };

  /* ---------- autopilot ---------- */

  // A trip is a Bezier curve with an ease, and with dents where it would come too close to something. Each dent has its
  // own moment and is as wide as the time to the nearer end allows, so big detours are smooth, and position, velocity
  // and acceleration at both ends stay what they are. The view makes two turns that overlap: toward the way it goes,
  // and on to the view of the stop. What the visitor drags on the way is added to that and stays.
  const from: Vec3 = [0, 0, 0];
  const to: Vec3 = [0, 0, 0];
  const rise: Vec3 = [0, 0, 0];
  const fall: Vec3 = [0, 0, 0];
  const start: Vec3 = [0, 0, 0];
  const sink: Vec3 = [0, 0, 0];
  const dents: Vec3[] = Array.from({ length: DENTS }, () => v3());
  /** when dent `j` is deepest, and the share of it that is felt at `x`, as shares of the time */
  const moment = (j: number): number => 0.08 + 0.07 * j;
  const dented = (j: number, x: number): number => {
    const at = moment(j);
    const u = (x - at) / Math.min(at, 1 - at);
    const v = Math.max(0, 1 - u * u);
    return v * v * v;
  };
  const trip = {
    span: 1.3,
    time: 0.1,
    done: true,
    /** a key that was down when the trip was asked for does not end it */
    held: false,
    /** the two turns of the view, and how much of each has been made */
    yaw1: 0.1, pitch1: 0.1, yaw2: 0.1, pitch2: 0.1, made: 0.1,
  };

  const placeAt = (o: Vec3, t: number): void => {
    const x = clamp(t / trip.span);
    const e = settle(x);
    const f = 1 - e;
    for (let i = 0; i < 3; i += 1) o[i] = f * f * f * from[i] + 3 * f * e * (f * rise[i] + e * fall[i]) + e * e * e * to[i];
    mad(o, o, start, coast(t, 1.3));
    mad(o, o, sink, coast(t, 0.4));
    for (let j = 0; j < DENTS; j += 1) mad(o, o, dents[j], dented(j, x));
  };
  /** Turns the view on to where it should be at time `t`. */
  const turnAt = (t: number): void => {
    const e = smooth(0, trip.span, t);
    // overlapped so that the sum of both rates is the ease times the whole angle, however it is split
    const a1 = Math.hypot(trip.yaw1, trip.pitch1);
    const a2 = Math.hypot(trip.yaw2, trip.pitch2);
    const a = (e * (a1 + a2)) / (a1 + Math.sqrt(a1 * a1 + (a2 * a2 - a1 * a1) * e) + 1e-9);
    const b = trip.made;
    const [one, two] = [a * (2 - a) - b * (2 - b), a * a - b * b];
    const [yaw, pitch] = [trip.yaw1 * one + trip.yaw2 * two, trip.pitch1 * one + trip.pitch2 * two];
    view.yaw += yaw;
    view.toYaw += yaw;
    view.pitch += pitch;
    view.toPitch += pitch;
    trip.made = a;
  };

  const pa: Vec3 = [0, 0, 0];
  const pb: Vec3 = [0, 0, 0];

  /** Dents the path until it is clear, from the middle outwards. Returns how much room is still missing. */
  const press = (room: number): number => {
    let worst = 1;
    for (let n = 0; n < 4 && worst > 0; n += 1) {
      for (let i = 0; i < DENTS * 6; i += 1) {
        const m = i % DENTS;
        const j = (DENTS - 1) / 2 + (m % 2 ? m + 1 : -m) / 2;
        // the tightest spot around the dent counts
        let miss = -99;
        for (let l = 0; l < 3; l += 1) {
          placeAt(pa, (moment(j) + (l - 1) * 0.023) * trip.span);
          feel(pa);
          const less = Math.min(k.berth, room + 0.4 * Math.min(dist(pa, from), dist(pa, to))) - field.gap;
          if (less <= miss) continue;
          miss = less;
          norm(way, field.n);
        }
        // a dent only ever leads away, and closes again when there is room to spare
        mad(dents[j], dents[j], way, Math.max(miss, -Math.max(0, dot(dents[j], way))));
      }
      // then walks along the whole of it, never further than half the distance to the nearest surface
      worst = 0;
      for (let t = 0; t < trip.span; ) {
        placeAt(pa, t);
        placeAt(pb, t + 1e-3);
        feel(pa);
        worst = Math.max(worst, room - field.gap);
        t += clamp((5e-4 * field.gap) / (dist(pa, pb) + 1e-6), 2e-3, 0.02);
      }
    }
    return worst;
  };

  const plan = (stop: Stop): void => {
    copy(from, pos);
    copy(to, stop.pos);
    // someone who is among the shy ones already cannot keep away from them
    flight.among = shy.some((b) => dist(b.pos, from) < b.radius + k.clearance);
    field.shells = flight.among ? open : full;
    const chord = sub(v3(), to, from);
    const length = len(chord);
    const course = norm(v3(), chord);

    // half way the view looks where it is going, unless that is behind it: then it backs away
    const yaw = wrap(yawOf(stop.dir) - view.yaw);
    const pitch = pitchOf(stop.dir) - view.pitch;
    const offYaw = wrap(yawOf(course) - view.yaw - yaw / 2);
    const offPitch = clamp(pitchOf(course), -0.8, 0.8) - view.pitch - pitch / 2;
    const share = smooth(40, 220, length) * (1 - smooth(50 * DEG, 100 * DEG, Math.hypot(offYaw, offPitch)));
    trip.yaw1 = yaw / 2 + offYaw * share;
    trip.pitch1 = pitch / 2 + offPitch * share;
    trip.yaw2 = yaw - trip.yaw1;
    trip.pitch2 = pitch - trip.pitch1;
    trip.made = 0;
    const angle = Math.hypot(trip.yaw1, trip.pitch1) + Math.hypot(trip.yaw2, trip.pitch2);
    trip.span = Math.min(k.haul, Math.max(k.haul + (k.quick - k.haul) * Math.exp(-length / k.stretch), angle / k.swing));

    let room = k.clearance;
    /** `p` + `v`, leaned away from what is close to `p` */
    const leave = (o: Vec3, p: V, v: Vec3): void => {
      feel(p);
      room = Math.min(room, field.gap);
      norm(way, field.n);
      add(o, p, mad(v, v, way, (1 - smooth(10, 40, field.gap)) * Math.max(0, 0.4 * len(v) - dot(v, way))));
    };
    // arrive from behind the final view
    leave(fall, to, scale(v3(), stop.dir, -Math.min(length * 0.35, 40)));
    leave(rise, from, scale(v3(), chord, 0.3));
    room *= 0.95;
    // the part of the motion that closes in on something has to end sooner
    scale(sink, way, Math.min(0, dot(vel, way)));
    sub(start, vel, sink);
    // straight there if that can be pressed clear, or else past one of the sides
    const right = set(v3(), Math.cos(view.yaw), 0, -Math.sin(view.yaw));
    const up = v3(0, 1, 0);
    for (const side of [v3(), up, right, scale(v3(), right, -1), scale(v3(), up, -1), v3()]) {
      dents.forEach((f, j) => scale(f, side, j === (DENTS - 1) / 2 ? length / 2 + 60 : 0));
      if (press(room) <= 0) return;
    }
  };

  const goTo = (stop: Stop, o: { instant?: boolean } = {}): void => {
    trip.held = true;
    berth = k.clearance;
    if (o.instant) place(stop.pos, stop.dir, stop.foot);
    else {
      plan(stop);
      field.shells = near;
      trip.done = false;
      trip.time = 0;
      flight.afoot = false;
    }
    flight.target = stop;
    flight.progress = o.instant ? 1 : 0;
  };

  const met = { at: v3(), far: 0.1, thing: false } as Met;
  const meets = (dir: V, most: number): Met | undefined => {
    let over = false;
    for (let far = 0.5; far < most; far += clamp(far * 0.03, 0.2, 1)) {
      const p = mad(met.at, pos, dir, far);
      const land = under(p);
      if (!land) continue;
      const high = p[1] - land.floor(p[0], p[2]);
      if (high > 0) over = true;
      else if (!over) continue;
      met.thing = high > 0 && land.room(p[0], p[2]) <= 0.1;
      // walls are on the map of free room, how high they go is known to the body
      if (met.thing && high > 2.3) {
        const body = bodies.find((b) => b.id === land.id);
        met.thing = !!body && dist(p, body.pos) < body.ground(norm(way, sub(way, p, body.pos)));
      }
      if (high > 0 && !met.thing) continue;
      met.far = far;
      met.land = land;
      return met;
    }
    return undefined;
  };
  /** The place to stand nearest to something that was met. */
  const before = ({ at, land }: Met, dir: V): Vec3 => {
    const spot = v3(at[0], 0, at[2]);
    for (let i = 0; i < 24 && land.room(spot[0], spot[2]) < k.elbow + 0.3; i += 1) {
      const nx = land.room(spot[0] + 0.3, spot[2]) - land.room(spot[0] - 0.3, spot[2]);
      const nz = land.room(spot[0], spot[2] + 0.3) - land.room(spot[0], spot[2] - 0.3);
      // back toward the visitor where the map says nothing
      const l = Math.hypot(nx, nz);
      spot[0] += l > 1e-3 ? (nx / l) * 0.2 : -dir[0] * 0.2;
      spot[2] += l > 1e-3 ? (nz / l) * 0.2 : -dir[2] * 0.2;
    }
    spot[1] = land.floor(spot[0], spot[2]) + EYE;
    return spot;
  };

  const glide = (dir: V): void => {
    const hit = meets(dir, 90);
    // the view keeps its heading and comes back toward the horizon
    if (hit) return goTo({ id: '', pos: before(hit, dir), dir: aim(v3(), view.yaw, view.pitch * k.tip), foot: true });
    feel(pos);
    const most = Math.min(k.top * 1.5, k.hop + k.leap * Math.max(0, field.gap));
    let far = 0;
    // feels its way along the line, and stops short of the first thing on it
    while (far < most) {
      mad(probeAt, pos, dir, far);
      feel(probeAt);
      const free = field.gap - k.short;
      if ((free < 0.5 && dot(field.n, dir) < 0) || dist(probeAt, middle) > limit) break;
      far += clamp(free * 0.7, 0.5, 12);
    }
    goTo({ id: '', pos: mad(v3(), pos, dir, Math.min(far, most)), dir: aim(v3(), yawOf(dir), pitchOf(dir) * k.tip) });
  };

  /* ---------- both ---------- */

  /** Puts the visitor somewhere, at rest. */
  const place = (p: V, dir: V, foot = false): void => {
    copy(pos, p);
    norm(way, dir);
    view.yaw = view.toYaw = yawOf(way);
    view.pitch = view.toPitch = pitchOf(way);
    view.spin = 0;
    const land = foot ? under(pos) : undefined;
    flight.afoot = !!land;
    if (land) stand(land, true);
    // never start inside the ground
    for (let i = 0; i < 40 && !land; i += 1) {
      feel(pos);
      if (field.gap > k.clearance - 0.01) break;
      mad(pos, pos, norm(way, field.n), k.clearance - field.gap);
    }
    set(vel, 0, 0, 0);
    soft.fill(0);
    trip.done = true;
    flight.target = null;
    flight.progress = 0;
    face();
  };
  const face = (): void => {
    const [sy, cy, sp, cp] = [Math.sin(view.yaw / 2), Math.cos(view.yaw / 2), Math.sin(view.pitch / 2), Math.cos(view.pitch / 2)];
    const q = flight.quat;
    q[0] = cy * sp;
    q[1] = sy * cp;
    q[2] = -sy * sp;
    q[3] = cy * cp;
    qmul(flight.tilt, q, qaxis(flight.tilt, AXES[2], -flight.bank));
  };

  const step = (dt: number, c: Controls): void => {
    if (!(dt > 0)) return;
    const [yaw0, pitch0] = [view.yaw, view.pitch];
    const moving = c.ahead !== 0 || c.side !== 0 || c.lift !== 0;
    trip.held = trip.held && moving;
    if (flight.target && moving && !trip.held) {
      // the visitor takes over, and keeps the speed they have
      flight.target = null;
      flight.progress = 0;
      trip.done = true;
    }

    // the view: what was dragged, plus the turn of a key
    view.spin += (c.turn * k.turn - view.spin) * ease(dt, k.turnEase);
    view.toYaw += c.lookX - view.spin * dt;
    view.toPitch = clamp(view.toPitch + c.lookY, -k.steepest, k.steepest);
    view.yaw += (view.toYaw - view.yaw) * ease(dt, k.look);
    view.pitch += (view.toPitch - view.pitch) * ease(dt, k.look);

    if (!flight.target || (trip.done && flight.afoot)) {
      const n = Math.ceil(dt * 120 - 1e-6);
      for (let i = 0; i < n; i += 1) move(dt / n, c);
    } else if (!trip.done) {
      trip.time = Math.min(trip.span, trip.time + dt);
      placeAt(pos, trip.time);
      placeAt(pa, trip.time + 1e-4);
      scale(vel, sub(vel, pa, pos), 1e4);
      turnAt(trip.time);
      flight.progress = settle(clamp(trip.time / trip.span));
      if ((trip.done = trip.time >= trip.span)) {
        const land = flight.target.foot ? under(pos) : undefined;
        if (land) {
          stand(land, true);
          flight.thud = 2;
          flight.landings += 1;
          soft[DIP + 1] -= 1;
        }
        set(vel, 0, 0, 0);
      }
    }

    // everything that only dresses the view
    const share = Math.min(1, len(vel) / k.top);
    follow(soft, SPEED, share, 0.1, dt);
    follow(soft, LENS, share * k.lens, 0.35, dt);
    const [right, up] = [(yaw0 - view.yaw) / dt, (view.pitch - pitch0) / dt];
    const lean = flight.afoot ? 0 : k.bank * lerp(k.still, 1, smooth(0, 0.3, share));
    follow(soft, BANK, clamp(right / k.turn, -1, 1) * lean, k.bankEase, dt);
    follow(soft, DIP, 0, 0.09, dt);
    follow(soft, TREAD, flight.afoot && walking.down ? Math.min(1, Math.hypot(vel[0], vel[2]) / k.walk) : 0, 0.12, dt);
    follow(soft, SWAY_X, clamp(right * 0.08, -0.12, 0.12), 0.1, dt);
    follow(soft, SWAY_Y, clamp(up * 0.08, -0.12, 0.12), 0.1, dt);
    flight.speed = soft[SPEED];
    flight.lens = soft[LENS];
    flight.bank = soft[BANK];
    flight.swayX = soft[SWAY_X];
    flight.swayY = soft[SWAY_Y];
    // highest in the middle of a step
    flight.bob = soft[DIP] - soft[TREAD] * k.bob * Math.cos(walking.way * TAU);
    face();
  };

  place([0, 0, 0], [0, 0, -1]);
  return Object.assign(flight, { step, goTo, glide, place, meets });
};

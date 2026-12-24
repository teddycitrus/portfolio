// The world on screen: loads it, keeps it moving, and draws it from wherever the visitor is.
import type { Body, Stop } from './flight.ts';
import { move } from './gl/motion.ts';
import { type Camera, type Item, Renderer, itemsOf } from './gl/renderer.ts';
import { makeStars } from './gl/stars.ts';
import { breath, loadWorld } from './gl/world.ts';
import { type John, createJohn } from './john.ts';
import { type Land, landOf } from './land.ts';
import { PLACES, type Place, RING, SUN, placeOf, ringAt } from './layout.ts';
import { type V, type Vec3, TAU, add, clamp, copy, dist, dot, ease, len, mad, norm, scale, smooth, sub, v3 } from './math.ts';
import { type Suit, createSuit } from './suit.ts';
import type { Head } from './world.ts';
import file from './world.bin';

export interface StopAt extends Stop {
  place: string;
  /** the landmark itself, wherever it is by now, and how far from it the stop is */
  look: Vec3;
  far: number;
  /** middle and radius of the ball that stands for it: pointed at to go there, with its name over it */
  mark: Vec3;
  wide: number;
  /** turn of the ring at which the stop has a free view */
  turn?: number;
}
export interface Hull extends Body {
  place: string;
}

/** A body with what belongs to it and where that was made. One with an `angle` goes round on the ring. */
interface Load {
  body: number;
  place: Place;
  angle?: number;
  hulls: { hull: Hull; pos: Vec3 }[];
  stops: { stop: StopAt; pos: Vec3; look: Vec3; mark: Vec3 }[];
}

/** From John's feet to the middle of everything the figure and its ball do. */
const MIDDLE: Vec3 = [0, 1.5, 0];
/** Hulls thinner than this never hide what is behind them for long. */
const THICK = 11;
const CRUISE = 360 / RING.period;
/** Scratch space, so that nothing is made anew for every frame. */
const off = v3();
const by = v3();
const at = v3();

/** Ground distance along a direction from a baked map, with a value between neighbouring cells. */
const groundOf = (map: Uint8Array, rows: number, low: number, high: number) => {
  const cols = rows * 2;
  const k = (high - low) / 255;
  return (d: V): number => {
    const r = clamp((Math.asin(clamp(d[1], -1, 1)) / Math.PI + 0.5) * rows - 0.5, 0, rows - 1.001);
    const c = (Math.atan2(d[2], d[0]) / TAU + 0.5) * cols - 0.5 + cols;
    const r0 = Math.floor(r);
    const c0 = Math.floor(c);
    const [u, v] = [c - c0, r - r0];
    const at = (row: number, col: number): number => map[row * cols + (col % cols)];
    return low + k * ((at(r0, c0) * (1 - u) + at(r0, c0 + 1) * u) * (1 - v) + (at(r0 + 1, c0) * (1 - u) + at(r0 + 1, c0 + 1) * u) * v);
  };
};

export class Stage {
  readonly r: Renderer;
  /** set once the worlds are on the GPU */
  ready = false;
  stops: StopAt[] = [];
  hulls: Hull[] = [];
  /** those that hide what is behind them; one can look through the station */
  private walls: Hull[] = [];
  /** where one can walk */
  lands: Land[] = [];
  /** balls all along the ring, for trips to keep clear of whatever is where by then */
  ring: Body[] = [];
  /** what the visitor sees of themselves */
  suit: Suit | undefined;
  /** the visitor asked for less motion */
  calm = false;
  private figure: John | undefined;
  private lamp: Item | undefined;
  private readonly loads: Load[] = [];
  private readonly made = PLACES.map((p) => [...p.pos] as Vec3);
  /** how far the ring has turned since it was made, in degrees, and how fast it goes */
  private turned = 0;
  private rate = CRUISE;
  private seenFor = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.r = new Renderer(canvas);
    this.r.sunPos = [...SUN];
    this.r.deep = 1;
    this.r.dust = [
      { drift: v3(), box: 70, amount: 0, count: 260 },
      { drift: v3(), box: 420, amount: 0, count: 700 },
    ];
  }

  /** Resolves when the sky can be drawn; the worlds follow on their own. */
  async open(): Promise<void> {
    const world = loadWorld(file);
    world.catch(() => undefined);
    await this.r.compiled();
    this.r.uploadStars(makeStars());
    this.loaded = world.then(async (w) => {
      const { r } = this;
      const head = w.head as unknown as Head;
      r.upload(w);
      await breath();
      r.bodies = [...head.bodies];
      for (const [i, b] of head.bodies.entries()) r.items.push(...itemsOf(w.chunks.slice(...b.chunks), i, b.pos));
      const part = (name: string): Item | undefined => r.items.find((i) => i.chunk.name === name);
      this.lamp = part('contact-lamp');
      const [john, ball] = [part('john'), part('john-ball')];
      if (john && ball) {
        this.figure = createJohn(john, ball);
        r.figure = { body: john.body, items: [john, ball], pos: v3(), reach: 1.65, deep: 9 };
      }
      this.suit = createSuit(r, w.chunks.slice(...head.suit));
      r.castShadows();
      this.stops = head.stops.map((s) => ({ ...s, far: dist(s.pos, s.look), mark: [s.mark[0], s.mark[1], s.mark[2]], wide: s.mark[3] }));
      this.lands = head.lands.map((l) => landOf(l, w.blobs[`floor-${l.id}`], w.blobs[`room-${l.id}`], placeOf(l.id).pos));
      this.hulls = head.hulls.map(({ map, ...h }) => ({ ...h, ground: map ? groundOf(w.blobs[`ground-${h.id}`], map.rows, map.low, map.high) : () => h.radius }));
      this.walls = this.hulls.filter((h) => h.radius >= THICK && h.place !== 'experience');
      for (const [body, { angle }] of head.bodies.entries()) {
        const stops = this.stops.filter((_, i) => head.stops[i].body === body);
        const hulls = this.hulls.filter((_, i) => head.hulls[i].body === body);
        this.loads.push({
          body,
          place: placeOf(hulls[0].place),
          angle,
          hulls: hulls.map((hull) => ({ hull, pos: [...hull.pos] })),
          stops: stops.map((stop) => ({ stop, pos: [...stop.pos], look: [...stop.look], mark: [...stop.mark] })),
        });
      }
      this.ready = true;
    });
  }
  loaded: Promise<void> = new Promise(() => undefined);

  /** Phones take the graphics card away from tabs in the background. Once it is back, everything goes onto it again. */
  async revive(): Promise<void> {
    const { r } = this;
    r.compile();
    const [w] = await Promise.all([loadWorld(file), r.compiled()]);
    r.uploadStars(makeStars());
    r.upload(w);
    // shadows are cast where things were made and go along with them from there
    for (const { body } of this.loads) r.carry(body, v3());
    r.castShadows();
    for (const l of this.loads) this.carry(l);
    r.gone = false;
  }

  /**
   * Takes the worlds on the ring a little further round. They go on for ever, or `to` a turn where they come to rest, or
   * to a halt where they are.
   */
  orbit(dt: number, to: number | 'on' | 'halt' = 'on', instant = false): void {
    if (typeof to === 'number') {
      // the short way, picking up and losing speed like something heavy
      const gap = -this.left(to);
      const tau = 0.38;
      const e = instant ? 0 : Math.exp(-dt / tau);
      const push = (this.rate + gap / tau) * dt;
      const goal = this.turned - gap;
      this.turned = goal + (gap + push) * e;
      this.rate = instant ? 0 : (this.rate - push / tau) * e;
    } else {
      this.rate += ((to === 'on' ? CRUISE : 0) - this.rate) * ease(dt, to === 'on' ? 1.5 : 0.4);
      this.turned += this.rate * dt;
      if (dt && Math.abs(this.rate) < 1e-3) return;
    }
    for (const l of this.loads) if (l.angle !== undefined) this.carry(l);
  }
  /** Puts a body and all that belongs to it where its place is now, and on the ring where that has turned to. */
  private carry({ body, place, angle, hulls, stops }: Load): void {
    sub(off, place.pos, this.made[PLACES.indexOf(place)]);
    copy(by, off);
    if (angle !== undefined) sub(by, add(by, by, ringAt(at, angle + this.turned)), ringAt(at, angle));
    this.r.carry(body, by);
    for (const h of hulls) add(h.hull.pos, h.pos, by);
    // a landmark was made to be looked at in the slot
    if (angle !== undefined) sub(by, add(by, by, ringAt(at, angle)), ringAt(at, RING.slot));
    for (const s of stops) {
      add(s.stop.pos, s.pos, off);
      add(s.stop.look, s.look, by);
      add(s.stop.mark, s.mark, by);
    }
  }
  /** Moves the places to where they suit a tall screen or a wide one. */
  arrange(tall: boolean): void {
    PLACES.forEach((p, i) => copy(p.pos, tall ? p.tall : this.made[i]));
    for (const l of this.loads) this.carry(l);
    // with a margin, as the balls leave dents between them
    const thick = 5 + Math.max(...this.loads.filter((l) => l.angle !== undefined).flatMap((l) => l.hulls.map((h) => h.hull.radius)));
    this.ring = Array.from({ length: 24 }, (_, i) => ({ id: '', pos: add(v3(), placeOf('projects').pos, ringAt(v3(), i * 15)), radius: thick, top: thick, ground: () => thick }));
  }
  /** John waves again to someone who clicks on that part of the world. */
  greet(stop: string): void {
    if (stop === 'about-hello') this.figure?.greet();
  }
  /** How far along a line of sight John stands, or Infinity. */
  john(eye: V, dir: V): number {
    const { figure } = this.r;
    if (!figure) return Infinity;
    const [x, z] = [figure.items[0].pos[0] - eye[0], figure.items[0].pos[2] - eye[2]];
    const flat = Math.hypot(dir[0], dir[2]) + 1e-6;
    const far = (x * dir[0] + z * dir[2]) / flat;
    const high = eye[1] + (far / flat) * dir[1] - figure.items[0].pos[1];
    return far > 0 && Math.abs(x * dir[2] - z * dir[0]) / flat < 0.45 && high > 0 && high < 1.95 ? far / flat : Infinity;
  }
  /** Is the landmark of a stop where the stop looks, or still on its way there? */
  there(s: StopAt): boolean {
    return dist(s.look, mad(at, s.pos, s.dir, s.far)) < 12;
  }
  /** Degrees the ring still has to go to `turn`, the short way. */
  private left(turn: number): number {
    const d = (((turn - this.turned) % 360) + 540) % 360;
    return d - 180;
  }

  /** `vel` is the visitor's movement in units a second, `rush` how much of the long streaks of the launch to show. */
  render(cam: Camera, vel: V, rush: number, time: number, dt: number): void {
    const { r } = this;
    const eye = cam.pos;
    if (this.ready) {
      this.seenFor += dt;
      r.deep = 1 - 0.74 * smooth(0, 0.7, this.seenFor);
      this.air(eye);
      if (this.lamp) this.lamp.visible = time % 2.4 < 1.5;
      move(r.items, time, eye);
      const { figure } = r;
      if (figure && figure.items[0].far < 200) {
        this.figure!.step(time, dt, eye, this.calm);
        // high enough to have the ball in it at its highest
        add(figure.pos, figure.items[0].pos, MIDDLE);
      }
    }
    const speed = Math.hypot(vel[0], vel[1], vel[2]);
    const calm = 1 - 0.55 * r.air.amount;
    const near = r.dust[0];
    const far = r.dust[1];
    scale(near.drift, vel, 0.034);
    near.amount = (0.16 + 0.5 * smooth(4, 90, speed)) * calm * (1 - rush);
    scale(far.drift, vel, 0.05);
    far.amount = rush * 0.9;
    r.time = time;
    r.draw(cam);
  }

  /** Mixes in the sky of the world the visitor is close to. It lies over the level top and thins out under it. */
  private air(eye: V): void {
    const a = this.r.air;
    a.amount = 0;
    a.body = -1;
    for (const p of PLACES) {
      if (!p.air) continue;
      const far = dist(eye, p.pos);
      const over = far - p.radius;
      if (over > p.air.height) continue;
      copy(a.low, p.air.low);
      copy(a.mid, p.air.mid);
      copy(a.top, p.air.top);
      const deep = (1 - smooth(0.3 * p.air.height, p.air.height, over)) * smooth(-0.35, 0.25, (eye[1] - p.pos[1]) / far);
      a.thin = 1.5 * (1 - deep);
      a.amount = smooth(0, 0.5, deep);
      a.haze = p.air.haze;
      a.body = this.r.bodies.findIndex((b) => b.id === p.id);
    }
  }

  /**
   * Can the visitor see this point, or is something big in the way? What the point is part of does not count, nor does
   * anything of the place `own`.
   */
  clear(eye: V, p: V, own = ''): boolean {
    const way = sub(by, p, eye);
    const long = len(way);
    for (const h of this.walls) {
      if (h.place === own) continue;
      const o = sub(at, h.pos, eye);
      const t = clamp(dot(o, way) / (long * long));
      const pass = len(mad(o, o, way, -t));
      if (h.top <= h.radius) {
        if (pass < h.radius * 0.94 && dist(p, h.pos) > h.radius * 1.05) return false;
        continue;
      }
      if (pass > h.top) continue;
      // measured ground: walk along the line of sight, up to just before the thing itself
      const end = Math.max(0, long - 9);
      for (let s = 3; s < end; s += 3) {
        for (let i = 0; i < 3; i += 1) at[i] = eye[i] + (way[i] * s) / long - h.pos[i];
        const r = len(at);
        if (r < h.top && r < h.ground(norm(at, at)) - 1) return false;
      }
    }
    return true;
  }
}

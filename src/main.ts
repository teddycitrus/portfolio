// Starts the site and runs it: one loop, one state, no scenes to switch.
import { type Score, createScore } from './audio/index.ts';
import { type Flight, TUNING, createFlight } from './flight.ts';
import { createInput } from './input.ts';
import { PLACES, type PlaceId, offRing, placeOf, together } from './layout.ts';
import { type Quat, type Vec3, AXES, DEG, clamp, copy, dist, dot, ease, len, lerp, norm, qaxis, qmul, rotate, smooth, sub, unrotate, v3 } from './math.ts';
import { createPage } from './page.ts';
import { Stage, type StopAt } from './stage.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)');

/** Where the opening picture is taken from, on the way in. */
const AFAR = 620;
/** Speed through empty space while the worlds are still loading; the dust repeats every WRAP units. */
const CRUISE = 420;
const WRAP = 420;
const ARRIVE = 2.4;
/** The worlds on the ring keep still while the visitor is this close to their way. */
const ROOM = 30;
/** How far off the ground can be pointed at to go there. */
const WALK = 90;
/** Where the visitor arrives: far enough out for every world and its name to be on the screen. Tall ones have an arrangement of their own. */
const home: Vec3 = [0, 0, 0];
let tall = false;
/** Half the height of the picture at distance 1. Tall screens look at more of it, or landmarks would not fit the width. */
let wide = 1;
const settle = (): void => {
  const [w, h] = [innerWidth, innerHeight];
  tall = w < h * 0.9;
  wide = Math.tan(30 * DEG) * clamp((0.62 * h) / w, 1, 1.5);
  // half the width of it all and how far off that is; how high the highest name hangs and how much further off; the
  // pixels that buttons and menu take from the height
  const [span, off, high, more] = tall ? [165, 285, 218, 45] : [335, 360, 84, -104];
  const bars = w > 760 ? 192 : 252;
  const need = Math.max((span * h) / w, (high * h) / Math.max(h - bars, 100) - more * wide) / wide;
  home[2] = Math.max(0, need - off);
};
settle();

let stage: Stage | null = null;
let flight: Flight | null = null;
let score: Score | null = null;
let state: 'gate' | 'launch' | 'fly' = 'gate';
/** the sheet with all the words is open; the world goes on behind it */
let reading = false;
/** the stop whose panel is open, and the one the visitor is on the way to */
let docked: StopAt | null = null;
let going: StopAt | null = null;
/** where the visitor was when the panel opened, and the number of the last stop that was, -1 before the first */
const berth: Vec3 = [0, 0, 0];
let seen = -1;
/** the place the visitor is at, if any */
let here: PlaceId | '' = '';
/** asked for before anything could be reached */
let wish: string | null = null;
let focusNext = false;
/** closed by hand here: do not open it again until the visitor has moved on */
let shut: StopAt | null = null;
/** the visitor has been moving by hand since the last trip, and for how long they have rested now */
let steered = false;
let rested = 0;

/* ---------- the way in ---------- */

const way = { left: AFAR, speed: 0, from: 0, v0: 0, t: -1 };
let since = 0;

const start = (): void => {
  if (state !== 'gate') return;
  state = 'launch';
  since = 0;
  root.classList.remove('gate');
  page.attend();
  score ??= createScore(!page.loud, still);
  score.start();
  score.sfx('launch');
  // the few pictures there are arrive while the visitor does
  for (const s of page.stops) page.warm(s.id);
};

/** Is there nothing on the move, so that a late frame is not seen? */
const still = (): boolean => state === 'gate' || reading || (state === 'fly' && !flight?.busy);

/** Moves the launch along; true once the visitor has arrived. */
const launch = (dt: number): boolean => {
  if (way.t < 0) {
    if (!flight) {
      // nothing to arrive at yet: keep going through the dust
      way.speed += (CRUISE - way.speed) * ease(dt, 0.4);
      way.left -= way.speed * dt;
      while (way.left < AFAR) way.left += WRAP;
      return false;
    }
    [way.t, way.from, way.v0] = [0, way.left, way.speed];
    if (wish) visit(wish, focusNext);
  }
  way.t += dt;
  const t = Math.min(1, way.t / ARRIVE);
  const before = way.left;
  way.left = calm.matches ? 0 : (1 + 2 * t) * (1 - t) ** 2 * way.from - t * (1 - t) ** 2 * ARRIVE * way.v0;
  way.speed = (before - way.left) / dt;
  return t >= 1 || calm.matches;
};

/* ---------- places ---------- */

const stopAt = (id: string): StopAt | undefined => stage?.stops.find((s) => s.id === page.find(id)?.id);

/** Takes the visitor to a stop, or to the first stop of a place; an empty name is the view they arrived at. */
const visit = (id: string, focus = false): void => {
  if (!flight || state === 'gate') {
    wish = id;
    focusNext = focus;
    return;
  }
  const s = id ? stopAt(id) : undefined;
  if (id && !s) return;
  if (s && docked === s) return page.show(s.id, focus);
  if (s && going === s) return;
  undock();
  shut = null;
  steered = false;
  focusNext = focus;
  going = s ?? null;
  if (s) score?.sfx('travel');
  else note(null);
  flight.goTo(s ?? { id: '', pos: [...home], dir: v3(0, 0, -1) }, { instant: calm.matches });
};

const dock = (s: StopAt): void => {
  docked = s;
  going = null;
  steered = false;
  // the panel opens a moment before the trip is over
  copy(berth, flight!.target?.pos ?? flight!.pos);
  seen = stage!.stops.indexOf(s);
  page.show(s.id, focusNext);
  focusNext = false;
  score?.sfx('dock');
  note(s.id);
};
const undock = (): void => {
  if (!docked) return;
  shut = docked;
  docked = null;
  page.show(null);
  score?.sfx('undock');
};
/** Puts the panel away and stays, for a look round. */
const close = (): void => {
  undock();
  note(null);
};

/** On to the next stop of the group, or back to the one before; a place the visitor has flown to by hand comes first. */
const turnPage = (by: number): void => {
  if (!stage?.ready || state !== 'fly') return;
  const { stops } = stage;
  const now = going ?? docked;
  if (!now && here && stops[seen]?.place !== here) return visit(here);
  // out in the open the tour goes on where it was left, and begins again after the last stop
  if (!now && !here) return void (by > 0 && visit(stops[(seen + 1) % stops.length].id));
  const i = now ? stops.indexOf(now) : seen;
  const to = stops[i + by];
  if (to && together(to.place, stops[i].place)) visit(to.id);
};

/* ---------- address bar ---------- */

const parse = (): { read: boolean; id: string | null } => {
  const [a = '', b] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'read') return { read: true, id: b && page.known.has(b) ? b : null };
  return { read: false, id: b && page.known.has(b) ? b : page.known.has(a) ? a : null };
};
const address = (id: string | null, open: boolean): string => {
  if (open) return id ? `#/read/${id}` : '#/read';
  const s = id ? page.known.get(id) : undefined;
  return !s ? location.pathname + location.search : s.id === s.place ? `#/${s.id}` : `#/${s.place}/${s.id}`;
};
let noted: { place: string | null; read: boolean } = { place: null, read: false };
/** Keeps the address and the title in step. A new place is a new step back, a new stop is not. */
const note = (id: string | null): void => {
  const place = id ? page.known.get(id)!.place : null;
  const url = address(id, reading);
  if (noted.place !== place || noted.read !== reading) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
  noted = { place, read: reading };
  page.title(id, reading);
};
window.addEventListener('popstate', () => {
  const r = parse();
  noted = { place: r.id ? page.known.get(r.id)!.place : null, read: r.read };
  page.title(r.id, r.read);
  if (r.read) return reading ? page.scroll(r.id, false) : read(true, r.id);
  const was = reading;
  if (was) read(false);
  // the place is already noted, so arriving there adds no step; closing the sheet leaves the visitor where they are
  if (r.id || !was) visit(r.id ?? '');
});

/* ---------- reading ---------- */

const read = (open: boolean, id: string | null = null): void => {
  reading = open;
  input.release();
  page.read(open, id);
};

const page = createPage({
  go: (id, focus) => {
    if (!stage || reading) {
      page.scroll(id || null, true);
      return;
    }
    score?.sfx('select');
    visit(id, focus);
    start();
  },
  near: () => {
    if (state === 'fly') score?.sfx('hover');
  },
  // the cross leads back out to where everything is in view; whoever stands on the ground stays there, to walk about
  close: () => (flight?.afoot ? close() : visit('')),
  read: (open) => {
    // whoever puts the sheet away with a click has seen enough of the opening screen
    start();
    read(open, open ? (docked?.id ?? null) : null);
    note(docked?.id ?? null);
  },
  sound: (on) => score?.setMuted(!on),
  duck: (on) => score?.duck(on),
});

const input = createInput(canvas, {
  active: () => state === 'fly' && !reading,
  tap: (x, y) => {
    const hit = pick(x, y);
    if (hit && hit === docked?.id) return stage!.greet(hit);
    if (hit) {
      score?.sfx('select');
      return visit(hit);
    }
    if (docked) return close();
    // the second half of a double click must not call off the trip
    if (going || !flight || calm.matches) return;
    shut = null;
    flight.glide(ray(x, y));
  },
  step: turnPage,
});
const gate = document.getElementById('gate')!;
gate.addEventListener('click', (e) => {
  start();
  if ((e.target as Element).id === 'skim') {
    read(true);
    note(null);
  }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (reading && stage) {
      read(false);
      note(docked?.id ?? null);
    } else if (state === 'fly') {
      if (docked && flight?.afoot) close();
      else visit('');
    }
    return;
  }
  // any plain key starts
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key);
  if (state === 'gate' && !reading && stage && plain && !document.activeElement?.matches('a, button')) start();
});

/* ---------- the loop ---------- */

const cam = { pos: v3(), quat: [0, 0, 0, 1] as [number, number, number, number], fov: 60 * DEG, shiftX: 0, shiftY: 0 };
const vel: Vec3 = [0, 0, 0];
const spot: Vec3 = [0, 0, 0];
const ahead: Vec3 = [0, 0, -1];
let last = 0;
let raf = 0;
let clock = 0;
let beat = 0;
let odd = false;

const frame = (now: number): void => {
  raf = 0;
  if (!stage || document.hidden) return;
  raf = requestAnimationFrame(frame);
  // only the edges of the world show behind the sheet: every other picture will do
  if (reading && (odd = !odd)) return;
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  govern(now - last);
  last = now;
  clock += dt;
  since += dt;

  if (flight) {
    input.update(dt, (2 * Math.tan(cam.fov / 2)) / innerHeight);
    if (state === 'fly' || (state === 'launch' && flight.target)) flight.step(dt, input.controls);
    // whoever asked for less motion gets a view that neither leans nor bobs
    const view = calm.matches ? flight.quat : flight.tilt;
    for (let i = 0; i < 4; i += 1) cam.quat[i] = view[i];
    peek(dt, flight);
    copy(vel, flight.vel);
  }
  copy(cam.pos, flight?.pos ?? home);
  if (flight && !calm.matches) cam.pos[1] += flight.bob;
  if (state === 'gate') {
    way.left = AFAR + 14 * Math.sin(clock * 0.12);
    vel[2] = -3;
  } else if (state === 'launch') {
    if (launch(dt)) {
      state = 'fly';
      way.left = way.speed = 0;
      score?.sfx('arrive');
    }
    vel[2] -= way.speed;
  }
  cam.pos[2] += way.left;

  if (state !== 'gate') travel(dt);
  else stage.orbit(dt, calm.matches ? 'halt' : 'on');
  look(dt);
  if (flight) dress(dt, now / 1000, flight);
  stage.calm = calm.matches;
  // moving parts read the page's own clock, as the music does, so the metronome keeps time with it
  stage.render(cam, vel, smooth(130, 380, way.speed), now / 1000, dt);
  if (!reading) label();
  if ((beat += dt) > 0.1) {
    beat = 0;
    score?.update(weights, flight?.speed ?? 0);
  }
};
/**
 * A glance at the edge of the screen the mouse is near, for whoever floats or flies about. It turns the eyes, not the
 * course: right and up in radians, on the way and where the view is, and level again once the mouse leaves the edge.
 */
const glance = { toX: 0, toY: 0, x: 0, y: 0 };
const PEEK = { x: 3 * DEG, y: 2 * DEG, from: 0.7, soft: 0.2 };
const nod: Quat = [0, 0, 0, 1];
const edge = (at: number, size: number): number => {
  const off = (at / size) * 2 - 1;
  return Math.sign(off) * smooth(PEEK.from, 1, Math.abs(off));
};
const peek = (dt: number, f: Flight): void => {
  const loose = state === 'fly' && !docked && !going && !reading && !f.afoot && !calm.matches;
  const m = loose ? input.mouse : null;
  const k = calm.matches ? 1 : ease(dt, PEEK.soft);
  // a drag has the view in hand
  if (!m || !input.dragging) {
    glance.toX += ((m ? edge(m.x, innerWidth) * PEEK.x : 0) - glance.toX) * k;
    glance.toY += ((m ? edge(m.y, innerHeight) * -PEEK.y : 0) - glance.toY) * k;
  }
  glance.x += (glance.toX - glance.x) * k;
  glance.y += (glance.toY - glance.y) * k;
  qmul(cam.quat, qaxis(nod, AXES[1], -glance.x), cam.quat);
  qmul(cam.quat, cam.quat, qaxis(nod, AXES[0], glance.y));
};
/** Moves the visitor's own arms, and lets the jets and the ground be heard. */
let [bursts, landings] = [0, 0];
const dress = (dt: number, time: number, f: Flight): void => {
  const suit = stage?.suit;
  if (!suit) return;
  suit.step(dt, time, cam, f, input.controls, docked ? 0 : 1 - free.h / innerHeight, state !== 'fly' || !!docked || reading || f.afoot, calm.matches);
  if (suit.bursts !== bursts && !going) score?.sfx('jet');
  if (f.landings !== landings && !f.target) score?.sfx('land');
  [bursts, landings] = [suit.bursts, f.landings];
};
/** how much of the music belongs to each place */
const weights = { about: 0, experience: 0, projects: 0, awards: 0, contact: 0 };

/** How far away a place is, as a share of the distance at which one is no longer there. */
const near = (p: (typeof PLACES)[number]): number => {
  if (p.id !== 'projects') return dist(flight!.pos, p.pos) / (p.radius * 1.6 + 50);
  // this place is wherever its worlds are
  let least = Infinity;
  for (const h of stage!.hulls) if (h.place === p.id) least = Math.min(least, dist(flight!.pos, h.pos) / (h.radius * 1.6 + 50));
  return least;
};
/** Opens and closes the panel as the visitor comes and goes. */
const travel = (dt: number): void => {
  if (!flight || !stage) return;
  here = '';
  let nearest = 1;
  for (const p of PLACES) {
    const n = near(p);
    if (n < nearest) [nearest, here] = [n, p.id];
    weights[p.id] = 0;
  }
  if (here) weights[here] = 1 - smooth(0.72, 1, nearest);
  round(dt);
  if (going) {
    if (flight.target !== going) going = null;
    else if (flight.progress > 0.9 && stage.there(going)) dock(going);
  }
  if (docked && !flight.target && dist(flight.pos, berth) > 6) close();
  if (shut && dist(flight.pos, berth) > 12) shut = null;
  hints(dt);

  // going up to something and coming to rest in front of it opens it; looking round from there does not
  steered ||= input.controls.ahead !== 0 || input.controls.side !== 0;
  rested = steered && !docked && !going && !flight.busy && len(flight.vel) < (flight.afoot ? 0.6 : 5.5) && !input.dragging ? rested + dt : 0;
  if (rested > 0.4 && state === 'fly') {
    rotate(ahead, [0, 0, -1], flight.quat);
    for (const s of stage.stops) {
      const d = sub(spot, s.mark, flight.pos);
      const l = Math.hypot(d[0], d[1], d[2]);
      if (s === shut || l > Math.max(s.far * 1.45, s.wide * 2) || dot(d, ahead) < 0.86 * l || !stage.clear(flight.pos, s.mark, s.place)) continue;
      dock(s);
      break;
    }
  }
};

/** Keeps the worlds on the ring going, out of the visitor's way, and in their place when one of them is visited. */
const middle = placeOf('projects').pos;
const round = (dt: number): void => {
  if (!flight || !stage) return;
  const s = going ?? (flight.target === docked ? docked : null);
  if (offRing(sub(spot, flight.pos, middle)) < ROOM || (flight.busy && flight.among)) stage.orbit(dt, 'halt');
  else if (s?.turn !== undefined) stage.orbit(dt, s.turn, calm.matches);
  else stage.orbit(dt, calm.matches || (here === 'projects' && !going) ? 'halt' : 'on');
};

/** Keeps the thing the visitor came for in the free part of the screen. */
const centre = { x: 0, y: 0 };
let free = page.free();
const look = (dt: number): void => {
  free = page.free();
  const [w, h] = [innerWidth, innerHeight];
  const k = calm.matches ? 1 : ease(dt, 0.16);
  const x = (free.x + free.w / 2) / w - 0.5;
  const y = 0.5 - (free.y + free.h / 2) / h;
  // the opening is seen through a long lens that fits every world in under the name, and opens up on the way
  const open = state === 'gate' ? 0 : smooth(0, 1.5, since);
  const long = tall ? Math.max((190 * h) / w, 420) / (AFAR + home[2] + 285) : clamp((0.375 * h) / w, 0.333, 0.85) * (1050 / (1050 + home[2]));
  cam.shiftX += (x * 2 - cam.shiftX) * k;
  cam.shiftY += (lerp(tall || h < 480 ? -0.4 : -0.32, y * 2, open) - cam.shiftY) * k;
  cam.fov = 2 * Math.atan(lerp(long, wide, open)) + (flight?.lens ?? 0) + 10 * DEG * smooth(100, 400, way.speed);
  centre.x = w * (0.5 + cam.shiftX / 2);
  centre.y = h * (0.5 - cam.shiftY / 2);
};

/* ---------- names in the world ---------- */

const at: Vec3 = [0, 0, 0];
let under: string | null = null;
/** Edges of the names on the screen: left, top, right, bottom of each. */
const taken = new Float32Array(64);
let names = 0;
/** Takes the room for a name whose lower middle is at x, y, unless something else is there. */
const claim = (x: number, y: number, half: number): boolean => {
  for (let i = 0; i < names * 4; i += 4) if (x - half < taken[i + 2] && x + half > taken[i] && y - 36 < taken[i + 3] && y + 6 > taken[i + 1]) return false;
  const o = names++ * 4;
  taken[o] = x - half;
  taken[o + 1] = y - 36;
  taken[o + 2] = x + half;
  taken[o + 3] = y + 6;
  return true;
};
/** How far beside a world the pointer still brings up its name, in pixels. */
const NIGH = 80;
/** What the pointer is on or beside, as of the last picture. */
let beside: string | null = null;
/** Stops that go by their own names from everywhere: Tempo, which stays where it is, then the nearest first. */
const open: StopAt[] = [];
const nearer = (a: StopAt, b: StopAt): number => (a.place === b.place ? dist(a.mark, cam.pos) - dist(b.mark, cam.pos) : a.place === 'experience' ? -1 : 1);
const label = (): void => {
  if (!stage) return;
  const { r } = stage;
  point();
  const all = state === 'fly' && !docked && !going && stage.ready;
  const [w, h] = [innerWidth, innerHeight];
  let named = false;
  names = 0;
  // a pointer that has gone on to the name itself keeps it there; fingers do not point, so they get every name
  const mouse = input.dragging ? null : input.pointer;
  let next = page.over();
  let least = next ? -Infinity : NIGH;
  /** Hangs a name over a spot in the world when the pointer is near it, if there is room. `size` is the radius of what is there. */
  const hang = (id: string, p: Vec3, size: number, up: number, own: string, wanted: boolean): void => {
    if (wanted) {
      const q = r.project(at, p);
      const scale = h / 2 / dist(cam.pos, p) / Math.tan(cam.fov / 2);
      const top = Math.max(96, q[1] - up * scale - 10);
      if (q[2] > 0 && q[0] > 20 && q[0] < w - 20 && q[1] > 0 && top < h - 40 && stage!.clear(cam.pos, p, own)) {
        named = true;
        // from the pointer to the line between the middle and the name
        const gap = mouse ? Math.hypot(mouse.x - q[0], mouse.y - clamp(mouse.y, Math.min(top, q[1]), q[1])) - size * scale : NIGH;
        if (gap < least) [least, next] = [gap, id];
        if ((coarse.matches || id === (under ?? beside)) && claim(q[0], top, page.half(id))) return page.tag(id, q[0], top, true);
      }
    }
    // what is pointed at and has no room for a name over it has it at the pointer
    if (id === under && id !== docked?.id && input.pointer) page.tag(id, input.pointer.x, input.pointer.y - 16, true, true);
    else page.tag(id);
  };
  if (!open.length) open.push(...stage.stops.filter((s) => placeOf(s.place).open));
  open.sort(nearer);
  for (const p of PLACES) if (!p.open) hang(p.id, p.pos, p.radius, p.top, p.id, all && here !== p.id);
  for (const s of open) hang(s.id, s.mark, s.wide, s.wide * 1.22, s.place, all);
  for (const s of stage.stops) if (!placeOf(s.place).open) hang(s.id, s.mark, s.wide, s.wide * 1.22, s.place, all && here === s.place);
  beside = next;
  if (all && !named) beacon();
};
/** Nothing that has a name is in view: the nearest thing that has one is told at the edge of the screen on its side. */
const beacon = (): void => {
  rotate(ahead, [0, 0, -1], cam.quat);
  let most = -2;
  let id = '';
  const see = (name: string, p: Vec3): void => {
    const o = sub(spot, p, cam.pos);
    const straight = dot(o, ahead) / Math.hypot(o[0], o[1], o[2]);
    if (straight <= most) return;
    [most, id] = [straight, name];
    copy(at, o);
  };
  for (const p of PLACES) if (p.id !== here && !p.open) see(p.id, p.pos);
  for (const s of stage!.stops) if (s.place === here || placeOf(s.place).open) see(s.id, s.mark);
  const [right, up, back] = unrotate(at, at, cam.quat);
  // what is behind the visitor is to one side, not above
  const down = -up * (back > 0 ? 0.2 : 1);
  const [w, h] = [innerWidth / 2 - 14, free.h / 2 - 96];
  const out = Math.min(w / (Math.abs(right) + 1e-6), h / (Math.abs(down) + 1e-6));
  page.tag(id, innerWidth / 2 + right * out, free.h / 2 + 24 + down * out, true, false, Math.atan2(down, right));
};

/** Unit direction from the eye through a point of the screen. */
const ray = (x: number, y: number): Vec3 => {
  const f = Math.tan(cam.fov / 2) / (innerHeight / 2);
  return norm(v3(), rotate(v3(), [(x - centre.x) * f, (centre.y - y) * f, -1], cam.quat));
};
/** What is under a point of the screen: a landmark of the place the visitor is at, Tempo, a project, or a place from afar. */
const pick = (x: number, y: number): string | null => {
  if (!stage?.ready || state !== 'fly') return null;
  const d = ray(x, y);
  // where one can walk, what stands under the pointer is known exactly; open ground is there to be walked on
  const met = flight?.meets(d, WALK);
  const land = met?.land.id;
  if (stage.john(cam.pos, d) < (met?.far ?? WALK)) return 'about-hello';
  if (met?.thing) {
    let least = 1.3;
    let id: string | null = null;
    for (const s of stage.stops) {
      const share = dist(met.at, s.mark) / s.wide;
      if (s.place === land && share < least) [least, id] = [share, s.id];
    }
    return id;
  }
  if (met) return null;
  let best = Infinity;
  let hit: { id: string; pos: Vec3; own: string } | null = null;
  const ball = (id: string, pos: Vec3, r: number, own: string): void => {
    const o = sub(spot, pos, cam.pos);
    const t = dot(o, d);
    if (t < 0 || t - r > best) return;
    if (Math.hypot(o[0] - d[0] * t, o[1] - d[1] * t, o[2] - d[2] * t) < r) [best, hit] = [t - r, { id, pos, own }];
  };
  // near misses count as well, but not half the sky of someone who stands right in front
  for (const s of stage.stops) if (s.place === here || placeOf(s.place).open) ball(s.id, s.mark, Math.min(s.wide, 0.35 * dist(s.mark, cam.pos)), s.place);
  for (const p of PLACES) if (p.id !== here && !p.open) ball(p.id, p.pos, p.radius, p.id);
  if (!hit) return null;
  const { id, pos, own } = hit as { id: string; pos: Vec3; own: string };
  return stage.clear(cam.pos, pos, own) ? id : null;
};

/** Finds out what a click would go to. */
const point = (): void => {
  const p = input.pointer;
  const id = p && !coarse.matches && !input.dragging ? pick(p.x, p.y) : null;
  canvas.classList.toggle('dragging', input.dragging);
  if (id === under) return;
  under = id;
  canvas.classList.toggle('over', !!id && id !== docked?.id);
  page.light(id);
  if (id && id !== docked?.id) score?.sfx('hover');
};

/* ---------- one hint at a time ---------- */

/** `foot` is for the ground, the others for the open. */
const HINTS: { fine: string; touch: string; foot?: true; done: () => boolean; left: number }[] = [
  { fine: 'click something to go there', touch: 'tap something to go there', done: () => seen >= 0 || !!going, left: 30 },
  { fine: 'drag to look around', touch: 'drag to look around', done: () => input.looked > 0.3, left: 9 },
  { fine: 'W A S D to fly', touch: 'pinch to fly', done: () => input.moved > 0.6, left: 9 },
  { fine: 'W A S D to walk', touch: 'tap the ground to walk', foot: true, done: () => flight!.steps > 6, left: 12 },
  { fine: 'space to take off', touch: 'tap the sky to take off', foot: true, done: () => input.lifted > 0.5, left: 9 },
];
/** Tells what else can be done, until it has been done or read. */
const hints = (dt: number): void => {
  const h = HINTS.find((x) => x.left > 0 && !x.done() && !!x.foot === flight!.afoot);
  // on the ground there is something to do beside an open panel, if that leaves room to say so
  const beside = (): boolean => flight!.afoot && free.w > innerWidth / 2 + 100 && free.h === innerHeight;
  const now = h && state === 'fly' && !reading && !going && (!docked || beside());
  if (now) h.left -= docked ? dt / 2 : dt;
  page.hint(now ? (coarse.matches ? h.touch : h.fine) : null);
};

/* ---------- picture size ---------- */

const STEPS = [1.5, 1.25, 1, 0.8, 0.65];
let step = 0;
let slow = 0;
let count = 0;
let spent = 0;
let best = 1000 / 60;
const resize = (): void => {
  stage?.r.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, STEPS[step] * (coarse.matches ? 1.35 : 1)));
};
/** Draws fewer pixels when frames keep coming late, and stays there. */
const govern = (ms: number): void => {
  if (state === 'gate' || reading) return;
  best = Math.max(6.9, Math.min(best, ms * 0.1 + best * 0.9));
  if (ms > Math.max(20, best * 1.6)) slow += 1;
  count += 1;
  spent += ms;
  // enough frames that a hiccup does not count, but no more than a second of them where they are slow
  if (count < 45 && (count < 6 || spent < 1000)) return;
  if (slow > count / 3 && step < STEPS.length - 1) {
    step += 1;
    resize();
  }
  slow = count = spent = 0;
};
window.addEventListener('resize', () => {
  resize();
  const was = tall;
  settle();
  if (!flight || (was === tall && state !== 'gate')) return;
  // everything has moved: the visitor goes along with the stop they are at
  chart();
  const s = docked ?? going;
  if (s) flight.goTo(s, { instant: true });
});
/** Puts the worlds where they suit the screen, and the visitor where they arrive. */
const chart = (): void => {
  stage!.arrange(tall);
  flight = createFlight(stage!.hulls, { shy: stage!.ring, lands: stage!.lands, tuning: { margin: TUNING.margin + home[2] } });
  // a trip planned for nothing, so that the first real one finds the code compiled
  flight.goTo(stage!.stops[0]);
  flight.place(home, [0, 0, -1]);
};

const wake = (): void => {
  if (raf || !stage) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
};
document.addEventListener('visibilitychange', wake);

/* ---------- go ---------- */

/** Without WebGL 2, a graphics card or the worlds, the words are still all there. They make no sound. */
const onlyWords = (): void => {
  stage = null;
  state = 'gate';
  score?.setMuted(true);
  page.plain();
  page.scroll(parse().id, false);
};
canvas.addEventListener('webglcontextrestored', () => stage?.revive().catch(onlyWords));

const boot = async (): Promise<void> => {
  // the opening screen is painted before the graphics card is woken up, which takes a while
  await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  // so does waking the sound card, which goes on in the background from here
  score ??= createScore(!page.loud, still);
  try {
    stage = new Stage(canvas);
    resize();
    await stage.open();
    wake();
    root.classList.add('sky');
    performance.mark('sky');
    await stage.loaded;
  } catch {
    return onlyWords();
  }
  performance.mark('worlds');
  chart();
};

if (import.meta.env.DEV) Object.assign(window, { site: { cam, way, input, page, visit, pick, ray, frame, get stage() { return stage; }, get flight() { return flight; }, get state() { return state; }, get docked() { return docked?.id; }, get here() { return here; }, get under() { return under; } } });

const first = parse();
if (first.read) {
  read(true, first.id);
  noted = { place: first.id ? page.known.get(first.id)!.place : null, read: true };
  page.title(null, true);
} else wish = first.id;
if (window.early && gate.contains(window.early)) window.early.click();
void boot();
if (!/^(localhost|127\.|192\.168\.)/.test(location.hostname)) {
  // page views without cookies, on the deployed site only
  addEventListener('load', () => {
    const s = document.createElement('script');
    s.src = '/_vercel/insights/script.js';
    s.defer = true;
    document.head.append(s);
  });
}

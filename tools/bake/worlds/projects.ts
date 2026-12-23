// Projects: a small world for every one of them. The fortress stands in the middle, the others go round it.
import { type Quat, type Vec3, add, cross, norm, qbasis, qmul, rotate, sub } from '../../../src/math.ts';
import { RING, placeOf, ringAt } from '../../../src/layout.ts';
import type { Ball, Model, Moon, StopView, View } from '../model.ts';
import type { Part } from '../pack.ts';
import * as bastion from './projects/bastion.ts';
import * as eureka from './projects/eureka.ts';
import * as iris from './projects/iris.ts';
import * as shieldclaw from './projects/shieldclaw.ts';

const Y: Vec3 = [0, 1, 0];
const MIDDLE = placeOf('projects').pos;

interface World {
  /** stop id from src/content.json */
  id: string;
  /** how much larger it hangs here than it was modelled */
  size: number;
  /** the boat stays out of this radius, in the model's own units */
  solid: number;
  file: { parts: () => Part[]; stop: StopView };
}
const CENTRE: World = { id: 'proj-bastion', size: 1.8, solid: 16.5, file: bastion };
const ROUND: readonly World[] = [
  { id: 'proj-iris', size: 1.32, solid: 16, file: iris },
  { id: 'proj-eureka', size: 1.32, solid: 17, file: eureka },
  { id: 'proj-shieldclaw', size: 1.32, solid: 16, file: shieldclaw },
];

const unit = (v: Vec3): Vec3 => norm([0, 0, 0] as Vec3, v);
/** Axes of a view: right, up, and back toward the eye. */
const facing = (back: Vec3, up: Vec3): Quat => {
  const right = unit(cross([0, 0, 0] as Vec3, up, back));
  return qbasis([0, 0, 0, 1] as Quat, right, cross([0, 0, 0] as Vec3, back, right), back);
};

/** Turns a world standing at `at` so that its stop lies on the way from the visitor to it, and brings its parts and stop along. */
const hang = ({ size, file }: World, at: Vec3): { parts: Part[]; stop: StopView } => {
  const s = file.stop;
  const q = facing(unit(sub([0, 0, 0] as Vec3, s.pos, s.look)), s.up);
  const home = add([0, 0, 0] as Vec3, MIDDLE, at);
  const turn = qmul([0, 0, 0, 1] as Quat, facing(unit([-home[0], -home[1], -home[2]]), Y), [-q[0], -q[1], -q[2], q[3]] as Quat);
  const put = (p: Vec3): Vec3 => {
    const v = rotate([0, 0, 0] as Vec3, p, turn);
    return [v[0] * size, v[1] * size, v[2] * size];
  };
  const parts = file.parts().map((p): Part => {
    // what rides on another part goes where that one goes
    if (p.on) return p;
    const places = p.places ?? [{ pos: p.pos ?? [0, 0, 0], quat: p.quat ?? [0, 0, 0, 1] }];
    return {
      ...p,
      pos: undefined,
      quat: undefined,
      lines: (p.lines ?? 160) * size,
      places: places.map((l) => ({ pos: put(l.pos), quat: qmul([0, 0, 0, 1] as Quat, turn, l.quat), scale: (l.scale ?? 1) * size })),
    };
  });
  const there = (p: Vec3): Vec3 => add([0, 0, 0] as Vec3, put(p), at);
  return { parts, stop: { pos: there(s.pos), look: there(s.look), up: Y } };
};

/** What a single world hands over, apart from where it is. */
const body = (w: World, at: Vec3): Model => {
  const { parts, stop } = hang(w, at);
  return { parts, reach: 20 * w.size, solid: 0, shadow: 1024, close: [], stops: { [w.id]: stop } };
};

export const model = (): Model => body(CENTRE, [0, 0, 0]);
export const solids: Ball[] = [{ pos: [0, 0, 0], radius: CENTRE.solid * CENTRE.size }];
/** With the others at this turn nothing stands in front of the middle one or right behind it. */
export const turn = 60;
/** They are hung as they are seen in the slot, and keep that heading all the way round. */
export const moons = (): Moon[] =>
  ROUND.map((w, i) => ({
    ...body(w, ringAt([0, 0, 0] as Vec3, RING.slot)),
    id: w.id,
    angle: (i * 360) / ROUND.length,
    solids: [{ pos: [0, 0, 0], radius: w.solid * w.size }],
  }));

export const views: Record<string, View> = { front: { pos: [-20, 5, 190], look: [0, 0, 0], up: Y } };

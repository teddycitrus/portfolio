// Projects: a small world for every one of them. They go round the planet of the current job on the ring of src/layout.ts.
import { type Quat, type Vec3, add, cross, norm, qbasis, qmul, sub } from '../../../src/math.ts';
import { RING, placeOf, ringAt } from '../../../src/layout.ts';
import type { Ball, Moon, StopView } from '../model.ts';
import type { Part } from '../pack.ts';
import { enlarge, turned } from '../place.ts';
import * as bastion from './projects/bastion.ts';
import * as iris from './projects/iris.ts';
import * as kevolution from './projects/kevolution.ts';
import * as shieldclaw from './projects/shieldclaw.ts';

const Y: Vec3 = [0, 1, 0];
const MIDDLE = placeOf('projects').pos;

interface World {
  /** stop id from src/content.json */
  id: string;
  /** how much larger it hangs here than it was modelled */
  size: number;
  /** the visitor stays out of this radius, in the model's own units */
  solid: number;
  file: { parts: () => Part[]; stop: StopView };
}
/** In the order in which they come to the slot, so that the tour turns the ring by a quarter each time. */
const ROUND: readonly World[] = [
  { id: 'proj-iris', size: 1.4, solid: 16, file: iris },
  { id: 'proj-kevolution', size: 1.4, solid: 17, file: kevolution },
  { id: 'proj-bastion', size: 1.4, solid: 16.5, file: bastion },
  { id: 'proj-shieldclaw', size: 1.4, solid: 16, file: shieldclaw },
];

const unit = (v: Vec3): Vec3 => norm([0, 0, 0] as Vec3, v);
/** Axes of a view: right, up, and back toward the eye. */
const facing = (back: Vec3, up: Vec3): Quat => {
  const right = unit(cross([0, 0, 0] as Vec3, up, back));
  return qbasis([0, 0, 0, 1] as Quat, right, cross([0, 0, 0] as Vec3, back, right), back);
};

/** Turns a world that hangs in the slot so that its stop lies on the way from the visitor to it. */
const hang = ({ id, size, solid, file }: World): Omit<Moon, 'angle'> => {
  const at = ringAt([0, 0, 0] as Vec3, RING.slot);
  const s = file.stop;
  const q = facing(unit(sub([0, 0, 0] as Vec3, s.pos, s.look)), s.up);
  const home = add([0, 0, 0] as Vec3, MIDDLE, at);
  const turn = qmul([0, 0, 0, 1] as Quat, facing(unit([-home[0], -home[1], -home[2]]), Y), [-q[0], -q[1], -q[2], q[3]] as Quat);
  const there = (p: Vec3): Vec3 => add([0, 0, 0] as Vec3, turned(p, size, turn), at);
  const solids: Ball[] = [{ pos: [0, 0, 0], radius: solid * size }];
  return { id, parts: enlarge(file.parts(), size, turn), reach: 20 * size, solid: 0, shadow: 1024, close: [], stops: { [id]: { pos: there(s.pos), look: there(s.look), up: Y } }, solids };
};

/** On arrival they stand clear of that planet and of each other. They keep their heading all the way round. */
const FIRST = 135;
export const moons = (): Moon[] => ROUND.map((w, i) => ({ ...hang(w), angle: FIRST - (i * 360) / ROUND.length }));

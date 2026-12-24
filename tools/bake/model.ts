// What a world file hands over: its parts and the spots the visitor stops at, in the world's own space (middle at the
// origin, Y up). tools/bake/index.ts puts them together, tools/preview.ts photographs them.
import type { Vec3 } from '../../src/math.ts';
import type { Walk } from './land.ts';
import type { Mesh } from './mesh.ts';
import type { Part } from './pack.ts';

export interface StopView {
  /** the visitor's eye */
  pos: Vec3;
  /** what they look at */
  look: Vec3;
  up: Vec3;
  /** what stands for it in the world: pointed at to go there, with its name over it. Without one, a ball round `look` */
  mark?: Ball;
  /** the visitor stands on the ground here: `pos` is moved to the height of their eyes */
  foot?: boolean;
}
export interface Model {
  parts: Part[];
  /** everything fits in this radius */
  reach: number;
  /** nothing inside this radius can be seen through; 0 for open structures */
  solid: number;
  /** shadow square for the whole body, in texels; 0 for no cast shadows. All squares share one sheet, 4096 wide */
  shadow: number;
  /** finer shadow squares round landmarks: middle, half side in units, texels */
  close: { pos: Vec3; reach: number; size: number }[];
  /** by stop id from src/content.json */
  stops: Record<string, StopView>;
}
/** A small world that goes round the place on the ring of src/layout.ts. Its parts are given from its own middle, its stop from the middle of the place. */
export interface Moon extends Model {
  id: string;
  /** where on the ring it starts, in degrees */
  angle: number;
  solids: Ball[];
}
export interface View extends StopView {
  fov?: number;
  /** false looks from open space instead of from inside the air */
  air?: boolean;
}
export interface Ball {
  pos: Vec3;
  radius: number;
}
/** A world file exports `model`, and `views` for more pictures than its stops. A place that is only `moons` has none. */
export interface WorldFile {
  model?: () => Model;
  views?: Record<string, View>;
  moons?: () => Moon[];
  /** turn of the ring at which the place's own stops have a free view */
  turn?: number;
  /** balls that keep the visitor out of open structures; without them the shape itself is measured from its middle */
  solids?: Ball[];
  /** balls on top of the measured shape, for parts marked `open`: an arch one can go through */
  posts?: Ball[];
  /** ground one can walk on */
  walk?: Walk;
}
/**
 * A landmark file exports `asset` (one mesh) or `parts` (several, when something moves), in its own axes. `stop` is where
 * the visitor stands to read about it. `space` shows it floating in the open instead of on a plain disc.
 */
export interface AssetFile {
  asset?: () => Mesh;
  parts?: () => Part[];
  stop?: StopView;
  space?: boolean;
  /** pictures to take of it instead of the usual six */
  views?: Record<string, View>;
}

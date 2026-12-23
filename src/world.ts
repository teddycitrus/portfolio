// What the baked file says about the system besides its geometry.
import type { Body as Drawn } from './gl/renderer.ts';
import type { Vec3 } from './math.ts';

/** Something the boat cannot fly through: a ball, or a ground measured from its middle. */
export interface Hull {
  id: string;
  /** the place it belongs to, and the index of its body */
  place: string;
  body: number;
  pos: Vec3;
  radius: number;
  top: number;
  map?: { rows: number; low: number; high: number };
}
export interface StopPlace {
  id: string;
  place: string;
  /** index of the body the landmark belongs to */
  body: number;
  /** turn of the ring, in degrees, at which the way to it and the view of it are free */
  turn?: number;
  pos: Vec3;
  dir: Vec3;
  /** the landmark itself */
  look: Vec3;
}
/** `chunks` and `boat` are ranges in the file's list of chunks. */
export interface Head {
  /** `angle` in degrees for those that go round on the ring */
  bodies: (Drawn & { chunks: [number, number]; angle?: number })[];
  hulls: Hull[];
  stops: StopPlace[];
  boat: [number, number];
}

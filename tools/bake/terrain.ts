// Planet ground: a ball pushed out to a height, with fine triangles only where the shape or a landmark needs them.
import { type Vec3, clamp, dot, norm } from '../../src/math.ts';
import { type Color, Mesh } from './mesh.ts';

/** Distance of the ground from the planet's middle along a unit direction; `up` says how things stand there, if not straight out. */
export type Height = ((dir: Vec3) => number) & { up?: (dir: Vec3) => Vec3 };

export interface Place {
  /** unit direction from the planet's middle */
  dir: Vec3;
  /** how far round it the ground is made finer, in units */
  radius: number;
}
export interface GroundOptions {
  color?: Color;
  /** Lines the ground folds along (dune crests, cliff edges): zero where the fold is. */
  folds?: readonly ((dir: Vec3) => number)[];
  /** Largest gap between the triangles and the true shape, out in the open. */
  error?: number;
  /** The same, close to a landmark. */
  fine?: number;
  places?: readonly Place[];
  /** Folds below this many degrees shade smooth. */
  smooth?: number;
  /** Squares along each side of the first rough cube. */
  start?: number;
  /** No edge is split below this length. */
  smallest?: number;
}

const dirOf = (p: Vec3): Vec3 => norm([0, 0, 0] as Vec3, p);

/** Puts every point (back) on the ground, e.g. after a cut. */
export const seat = (m: Mesh, height: Height): Mesh =>
  m.warp((p) => {
    const d = dirOf(p);
    const h = height(d);
    return [d[0] * h, d[1] * h, d[2] * h];
  });

export const ground = (height: Height, { color = 0xffffff, folds = [], error = 0.14, fine = 0.03, places = [], smooth = 30, start = 14, smallest = 0.35 }: GroundOptions = {}): Mesh => {
  const m = roundCube(start, color, smooth);
  seat(m, height);
  for (const f of folds) m.cut((p) => f(dirOf(p)));
  seat(m, height);
  const allowed = (d: Vec3, r: number): number => {
    let e = error;
    for (const q of places) {
      const away = Math.acos(clamp(dot(d, q.dir), -1, 1)) * r;
      e = Math.min(e, fine + (error - fine) * clamp((away - q.radius) / (q.radius * 1.5)));
    }
    return e;
  };
  return m.refine(
    (a, b) => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (l < smallest * 2) return false;
      const d = dirOf([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      const limit = allowed(d, Math.hypot(...a));
      // measured at three points along the edge, so a bump between its ends is not missed
      for (const t of [0.5, 0.25, 0.75]) {
        const p: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        if (Math.abs(height(dirOf(p)) - Math.hypot(...p)) > limit) return true;
      }
      return false;
    },
    (p) => {
      const d = dirOf(p);
      const h = height(d);
      return [d[0] * h, d[1] * h, d[2] * h];
    },
  );
};

/** Unit ball made of six square patches. */
const roundCube = (n: number, color: Color, smooth: number): Mesh => {
  const m = new Mesh();
  const ids = new Map<string, number>();
  const at = (q: number[]): number => {
    const key = q.join();
    let i = ids.get(key);
    if (i === undefined) {
      const d = dirOf(q.map((x) => Math.tan((x / n) * (Math.PI / 4))) as Vec3);
      ids.set(key, (i = m.vertex(...d)));
    }
    return i;
  };
  for (const [ax, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]])
    for (const side of [1, -1])
      for (let j = -n; j < n; j += 2)
        for (let i = -n; i < n; i += 2) {
          const corner = (di: number, dj: number): number => {
            const q = [0, 0, 0];
            q[ax] = side * n;
            q[u] = i + di;
            q[v] = j + dj;
            return at(q);
          };
          const c = [corner(0, 0), corner(2, 0), corner(2, 2), corner(0, 2)];
          const [a, b, e, d] = side > 0 ? c : [c[0], c[3], c[2], c[1]];
          if (((i + j) / 2) % 2) m.quad(a, b, e, d, color, smooth);
          else m.quad(b, e, d, a, color, smooth);
        }
  return m;
};

/**
 * Side view of a dune against the wind, 0..1 high over one phase: a long rounded rise, a sharp crest at `crest`, a short
 * steep slip face. The crest is a fold: pass `duneFold` of the same phase to `ground`.
 */
export const dune = (phase: number, crest = 0.72): number => {
  const f = phase - Math.floor(phase);
  if (f < crest) {
    const x = f / crest;
    return x * x * (1.9 - 0.9 * x);
  }
  const x = (f - crest) / (1 - crest);
  return (1 - x) * (1 - x * 0.35);
};
/** Zero along the crest lines of `dune`, and only there. */
export const duneFold = (phase: number, crest = 0.72): number => Math.sin(Math.PI * (phase - crest));

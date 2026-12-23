// The stone of the geode: a rough faceted ball, a jagged wound into the hollow behind it, the agate rind on its lip, and a
// smaller break at the back.
import { type V, type Vec3, DEG, clamp, cross, dist, dot, mix, norm, sub } from '../../../../src/math.ts';
import { Bvh, drop } from '../../bvh.ts';
import { type Stroke, thin } from '../../ink.ts';
import { type Color, Mesh } from '../../mesh.ts';
import { noise, rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import { type Sdf, sculpt, simplify } from '../../sdf.ts';
import type { Vec2 } from '../../shapes.ts';
import { SUNWARD } from './frame.ts';

const R = 50;

/** Signed distance to a closed outline, negative inside. */
const outline = (v: readonly Vec2[]) => (x: number, y: number): number => {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i, i += 1) {
    const [ax, ay] = v[i];
    const [ex, ey] = [v[j][0] - ax, v[j][1] - ay];
    const [wx, wy] = [x - ax, y - ay];
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    if (ay > y !== v[j][1] > y && x < (ex * (y - ay)) / ey + ax) inside = !inside;
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
};
/** Directions spread over a ball as evenly as chance allows. */
const spread = (n: number, seed: number): Vec3[] => {
  const rand = rng(seed);
  const dirs: Vec3[] = [];
  while (dirs.length < n) {
    let best: Vec3 = [0, 1, 0];
    let far = -1;
    for (let i = 0; i < 24; i += 1) {
      const c = norm([0, 0, 0] as Vec3, [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);
      const near = dirs.reduce((m, d) => Math.min(m, Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2])), 9);
      if (near > far) [far, best] = [near, c];
    }
    dirs.push(best);
  }
  return dirs;
};
/** An egg-shaped room whose wall is made of `n` large flat faces, `front` deep toward +z. */
const room = (mid: Vec3, size: Vec3, n: number, seed: number, front = size[2]): Sdf => {
  const planes = spread(n, seed).map((d) => {
    const depth = d[2] > 0 ? front : size[2];
    const u = norm([0, 0, 0] as Vec3, [d[0] / size[0], d[1] / size[1], d[2] / depth]);
    return [...u, u[0] * d[0] * size[0] + u[1] * d[1] * size[1] + u[2] * d[2] * depth] as const;
  });
  return (p) => {
    const [x, y, z] = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]];
    let d = -Infinity;
    for (const w of planes) d = Math.max(d, x * w[0] + y * w[1] + z * w[2] - w[3]);
    return d;
  };
};

/* ---------- the wound and the hollow ---------- */

/** Its outline at the outer edge, across and along: from pole to pole, widest in the middle, leaning to the left. */
const LEAN = -13 * DEG;
const LIP: Vec2[] = [
  [0.3, -54], [1, -44], [2.8, -37], [9, -30], [8, -26], [16.5, -20], [19, -13], [25, -7], [22.5, -1],
  // a crack running off to the right
  [24.5, 3.5], [33, 8.5], [42, 11.5], [32.5, 10.8], [24, 9],
  [20.5, 15], [13.5, 20], [12.5, 27], [5, 34], [0.8, 44.5], [0.3, 54],
  [-0.3, 54], [-1, 44.5], [-6, 36], [-13.5, 29], [-14, 21], [-21, 14], [-24, 8], [-20.5, 3],
  // and one to the left
  [-23.5, -3], [-31.5, -8], [-37.2, -11.9], [-41, -15.6], [-36.6, -14.5], [-31, -11.4], [-23, -8.5],
  [-21, -15], [-14, -18.5], [-14, -25], [-7, -29.5], [-6.4, -35], [-1.2, -43],
];
const lip = outline(LIP);
const [LC, LS] = [Math.cos(LEAN), Math.sin(LEAN)];
/** The broken faces open outward, those on the left more, so that the rind on them shows from the front and catches the sun. */
export const wound: Sdf = (p) => {
  const [v, u] = [p[0] * LC - p[1] * LS, p[0] * LS + p[1] * LC];
  if (Math.abs(v) > 48 || p[2] < 12) return 10;
  // the cracks to the sides would close up if they opened outward like the mouth
  const mouth = clamp((30 - Math.abs(v)) / 8);
  const s = 1 + (p[2] - 41) * (v < 0 ? 0.017 + 0.005 * mouth : 0.017);
  const flare = 0.12 * clamp((34 - Math.abs(u)) / 8) * mouth * (p[2] - 38);
  // broken stone is slightly dished; the cracks to the sides stay in the crust, and so does the lower end
  const far = clamp((Math.abs(v) - 22) / 18);
  const low = clamp((-p[1] - 24) / 18);
  const floor = far > 0 ? 36.5 + 7 * far - Math.hypot(...p) : low > 0 ? 35 + 11 * low - Math.hypot(...p) : 15 - p[2];
  return Math.max(lip(v / s, u) * s + 1.1 * noise(p[0] * 0.11, p[1] * 0.11, p[2] * 0.11, 17) - flare, 15 - p[2], floor);
};

export const HEART: Vec3 = [0, 0, 15];
/** The hollow is deeper toward the mouth, which leaves the crust thin there. */
const hall = room(HEART, [26, 30, 22], 46, 5, 28);
/** Distance from the wall of the hollow, negative inside it. */
export const hollow: Sdf = (p) => {
  const d = hall(p);
  return Math.abs(d) > 6 ? d : d + 0.8 * noise(p[0] * 0.09, p[1] * 0.09, p[2] * 0.09, 7);
};

/* ---------- the break at the back ---------- */

/** Its own axes: right and up as seen by someone looking at it, and out of the ground; the ground is at 0. */
const OUT: Vec3 = norm([0, 0, 0] as Vec3, [-0.62, 0.14, -0.77]);
const DEPTH = 46.3;
const RIGHT = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, [0, 1, 0], OUT));
const UP = cross([0, 0, 0] as Vec3, OUT, RIGHT);
const intoRear = (p: Vec3): Vec3 => [dot(p, RIGHT), dot(p, UP), dot(p, OUT) - DEPTH];
export const fromRear = (p: Vec3): Vec3 => [0, 1, 2].map((i) => RIGHT[i] * p[0] + UP[i] * p[1] + OUT[i] * (p[2] + DEPTH)) as Vec3;
/** Three cracks that meet, seen from outside. */
const RIFT: Vec2[] = [
  [1.6, -4.6], [6.2, -4], [9.4, -0.6], [14.2, 0.6], [17.6, 4.4], [22.6, 6.2], [25, 8.8], [21.4, 8.7], [17, 7.6], [12.6, 8.4], [9.8, 6], [6.4, 8.6],
  [2.2, 8.4], [0.6, 12.2], [-3.4, 13.4], [-5.6, 17.4], [-12, 22], [-9.2, 15.6], [-10.2, 11.4], [-7.6, 7.4],
  [-9.6, 3.2], [-8.2, -1.8], [-10.4, -6.4], [-8.6, -10.6], [-10.2, -15], [-9, -22], [-4.5, -15], [-4.4, -11.2], [0.8, -8.6],
];
const rift = outline(RIFT);
/** A small room below them. */
export const DEN: Vec3 = [-1, 1, -11.7];
const cell = room(DEN, [12, 13, 8.5], 30, 31);
export const den: Sdf = (p) => cell(intoRear(p));
const behind = (p: Vec3): boolean => dot(p, OUT) > 22;
const gap: Sdf = (p) => {
  const [x, y] = [dot(p, RIGHT), dot(p, UP)];
  if (x < -16 || x > 29 || Math.abs(y) > 26) return 9;
  const ground = ball(p);
  if (ground < -12) return -10 - ground;
  // the three arms stay in the crust, shallower toward their ends
  const deep = 10 - 7 * clamp((Math.hypot(x, y) - 7) / 15);
  return Math.max((rift(x, y) - 0.7 * ground) * 0.82 + 0.5 * noise(p[0] * 0.2, p[1] * 0.2, p[2] * 0.2, 9), -deep - ground);
};

/* ---------- the ball ---------- */

/** Flat breaks across it: which way each faces and how far out it lies. */
type Plane = readonly [x: number, y: number, z: number, far: number];
/**
 * Turns a break away from the edge of the light, where it would flicker between lit and dark, and from light so low that
 * its own shadow frays on it.
 */
const lit = (d: Vec3): Vec3 => {
  const s = dot(d, SUNWARD);
  const push = s > 0.05 ? Math.max(0, 0.36 - s) : Math.min(0, -0.15 - s);
  return norm([0, 0, 0] as Vec3, [d[0] + SUNWARD[0] * push, d[1] + SUNWARD[1] * push, d[2] + SUNWARD[2] * push]);
};
const broad: readonly Plane[] = (() => {
  const rand = rng(12);
  return spread(36, 12).map((d) => [...lit(d), R * (0.915 + rand() * 0.03)] as const);
})();
const beyond = (p: Vec3, b: Plane): number => p[0] * b[0] + p[1] * b[1] + p[2] * b[2] - b[3];
/** Small ones where a corner would stick out, each with the number of the broad break it takes its tone from. */
const chips: readonly (readonly [plane: Plane, like: number])[] = (() => {
  const list: [Plane, number][] = [];
  const rand = rng(8);
  broad.forEach((a, i) =>
    broad.slice(0, i).forEach((b, j) =>
      broad.slice(0, j).forEach((c) => {
        const [bc, ca, ab] = [cross([0, 0, 0] as Vec3, b, c), cross([0, 0, 0] as Vec3, c, a), cross([0, 0, 0] as Vec3, a, b)];
        const det = dot(a, bc);
        if (Math.abs(det) < 1e-3) return;
        const p = [0, 1, 2].map((k) => (bc[k] * a[3] + ca[k] * b[3] + ab[k] * c[3]) / det) as Vec3;
        const r = Math.hypot(...p);
        if (r < R + 0.4 || r > R * 1.3 || broad.some((q) => beyond(p, q) > 1e-6)) return;
        const n = lit(norm([0, 0, 0] as Vec3, [p[0] / r + (rand() - 0.5) * 0.12, p[1] / r + (rand() - 0.5) * 0.12, p[2] / r + (rand() - 0.5) * 0.12]));
        list.push([[...n, dot(n, p) - (r - R + 0.4) * 0.75], i]);
      }),
    ),
  );
  return list;
})();
const breaks: readonly Plane[] = [...broad, ...chips.map((c) => c[0])];
/** Each has one tone, paler above. */
const tones = (() => {
  const rand = rng(77);
  const own = broad.map((b) => {
    const k = b[1] * 0.75 + (rand() - 0.5) * 1.1;
    return k > 0.3 ? C.crustPale : k > -0.5 ? C.ochre : C.umber;
  });
  return [...own, ...chips.map((c) => own[c[1]])];
})();
const BEND = 1.3;
const heights = new Float64Array(breaks.length);
/** How far a point lies outside each break, good until the next call. Space is bent a little first, so that the folds between them wander. */
const over = (p: Vec3): Float64Array => {
  const [x, y, z] = [p[0] * 0.055, p[1] * 0.055, p[2] * 0.055];
  const q: Vec3 = [p[0] + BEND * noise(x, y, z, 3), p[1] + BEND * noise(x, y, z, 4), p[2] + BEND * noise(x, y, z, 5)];
  for (let i = 0; i < breaks.length; i += 1) heights[i] = beyond(q, breaks[i]);
  return heights;
};
/** The breaks a point of the surface is nearest to, that it belongs to first. */
const leaders = (d: Float64Array, n: number): number[] => {
  const best: number[] = [];
  for (let i = 0; i < d.length; i += 1) {
    let at = best.length;
    while (at > 0 && d[best[at - 1]] < d[i]) at -= 1;
    if (at < n) best.splice(at, 0, i);
    if (best.length > n) best.pop();
  }
  return best;
};
/** The break a point belongs to, and how far it is from the next one. */
const breakAt = (p: Vec3): [index: number, lead: number] => {
  const d = over(p);
  const [a, b] = leaders(d, 2);
  return [a, d[a] - d[b]];
};
/** Negative on the breaks of one tone. */
const toned = (tone: Color): Sdf => (p) => {
  let [own, other] = [-Infinity, -Infinity];
  over(p).forEach((d, i) => {
    if (tones[i] === tone) own = Math.max(own, d);
    else other = Math.max(other, d);
  });
  return other - own;
};
const ball: Sdf = (p) => {
  const r = Math.hypot(p[0], p[1], p[2]);
  return r < R - 10 ? r - R : over(p).reduce((a, b) => Math.max(a, b));
};
/** Moves a point near the outside straight onto its break. */
const toBreak = (p: Vec3): Vec3 => {
  const q: Vec3 = [...p];
  for (let r = 0; r < 4; r += 1) {
    const d = over(q);
    const [i] = leaders(d, 1);
    for (let k = 0; k < 3; k += 1) q[k] -= breaks[i][k] * d[i];
  }
  return q;
};

/** Everything taken out of the ball: negative inside the hollows. */
const empty: Sdf = (p) => {
  const h = hollow(p);
  return h < -2 ? h : Math.min(h, wound(p), behind(p) ? Math.min(den(p), gap(p)) : 9);
};
const body: Sdf = (p) => {
  const d = ball(p);
  return d > 3 ? d : Math.max(d, -empty(p));
};
/** Positive on the outside, negative on anything broken or hollow, 0 along the rim between them. */
const rim: Sdf = (p) => ball(p) + empty(p);
const skin = (p: Vec3): boolean => rim(p) > 0;
const slope = (f: Sdf, p: Vec3): Vec3 => {
  const e = 0.05;
  return [0, 1, 2].map((i) => {
    const [a, b]: [Vec3, Vec3] = [[...p], [...p]];
    a[i] += e;
    b[i] -= e;
    return (f(a) - f(b)) / (2 * e);
  }) as Vec3;
};
/** Moves a point to where two surfaces meet, unless that is far away. */
const toEdge = (f: Sdf, g: Sdf, p: Vec3): Vec3 => {
  const q: Vec3 = [...p];
  for (let i = 0; i < 8; i += 1) {
    const [a, b] = [f(q), g(q)];
    if (Math.abs(a) + Math.abs(b) < 0.01) break;
    const [u, v] = [slope(f, q), slope(g, q)];
    const [uu, vv, uv] = [dot(u, u), dot(v, v), dot(u, v)];
    const det = uu * vv - uv * uv;
    if (det < 0.02) break;
    const [s, t] = [(b * uv - a * vv) / det, (a * uv - b * uu) / det];
    for (let k = 0; k < 3; k += 1) q[k] += u[k] * s + v[k] * t;
  }
  return dist(q, p) < 3 ? q : p;
};
/** The same, and onto the fold if two or three breaks meet close by. */
const toFold = (p: Vec3): Vec3 => {
  const q: Vec3 = [...p];
  for (let r = 0; r < 8; r += 1) {
    const d = over(q);
    const [i, ...near] = leaders(d, 3);
    for (const j of near) {
      const g = [0, 1, 2].map((k) => breaks[i][k] - breaks[j][k]) as Vec3;
      const [lead, l] = [d[i] - d[j], Math.hypot(...g)];
      if (lead < 0.4 * l) for (let k = 0; k < 3; k += 1) q[k] -= (g[k] * lead) / (l * l);
    }
  }
  return toBreak(q);
};
/**
 * Cuts a bare mesh along the border of a field. Corners that lie on it stay whole, so no slivers are born, and triangles on
 * both sides of a cut edge are split, so no gap can open.
 */
const part = (m: Mesh, field: Sdf, where: (p: Vec3) => boolean): Mesh => {
  const out = new Mesh();
  out.p = [...m.p];
  const known = new Map<number, number>();
  const value = (i: number): number => {
    let v = known.get(i);
    if (v === undefined) {
      v = field(m.at(i));
      known.set(i, (v = Math.abs(v) < 0.05 ? 0 : v));
    }
    return v;
  };
  const key = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
  const cuts = new Map<string, number>();
  const corners = (f: number): [number, number, number] => [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]];
  for (let f = 0; f < m.triangles; f += 1) {
    const t = corners(f);
    const v = t.map(value);
    if (Math.min(...v) >= 0 || Math.max(...v) <= 0 || !where(m.center(f))) continue;
    for (let i = 0; i < 3; i += 1) {
      const j = (i + 1) % 3;
      if (v[i] * v[j] >= 0 || cuts.has(key(t[i], t[j]))) continue;
      let [lo, hi] = [m.at(t[i]), m.at(t[j])];
      for (let n = 0; n < 20; n += 1) {
        const c = mix([0, 0, 0] as Vec3, lo, hi, 0.5);
        if (field(c) < 0 === v[i] < 0) lo = c;
        else hi = c;
      }
      cuts.set(key(t[i], t[j]), out.vertex(...lo));
    }
  }
  for (let f = 0; f < m.triangles; f += 1) {
    const t = corners(f);
    const e = t.map((a, i) => cuts.get(key(a, t[(i + 1) % 3])) ?? -1);
    const tri = (a: number, b: number, c: number) => out.tri(a, b, c, m.c[f * 3], m.k[f]);
    const n = e.filter((x) => x >= 0).length;
    // start from the side that is cut alone, or else from the one left whole
    const i = n === 1 ? e.findIndex((x) => x >= 0) : Math.max(0, e.indexOf(-1));
    const [a, b, c] = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
    const [ab, bc, ca] = [e[i], e[(i + 1) % 3], e[(i + 2) % 3]];
    if (n === 0) tri(a, b, c);
    else if (n === 1) {
      tri(a, ab, c);
      tri(ab, b, c);
    } else if (n === 2) {
      tri(c, ca, bc);
      tri(ca, a, b);
      tri(ca, b, bc);
    } else {
      tri(a, ab, ca);
      tri(ab, b, bc);
      tri(ca, bc, c);
      tri(ab, bc, ca);
    }
  }
  return out;
};
/** Puts a point of the outside where it belongs: on the rim, on a fold or on its break. */
const seat = (p: Vec3): Vec3 => {
  const [a, b] = [ball(p), empty(p)];
  if (Math.abs(a) > 0.8 || b < -0.8) return p;
  if (Math.min(Math.abs(a), Math.abs(b)) > 0.1 && Math.abs(b) < 0.8) return toEdge(ball, empty, p);
  return a + b > 0.05 ? toFold(p) : p;
};
/** Cuts the outside along its folds, so that every triangle lies on one break. */
const folded = (m: Mesh): Mesh => {
  let cut = m;
  breaks.forEach((b, i) => {
    cut = part(
      cut,
      (p) => {
        // most points are nowhere near this break
        if (p[0] * b[0] + p[1] * b[1] + p[2] * b[2] < 0.65 * Math.hypot(...p)) return 1;
        const d = over(p);
        const own = d[i];
        d[i] = -Infinity;
        return d.reduce((a, b) => Math.max(a, b)) - own;
      },
      skin,
    );
  });
  return cut.warp(seat);
};
type Face = readonly [number, number, number];
/**
 * Takes out the slivers of the outside that are tilted off their break, where they would catch the light and get lines of
 * their own: closes up a short side, or turns a side round between two faces of one break. No gap can open.
 */
const mended = (m: Mesh): Mesh => {
  const faces: (Face | null)[] = Array.from({ length: m.triangles }, (_, f) => [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]] as const);
  /** Normal of a face, twice as long as its area, the way it should look, and the break it belongs to, -1 inside. */
  const look = ([a, b, c]: Face): { n: Vec3; want: V; on: number } => {
    const [p, q, r] = [m.at(a), m.at(b), m.at(c)];
    const mid: Vec3 = [(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3, (p[2] + q[2] + r[2]) / 3];
    const n = cross([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, q, p), sub([0, 0, 0] as Vec3, r, p));
    const on = skin(mid) ? breakAt(mid)[0] : -1;
    return { n, want: on < 0 ? norm([0, 0, 0] as Vec3, n) : breaks[on], on };
  };
  /** How much of a face looks the wrong way. */
  const wrong = (n: V, want: V): number => {
    const l = Math.hypot(n[0], n[1], n[2]);
    return l < 1e-3 ? 0.5 : l - dot(n, want);
  };
  const rank = m.p.length / 3;
  const [atRim, atFold] = [new Uint8Array(rank), new Uint8Array(rank)];
  for (let i = 0; i < rank; i += 1) {
    const p = m.at(i);
    atRim[i] = +(Math.abs(ball(p)) + Math.abs(empty(p)) < 0.05);
    atFold[i] = +(breakAt(p)[1] < 0.05);
  }
  for (let round = 0, more = true; more && round < 12; round += 1) {
    more = false;
    const at = new Map<number, number[]>();
    faces.forEach((f, i) => f?.forEach((v) => (at.get(v) ?? at.set(v, []).get(v)!).push(i)));
    const next = (v: number): Set<number> => new Set(at.get(v)!.flatMap((i) => faces[i]!.filter((w) => w !== v)));
    const touched = new Set<number>();
    for (let i = 0; i < faces.length; i += 1) {
      const f = faces[i];
      if (!f || f.some((v) => touched.has(v))) continue;
      const { n, want, on } = look(f);
      if (on < 0 || wrong(n, want) < 0.03 * Math.hypot(...n)) continue;
      let least = -1e-3;
      let edit: { gone: number[]; born: Face[] } | null = null;
      const weigh = (gone: number[], born: Face[], before: number, after: number): void => {
        if (after - before < least) [least, edit] = [after - before, { gone, born }];
      };
      for (let k = 0; k < 3; k += 1) {
        const [a, b, c] = [f[k], f[(k + 1) % 3], f[(k + 2) % 3]];
        if (dist(m.at(a), m.at(b)) < 2)
          for (const [v, w] of [[a, b], [b, a]]) {
            if (atRim[v] > atRim[w] || atFold[v] > atFold[w] || [...next(v)].filter((x) => next(w).has(x)).length !== 2) continue;
            const gone = at.get(v)!;
            let [before, after] = [0, 0];
            const born: Face[] = [];
            for (const j of gone) {
              const old = look(faces[j]!);
              before += wrong(old.n, old.want);
              if (faces[j]!.includes(w)) continue;
              const g = faces[j]!.map((x) => (x === v ? w : x)) as unknown as Face;
              born.push(g);
              after += wrong(look(g).n, old.want);
            }
            weigh(gone, born, before, after);
          }
        const j = at.get(a)!.find((x) => x !== i && faces[x]!.includes(b));
        if (j === undefined) continue;
        const d = faces[j]!.find((x) => x !== a && x !== b)!;
        const other = look(faces[j]!);
        if (other.on !== on || next(c).has(d)) continue;
        const born: Face[] = [[a, d, c], [d, b, c]];
        weigh([i, j], born, wrong(n, want) + wrong(other.n, want), born.reduce((s, g) => s + wrong(look(g).n, want), 0));
      }
      const { gone, born } = edit ?? { gone: [], born: [] };
      for (const j of gone) {
        faces[j]!.forEach((v) => touched.add(v));
        faces[j] = null;
        more = true;
      }
      faces.push(...born);
    }
  }
  const out = new Mesh();
  out.p = [...m.p];
  for (const f of faces) if (f) out.tri(...f, m.c[0], m.k[0]);
  return out;
};
/** Pairs of surfaces that meet in a sharp edge, where that is, and a field that changes sign there. */
const EDGES: readonly [f: Sdf, g: Sdf, where: (p: Vec3) => boolean, field: Sdf][] = [
  [ball, empty, () => true, rim],
  [wound, hollow, (p) => !behind(p) && ball(p) < -1, (p) => wound(p) - hollow(p)],
  [gap, den, (p) => behind(p) && ball(p) < -1, (p) => gap(p) - den(p)],
];

/* ---------- the light ---------- */

/** A cleft in the back wall that gold light shines through: its middle and outline. */
export const LIGHT: Vec3 = [-1.2, -1, -6];
export const CLEFT: Vec2[] = [
  [-1.4, 8.6], [-0.2, 5.6], [0.3, 4.1], [-0.1, 3.4], [1.9, 1.2], [1.3, -0.4], [2.5, -2.4], [1.1, -4.3], [1.3, -5.4], [0.9, -8.2],
  [0, -5.8], [-1.3, -4.6], [-0.9, -3], [-2.4, -1.2], [-1.6, 0.2], [-2.2, 2], [-1.3, 3.2], [-1.6, 4.6],
];
const cleft = outline(CLEFT);
/** Its colour outward from the edge of the cleft, and how much of it shines by itself. */
const GLARE: readonly [number, Color, number][] = [
  [0, C.hot, 1],
  [0.7, C.gold, 1],
  [1.9, C.pennant, 1],
  [3.6, C.deepRose, 0.75],
  [6, C.amethyst, 0.45],
];
interface Light {
  /** the ground it is painted on, the distance from its cleft, and its size */
  on: (p: Vec3) => boolean;
  from: Sdf;
  size: number;
}
const SMALL = 0.55;
const [TC, TS] = [Math.cos(32 * DEG), Math.sin(32 * DEG)];
const LIGHTS: readonly Light[] = [
  { on: (p) => p[2] < 2 && hollow(p) < 0.6 && !behind(p), from: (p) => cleft(p[0] - LIGHT[0], p[1] - LIGHT[1]), size: 1 },
  // and a small one on the floor of the room at the back
  {
    on: (p) => behind(p) && den(p) < 0.4 && intoRear(p)[2] < -15,
    from: (p) => {
      const [x, y] = [(dot(p, RIGHT) + 1) / SMALL, dot(p, UP) / SMALL];
      return cleft(x * TC - y * TS, x * TS + y * TC) * SMALL;
    },
    size: SMALL,
  },
];

export const stone = (): Mesh => {
  let m = sculpt(body, { min: [-55, -55, -55], max: [55, 55, 55], cell: 1.6, color: C.ochre, smooth: 0 });
  // the outside lies exactly on its flat breaks
  m.warp((p) => (Math.abs(ball(p)) < 0.4 ? toBreak(p) : p));
  // no triangle may reach over a sharp edge, or it would tilt and catch the light
  for (const [f, g, where, field] of EDGES) {
    m.warp((p) => {
      if (!where(p)) return p;
      const [a, b] = [Math.abs(f(p)), Math.abs(g(p))];
      return Math.max(a, b) < (Math.min(a, b) > 0.1 ? 1.6 : 0.5) ? toEdge(f, g, p) : p;
    });
    m = part(m, field, where).warp((p) => (where(p) && Math.abs(field(p)) < 0.06 ? toEdge(f, g, p) : p));
  }
  m = mended(folded(simplify(folded(m), 0.22)));
  for (const tone of [C.crustPale, C.umber]) m = part(m, toned(tone), skin);
  // the rind follows the wall of the hollow; round the small one it is thinner
  const BANDS: readonly [number, Color][] = [
    [1.5, C.bone],
    [2.3, C.amethystPale],
    [3.3, C.crustPale],
  ];
  const THIN = 0.7;
  const onLip = (p: Vec3): boolean => !skin(p) && !behind(p) && wound(p) < hollow(p);
  const onRift = (p: Vec3): boolean => !skin(p) && behind(p) && gap(p) < den(p);
  // where a band turns a corner, a long edge can dip into it and out again: such edges are split
  const dips = (f: Sdf, d: number, a: Vec3, b: Vec3, c: Vec3): boolean => f(a) > d && f(b) > d && f(c) < d - 0.02;
  m.refine((a, b) => {
    if (dist(a, b) < 0.8) return false;
    const c = mix([0, 0, 0] as Vec3, a, b, 0.5);
    if (onLip(c)) return dips(ball, -1.6, a, b, c) || BANDS.some(([d]) => dips(hollow, d, a, b, c));
    return onRift(c) && (dips(ball, -1, a, b, c) || BANDS.some(([d]) => dips(den, d * THIN, a, b, c)));
  });
  for (const [d] of BANDS) {
    m = part(m, (p) => hollow(p) - d, onLip);
    m = part(m, (p) => den(p) - d * THIN, onRift);
  }
  m = part(m, (p) => ball(p) + 1.6, (p) => onLip(p) && hollow(p) > 3);
  m = part(m, (p) => ball(p) + 1, (p) => onRift(p) && den(p) > 2);
  for (const l of LIGHTS) {
    // finer triangles there, so the cleft keeps its corners
    m.refine((a, b) => {
      const c: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      if (!l.on(c)) return false;
      const d = l.from(c) / l.size;
      return d < 7 && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > (d < 2.5 ? 1.5 : 3) * l.size;
    });
    for (const [d] of GLARE) m = part(m, (p) => l.from(p) - d * l.size, l.on);
  }
  for (let f = 0; f < m.triangles; f += 1) {
    const c = m.center(f);
    // the mean over the corners is always on the right side of a cut, the middle of the face is not
    const mean = (field: Sdf): number => [0, 1, 2].reduce((s, i) => s + field(m.at(m.t[f * 3 + i])) / 3, 0);
    let color: Color = C.amethystDeep;
    if (skin(c)) color = tones[breakAt(c)[0]];
    else if (onLip(c) || onRift(c)) {
      const [room, thick, edge] = onRift(c) ? ([den, THIN, 1] as const) : ([hollow, 1, 1.6] as const);
      const h = mean(room);
      color = BANDS.find(([d]) => h < d * thick)?.[1] ?? (mean(ball) > -edge ? C.ochre : C.umber);
    } else {
      const l = LIGHTS.find((x) => x.on(c));
      const d = l ? mean(l.from) / l.size : Infinity;
      const glare = GLARE.find(([g]) => d < g);
      if (glare) [, color, m.g[f]] = glare;
    }
    m.c[f * 3] = m.c[f * 3 + 1] = m.c[f * 3 + 2] = color;
  }
  // cracks that run on from the ends of the breaks, over the outside
  const tree = new Bvh(m);
  // which corners touch the outside, and which a broken face
  const [outer, broken] = [new Uint8Array(m.p.length / 3), new Uint8Array(m.p.length / 3)];
  for (let f = 0; f < m.triangles; f += 1) for (let i = 0; i < 3; i += 1) (skin(m.center(f)) ? outer : broken)[m.t[f * 3 + i]] = 1;
  const crack = (w: number, way: Vec3[]): void => {
    const [a, b] = way;
    let far = -Infinity;
    // from the very end of a break, where there is one
    for (let i = 0; i < outer.length; i += 1) {
      const p = m.at(i);
      if (!outer[i] || !broken[i] || dist(p, a) > 4) continue;
      const on = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2]);
      if (on > far) [far, way[0]] = [on, p];
    }
    const steps = Array.from({ length: 24 }, (_, i) => (i + 1) / 24);
    const line = way.flatMap((p, i) => (i ? steps.map((k) => mix([0, 0, 0] as Vec3, way[i - 1], p, k)) : [p])).map((p, i) => {
      // a corner of the rim lies on the ground already, and a ray would slip past it
      if (i === 0 && far > -Infinity) return p;
      const s = drop(tree, [0, 0, 0], [-p[0], -p[1], -p[2]], 80);
      const k = 1 + 0.1 / Math.hypot(...s);
      return [s[0] * k, s[1] * k, s[2] * k] as Vec3;
    });
    const pts = thin(line, 0.03).map((i) => line[i]);
    const long = pts.reduce((l, p, i) => (i ? l + dist(pts[i - 1], p) : 0), 0);
    let run = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const next = run + dist(pts[i - 1], pts[i]);
      m.s.push({ a: pts[i - 1], b: pts[i], wa: w * (1 - run / long) ** 0.6, wb: w * Math.max(0, 1 - next / long) ** 0.6 });
      run = next;
    }
  };
  const rear = (...way: Vec2[]): Vec3[] => way.map(([x, y]) => drop(tree, fromRear([x, y, 0]), [-OUT[0], -OUT[1], -OUT[2]], 20));
  crack(1.2, rear([24.4, 8.4], [30, 9], [33.5, 13.5], [39.5, 14.5]));
  crack(0.8, rear([30, 9], [35.5, 6.2]));
  crack(1.2, rear([-11.7, 21.6], [-13.4, 27.5], [-18.5, 29.5], [-19, 36]));
  crack(1.2, rear([-9, -21.6], [-6.8, -27.5], [-10, -32], [-7.5, -39]));
  crack(1.2, [[-10, 43.4, 15.5], [-8.6, 46, 8.5], [-12.5, 45.5, 2.5], [-10.5, 46, -6]]);
  crack(1.2, [[10.8, -43.4, 14.6], [12, -44.3, 10.5], [8.2, -45.5, 6], [10, -46, -3]]);
  crack(1.2, [[30.3, 18.7, 30.2], [35, 20.6, 24], [38.4, 18.3, 18.5], [42, 21.5, 10]]);
  crack(1.2, [[-28.8, -22.6, 29.4], [-33, -25.6, 22], [-36.6, -24, 17.5], [-38.5, -27.8, 9]]);
  /** On the outside only the rim of the wounds is drawn and the folds between broad breaks, which stop short of a chipped corner. */
  const drawn = (p: Vec3): boolean => {
    if (rim(p) > 0.3) {
      const d = over(p);
      const [a, b] = leaders(d, 2);
      if (d[a] - d[b] > 1.6 || Math.max(a, b) >= broad.length) return false;
    }
    return LIGHTS.every((l) => !l.on(p) || l.from(p) > 2 * l.size);
  };
  const cracks = m.s.length;
  m.ink({ angle: 30, w: 0.8, min: 7, taper: 4, where: drawn });
  // a short line that leads nowhere looks like a scratch
  const known = m.s.slice(0, cracks);
  let lines: Stroke[][] = [];
  for (const s of m.s.slice(cracks)) {
    const run = lines.at(-1);
    if (run && dist(run.at(-1)!.b, s.a) < 1e-6) run.push(s);
    else lines.push([s]);
  }
  const meets = (p: Vec3, l: readonly Stroke[]): boolean =>
    l.some(({ a, b }) => {
      const d = sub([0, 0, 0] as Vec3, b, a);
      const t = clamp(dot(sub([0, 0, 0] as Vec3, p, a), d) / dot(d, d));
      return dist(p, mix([0, 0, 0] as Vec3, a, b, t)) < 0.05;
    });
  for (let n = -1; n !== lines.length; ) {
    n = lines.length;
    lines = lines.filter((l) => l.reduce((sum, s) => sum + dist(s.a, s.b), 0) > 13 || [l[0].a, l.at(-1)!.b].every((p) => meets(p, known) || lines.some((o) => o !== l && meets(p, o))));
  }
  m.s = [...known, ...lines.flat()];
  return m;
};

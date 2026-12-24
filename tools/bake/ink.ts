// Turns loose line segments into strokes a hand could have drawn: joined up, stray bits dropped, ends tapered.
import { type Vec3, dist, dot, norm, sub } from '../../src/math.ts';

/** Ink stroke between two points, with its width at each end (1 = a normal contour, 0 = tapered away). */
export interface Stroke {
  a: Vec3;
  b: Vec3;
  wa: number;
  wb: number;
  /** what the ends follow on a figure that moves */
  ba?: number;
  bb?: number;
}
export interface Segment {
  a: Vec3;
  b: Vec3;
  /** false for a faint fold that is only drawn when it carries on a clear one */
  strong?: boolean;
}
export interface ChainOptions {
  w?: number;
  /** Lines shorter than this are left out. */
  min?: number;
  /** Length over which loose ends thin out, in units. */
  taper?: number;
  /** Rounds of smoothing along the line. */
  round?: number;
  /** Points closer than this to a straight run are dropped. */
  tol?: number;
}

const KEY = 1e4;
export const pointKey = (x: number, y: number, z: number): string => `${Math.round(x * KEY)},${Math.round(y * KEY)},${Math.round(z * KEY)}`;

const turnCos = (from: Vec3, at: Vec3, to: Vec3): number => {
  const u = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, at, from));
  const v = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, to, at));
  return dot(u, v);
};

/** Joins segments end to end, going straight on where lines meet. */
export const paths = (segs: readonly Segment[]): { points: Vec3[]; closed: boolean; free: [boolean, boolean] }[] => {
  const node = new Map<string, number>();
  const at: { s: number; end: 0 | 1 }[][] = [];
  const ends = segs.map((s, i) =>
    ([s.a, s.b] as const).map((p, end) => {
      const key = pointKey(...p);
      let n = node.get(key);
      if (n === undefined) {
        node.set(key, (n = at.length));
        at.push([]);
      }
      at[n].push({ s: i, end: end as 0 | 1 });
      return n;
    }),
  );
  const point = (i: number, end: number): Vec3 => (end ? segs[i].b : segs[i].a);
  // pair up the segments at each meeting point, straightest first
  const next = segs.map(() => [-1, -1]);
  for (const here of at) {
    if (here.length < 2) continue;
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < here.length; i += 1)
      for (let j = i + 1; j < here.length; j += 1) {
        const [p, q] = [here[i], here[j]];
        if (p.s === q.s) continue;
        pairs.push([turnCos(point(p.s, 1 - p.end), point(p.s, p.end), point(q.s, 1 - q.end)), i, j]);
      }
    pairs.sort((x, y) => y[0] - x[0]);
    const used = new Set<number>();
    for (const [c, i, j] of pairs) {
      if (used.has(i) || used.has(j) || c < (here.length === 2 ? -0.2 : 0.45)) continue;
      used.add(i).add(j);
      next[here[i].s][here[i].end] = here[j].s * 2 + here[j].end;
      next[here[j].s][here[j].end] = here[i].s * 2 + here[i].end;
    }
  }
  const done = new Uint8Array(segs.length);
  const out: { points: Vec3[]; closed: boolean; free: [boolean, boolean] }[] = [];
  const loose = (i: number, end: number) => at[ends[i][end]].length === 1;
  const walk = (start: number, from: 0 | 1): void => {
    const points: Vec3[] = [point(start, from)];
    let i = start;
    let enter: number = from;
    let closed = false;
    for (;;) {
      done[i] = 1;
      points.push(point(i, 1 - enter));
      const n = next[i][1 - enter];
      if (n < 0) break;
      if (done[n >> 1]) {
        closed = n >> 1 === start;
        break;
      }
      i = n >> 1;
      enter = n & 1;
    }
    if (closed) points.pop();
    out.push({ points, closed, free: [loose(start, from), loose(i, 1 - enter)] });
  };
  for (let i = 0; i < segs.length; i += 1) {
    if (done[i]) continue;
    if (next[i][0] < 0) walk(i, 0);
    else if (next[i][1] < 0) walk(i, 1);
  }
  for (let i = 0; i < segs.length; i += 1) if (!done[i]) walk(i, 0);
  return out;
};

/** Fewest points that keep the line within `tol` of where it was. */
export const thin = (p: readonly Vec3[], tol: number): number[] => {
  const keep = [0];
  const rec = (a: number, b: number): void => {
    let [far, at] = [tol, -1];
    const d = sub([0, 0, 0] as Vec3, p[b], p[a]);
    const l2 = dot(d, d) || 1e-12;
    for (let i = a + 1; i < b; i += 1) {
      const v = sub([0, 0, 0] as Vec3, p[i], p[a]);
      const t = Math.max(0, Math.min(1, dot(v, d) / l2));
      const e = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
      if (e > far) [far, at] = [e, i];
    }
    if (at < 0) return void keep.push(b);
    rec(a, at);
    rec(at, b);
  };
  rec(0, p.length - 1);
  return keep;
};

const length = (p: readonly Vec3[]): number => p.reduce((s, q, i) => (i ? s + dist(p[i - 1], q) : 0), 0);
/** Adds points at the given distances along a line. */
const stops = (p: readonly Vec3[], at: readonly number[]): Vec3[] => {
  const out: Vec3[] = [p[0]];
  let run = 0;
  for (let i = 1; i < p.length; i += 1) {
    const l = dist(p[i - 1], p[i]);
    for (const d of at) {
      const t = (d - run) / l;
      if (t > 0.02 && t < 0.98) out.push([0, 1, 2].map((a) => p[i - 1][a] + (p[i][a] - p[i - 1][a]) * t) as Vec3);
    }
    out.push(p[i]);
    run += l;
  }
  return out;
};

export const strokes = (segs: readonly Segment[], { w = 1, min = 0, taper = 0, round = 0, tol = 0.004 }: ChainOptions = {}): Stroke[] => {
  let use = segs;
  if (segs.some((s) => s.strong === false)) {
    // faint folds stay only where they touch a clear one, directly or through others
    const at = new Map<string, number[]>();
    segs.forEach((s, i) => {
      for (const p of [s.a, s.b]) {
        const k = pointKey(...p);
        const l = at.get(k);
        if (l) l.push(i);
        else at.set(k, [i]);
      }
    });
    const keep = new Uint8Array(segs.length);
    const todo = segs.flatMap((s, i) => (s.strong === false ? [] : [i]));
    todo.forEach((i) => (keep[i] = 1));
    while (todo.length) {
      const s = segs[todo.pop()!];
      for (const p of [s.a, s.b])
        for (const o of at.get(pointKey(...p))!)
          if (!keep[o]) {
            keep[o] = 1;
            todo.push(o);
          }
    }
    use = segs.filter((_, i) => keep[i]);
  }
  const out: Stroke[] = [];
  for (const line of paths(use)) {
    let pts = line.closed ? [...line.points, line.points[0]] : line.points;
    if (length(pts) < min) continue;
    for (let r = 0; r < round; r += 1) {
      const was = pts;
      const n = was.length;
      pts = was.map((p, i) => {
        if (i === 0 || i === n - 1) return p;
        const [a, b] = [was[i - 1], was[i + 1]];
        return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4];
      });
    }
    const total = length(pts);
    const t = Math.min(taper, total * 0.45);
    // a tapered line keeps a point where the taper ends, so its middle stays full
    const keep = thin(pts, tol).map((i) => pts[i]);
    if (t > 0 && !line.closed) pts = stops(keep, [t, total - t]);
    else pts = keep;
    let run = 0;
    const width = (d: number): number => {
      if (line.closed || t <= 0) return w;
      const a = line.free[0] || min > 0 ? d / t : 1;
      const b = line.free[1] || min > 0 ? (total - d) / t : 1;
      return w * Math.min(1, 0.12 + 0.88 * Math.min(a, b));
    };
    for (let i = 1; i < pts.length; i += 1) {
      const d = run + dist(pts[i - 1], pts[i]);
      out.push({ a: [...pts[i - 1]], b: [...pts[i]], wa: width(run), wb: width(d) });
      run = d;
    }
  }
  return out;
};

/** Last step before packing: joins what lies in line, so a long straight edge is a single stroke. */
export const tidy = (list: readonly Stroke[], tol: number): Stroke[] => {
  const sets = new Map<number, Stroke[]>();
  const out: Stroke[] = [];
  for (const s of list) {
    if (dist(s.a, s.b) < 1e-5) continue;
    if (s.wa !== s.wb) {
      out.push(s);
      continue;
    }
    const l = sets.get(s.wa);
    if (l) l.push(s);
    else sets.set(s.wa, [s]);
  }
  for (const [w, l] of sets)
    for (const line of paths(l)) {
      const pts = line.closed ? [...line.points, line.points[0]] : line.points;
      const keep = thin(pts, tol);
      for (let i = 1; i < keep.length; i += 1) out.push({ a: pts[keep[i - 1]], b: pts[keep[i]], wa: w, wb: w });
    }
  return out;
};

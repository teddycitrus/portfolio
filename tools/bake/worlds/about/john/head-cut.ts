// Borders on a fine skin: like Mesh.cut, but points close to the line are moved onto it, so no slivers are left behind.
import { type Vec3, dot, len, sub } from '../../../../../src/math.ts';
import { type Color, Mesh, blend } from '../../../mesh.ts';

interface Border {
  /** Colour of the side where the field is below zero, and of the other. */
  inside?: Color;
  outside?: Color;
  /** Takes the inside away. */
  drop?: boolean;
  /** Only faces with their middle here are looked at. */
  where?: (p: Vec3) => boolean;
  /** Brings a point that was moved back onto the surface. */
  place?: (p: Vec3) => Vec3;
  /** Points that may not be moved any more; the ones on this border are added. */
  held: Set<number>;
}

export const trim = (m: Mesh, field: (p: Vec3) => number, { inside, outside, drop = false, where, place = (p) => p, held }: Border): Mesh => {
  const seen = Array.from({ length: m.triangles }, (_, f) => !where || where(m.center(f)));
  const around = new Map<number, number[]>();
  for (let f = 0; f < seen.length; f += 1) for (let i = 0; i < 3; i += 1) around.set(m.t[f * 3 + i], [...(around.get(m.t[f * 3 + i]) ?? []), f]);
  const val = new Map<number, number>();
  const at = (i: number): number => val.get(i) ?? (val.set(i, field(m.at(i)) || 1e-6), val.get(i)!);
  const between = (a: number, b: number, t: number): Vec3 => {
    const [p, q] = [m.at(a), m.at(b)];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  };
  const crossing = (a: number, b: number): number => {
    const below = at(a) < 0;
    let [lo, hi] = [0, 1];
    for (let n = 0; n < 20; n += 1) {
      const mid = (lo + hi) / 2;
      if (field(between(a, b, mid)) < 0 === below) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const size = (a: number, b: number): number => len(sub([0, 0, 0] as Vec3, m.at(a), m.at(b)));

  /* points near the line go onto it */
  const best = new Map<number, { far: number; p: Vec3 }>();
  const offer = (i: number, far: number, p: Vec3): void => {
    if (!held.has(i) && (best.get(i)?.far ?? Infinity) > far) best.set(i, { far, p });
  };
  for (let f = 0; f < seen.length; f += 1) {
    if (!seen[f]) continue;
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = [m.t[f * 3 + i], m.t[f * 3 + ((i + 1) % 3)]];
      if (a > b && seen[f] && at(a) < 0 === at(b) < 0) continue;
      if (at(a) < 0 === at(b) < 0) continue;
      const t = crossing(a, b);
      if (t < 0.36) offer(a, t * size(a, b), between(a, b, t));
      else if (t > 0.64) offer(b, (1 - t) * size(a, b), between(a, b, t));
    }
  }
  for (const [i, { p }] of [...best].sort((x, y) => x[1].far - y[1].far)) {
    const old = m.at(i);
    const before = around.get(i)!.map((f) => m.faceNormal(f));
    const to = place(p);
    m.p.splice(i * 3, 3, ...to);
    if (around.get(i)!.some((f, k) => !(dot(m.faceNormal(f), before[k]) > 0.45))) {
      m.p.splice(i * 3, 3, ...old);
      continue;
    }
    val.set(i, 0);
    held.add(i);
  }

  /* and what still crosses it is cut */
  const cuts = new Map<string, number>();
  const cut = (a: number, b: number): number => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let i = cuts.get(key);
    if (i === undefined) {
      cuts.set(key, (i = m.vertex(...place(between(a, b, Math.min(0.96, Math.max(0.04, crossing(a, b))))))));
      held.add(i);
    }
    return i;
  };
  const [t, c, k, g, o] = [m.t, m.c, m.k, m.g, m.o];
  [m.t, m.c, m.k, m.g, m.o] = [[], [], [], [], []];
  for (let f = 0; f < seen.length; f += 1) {
    const emit = (v: number[], col: Color[], below: boolean | null): void => {
      if (drop && below) return;
      const over = below === null ? undefined : below ? inside : outside;
      m.t.push(...v);
      m.c.push(...(over === undefined ? col : [over, over, over]));
      m.k.push(k[f]);
      m.g.push(g[f]);
      m.o.push(o[f]);
    };
    const [v, col] = [t.slice(f * 3, f * 3 + 3), c.slice(f * 3, f * 3 + 3)];
    const s = seen[f] ? v.map((i) => Math.sign(at(i))) : [];
    if (!seen[f]) {
      emit(v, col, null);
      continue;
    }
    if (!(s.includes(1) && s.includes(-1))) {
      // all three on the line: the middle decides
      const below = s.includes(-1) || (!s.includes(1) && field(m.center.call({ t: v, at: (i: number) => m.at(i) } as never, 0)) < 0);
      emit(v, col, below);
      continue;
    }
    const zero = s.indexOf(0);
    if (zero >= 0) {
      const [i, j, l] = [zero, (zero + 1) % 3, (zero + 2) % 3];
      const e = cut(v[j], v[l]);
      const mid = blend(col[j], col[l], 0.5);
      emit([v[i], v[j], e], [col[i], col[j], mid], s[j] < 0);
      emit([v[i], e, v[l]], [col[i], mid, col[l]], s[l] < 0);
      continue;
    }
    const lone = s.findIndex((x, i) => x !== s[(i + 1) % 3] && x !== s[(i + 2) % 3]);
    const [i, j, l] = [lone, (lone + 1) % 3, (lone + 2) % 3];
    const [e1, e2] = [cut(v[i], v[j]), cut(v[i], v[l])];
    const [m1, m2] = [blend(col[i], col[j], 0.5), blend(col[i], col[l], 0.5)];
    emit([v[i], e1, e2], [col[i], m1, m2], s[i] < 0);
    if (size(e1, v[l]) < size(e2, v[j])) {
      emit([e1, v[j], v[l]], [m1, col[j], col[l]], s[i] > 0);
      emit([e1, v[l], e2], [m1, col[l], m2], s[i] > 0);
    } else {
      emit([e1, v[j], e2], [m1, col[j], m2], s[i] > 0);
      emit([v[j], v[l], e2], [col[j], col[l], m2], s[i] > 0);
    }
  }
  return m;
};

/** Points no face uses any more are taken out. */
export const tidied = (m: Mesh): Mesh => {
  const to = new Map<number, number>();
  const p: number[] = [];
  m.t = m.t.map((i) => {
    let n = to.get(i);
    if (n === undefined) {
      to.set(i, (n = p.length / 3));
      p.push(...m.at(i));
    }
    return n;
  });
  m.p = p;
  return m;
};

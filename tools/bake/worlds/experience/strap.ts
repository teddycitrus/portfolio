// Bar with a square-cut section that follows a path: ribs, keels, battens, arms.
import { type Vec3, cross, norm, sub } from '../../../../src/math.ts';
import type { Color, Mesh } from '../../mesh.ts';
import { loft } from '../../shapes.ts';

type Along = number | ((k: number) => number);

/**
 * `wide` is the direction the width `w` lies in, `t` the thickness across it; both may change along the path (0..1).
 * The edges are inked with weight `ink`. `skip` leaves out the long edges of step i that something covers: `inner` tells
 * which face they belong to, the one toward (path x wide) or the other. `ends` says which ends get a line.
 */
export const strap = (path: readonly Vec3[], wide: Vec3, w: Along, t: Along, color: Color, { ink = 0, skip, ends = [true, true] }: { ink?: number; skip?: (i: number, inner: boolean) => boolean; ends?: [boolean, boolean] } = {}): Mesh => {
  const n = path.length;
  const size = (f: Along, i: number): number => (typeof f === 'number' ? f : f(i / (n - 1)));
  const sections = path.map((p, i) => {
    const dir = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    const b = norm([0, 0, 0] as Vec3, cross([0, 0, 0] as Vec3, dir, wide));
    const a = cross([0, 0, 0] as Vec3, b, dir);
    const [x, y] = [size(w, i) / 2, size(t, i) / 2];
    return [[x, y], [-x, y], [-x, -y], [x, -y]].map(([u, v]) => [0, 1, 2].map((k) => p[k] + a[k] * u + b[k] * v) as Vec3);
  });
  const m = loft(sections, color, { smooth: 0 });
  if (!ink) return m;
  const draw = (a: Vec3, b: Vec3) => m.s.push({ a: [...a] as Vec3, b: [...b] as Vec3, wa: ink, wb: ink });
  for (let k = 0; k < 4; k += 1) {
    for (let i = 1; i < n; i += 1) if (!skip?.(i, k < 2)) draw(sections[i - 1][k], sections[i][k]);
    [sections[0], sections[n - 1]].forEach((s, i) => { if (ends[i]) draw(s[k], s[(k + 1) % 4]); });
  }
  return m;
};

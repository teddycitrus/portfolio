// Rock in beds, broken by grooves.
import { type Vec3, clamp } from '../../../../src/math.ts';
import type { Color, Mesh } from '../../mesh.ts';
import { noise } from '../../noise.ts';
import type { Sdf } from '../../sdf.ts';

/** One bed from the top down: how deep it goes, how far it reaches at its top and foot, how broken it is (1 = as the rest). */
export interface Bed {
  h: number;
  from: number;
  to: number;
  color: Color;
  broken?: number;
}
export interface Crag {
  seed: number;
  beds: readonly Bed[];
  /** depth of the grooves running down it, as a share of its width */
  flute: number;
  /** how unevenly each bed sticks out */
  rough: number;
  /** how many grooves, roughly */
  grain: number;
  at: Vec3;
}

/** The solid, and how far down its beds a point lies. */
export const crag = (c: Crag): { solid: Sdf; level: (p: Vec3) => number } => {
  const [ox, oy, oz] = c.at;
  const level = (p: Vec3): number => oy - p[1] + noise((p[0] - ox) / 5.5, (p[2] - oz) / 5.5, c.seed, c.seed) * 0.5;
  const solid = (p: Vec3): number => {
    const [x, z] = [p[0] - ox, p[2] - oz];
    const y = level(p);
    const l = Math.hypot(x, z) || 1e-6;
    const [cx, cz] = [x / l, z / l];
    const groove = Math.min(1, Math.abs(noise(cx * c.grain, cz * c.grain, c.seed * 1.7 + y * 0.05, c.seed + 1)) * 4.5) - 0.8;
    let best = Infinity;
    let top = 0;
    c.beds.forEach((b, i) => {
      const [k, thick] = [b.broken ?? 1, b.h > 1.3 ? 1 : 0.3];
      const w = (b.from + (b.to - b.from) * clamp((y - top) / b.h)) * (1 + c.rough * k * noise(cx * 1.6 + i * 7, cz * 1.6, c.seed * 3.1 + i, c.seed + i) + c.flute * k * groove * thick);
      best = Math.min(best, Math.max((l - w) * 0.8, i ? top - y : p[1] - oy, y - top - b.h));
      top += b.h;
    });
    return best;
  };
  return { solid, level };
};

/** Colours each bed and keeps its borders clean. */
export const strata = (m: Mesh, c: Crag, where: (p: Vec3) => boolean): void => {
  const { level } = crag(c);
  const ends: number[] = [];
  c.beds.forEach((b, i) => ends.push((ends[i - 1] ?? 0) + b.h));
  for (let i = 0; i < ends.length - 1; i += 1) m.cut((p) => level(p) - ends[i], { where });
  for (let f = 0; f < m.triangles; f += 1) {
    const p = m.center(f);
    if (where(p)) m.c.fill(c.beds[Math.max(0, ends.findIndex((e) => level(p) < e))].color, f * 3, f * 3 + 3);
  }
};

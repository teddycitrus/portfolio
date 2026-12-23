// The few things that grow here: agave rosettes, ribbed barrel cactus, tall saguaro.
import { type Vec3, DEG, TAU } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { rng } from '../../noise.ts';
import { C } from '../../palette.ts';
import { ball, curve3, loft, tube } from '../../shapes.ts';

/** Thick pointed leaves in a spiral. */
export const agave = (seed: number, r: number): Mesh => {
  const rand = rng(seed);
  const m = new Mesh();
  const n = 13;
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const lean = 12 + t * 58 + rand() * 6;
    const l = r * (0.75 + 0.35 * t) * (0.9 + rand() * 0.2);
    const w = l * 0.15;
    const steps = 5;
    const leaf = loft(
      Array.from({ length: steps + 1 }, (_, k) => {
        const s = k / steps;
        const wide = w * Math.sin(Math.min(1, s * 1.5 + 0.35) * Math.PI * 0.5) * (1 - s ** 3) + 0.004;
        const [y, z] = [s * l, 0.14 * l * s * s];
        const thick = wide * 0.35;
        return [[-wide, y, z], [0, y, z + thick * 0.4], [wide, y, z], [0, y, z - thick]] as Vec3[];
      }),
      i % 2 ? C.leaf : C.leafDark,
      { smooth: 0 },
    );
    m.add(leaf.turnX(lean).turnY(i * 137.5));
  }
  return m.ink({ angle: 60, w: 0.45 });
};

const ribbed = (path: readonly Vec3[], r: (t: number) => number, ribs: number, color: number): Mesh => {
  const m = tube(path, r, ribs * 2, color, { smooth: 0 });
  // every other line of points is pulled in, which makes the ribs
  const rings = path.length;
  for (let j = 0; j < rings; j += 1) {
    const ring = Array.from({ length: ribs * 2 }, (_, s) => j * ribs * 2 + s);
    if (ring.some((i) => i * 3 + 2 >= m.p.length)) break;
    const c = path[j];
    ring.forEach((i, s) => {
      if (s % 2) for (let a = 0; a < 3; a += 1) m.p[i * 3 + a] = c[a] + (m.p[i * 3 + a] - c[a]) * 0.78;
    });
  }
  return m;
};

export const barrel = (seed: number, r: number): Mesh => {
  const steps = 7;
  const path = Array.from({ length: steps + 1 }, (_, i): Vec3 => [0, (i / steps) * r * 1.7 - r * 0.15, 0]);
  const m = ribbed(path, (t) => r * Math.sin((0.16 + t * 0.8) * Math.PI) ** 0.6 + 0.02, 10, C.leaf).ink({ angle: 30, w: 0.4 });
  const rand = rng(seed);
  for (let i = 0; i < 3; i += 1) {
    const a = rand() * TAU;
    m.add(ball(r * 0.16, 8, 5, i ? C.pennant : C.red).move(Math.cos(a) * r * 0.25, r * 1.52, Math.sin(a) * r * 0.25));
  }
  return m;
};

export const saguaro = (seed: number, h: number): Mesh => {
  const rand = rng(seed);
  const r = h * 0.075;
  const cap = (t: number) => (t > 0.94 ? 0.62 : t > 0.86 ? 0.9 : 1);
  const up = Array.from({ length: 9 }, (_, i): Vec3 => [0, (i / 8) * h - 0.3, 0]);
  const m = ribbed([...up, [0, h - 0.3 + r * 0.5, 0]], (t) => r * cap(t) * (0.9 + 0.12 * Math.sin(t * 3)), 8, C.leafDark);
  const arms = 1 + Math.floor(rand() * 2.4);
  for (let i = 0; i < arms; i += 1) {
    const a = (rand() * 60 + i * 160) * DEG;
    const y = h * (0.36 + rand() * 0.2);
    const l = h * (0.24 + rand() * 0.16);
    const out = r * 3.1;
    const pts = curve3([[0, y, 0], [out * 0.7, y - r * 0.1, 0], [out, y + r * 1.3, 0], [out, y + l * 0.6, 0], [out, y + l, 0]], 3).map((p): Vec3 => [p[0] * Math.cos(a), p[1], p[0] * Math.sin(a)]);
    m.add(ribbed(pts, (t) => r * 0.72 * cap(t), 7, C.leafDark));
  }
  return m.ink({ angle: 30, w: 0.4, borders: false });
};

export const asset = (): Mesh => agave(1, 1.2).add(barrel(2, 0.7).move(2.6, 0, 0), saguaro(3, 5).move(5.5, 0, 0), saguaro(5, 3.6).move(-3, 0, 0), agave(8, 0.8).move(-1.6, 0, 1.4));

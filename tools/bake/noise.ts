// Seeded randomness and smooth noise, so every bake gives the same world.

/** mulberry32 */
export const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const hash = (x: number, y: number, z: number, seed: number): number => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(seed + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};

const GRAD: readonly (readonly [number, number, number])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1], [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise, about -1..1. */
export const noise = (x: number, y: number, z: number, seed = 0): number => {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];
  const [u, v, w] = [fade(fx), fade(fy), fade(fz)];
  const g = (dx: number, dy: number, dz: number): number => {
    const q = GRAD[hash(ix + dx, iy + dy, iz + dz, seed) & 15];
    return q[0] * (fx - dx) + q[1] * (fy - dy) + q[2] * (fz - dz);
  };
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v),
    l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v),
    w,
  );
};

/** Layered noise, about -1..1. */
export const fbm = (x: number, y: number, z: number, octaves = 4, seed = 0, gain = 0.5): number => {
  let [sum, amp, total, f] = [0, 1, 0, 1];
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * noise(x * f, y * f, z * f, seed + i * 17);
    total += amp;
    amp *= gain;
    f *= 2.03;
  }
  return sum / total;
};

/** Sharp crests, 0..1. */
export const ridge = (x: number, y: number, z: number, octaves = 4, seed = 0): number => {
  let [sum, amp, total, f] = [0, 1, 0, 1];
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * (1 - Math.abs(noise(x * f, y * f, z * f, seed + i * 31)) * 1.6);
    total += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return Math.max(0, sum / total);
};

/** Distances to the two nearest scattered points, and a stable 0..1 id for the nearest. */
export const cells = (x: number, y: number, z: number, seed = 0): { d1: number; d2: number; id: number } => {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  let [d1, d2, id] = [9, 9, 0];
  for (let k = -1; k <= 1; k += 1)
    for (let j = -1; j <= 1; j += 1)
      for (let i = -1; i <= 1; i += 1) {
        const h = hash(ix + i, iy + j, iz + k, seed);
        const px = ix + i + (h & 1023) / 1023;
        const py = iy + j + ((h >>> 10) & 1023) / 1023;
        const pz = iz + k + ((h >>> 20) & 1023) / 1023;
        const d = Math.hypot(px - x, py - y, pz - z);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = (hash(ix + i, iy + j, iz + k, seed + 99) & 65535) / 65535;
        } else if (d < d2) d2 = d;
      }
  return { d1, d2, id };
};

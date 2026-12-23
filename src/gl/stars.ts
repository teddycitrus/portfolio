// The star field: a direction and a size each, thicker along the pale river of the sky and in loose clusters.
import { type Vec3, norm } from '../math.ts';

/** Four numbers a star: direction, then size in thousandths of the view height plus 100 per tint. */
export const makeStars = (n = 4200): Float32Array<ArrayBuffer> => {
  const out = new Float32Array(n * 4);
  let a = 1234567;
  const rand = () => (a = (a * 16807) % 2147483647) / 2147483647;
  const d: Vec3 = [0, 0, 0];
  const home: Vec3 = [0, 0, 1];
  let left = 0;
  for (let i = 0; i < n; ) {
    for (let k = 0; k < 3; k += 1) d[k] = rand() * 2 - 1;
    const l = Math.hypot(...d);
    if (l > 1 || l < 0.05) continue;
    if (left > 0) {
      // one of a cluster: close to the last lone star
      left -= 1;
      for (let k = 0; k < 3; k += 1) d[k] = home[k] + d[k] * 0.09;
    }
    norm(d, d);
    const h = d[0] * 0.31 + d[1] * 0.9 - d[2] * 0.3;
    if (left <= 0 && rand() > 0.4 + 0.6 * Math.exp(-h * h * 9)) continue;
    if (left <= 0 && rand() < 0.07) {
      left = 4 + Math.floor(rand() * 8);
      for (let k = 0; k < 3; k += 1) home[k] = d[k];
    }
    const q = rand();
    // most are dust, one in ten stands out, a handful flare
    const size = i % 260 === 0 ? 5.5 + rand() * 1.5 : q > 0.9 ? 3 + rand() * 1.2 : 1.1 + rand() * rand() * 1.8;
    const t = rand();
    out.set(d, i * 4);
    out[i * 4 + 3] = size + (t < 0.6 ? 0 : t < 0.85 ? 100 : 200);
    i += 1;
  }
  return out;
};

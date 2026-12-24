// Plain off-white sneakers.
import { skin } from '../../../../../src/bones.ts';
import { type Vec3, smooth } from '../../../../../src/math.ts';
import { Bvh } from '../../../bvh.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { curve2, tube } from '../../../shapes.ts';
import { Net, type Pair, outward, round } from './body-cloth.ts';
import { other } from './body-plan.ts';

/** The edge of the sole seen from above, heel at the back: outer side is +x. */
const EDGE: Pair[] = [[0.002, -0.081], [0.026, -0.07], [0.0355, -0.03], [0.0385, 0.035], [0.0475, 0.102], [0.044, 0.152], [0.028, 0.191], [0.004, 0.207], [-0.021, 0.202], [-0.0405, 0.172], [-0.0465, 0.122], [-0.034, 0.045], [-0.0325, -0.03], [-0.023, -0.071]];
/** Across the shoe from its outer edge over the top to its inner edge. */
const UPPER: { z: number; out: number; in: number; top: number; mid: number }[] = [
  { z: -0.074, out: 0.018, in: -0.016, top: 0.078, mid: 0.001 },
  { z: -0.035, out: 0.0335, in: -0.0305, top: 0.094, mid: 0.001 },
  { z: 0.035, out: 0.037, in: -0.032, top: 0.1, mid: 0.001 },
  { z: 0.075, out: 0.041, in: -0.038, top: 0.087, mid: 0 },
  { z: 0.112, out: 0.044, in: -0.0425, top: 0.07, mid: -0.001 },
  { z: 0.148, out: 0.0415, in: -0.0415, top: 0.0595, mid: -0.002 },
  { z: 0.18, out: 0.032, in: -0.0345, top: 0.051, mid: -0.004 },
  { z: 0.199, out: 0.014, in: -0.021, top: 0.039, mid: -0.005 },
];
/** The sole curls up a little at the toes. */
const curl = (z: number): number => 0.009 * smooth(0.13, 0.21, z);

const shoe = (): Mesh => {
  const m = new Mesh();
  const edge = curve2(EDGE, 1, true);
  const ring = (y: number, k: number): number[] => edge.map(([x, z]) => m.vertex(x * k, y + curl(z), 0.063 + (z - 0.063) * k));
  const rows = [ring(0.0015, 0.95), ring(0.005, 0.99), ring(0.024, 1), ring(0.0275, 0.9)];
  const n = edge.length;
  for (let r = 1; r < rows.length; r += 1)
    for (let i = 0; i < n; i += 1) {
      const k = (i + 1) % n;
      m.quad(rows[r - 1][k], rows[r - 1][i], rows[r][i], rows[r][k], C.sole, 70);
    }
  // the underside, as a strip from side to side
  for (let i = 0, k = n - 1; i < k - 1; i += 1, k -= 1) {
    m.tri(rows[0][i], rows[0][i + 1], rows[0][k], C.sole, 50);
    if (i + 1 < k - 1) m.tri(rows[0][i + 1], rows[0][k - 1], rows[0][k], C.sole, 50);
  }
  const net = new Net();
  const secs = UPPER.map(({ z, out, in: inn, top, mid }) => {
    const h = top - 0.022;
    const at = (x: number, k: number): Vec3 => [x, 0.022 + curl(z) + h * k, z];
    return net.points([at(out * 0.98, -0.05), at(out * 1.02, 0.38), at(out * 0.8 + mid * 0.2, 0.8), at(mid + (out - mid) * 0.3, 1), at(mid + (inn - mid) * 0.3, 1), at(inn * 0.8 + mid * 0.2, 0.8), at(inn * 1.02, 0.38), at(inn * 0.98, -0.05)]);
  });
  net.weave(secs, C.shoe, { loop: true });
  net.close(secs[0], C.shoe, true, [0, 0, -0.003]);
  net.close(secs[secs.length - 1], C.shoe, false, [0, 0, 0.006]);
  const upper = outward(round(net)).mesh(70);

  /* seams and laces are laid on from above or from the side */
  const tree = new Bvh(upper);
  const down = ([x, z]: Pair, lift = 0.0006): Vec3 => {
    const hit = tree.ray([x, 0.2, z], [0, -1, 0], 0.2);
    return [x, (hit < 0 ? 0.17 : 0.2 - hit) + lift, z];
  };
  const seam = (spots: Pair[], w: number, taper = 0.15): void => {
    upper.line(curve2(spots, 3).map((p) => down(p)), { w, taper });
  };
  // toe cap, then the panel the laces run through
  seam([[0.0405, 0.128], [0.03, 0.141], [0.012, 0.149], [-0.008, 0.15], [-0.027, 0.144], [-0.04, 0.13]], 0.65);
  seam([[0.0155, 0.06], [0.0175, 0.09], [0.0155, 0.116], [0.008, 0.129], [-0.006, 0.131], [-0.0155, 0.12], [-0.0185, 0.092], [-0.0165, 0.06]], 0.6, 0.05);
  seam([[0.036, 0.07], [0.0335, 0.094], [0.036, 0.116]], 0.45);
  seam([[-0.0345, 0.07], [-0.0325, 0.094], [-0.0355, 0.114]], 0.45);
  for (const [z, half] of [[0.077, 0.0165], [0.0925, 0.0165], [0.107, 0.0145]] as const) {
    const lace = tube([-1, -0.35, 0.35, 1].map((k) => down([k * half, z + 0.002 * k], 0.0008)), 0.0026, 4, C.shoe, { caps: false, smooth: 80 });
    upper.add(lace);
    upper.line([-1, 0, 1].map((k) => down([k * half, z + 0.002 * k + 0.0042], 0.0007)), { w: 0.55, taper: 0.1 });
  }
  // where the upper meets the sole, and the groove along the sole
  const round2 = (y: number, k: number): Vec3[] => curve2(EDGE, 2, true).map(([x, z]) => [x * k, y + curl(z), 0.063 + (z - 0.063) * k]);
  upper.line(round2(0.0275, 0.968), { w: 0.7, closed: true });
  upper.line(curve2(EDGE, 1, true).map(([x, z]) => [x * 1.004, 0.0165 + curl(z), 0.063 + (z - 0.063) * 1.004]), { w: 0.4, closed: true });
  return m.add(upper).turnY(8).move(0.1245, 0, -0.012);
};

export const shoes = (): Mesh => {
  const left = shoe();
  const tie = (p: Vec3): number => skin('toesL', 1 - smooth(0.09, 0.135, p[2]));
  return new Mesh().add(left.clone().bind(tie), left.mirrored('x').bind(other(tie)));
};

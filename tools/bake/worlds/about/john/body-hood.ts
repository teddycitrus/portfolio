// The hood of the hoodie, down: a thick roll of wool round the neck, and the bag of it on the back.
import { BONE } from '../../../../../src/bones.ts';
import { type Vec3, DEG } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { Bvh } from '../../../bvh.ts';
import { curve2 } from '../../../shapes.ts';
import { Net, type Pair, Skin, curls, outward, round } from './body-cloth.ts';
import { TRUNK } from './body-plan.ts';

/**
 * Cuts through it, from the middle of the back round the left side to the front: which way the cut looks, the point it
 * is measured from, and its outline as [out, up]: the seam at the neck, the roll of wool, the dip behind that, the edge
 * of the opening, then the outside down to the bottom and back underneath. `tip` leans a cut forward, where the roll
 * turns down.
 */
const CUTS: { deg: number; from: Pair; tip?: number; line: Pair[] }[] = [
  { deg: 0, from: [0, -0.02], line: [[0.052, 1.505], [0.07, 1.553], [0.1, 1.535], [0.13, 1.55], [0.156, 1.55], [0.183, 1.5], [0.196, 1.42], [0.178, 1.342], [0.12, 1.37]] },
  { deg: 32, from: [0, -0.02], line: [[0.054, 1.51], [0.073, 1.56], [0.101, 1.541], [0.128, 1.554], [0.152, 1.552], [0.177, 1.505], [0.188, 1.432], [0.17, 1.366], [0.12, 1.385]] },
  { deg: 62, from: [0, -0.02], line: [[0.058, 1.518], [0.077, 1.571], [0.1, 1.554], [0.121, 1.563], [0.141, 1.557], [0.159, 1.52], [0.163, 1.474], [0.148, 1.445], [0.11, 1.455]] },
  { deg: 90, from: [0, -0.02], line: [[0.063, 1.522], [0.081, 1.574], [0.099, 1.562], [0.114, 1.567], [0.13, 1.56], [0.142, 1.54], [0.141, 1.52], [0.126, 1.512], [0.09, 1.51]] },
  { deg: 104, from: [0.018, 0.018], line: [[0.052, 1.503], [0.066, 1.555], [0.082, 1.551], [0.096, 1.552], [0.11, 1.545], [0.121, 1.527], [0.12, 1.506], [0.106, 1.495], [0.072, 1.488]] },
  { deg: 100, from: [0.03, 0.068], tip: 32, line: [[0.036, 1.466], [0.045, 1.506], [0.062, 1.513], [0.078, 1.514], [0.09, 1.508], [0.095, 1.493], [0.092, 1.477], [0.081, 1.467], [0.056, 1.462]] },
  // the ends grow narrow and go down into the lapels, behind their free edge
  { deg: 90, from: [0.045, 0.103], tip: 74, line: [[0.034, 1.422], [0.036, 1.434], [0.046, 1.439], [0.055, 1.441], [0.062, 1.439], [0.065, 1.432], [0.063, 1.425], [0.057, 1.421], [0.046, 1.419]] },
];

export const hood = (): Mesh => {
  const net = new Net();
  const at = ({ deg, from, tip = 0, line }: (typeof CUTS)[number], side: number): Vec3[] => {
    const base = line.reduce((s, [, y]) => s + y / line.length, 0);
    return line.map(([o, y]) => {
      const [up, fore] = [(y - base) * Math.cos(tip * DEG), (y - base) * Math.sin(tip * DEG)];
      return [side * (from[0] + o * Math.sin(deg * DEG) - fore * Math.cos(deg * DEG)), base + up, from[1] - o * Math.cos(deg * DEG) + fore * Math.sin(deg * DEG)];
    });
  };
  const rows = [...CUTS.slice(1).reverse().map((c) => net.points(at(c, -1))), ...CUTS.map((c) => net.points(at(c, 1)))];
  net.weave(rows, (_, k) => (k < 4 ? C.wool : k < 7 ? C.hoodie : C.hoodieDeep), { loop: true });
  net.close(rows[0], C.wool, true);
  net.close(rows[rows.length - 1], C.wool);
  const m = outward(round(net)).mesh(88);
  const tree = new Bvh(m);
  /** a line on the back through points given as [across, height] */
  const line = (spots: Pair[], w: number, taper = 0.3): void => {
    m.line(curve2(spots, 3).map(([x, y]): Vec3 => [x, y, -0.4 + Math.max(0.1, tree.ray([x, y, -0.4], [0, 0, 1], 0.5))]), { w, taper });
  };
  // the seams, light because the back lies in the shade
  const on = new Skin(m.clone(), TRUNK, 0.3);
  const seams = [on.band([[0.63, 180], [0.57, 180.3], [0.51, 179.7], [0.455, 180]], 0.0024, C.wool, { steps: 2 }), on.band([[0.628, 222], [0.63, 200], [0.63, 180], [0.63, 160], [0.628, 138]], 0.0018, C.wool, { ends: 0.4, steps: 2, lift: 0.0024 })];
  line([[0.098, 1.49], [0.082, 1.452], [0.05, 1.42]], 0.75);
  line([[0.06, 1.375], [0.036, 1.392], [0.02, 1.422]], 0.45);
  line([[-0.102, 1.475], [-0.075, 1.428], [-0.04, 1.402]], 0.75);
  line([[-0.09, 1.512], [-0.066, 1.482], [-0.046, 1.47]], 0.4);
  curls(m, m, (p, n, color) => color === C.wool && n[1] > 0.05 && Math.abs(p[0]) > 0.07 && p[2] > -0.1, { gap: 0.06, seed: 23 });
  m.add(...seams);
  // rigid: the wool in front goes with the chest, the bag hangs from the nape
  return m.bind((p) => (p[2] < -0.055 ? BONE.hood : BONE.chest));
};

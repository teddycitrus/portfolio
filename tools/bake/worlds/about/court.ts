// What he does when he is not at a keyboard: a volleyball net in the sand, and a pull-up bar with rings.
import type { Vec3 } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { ball, bar, drum, sheet, torus, tube } from '../../shapes.ts';

export const volleyball = (r: number): Mesh => {
  const m = ball(r, 20, 12, C.bone);
  // three bands of three panels each, the way a real one is stitched
  const field = (k: number) => (p: Vec3) => Math.abs(p[k] / r + 0.28 * Math.sin((p[(k + 1) % 3] / r) * 1.6)) - 0.3;
  m.cut(field(0), { w: 0.5, inside: C.pennant, where: (p) => Math.abs(p[2]) > Math.abs(p[1]) * 0.9 });
  m.cut(field(1), { w: 0.5, inside: C.teal, where: (p) => Math.abs(p[0]) > Math.abs(p[2]) * 0.9 });
  return m;
};

export const net = (): Mesh => {
  const m = new Mesh();
  const [half, low, high] = [4.2, 1.35, 2.35];
  // the cord sags a little between the posts
  const sag = (x: number) => 0.16 * (1 - (x / half) ** 2);
  for (const s of [-1, 1]) {
    m.add(bar([s * (half + 0.25), -0.4, 0], [s * (half + 0.25), 2.75, 0], 0.075, 8, C.bone).ink({ angle: 60, w: 0.5 }));
    m.add(drum(0.12, 0.12, 0.1, 10, C.red).move(s * (half + 0.25), 2.72, 0), torus(0.09, 0.03, 10, 5, C.teal).move(s * (half + 0.25), 1.3, 0));
    // guy rope to a peg
    m.line([[s * (half + 0.25), 2.6, 0], [s * (half + 2.0), -0.05, 0.5]], { w: 0.5, taper: 0 });
    m.add(bar([s * (half + 1.95), -0.3, 0.48], [s * (half + 2.1), 0.22, 0.55], 0.04, 5, C.wood));
  }
  const tape = (y: number, t: number, color: number) =>
    m.add(
      sheet((u, v) => {
        const x = (u - 0.5) * (2 * half + 0.4);
        return [x, y - sag(x) - t + v * t, 0.02];
      }, 14, 1, color, { solid: 0.04, smooth: 30 }),
    );
  tape(high, 0.11, C.bone);
  tape(low, 0.06, C.bone);
  for (let x = -half; x <= half + 0.01; x += 0.28) m.line([[x, low - sag(x), 0], [x, high - 0.1 - sag(x), 0]], { w: 0.3, taper: 0 });
  for (let y = low + 0.16; y < high - 0.1; y += 0.17) {
    const row: Vec3[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const x = -half + (i / 10) * 2 * half;
      row.push([x, y - sag(x), 0]);
    }
    m.line(row, { w: 0.3, taper: 0 });
  }
  return m;
};

export const bars = (): Mesh => {
  const m = new Mesh();
  for (const x of [-1.1, 1.1]) {
    m.add(bar([x, -0.4, 0], [x, 2.9, 0], 0.07, 8, C.teal).ink({ angle: 60, w: 0.5 }));
    m.add(bar([x, 1.1, 0], [x, 0, 0.75], 0.045, 6, C.teal), bar([x, 1.1, 0], [x, 0, -0.75], 0.045, 6, C.teal));
  }
  m.add(bar([-1.3, 2.9, 0], [1.3, 2.9, 0], 0.055, 8, C.bone));
  for (const x of [-0.42, 0.42]) {
    const strap = Array.from({ length: 5 }, (_, i): Vec3 => [x, 2.9 - i * 0.27, 0.02 * i]);
    m.add(tube(strap, 0.028, 4, C.red, { flat: 0.4 }));
    m.add(torus(0.17, 0.025, 16, 5, C.wood).turnX(90).move(x, 1.65, 0.08));
  }
  return m;
};

export const asset = (): Mesh => net().add(bars().move(-8, 0, 1), volleyball(0.24).move(1.5, 0.24, 1.6));

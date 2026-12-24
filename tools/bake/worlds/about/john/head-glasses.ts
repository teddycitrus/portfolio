// Dark blue rectangular glasses: a strong bar along the top that runs on into the bridge, thin rims under it. Without
// lenses: nothing here may be see-through.
import type { Vec3 } from '../../../../../src/math.ts';
import { Mesh } from '../../../mesh.ts';
import { C } from '../../../palette.ts';
import { type Vec2, tube } from '../../../shapes.ts';

/** The front is a little bent round the face and leans back at the bottom; `back` is how far behind it. */
const plane = (x: number, y: number, back = 0): Vec3 => [x, y, 112.5 - 0.0022 * x * x + 0.1 * (y + 4) - back];
/** Depth of the frame. */
const DEEP = 3.6;

/** One corner of the opening: its middle, its radius, and the angles it runs through. */
const CORNERS: readonly (readonly [x: number, y: number, r: number, from: number, to: number])[] = [
  [51.4, 8.4, 5.2, 90, 0],
  [45.4, -9.4, 11.4, -8, -88],
  [23.6, -9, 11.8, -92, -170],
  [17.8, 6.6, 7, 176, 92],
];
/** Round the opening of the left side, from its top edge outward: the point, and which way is away from the middle. */
const opening = (): { at: Vec2; out: Vec2 }[] => {
  const all: { at: Vec2; out: Vec2 }[] = [];
  CORNERS.forEach(([x, y, r, from, to], c) => {
    for (let i = 0; i <= 4; i += 1) {
      const a = ((from + ((to - from) * i) / 4) * Math.PI) / 180;
      const out: Vec2 = [Math.cos(a), Math.sin(a)];
      all.push({ at: [x + out[0] * r, y + out[1] * r], out });
    }
    // the long edges bow a little
    if (c === 1) all.push({ at: [34.5, -21.3], out: [0, -1] });
    if (c === 3) all.push({ at: [34.5, 14.3], out: [0, 1] });
  });
  return all;
};
/** How broad the frame is there: a bar on top, thin below, strong where it carries the arms and the bridge. */
const broad = ([x, y]: Vec2, [, up]: Vec2): number => {
  const high = Math.max(0, Math.min(1, (y + 14) / 26));
  const bar = Math.max(0, up);
  return 1.6 + 1.7 * high * high + 1.5 * bar * bar + (x > 48 ? 0.9 * high : 0);
};

const side = (): Mesh => {
  const m = new Mesh();
  const ring = opening().map(({ at, out }) => {
    const w = broad(at, out);
    const [x, y] = [at[0] + out[0] * w, at[1] + out[1] * w];
    const [a, b] = [0.18 * w, 0.82 * w];
    const mid = (k: number): Vec2 => [at[0] + out[0] * k, at[1] + out[1] * k];
    // inner edge, the flat of the front between two slim bevels, outer edge, back
    return [plane(...at, 0.9), plane(...mid(a)), plane(...mid(b)), plane(x, y, 0.9), plane(x, y, DEEP), plane(...at, DEEP)].map((p) => m.vertex(...p));
  });
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const [p, q] = [ring[i], ring[(i + 1) % n]];
    for (let j = 0; j < 6; j += 1) {
      const k = (j + 1) % 6;
      // the bevel along the top catches the sky
      const lit = j === 2 && m.at(p[2])[1] > 12 && m.at(q[2])[1] > 12;
      m.quad(p[k], p[j], q[j], q[k], lit ? C.frameLit : C.frame, 30);
    }
  }
  return m;
};
/** From one top bar to the other, broad and slightly lower in the middle, with an arch over the nose. */
const bridge = (): Mesh => {
  const m = new Mesh();
  const rows = Array.from({ length: 9 }, (_, i) => {
    const x = -10.4 + (20.8 * i) / 8;
    const k = Math.abs(x) / 10.4;
    const [top, low] = [14.2 + 0.6 * k * k, 8.2 - 5.4 * k ** 2.4];
    const out = 1.1 * (1 - k * k);
    return [plane(x, low, 0.9 - out), plane(x, low + 0.9, -out), plane(x, top - 0.9, -out), plane(x, top, 0.9 - out), plane(x, top, DEEP), plane(x, low, DEEP)].map((p) => m.vertex(...p));
  });
  for (let i = 1; i < rows.length; i += 1) for (let j = 0; j < 6; j += 1) m.quad(rows[i - 1][j], rows[i][j], rows[i][(j + 1) % 6], rows[i - 1][(j + 1) % 6], j === 2 ? C.frameLit : C.frame, 30);
  return m;
};
export const glasses = (): Mesh => {
  // the arm starts broad at the hinge, passes the temple and rests on the ear
  const arm: Vec3[] = [[58.6, 11, 104.2], [62.4, 11, 101.6], [65.4, 10.6, 95], [68, 9.4, 70], [71.2, 6.6, 34], [71, 3, 8], [67, -2.6, -11], [62.5, -15, -21]];
  const one = side().add(tube(arm, (t) => 1.35 - 0.45 * t, 4, C.frame, { flat: 2.1, smooth: 180 }));
  arm.slice(2, 5).forEach((p, i) => one.s.push({ a: [p[0] + 1.3, p[1] + 1, p[2]], b: [arm[i + 3][0] + 1.2, arm[i + 3][1] + 1, arm[i + 3][2]], wa: 0.5, wb: 0.5 }));
  return one.add(one.clone().scale(-1, 1, 1), bridge()).outline(0);
};

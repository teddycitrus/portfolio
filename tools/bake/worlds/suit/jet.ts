// The end of the pack's arm with the controller on it. The origin is the point its stick tilts about.
import { type Vec3 } from '../../../../src/math.ts';
import { Mesh } from '../../mesh.ts';
import { C } from '../../palette.ts';
import { type Vec2, drum, extrude, lathe } from '../../shapes.ts';

/** Radius of the ball the stick turns on. */
const BALL = 0.0255;
/** The stick: a ball in the collar of the box, a waisted grip and a head for the thumb. It moves with the hand. */
export const stick = (): Mesh => {
  const m = lathe([-86, -20, 16, 52].map((deg): Vec2 => [Math.cos((deg * Math.PI) / 180) * BALL, Math.sin((deg * Math.PI) / 180) * BALL]), 16, C.grip, { smooth: 60 });
  return m.add(lathe([[0.0175, 0.017], [0.0155, 0.03], [0.0165, 0.108], [0.021, 0.119], [0.0215, 0.13], [0.015, 0.137], [0, 0.138]], 12, C.grip, { smooth: 40 })).outline(0);
};

export const jet = (): Mesh => {
  const m = new Mesh();
  // the arm: a flat slab that comes from under the elbow
  m.add(extrude([[-0.034, -0.3], [0.034, -0.3], [0.034, 0.064], [-0.034, 0.064]], 0.036, C.suit, { bevel: 0.004, smooth: 0 }).turnX(-90).move(0, -0.076, 0).ink({ angle: 60, w: 0.6 }));
  // the box of the controller, its top edges cut off
  const side: Vec2[] = [[-0.053, 0], [0.053, 0], [0.053, 0.032], [0.041, 0.046], [-0.041, 0.046], [-0.053, 0.032]];
  m.add(extrude(side, 0.08, C.suit, { bevel: 0.006, smooth: 0 }).turnY(90).move(0, -0.06, 0).ink({ angle: 25, w: 0.6 }));
  // where it stands on the arm
  m.line([[-0.0345, -0.0568, 0.0546], [0.0345, -0.0568, 0.0546]], { w: 0.6, taper: 0 });
  // collar round the ball, and a lamp
  m.add(lathe([[0.0225, -0.016], [0.0345, -0.0155], [0.033, -0.0085], [0.0285, -0.006], [0.0235, -0.0085]], 18, C.suitDeep, { smooth: 30 }).outline(0.7));
  const lamp: Vec3 = [0.029, -0.0145, 0.031];
  m.add(drum(0.0056, 0.005, 0.0028, 10, C.suitBand).outline(0.6).glow(0.6).move(...lamp));
  return m;
};

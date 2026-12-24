// What visitors see of themselves: the forearms of a spacesuit with the hands on the sticks of a jetpack, after the
// Manned Maneuvering Unit of 1984. The left stick moves, the right one turns. The eye is at the origin and looks down -Z.
// Each side is modelled round the point its stick tilts about, so it can be put wherever the screen has room for it.
// Pictures: node tools/preview.ts tools/bake/worlds/suit/look.ts --size 1440x900
import type { Vec3 } from '../../../src/math.ts';
import type { Mesh } from '../mesh.ts';
import type { Part } from '../pack.ts';
import { HEM, WRIST, glove } from './suit/glove.ts';
import { jet, stick } from './suit/jet.ts';
import { puff } from './suit/puff.ts';
import { type Side, arm } from './suit/sleeve.ts';

/** Where the left stick turns on a wide picture with a view of 60 degrees; the right one is its mirror image. */
export const SEAT: Vec3 = [-0.407, -0.354, -0.7];

const SIZE = 0.8;
/** Grid the points are rounded to: by far the nearest thing in the picture. */
const STEP = 0.0002;
/**
 * The packer straightens even strokes to within 0.005, which is coarse for things this small and this near. It leaves
 * strokes alone whose ends differ in width, so give them a difference nobody can see.
 */
const fine = (m: Mesh): Mesh => {
  for (const s of m.s) if (s.wa === s.wb) s.wb *= 0.996;
  return m;
};

const hand = (side: Side): Mesh => {
  const m = glove().add(arm(side).move(0, 0, HEM).move(...WRIST), stick());
  // at rest the stick leans inward and toward the visitor
  m.turnZ(-29).turnX(20).turnY(-28).scale(SIZE);
  return fine(side === 'left' ? m : m.mirrored('x'));
};
export const parts = (): Part[] => {
  const base = fine(jet().turnY(-6).scale(SIZE));
  return [
    { name: 'suit-left', mesh: base, step: STEP },
    { name: 'suit-right', mesh: base.mirrored('x'), step: STEP },
    { name: 'suit-hand-left', mesh: hand('left'), step: STEP },
    { name: 'suit-hand-right', mesh: hand('right'), step: STEP },
    { name: 'suit-puff', mesh: puff() },
  ];
};

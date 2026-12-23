// The ground plan of the fort: a hexagon after Vauban's first system, drawn on the ball. The points are longer than on
// flat land, because the ball bends them out of sight for a viewer above it.
import { type Vec3, DEG, cross, dot } from '../../../../src/math.ts';
import { type Ring, apart, dir, go, meet, split, toward, unit } from './bastion-wrap.ts';

/** Lengths in the plan are measured at this distance from the middle of the fort's own ball. */
export const R = 11.5;
/** Bastions stand at these turns; the gate is in the curtain at 0. */
export const BASTIONS = [-30, 30, 90, 150, 210, 270];
/** Curtains with a ravelin in front of them. */
export const RAVELINS = [60, 120, 180, 240, 300];
/** Degrees from the pole to the middle of a curtain, to the tip of a bastion, to the moat's edge before the gate. */
export const CURTAIN = 29.5;
export const TIP = 57;
export const LANDING = 49;
/** Half the width of the road. */
export const ROAD = 0.68;

const EAR = { down: 39.5, side: 1.45, r: 0.46, back: 0.4 };
/** Half the neck of a bastion, in degrees round the pole. */
const NECK = 13;
const V = { tip: 61.5, down: 49.5, side: 1.4, gorge: 46 };
/** Width of the moat before a bastion and before a ravelin. */
const MOAT = [1.25, 0.95];

const nought = (): Vec3 => [0, 0, 0];
/** Points beside a middle line: degrees from the pole, units to the side. */
const beside = (turn: number) => (down: number, side: number): Vec3 => go(dir(down, turn), dir(90, turn + 90), side / R);
const mirror = (l: readonly Vec3[], turn: number): Vec3[] => {
  const n = dir(90, turn + 90);
  return l.map((p) => {
    const k = 2 * dot(p, n);
    return [p[0] - n[0] * k, p[1] - n[1] * k, p[2] - n[2] * k];
  });
};

/** The right half of a bastion from its tip: face, round ear at the shoulder, flank set back behind it. */
const half = (turn: number): { at: Vec3[]; edge: boolean[] } => {
  const at = beside(turn);
  const tip = at(TIP, 0);
  const o = at(EAR.down, EAR.side);
  const a = EAR.r / R;
  const neck = dir(Math.atan(Math.tan(CURTAIN * DEG) / Math.cos((30 - NECK) * DEG)) / DEG, turn + NECK);
  const back = toward(o, tip);
  const side = unit(cross(nought(), back, o));
  if (dot(side, dir(90, turn + 90)) < 0) for (let i = 0; i < 3; i += 1) side[i] = -side[i];
  const spoke = (g: number): Vec3 => unit([0, 1, 2].map((i) => back[i] * Math.cos(g) + side[i] * Math.sin(g)) as Vec3);
  // from where the face touches the ear, round it to its far side
  const from = Math.acos(a / apart(o, tip));
  const to = Math.PI;
  const pts = [tip];
  const edge = [true];
  for (let i = 0; i <= 3; i += 1) {
    pts.push(go(o, spoke(from + ((to - from) * i) / 3), a));
    edge.push(i === 3);
  }
  const end = pts[pts.length - 1];
  pts.push(go(end, unit(side.map((x) => -x) as Vec3), EAR.back / R), neck);
  edge.push(false, false);
  return { at: pts, edge };
};

/** The star itself: top edge of the main wall. */
export const star = (): Ring => {
  const r: Ring = { at: [], edge: [] };
  for (const turn of BASTIONS) {
    const h = half(turn);
    const m = mirror(h.at, turn);
    for (let i = m.length - 1; i > 0; i -= 1) (r.at.push(m[i]), r.edge.push(h.edge[i]));
    h.at.forEach((p, i) => (r.at.push(p), r.edge.push(h.edge[i])));
  }
  return split(r, 10);
};

/** A ravelin: a small arrowhead alone in the moat, its open side toward the fort. */
export const ravelin = (turn: number): Ring => {
  const at = beside(turn);
  return split({ at: [at(V.gorge, 0), at(V.down, -V.side), at(V.tip, 0), at(V.down, V.side)], edge: [true, true, true, true] }, 10);
};

/** The road crosses the moat's far edge between these two of its points. */
export const CROSSING = [4, 5];
/** Far edge of the moat. Its points are round, or `sharp`, each then given three times so both kinds match. */
export const moat = (sharp: boolean): Vec3[] => {
  const pts: Vec3[] = [];
  /** the line a-b moved to its left, seen from above, going from a to b */
  const beyond = (a: Vec3, b: Vec3, d: number): [Vec3, Vec3] => {
    const n = unit(cross(nought(), a, b));
    return [go(a, n, d / R), go(b, n, d / R)];
  };
  const point = (t: Vec3, prev: Vec3, next: Vec3, d: number): void => {
    const [a, b] = [unit(cross(nought(), t, toward(t, prev))), unit(cross(nought(), toward(t, next), t))];
    const m = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    if (sharp) for (let i = 0; i < 3; i += 1) pts.push(go(t, m, (d / R / dot(m, a)) * 0.9));
    else for (const n of [a, m, b]) pts.push(go(t, n, d / R));
  };
  for (const turn of BASTIONS) {
    const right = half(turn).at[1];
    const next = half(turn + 60).at[1];
    const left = mirror([next], turn + 60)[0];
    const [tip, tip2] = [dir(TIP, turn), dir(TIP, turn + 60)];
    point(tip, mirror([right], turn)[0], right, MOAT[0]);
    const q = beside(turn + 30);
    const [f1, f2] = [beyond(right, tip, MOAT[0]), beyond(tip2, left, MOAT[0])];
    if (turn === -30) {
      // before the gate the edge runs straight, square to the bridge
      const line: [Vec3, Vec3] = [q(LANDING, -1), q(LANDING, 1)];
      const near = q(LANDING, 0);
      const [a, b] = [meet(f1[0], f1[1], ...line, near), meet(f2[0], f2[1], ...line, near)];
      pts.push(a, q(LANDING, -ROAD), q(LANDING, ROAD), b);
      continue;
    }
    const [l, r] = [beyond(q(V.tip, 0), q(V.down, -V.side), MOAT[1]), beyond(q(V.down, V.side), q(V.tip, 0), MOAT[1])];
    pts.push(meet(...f1, ...l, q(55, 0)));
    point(q(V.tip, 0), q(V.down, -V.side), q(V.down, V.side), MOAT[1]);
    pts.push(meet(...f2, ...r, q(55, 0)));
  }
  return pts;
};

export const hexagon = (down: number): Ring => split({ at: BASTIONS.map((t) => dir(down, t)), edge: BASTIONS.map(() => true) }, 10);

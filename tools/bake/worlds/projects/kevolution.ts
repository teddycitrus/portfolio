// Kev-olution: a double helix on its way up through a brass gate. Below the gate every rung is there, above it most are
// cut back to stubs, as Kev drops most ideas before they are tried, and one that came through is gold. The helix turns
// and the gate stands still, so it seems to climb.
// Everything is modelled upright, with the axis along Y, then tilted as a whole. Proportions are those of B-DNA: right
// handed, a turn 1.7 times as high as it is wide, ten rungs to a turn, one groove wider than the other.
import { type Quat, type Vec3, DEG, cross, norm, qaxis, qmul, rotate } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, box, lathe, loft } from '../../shapes.ts';

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/* ---------- how it stands ---------- */

/** Leaning right and a little toward the visitor, so that they look into the gate. */
const TILT = qmul([0, 0, 0, 1] as Quat, qaxis([0, 0, 0, 1] as Quat, [0, 0, 1], -24 * DEG), qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], 9 * DEG));
const tilted = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, p, TILT);

/* ---------- the helix ---------- */

const R = 5.3;
const PITCH = 18;
/** Half its height. */
const H = 15.6;
/** Degrees from one strand to the other, across the narrow groove. */
const GROOVE = 150;
const RUNG = PITCH / 10;

const angle = (y: number): number => (y / PITCH) * 360;
const at = (deg: number, r: number, y: number): Vec3 => [Math.sin(deg * DEG) * r, y, Math.cos(deg * DEG) * r];

/** A flat band with chamfered edges, wound round the axis, thinning out at both ends. */
const strand = (from: number, color: Color): Mesh => {
  const [half, thick, edge] = [0.86, 0.42, 0.2];
  const outline: Vec2[] = [[-half + edge, -thick], [half - edge, -thick], [half, -thick + edge], [half, thick - edge], [half - edge, thick], [-half + edge, thick], [-half, thick - edge], [-half, -thick + edge]];
  const n = 54;
  const climb = PITCH / (2 * Math.PI * R);
  const sections = range(n + 1).map((i) => {
    const y = -H + (i / n) * 2 * H;
    const a = from + angle(y);
    const out = at(a, 1, 0);
    const along = norm([0, 0, 0] as Vec3, [Math.cos(a * DEG), climb, -Math.sin(a * DEG)]);
    const wide = cross([0, 0, 0] as Vec3, out, along);
    const k = Math.min(1, Math.sqrt(Math.min(i, n - i) / 5) * 0.88 + 0.12);
    return outline.map(([u, v]): Vec3 => [0, 1, 2].map((c) => out[c] * (R + v) + wide[c] * u * k + (c === 1 ? y : 0)) as Vec3);
  });
  const m = loft(sections, color, { smooth: 40 });
  // the four long edges, drawn where the flat sides end
  for (const e of [0, 1, 4, 5]) m.line(sections.map((ring) => ring[e]), { w: 0.6, taper: 0.1 });
  return m;
};

/** Where the gate stands, and the rungs that come through it whole. */
const GATE = -2.2;
const KEPT = [1, 4] as const;
const BEST = 6;

/** One rung as it lies between the strands: two halves that meet in a joint, or what is left of them. */
const rung = (i: number, whole: boolean): Mesh => {
  const y = (i + 0.5) * RUNG;
  const a = angle(y);
  const [p, q] = [at(a, R - 0.3, y), at(a + GROOVE, R - 0.3, y)];
  const mid: Vec3 = [(p[0] + q[0]) / 2, y, (p[2] + q[2]) / 2];
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
  const turn = (Math.atan2(-(q[2] - p[2]), q[0] - p[0]) / DEG + 360) % 360;
  const best = i === BEST;
  const m = new Mesh();
  const [near, far] = i % 2 ? [C.violet, C.lilac] : [C.lilac, C.violet];
  const [h, d] = [0.72, 0.92];
  if (whole) {
    m.add(box(l / 2, h, d, best ? C.lamp : near).move(-l / 4), box(l / 2, h, d, best ? C.lamp : far).move(l / 4));
    m.ink({ angle: 50, w: 0.55 });
    m.add(box(0.7, h + 0.26, d + 0.26, best ? C.lampPale : C.ringCream).ink({ angle: 50, w: 0.55 }));
    if (best) m.glow(1);
  } else {
    // cut on the slant
    for (const [side, color] of [[-1, near], [1, far]] as const) {
      const stub = box(1.5, h, d, color).paint(C.plum, (_, n) => n[0] * side < -0.9);
      stub.warp((v) => [v[0] + (v[0] * side < 0 ? v[1] * 0.9 : 0), v[1], v[2]]);
      m.add(stub.ink({ angle: 50, w: 0.55 }).move(side * (l / 2 - 0.75)));
    }
  }
  return m.turnY(turn).move(...mid);
};

const helix = (): Mesh => {
  const m = new Mesh().add(strand(0, C.blush), strand(GROOVE, C.rose));
  const last = Math.floor((H - 1.2) / RUNG);
  for (let i = -last; i < last; i += 1) {
    const y = (i + 0.5) * RUNG;
    m.add(rung(i, y < GATE || i === BEST || KEPT.some((k) => k === i)));
  }
  return m;
};

/* ---------- the gate ---------- */

const gate = (): Mesh => {
  const [r0, r1, h] = [7.1, 8.3, 0.75];
  const m = lathe([[r0, -h], [r1 - 0.25, -h], [r1, -h + 0.25], [r1, h - 0.25], [r1 - 0.25, h], [r0, h], [r0, -h]], 56, [C.brass, C.brassPale, C.brass, C.brassPale, C.brass, C.plum], { smooth: 30 });
  for (const y of [-h, h]) for (const r of [r0, r1 - 0.25]) m.line(range(56).map((i) => at((i * 360) / 56, r, y)), { w: 0.65, closed: true });
  // three lamps shine inward on whatever passes; the front stays free
  const lamp = lathe(
    [[0, -1.75], [0.62, -1.75], [1.12, -1.3], [1.12, 0.75], [1.42, 0.75], [1.42, 1.3], [1.02, 1.3], [1.02, 1.05], [0, 1.05]],
    18,
    [C.lilac, C.violet, C.violet, C.ringCream, C.ringCream, C.ringCream, C.plum, C.lampPale],
    { smooth: 30 },
  ).glow(1, (p) => p[1] > 1 && Math.hypot(p[0], p[2]) < 1);
  lamp.ink({ angle: 40, w: 0.6 }).turnX(-90);
  const ring = m.clone();
  for (const i of range(3)) m.add(contact(lamp.clone().move(0, 0, 7.7).turnY(i * 120 + 60), ring, 0.6));
  return m.move(0, GATE, 0);
};

/** What was cut off drifts away beside the gate. */
const CHIPS: readonly { pos: Vec3; axis: Vec3; turn: number; size: number }[] = [
  { pos: [10.6, 0.9, 1.6], axis: [1, 2, 2], turn: 50, size: 1 },
  { pos: [12.6, 2.6, -0.6], axis: [2, 0, -1], turn: 75, size: 0.8 },
  { pos: [12.2, -0.6, 3.4], axis: [-1, 2, 1], turn: 110, size: 0.62 },
  { pos: [14.6, 1.2, 1.4], axis: [1, -1, 1], turn: 65, size: 0.45 },
];
const chip = (): Mesh => {
  const m = box(2.3, 0.72, 0.92, C.lilac).paint(C.plum, (_, n) => n[0] > 0.9);
  return m.warp((v) => [v[0] + (v[0] > 0 ? v[1] * 0.9 : 0), v[1], v[2]]).ink({ angle: 50, w: 0.55 });
};

/* ---------- putting it together ---------- */

export const parts = (): Part[] => [
  { name: 'kevolution-gate', mesh: gate(), quat: TILT },
  { name: 'kevolution-chip', mesh: chip(), places: CHIPS.map(({ pos, axis, turn, size }) => ({ pos: tilted(pos), quat: qaxis([0, 0, 0, 1] as Quat, norm([0, 0, 0] as Vec3, axis), turn * DEG), scale: size })) },
  { name: 'kevolution-helix', mesh: helix(), quat: TILT, motion: { kind: 'spin', axis: [0, -1, 0], period: 70 } },
];

export const stop: StopView = { pos: [3, 5, 44.6], look: [0, 0, 0], up: [0, 1, 0] };
export const space = true;

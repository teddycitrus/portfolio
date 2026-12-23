// The visitor's own boat as seen from its seat: the bow of a small open skiff in wood and enamel. The eye is at the
// origin and looks down -Z. Everything stays along the lowest part of the picture.
import { type Quat, type Vec3, DEG, TAU, add, clamp, qaxis, rotate } from '../../../src/math.ts';
import { type Color, Mesh } from '../mesh.ts';
import type { StopView } from '../model.ts';
import type { Part } from '../pack.ts';
import { C } from '../palette.ts';
import { type Vec2, ball, curve2, extrude, lathe, loft } from '../shapes.ts';

/**
 * The packer straightens even strokes to within 0.005, which is coarse for things this small and this near. It leaves
 * strokes alone whose ends differ in width, so give them a difference nobody can see.
 */
const fine = (m: Mesh): Mesh => {
  for (const s of m.s) if (s.wa === s.wb) s.wb *= 0.996;
  return m;
};
/** Circle on the deck round a small foot, where it meets the wood. */
const footprint = (m: Mesh, r: number, at: (x: number, z: number) => Vec3, w = 0.6): Mesh =>
  m.line(Array.from({ length: 12 }, (_, i): Vec3 => at(Math.sin((i / 12) * TAU) * r, Math.cos((i / 12) * TAU) * r)), { w, closed: true });

/** How far right and how far up a point is in the picture from the seat. */
const across = (p: Vec3): number => p[0] / -p[2];
const above = (p: Vec3): number => p[1] / -p[2];
/** The points on the outer edge of a group as the seat sees it: from the leftmost under it to the rightmost, and back over it. */
const edge = (pts: readonly Vec3[]): { under: Vec3[]; over: Vec3[] } => {
  const by = [...pts].sort((a, b) => across(a) - across(b) || above(a) - above(b));
  const half = (list: readonly Vec3[]): Vec3[] => {
    const out: Vec3[] = [];
    for (const p of list) {
      for (;;) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if (!a || (across(b) - across(a)) * (above(p) - above(a)) - (above(b) - above(a)) * (across(p) - across(a)) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out;
  };
  return { under: half(by), over: half(by.reverse()) };
};

/** The line round something that stands on the deck: down one side, along the front of its lowest ring, up the other side. */
const standing = (rings: readonly (readonly Vec3[])[]): Vec3[] => {
  const ends = rings.slice(1).map((r) => [r.reduce((a, b) => (across(b) < across(a) ? b : a)), r.reduce((a, b) => (across(b) > across(a) ? b : a))]);
  return [...ends.map((e) => e[0]).reverse(), ...edge(rings[0]).under, ...ends.map((e) => e[1])];
};

/* ---------- lines of the hull, all measured in the boat's own level axes ---------- */

/** The stem is this far ahead of the eye, the gunwale this far below it, and the whole boat is tipped down by PITCH. */
const TIP = 3.3;
const EYE = 0.525;
const PITCH = 15;
/** Grid the points are rounded to: this is by far the nearest thing in the picture. */
const STEP = 0.0002;
/** Smooth curve through points [distance behind the stem, value]. */
const along = (pts: readonly Vec2[]): ((u: number) => number) => {
  const c = curve2(pts, 12);
  return (u) => {
    let k = 1;
    while (k < c.length - 1 && c[k][0] < u) k += 1;
    const [a, b] = [c[k - 1], c[k]];
    return a[1] + (b[1] - a[1]) * ((u - a[0]) / (b[0] - a[0]));
  };
};
const LAST = 2.6;
/** Half the beam: a leaf, widest a little ahead of the seat. */
const beam = along([[0, 0], [0.35, 0.24], [0.85, 0.45], [1.45, 0.56], [2.0, 0.55], [LAST, 0.46]]);
const rise = along([[0, 0.09], [0.5, 0.035], [1.1, 0.008], [2, 0], [LAST, 0]]);
const well = along([[0, 0.045], [0.6, 0.08], [1.4, 0.1], [LAST, 0.11]]);
const sheer = (u: number): number => rise(u) - EYE;
/** Height of the deck, a little higher along the middle. */
const deck = (x: number, u: number): number => sheer(u) - well(u) + 0.02 - 0.1 * x * x;

/** One line running round the bow, right half: a point for every station of the gunwale. */
type Line = (u: number) => Vec3;
/** Along the gunwale, `e` inward from its outer edge and `y` above it. */
const rail = (e: number, y: number): Line => (u) => {
  const [a, b] = [Math.max(0, u - 0.01), Math.min(LAST, u + 0.01)];
  const slope = (beam(b) - beam(a)) / (b - a);
  const l = Math.hypot(1, slope);
  const v = u + (e * slope) / l;
  return [beam(u) - e / l, sheer(v) + y, v];
};
/** Down the inner side of the hull, `k` of the way from the gunwale to the deck. Steep, so that all of the port side is in shade. */
const wall = (k: number): Line => (u) => {
  const top = rail(0.063, 0.008)(u);
  const low = rail(0.046 + 0.5 * well(u), 0)(u);
  return [top[0] + (low[0] - top[0]) * k, top[1] + (deck(low[0], low[2]) - top[1]) * k, top[2] + (low[2] - top[2]) * k];
};

/** Middle of the dial: right of the middle, ahead of the eye, above the deck. It leans back to face the seat. */
const DIAL = { x: 0.172, ahead: 2.39, up: 0.09, r: 0.086, lean: 42 };
/** Where its collar meets the deck: half width, half length, middle. */
const FOOT = { x: DIAL.r * 1.42, z: DIAL.r * 1.5, at: -DIAL.ahead - 0.012 };

const N = 28;
/** The line as N steps from where it meets the middle, crowded toward the stem, in the boat's axes. */
const trace = (line: Line): Vec3[] => {
  const pts: Vec3[] = [];
  let was = line(0);
  for (let i = 1; i <= 500; i += 1) {
    const p = line((i / 500) * LAST);
    if (p[0] > 0) {
      if (!pts.length) {
        const k = was[0] / (was[0] - p[0] || 1);
        pts.push([0, was[1] + (p[1] - was[1]) * k, was[2] + (p[2] - was[2]) * k]);
      }
      pts.push(p);
    }
    was = p;
  }
  const run = [0];
  for (let i = 1; i < pts.length; i += 1) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  return Array.from({ length: N + 1 }, (_, i): Vec3 => {
    const s = (i / N) ** 1.4 * run[run.length - 1];
    let k = 1;
    while (k < run.length - 1 && run[k] < s) k += 1;
    const t = clamp((s - run[k - 1]) / (run[k] - run[k - 1] || 1));
    const [a, b] = [pts[k - 1], pts[k]];
    return [i ? a[0] + (b[0] - a[0]) * t : 0, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - TIP];
  });
};

/** The hull from the outside in: each line with the colour of the band that follows it. */
const LINES: readonly { at: Line; color: Color; ink?: number }[] = [
  { at: rail(0.008, -0.09), color: C.hull },
  { at: rail(0, 0.026), color: C.hull },
  { at: rail(0.007, 0.043), color: C.hull },
  { at: rail(0.0235, 0.046), color: C.hull },
  { at: rail(0.026, 0.038), color: C.wood, ink: 0.6 },
  { at: rail(0.057, 0.038), color: C.wood, ink: 0.5 },
  { at: rail(0.062, 0.028), color: C.wood },
  { at: wall(0), color: C.hull, ink: 0.8 },
  { at: wall(0.2), color: C.coral, ink: 0.6 },
  { at: wall(0.46), color: C.hull, ink: 0.6 },
  { at: wall(1), color: C.hull, ink: 0.8 },
];

const hull = (): Mesh => {
  const m = new Mesh();
  const rings = LINES.map((l) => {
    const half = trace(l.at);
    return [...half.slice(1).reverse().map((p): Vec3 => [-p[0], p[1], p[2]]), ...half];
  });
  const ids = rings.map((r) => r.map((p) => m.vertex(...p)));
  // the outside is never seen from the seat: it only has to be there for the line round the boat
  for (let j = 1; j < ids.length; j += 1)
    for (let i = 0; i < 2 * N; i += 1) m.quad(ids[j - 1][i + 1], ids[j - 1][i], ids[j][i], ids[j][i + 1], LINES[j - 1].color, j > 1 ? 20 : 0);
  rings.forEach((r, j) => {
    const w = LINES[j].ink;
    if (w) m.line(r, { w, taper: 0 });
  });
  // closed below by one point under the picture
  const low = m.vertex(0, -EYE - 0.45, LAST - TIP);
  const round = [...ids[0], ...ids.slice(1).map((r) => r[2 * N]), ...ids.slice(1).reverse().map((r) => r[0])];
  round.forEach((a, i) => m.tri(low, a, round[(i + 1) % round.length], C.hull, 0));
  // the deck between the two sides, planked fore and aft
  const planks = new Mesh();
  const rim = rings[rings.length - 1].slice(N);
  const wide = 6;
  const rows = rim.map((p, i) => {
    if (i === 0) return Array(wide + 1).fill(planks.vertex(...p)) as number[];
    return Array.from({ length: wide + 1 }, (_, k) => {
      const x = p[0] * ((k / wide) * 2 - 1);
      return planks.vertex(x, deck(x, p[2] + TIP), p[2]);
    });
  });
  for (let i = 1; i <= N; i += 1)
    for (let k = 0; k < wide; k += 1) {
      if (i > 1) planks.tri(rows[i][k + 1], rows[i - 1][k + 1], rows[i - 1][k], C.deck, 40);
      planks.tri(rows[i][k + 1], rows[i - 1][k], rows[i][k], C.deck, 40);
    }
  for (const s of [-1, 1]) planks.cut((p) => p[0] - s * 0.055, { w: 0 });
  planks.paint(C.umber, (p) => Math.abs(p[0]) < 0.055);
  // seams, each from where it leaves the side, and not under the compass
  for (const x of [0.055, 0.165, 0.275, 0.385]) {
    const k = rim.findIndex((p) => p[0] > x);
    const [a, b] = [rim[k - 1], rim[k]];
    const from = a[2] + ((b[2] - a[2]) * (x - a[0])) / (b[0] - a[0]);
    for (const s of [-1, 1]) {
      const off = (s * x - DIAL.x) / FOOT.x;
      const half = Math.abs(off) < 1 ? FOOT.z * Math.sqrt(1 - off * off) : 0;
      const runs = half ? [[from, FOOT.at - half], [FOOT.at + half, LAST - TIP]] : [[from, LAST - TIP]];
      for (const [z0, z1] of runs)
        if (z1 > z0)
          planks.line(Array.from({ length: 13 }, (_, i): Vec3 => {
            const z = z0 + (z1 - z0) * (i / 12) ** 1.5;
            return [s * x, deck(x, z + TIP) + 0.0006, z];
          }), { w: 0.5, taper: 0 });
    }
  }
  return m.add(planks);
};

/** The knee of wood between the two rails at the stem, hollowed a little toward the seat. */
const breasthook = (): Mesh => {
  const side = trace(rail(0.056, 0)).filter((p) => p[2] < -TIP + 0.47);
  const end = side[side.length - 1];
  const hollow = Array.from({ length: 11 }, (_, i): Vec2 => {
    const t = (i / 10) * 2 - 1;
    return [t * end[0], -end[2] + (1 - t * t) * 0.075];
  });
  const outline: Vec2[] = [...hollow, ...side.slice(1, -1).reverse().map((p): Vec2 => [p[0], -p[2]]), [0, -side[0][2]], ...side.slice(1, -1).map((p): Vec2 => [-p[0], -p[2]])];
  const m = extrude(outline, 0.028, C.wood, { smooth: 30 }).outline(0);
  // the lower line stops at the rail, which the wood runs into
  for (const [z, w, k] of [[0.0142, 0.6, 0.99], [-0.0142, 0.9, 0.972]]) m.line(hollow.map((p): Vec3 => [p[0] * k, p[1] - 0.0005, z]), { w, taper: 0 });
  return m.warp((p): Vec3 => [p[0], sheer(TIP - p[1]) + 0.024 + p[2], -p[1]]);
};

/* ---------- compass ---------- */

const compass = (): Mesh => {
  const { r, lean, x, ahead } = DIAL;
  const tilt: Quat = qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], lean * DEG);
  const mid: Vec3 = [x, deck(x, TIP - ahead) + DIAL.up, -ahead];
  const n = 40;
  const turns = Array.from({ length: n }, (_, i): Vec2 => [Math.sin((i / n) * TAU), Math.cos((i / n) * TAU)]);
  /** Circle round the leaning axis, `h` along it. */
  const hoop = (k: number, h: number): Vec3[] => turns.map(([a, b]) => add([0, 0, 0] as Vec3, mid, rotate([0, 0, 0] as Vec3, [a * r * k, h, b * r * k], tilt)));
  // an enamel collar swells out of the deck and carries the brass rim
  const foot = turns.map(([a, b]): Vec3 => {
    const [px, pz] = [x + a * FOOT.x, FOOT.at + b * FOOT.z];
    return [px, deck(px, TIP + pz), pz];
  });
  const neck = hoop(1.2, -0.016);
  const waist = foot.map((p, i): Vec3 => [p[0] * 0.35 + neck[i][0] * 0.65, p[1] * 0.45 + neck[i][1] * 0.55, p[2] * 0.35 + neck[i][2] * 0.65]);
  const m = loft([foot.map((p): Vec3 => [p[0], p[1] - 0.03, p[2]]), foot, waist, neck], C.boatTeal, { caps: false, smooth: 50 });
  const profile: Vec2[] = [[1.2, -0.02], [1.2, 0.002], [1.09, 0.013], [0.95, 0.006]];
  const rim = lathe(profile.map(([k, h]): Vec2 => [k * r, h]), n, C.brass, { smooth: 44 });
  rim.add(lathe([[r * 0.95, 0.006], [0, 0.006]], n, C.dial).glow(0.35));
  for (const [k, h] of profile.slice(2)) rim.line(turns.map(([a, b]): Vec3 => [a * r * k, h, b * r * k]), { w: 0.6, closed: true });
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * TAU;
    const [from, w] = i % 4 === 0 ? [0.6, 0.9] : [0.76, 0.55];
    rim.line([from, 0.86].map((k): Vec3 => [Math.sin(a) * r * k, 0.0065, -Math.cos(a) * r * k]), { w, taper: 0 });
  }
  m.add(rim.spin(tilt).move(...mid)).outline(0);
  // the seat never moves, so the line round the whole compass can be drawn once, evenly
  const over = edge(profile.slice(0, 3).flatMap(([k, h]) => hoop(k, h))).over;
  return m.line([...standing([foot, waist]), ...over], { w: 1, closed: true });
};
/** Points along its own -Z and turns about its own +Y, which is the middle of the dial. */
const needle = (): Mesh => {
  const [l, w] = [DIAL.r * 0.72, DIAL.r * 0.115];
  const blade = (color: Color): Mesh => {
    const m = new Mesh();
    const [a, b, tip, top, low] = [[-w, 0, 0], [w, 0, 0], [0, 0, -l], [0, 0.0035, 0], [0, -0.002, 0]].map((p) => m.vertex(p[0], p[1], p[2]));
    return m.tri(top, b, tip, color, 0).tri(a, top, tip, color, 0).tri(b, low, tip, color, 0).tri(low, a, tip, color, 0);
  };
  // a knob drawn in at the foot, so the seat sees only its round top, whichever way it turns
  const n = 14;
  const knob = lathe([[0, 0.006], [0.005, 0.006], [0.0118, 0.0146], [0, 0.0166]], n, C.brass, { smooth: 30 }).outline(0);
  const round = Array.from({ length: n }, (_, i): Vec3 => [Math.sin((i / n) * TAU) * 0.0118, 0.0148, Math.cos((i / n) * TAU) * 0.0118]);
  // widths that differ at the ends keep the packer from straightening so small a ring
  round.forEach((a, i) => knob.s.push({ a, b: round[(i + 1) % n], wa: 0.9 + (i % 2) * 0.02, wb: 0.92 - (i % 2) * 0.02 }));
  // the dark half is as dark as ink already and needs no line round it; the coral one is drawn from the knob on
  const both = blade(C.coral).line([[-w * 0.85, 0, -l * 0.15], [0, 0, -l], [w * 0.85, 0, -l * 0.15]], { w: 0.8, taper: 0 }).add(blade(C.hollow).turnY(180));
  return both.outline(0).move(0, 0.011, 0).glow(0.35).add(knob);
};

/* ---------- bow gear ---------- */

/** Horned cleat on two feet, across the boat, `u` behind the stem. */
const cleat = (u: number): Mesh => {
  const place = (p: Vec3): Vec3 => [p[0], p[1] + deck(0, u), p[2] + u - TIP];
  const ring = (r: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => [Math.sin((i / n) * TAU) * r, Math.cos((i / n) * TAU) * r]);
  // two horns, a little lifted, round at the ends
  const m = loft([-1, -0.985, -0.93, -0.8, -0.55, -0.27, 0, 0.27, 0.55, 0.8, 0.93, 0.985, 1].map((t) => {
    const r = 0.0145 * (1 - 0.42 * Math.abs(t) ** 1.6) * Math.sqrt(1 - t ** 14);
    return ring(r, 8).map(([a, b]) => place([t * 0.094, 0.038 + 0.017 * t * t + b, a]));
  }), C.brass, { caps: false, smooth: 60 });
  for (const s of [-1, 1]) {
    const rings = [[0.017, 0], [0.009, 0.014], [0.009, 0.036]].map(([r, y]) => ring(r, 12).map(([a, b]) => place([s * 0.025 + a, y, b])));
    m.add(loft([rings[0].map((p): Vec3 => [p[0], p[1] - 0.012, p[2]]), ...rings], C.brass, { caps: false, smooth: 40 }).outline(0).line(standing(rings), { w: 0.8, taper: 0 }));
  }
  return m;
};

const HOIST = 0.36;
const staff = (): Mesh =>
  lathe([[0.026, -0.01], [0.026, 0.006], [0.013, 0.018], [0.007, 0.05], [0.0055, HOIST]], 10, C.brass, { smooth: 40 }).add(ball(0.0125, 10, 6, C.brass).move(0, HOIST + 0.008, 0));
const staffFoot = (at: (x: number, z: number) => Vec3): Mesh => footprint(new Mesh(), 0.0265, at);

/** Swallow-tailed cloth hanging along +X from the staff, middle of the hoist at the origin. */
const pennant = (): Mesh => {
  const m = new Mesh();
  const [l, h, notch, cols] = [0.34, 0.13, 0.095, 20];
  const thick = 0.0022;
  const y = (x: number) => (h / 2) * (1 - 0.35 * (x / l));
  const side = (z: number) => {
    const grid: number[][] = [];
    for (let i = 0; i <= cols; i += 1) {
      const x = (i / cols) * l;
      const gap = clamp((x - (l - notch)) / notch) * y(x);
      grid.push([m.vertex(x, -y(x), z), m.vertex(x, -gap, z), m.vertex(x, gap, z), m.vertex(x, y(x), z)]);
    }
    return grid;
  };
  const [f, b] = [side(thick), side(-thick)];
  for (let i = 1; i <= cols; i += 1)
    for (const [lo, hi] of [[0, 1], [2, 3]]) {
      m.quad(f[i - 1][lo], f[i][lo], f[i][hi], f[i - 1][hi], C.pennant, 0);
      m.quad(b[i][lo], b[i - 1][lo], b[i - 1][hi], b[i][hi], C.pennant, 0);
    }
  const rim = (a: number, c: number, d: number, e: number) => m.quad(a, c, d, e, C.pennant, 0);
  for (let i = 1; i <= cols; i += 1) {
    rim(f[i][0], f[i - 1][0], b[i - 1][0], b[i][0]);
    rim(f[i - 1][3], f[i][3], b[i][3], b[i - 1][3]);
    if ((i / cols) * l > l - notch) {
      rim(f[i - 1][1], f[i][1], b[i][1], b[i - 1][1]);
      rim(f[i][2], f[i - 1][2], b[i - 1][2], b[i][2]);
    }
  }
  rim(f[0][3], b[0][3], b[0][0], f[0][0]);
  return m;
};

export const parts = (): Part[] => {
  const boat = hull().add(breasthook());
  const down: Quat = qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], -PITCH * DEG);
  const put = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, p, down);
  const dial: Vec3 = [DIAL.x, deck(DIAL.x, TIP - DIAL.ahead) + DIAL.up, -DIAL.ahead];
  boat.add(compass());
  boat.add(cleat(0.56));
  boat.spin(down);
  const foot = put([0, sheer(0.1) + 0.039, -TIP + 0.1]);
  boat.add(staff().move(...foot), staffFoot((x, z) => put([x, sheer(0.1 + z) + 0.0405, -TIP + 0.1 + z])));
  fine(boat);
  return [
    { name: 'boat', mesh: boat, step: STEP },
    { name: 'boat-needle', mesh: needle(), step: STEP, pos: put(dial), quat: qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], (DIAL.lean - PITCH) * DEG) },
    { name: 'boat-pennant', mesh: pennant(), step: STEP, pos: [foot[0], foot[1] + HOIST - 0.07, foot[2]], quat: qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], 215 * DEG), motion: { kind: 'wave', amount: 0.16, length: 0.3, period: 5 } },
  ];
};

export const space = true;
export const stop: StopView = { pos: [0, 0, 0], look: [0, 0, -1], up: [0, 1, 0] };

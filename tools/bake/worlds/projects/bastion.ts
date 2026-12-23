// Bastion: a rock with a six-pointed star fort laid over its crown. One gate, one bridge, and a watchtower in the middle.
import { type Vec3, DEG, lerp } from '../../../../src/math.ts';
import { contact } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, arch, ball, box, extrude, lathe, shift, torus } from '../../shapes.ts';
import { BASTIONS, CROSSING, CURTAIN, LANDING, R, RAVELINS, ROAD, TIP, hexagon, moat, ravelin, star } from './bastion-plan.ts';
import { hive, quay, rock } from './bastion-rock.ts';
import { dir, floor, out, push, stood, wall } from './bastion-wrap.ts';

/** The fort lies on a ball of its own, a little larger and lower than the rock, so its points bend down less. */
const DROP = 2;
/** Levels, from the middle of that ball. */
const MOAT = 10.35;
const WAY = 11.1;
const YARD = 11.3;
const WALK = 11.95;

/** Moves a mesh modelled upright round its origin to a spot on the fort's ball. */
const put = (m: Mesh, down: number, turn: number, r: number): Mesh => m.spin(stood(dir(down, turn), turn)).move(...out(dir(down, turn), r));

/* ---------- the star ---------- */

const walls = (): Mesh => {
  const ring = star();
  const m = wall(ring, [
    { o: 0.46, r: MOAT - 0.2 },
    { o: 0.08, r: 11.76, color: C.rose, up: 0.8 },
    // a painted band: standing out this little it would throw a saw-toothed shadow down the wall
    { o: 0.07, r: 11.9, color: C.blush, w: 0.7 },
    { o: 0.02, r: 12.06, color: C.blush },
    { o: -0.04, r: 12.52, color: C.blush, up: 0.7 },
    { o: -0.44, r: 12.5, color: C.blush, w: 0.6 },
    { o: -0.46, r: WALK, color: C.blush },
  ]);
  // a few bricks near the points
  const [low, high] = [[0.46, MOAT - 0.2], [0.08, 11.76]].map(([o, r]) => push(ring.at, o, r).map((d) => out(d, r)));
  ring.at.forEach((d, i) => {
    if (Math.abs(d[1] - Math.cos(TIP * DEG)) > 1e-6) return;
    for (const side of [i + 1, i + ring.at.length - 1].map((k) => k % ring.at.length)) {
      const spot = (u: number, t: number): Vec3 => [0, 1, 2].map((k) => lerp(lerp(low[i][k], low[side][k], u), lerp(high[i][k], high[side][k], u), t)) as Vec3;
      for (const [u, t, l] of [[0.24, 0.72, 0.2], [0.36, 0.56, 0.16], [0.22, 0.44, 0.12]]) m.line([spot(u, t), spot(u + l, t)], { w: 0.7, taper: 0.2 });
    }
  });
  const yard = hexagon(17);
  m.add(floor(push(ring.at, -0.46, WALK), [yard.at], WALK, C.lilac));
  m.add(wall({ at: [...yard.at].reverse(), edge: [...yard.edge].reverse() }, [{ o: 0, r: YARD }, { o: 0, r: WALK, color: C.rose, up: 0.6, w: 0.6 }]));
  m.add(floor(yard.at, [], YARD, C.ringCream, 3));
  return m;
};

const outworks = (): Mesh => {
  const m = new Mesh();
  for (const t of RAVELINS) {
    const ring = ravelin(t);
    m.add(
      wall(ring, [
        { o: 0.26, r: MOAT - 0.2 },
        { o: 0.03, r: 11.3, color: C.rose, up: 0.7 },
        { o: 0.03, r: 11.55, color: C.blush, w: 0.6 },
        { o: -0.26, r: 11.55, color: C.blush, w: 0.6 },
        { o: -0.3, r: 11.3, color: C.blush },
      ]),
      floor(push(ring.at, -0.3, 11.3), [], 11.3, C.lilac),
    );
  }
  // moat, its far wall, the covered way behind that and the slope falling away outside
  const [soft, sharp] = [moat(false), moat(true)];
  const crest = push(sharp, 0.62, WAY);
  const foot = crest.map((p) => dir(lerp(Math.acos(p[1]) / DEG + 8, 77, 0.6), Math.atan2(p[0], p[2]) / DEG));
  const rows: { at: Vec3[]; r: number; color: Color; w?: number }[] = [
    { at: soft, r: MOAT, color: 0 },
    { at: push(soft, 0.06, WAY), r: WAY, color: C.rose, w: 0.7 },
    { at: push(sharp, 0.6, WAY), r: WAY, color: C.ringRose },
    { at: crest, r: WAY + 0.34, color: C.rose, w: 0.7 },
    { at: foot, r: 11.05, color: C.lilac },
  ];
  const n = soft.length;
  const w = new Mesh();
  const cut = (i: number): boolean => CROSSING.includes(i);
  const ids = rows.map((q, j) => q.at.map((d, i) => w.vertex(...out(d, j === 3 && cut(i) ? WAY : q.r))));
  // and from its foot straight down into the rock
  ids.push(ids[4].map((i) => w.vertex(w.at(i)[0], DROP - 0.6, w.at(i)[2])));
  rows.push({ at: foot, r: 0, color: C.lilac });
  for (let j = 1; j < rows.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const k = (i + 1) % n;
      const road = i === CROSSING[0] && j > 1;
      w.quad(ids[j - 1][k], ids[j - 1][i], ids[j][i], ids[j][k], road ? C.ringCream : rows[j].color, 0);
    }
    if (rows[j].w) w.line(ids[j].map((i) => w.at(i)), { w: rows[j].w, closed: true });
  }
  // ridges and hollows of the slope, and the edges of the road
  sharp.forEach((p, i) => {
    if (i && Math.hypot(p[0] - sharp[i - 1][0], p[1] - sharp[i - 1][1], p[2] - sharp[i - 1][2]) < 1e-6) return;
    w.line([w.at(ids[3][i]), w.at(ids[4][i])], { w: 0.6, taper: 0 });
    if (cut(i)) w.line([w.at(ids[1][i]), w.at(ids[3][i])], { w: 0.6, taper: 0 });
  });
  m.add(w);
  // the moat floor: a cap, closed under the rock
  m.add(lathe([70, 62, 54, 46, 38, 30, 22].map((a) => [Math.sin(a * DEG) * MOAT, Math.cos(a * DEG) * MOAT]), 30, C.plum, { smooth: 60 }));
  return m;
};

/* ---------- gate and bridge ---------- */

const gate = (): Mesh => {
  const m = new Mesh();
  const sill = 0.72;
  const solid = (o: Vec2[], depth: number, color: Color, w: number, holes: Vec2[][] = []): Mesh => extrude(o, depth, color, { holes, smooth: 0 }).ink({ angle: 40, w });
  // front of the gatehouse, proud of the wall
  m.add(solid([[-1.1, -0.2], [1.1, -0.2], [1.1, 2.4], [-1.1, 2.4]], 0.5, C.blush, 0.75, [shift(arch(1.0, 1.4, 0, 5), 0, sill)]).move(0, 0, 0.4));
  m.add(box(1.1, 1.6, 0.1, C.hollow).move(0, sill - 0.05, 0.12));
  for (const x of [-0.25, 0, 0.25]) m.add(box(0.07, 0.95, 0.07, C.brass).move(x, sill + 0.48, 0.3));
  for (const y of [0.68, 1.02]) m.add(box(1.0, 0.07, 0.07, C.brass).move(0, sill + y, 0.3));
  // gable, and the roof running back over the wall to the yard
  m.add(solid([[-1.25, 0], [1.25, 0], [0, 0.72]], 0.6, C.blush, 0.75).move(0, 2.4, 0.4));
  m.add(box(1.8, 2.4, 2.4, C.rose).ink({ angle: 30, w: 0.7 }).move(0, 0, -1.1));
  m.add(solid([[-1.1, 0], [1.1, 0], [0, 0.64]], 2.5, C.deepRose, 0.75).move(0, 2.36, -1.1));
  return put(m, CURTAIN, 0, MOAT);
};

const bridge = (): Mesh => {
  // drawn from the side, x along the road, then bent round the ball
  const from = CURTAIN * DEG * R + 0.55;
  const l = LANDING * DEG * R + 0.3 - from;
  const deck = 0.72;
  const pier = 0.35;
  const span = (l - pier * 4) / 3;
  const strip = (y0: number, y1: number): Vec2[] => [...[0, 0.25, 0.5, 0.75, 1].map((t): Vec2 => [t * l, y0]), ...[1, 0.75, 0.5, 0.25, 0].map((t): Vec2 => [t * l, y1])];
  const holes = [0, 1, 2].map((i) => shift(arch(span, 0.52, 0, 3), pier + span / 2 + i * (span + pier), 0));
  const m = extrude(strip(-0.15, deck), ROAD * 2, C.blush, { holes, smooth: 0 }).paint(C.ringCream, (p, n) => n[1] > 0.9 && p[1] > deck - 0.05);
  for (const z of [-1, 1]) m.add(extrude(strip(deck - 0.1, deck + 0.3), 0.18, C.blush, { smooth: 0 }).move(0, 0, z * ROAD));
  return m.ink({ angle: 40, w: 0.7 }).warp(([x, y, z]) => {
    const p = out(dir((from + x) / R / DEG, 0), MOAT + y);
    return [p[0] - z, p[1], p[2]];
  });
};

/* ---------- the watchtower ---------- */

const HEX = { from: 30, smooth: 0 };
const keep = (): Mesh => {
  const m = lathe([[2.2, -0.2], [1.66, 1.0]], 6, C.rose, HEX);
  m.add(lathe([[1.66, 0.95], [1.76, 0.95], [1.76, 1.15], [1.54, 1.2]], 6, C.blush, HEX));
  m.add(lathe([[1.54, 1.18], [1.36, 3.5]], 6, C.blush, HEX));
  m.add(lathe([[1.36, 3.45], [1.84, 3.95], [1.84, 4.35], [1.6, 4.35], [1.6, 4.05], [0, 4.05]], 6, [C.rose, C.blush, C.blush, C.blush, C.ringCream], HEX));
  m.ink({ angle: 30, w: 0.75 });
  for (let i = 0; i < 12; i += 1) m.add(box(0.46, 0.34, 0.26, C.blush).move(0, 4.33, i % 2 ? 1.68 : 1.47).turnY(i * 30));
  const face = (y: number): number => 1.352 - (y - 1.18) * 0.0672;
  for (const [y, t, lit] of [[1.6, 0, 1], [2.6, 0, 0], [2.1, 60, 1], [2.5, 120, 0], [1.7, 180, 1], [2.3, 240, 0], [2.6, 300, 1]])
    m.add(extrude(arch(0.34, 0.72, 0, 3), 0.1, lit ? C.lamp : C.hollow, { smooth: 0 }).glow(lit).ink({ angle: 60, w: 0.6, where: (p) => lit > 0 && p[2] > 0.04 }).turnX(-3.8).move(0, y, face(y)).turnY(t));
  for (const [y, t, x] of [[3.1, 60, -0.3], [2.95, 60, -0.12], [1.75, 0, -0.62], [1.6, 0, -0.44], [2.2, 300, 0.2], [2.05, 300, 0.36], [2.9, 180, 0.16], [2.75, 180, 0.32]]) m.add(new Mesh().line([[x, y, face(y) + 0.01], [x + 0.26, y, face(y) + 0.01]], { w: 0.7, taper: 0.2 }).turnY(t));
  return m.move(0, YARD, 0);
};

/** Lamp room: a closed back, and one great lens that looks round for ever. */
const lamp = (): Mesh => {
  const arc = (r: number, a: number, b: number): Vec2[] => Array.from({ length: 8 }, (_, i) => [Math.sin(lerp(a, b, i / 7) * DEG) * r, -Math.cos(lerp(a, b, i / 7) * DEG) * r]);
  const m = lathe([[0, 0], [1.08, 0], [1.08, 0.18], [0.88, 0.22]], 12, C.brass, { smooth: 30 }).ink({ angle: 40, w: 0.6 });
  m.add(lathe([[0.72, 0.2], [0.72, 1.32]], 12, C.lampPale, { smooth: 60 }).glow(1).outline(0));
  m.add(extrude([...arc(0.9, 66, 294), ...arc(0.78, 294, 66)], 1.12, C.deepRose, { smooth: 0 }).turnX(-90).move(0, 0.76, 0));
  // the lens in its ring
  m.add(torus(0.55, 0.1, 14, 5, C.brass).turnX(90).move(0, 0.76, 0.84));
  m.add(lathe([[0.52, 0], [0.36, 0.17], [0, 0.24]], 12, C.lampPale, { smooth: 60 }).glow(1).outline(0).turnX(90).move(0, 0.76, 0.84));
  m.add(lathe([[0, 1.3], [1.2, 1.3], [1.2, 1.42], [0.64, 1.84], [0.2, 2.28], [0.07, 2.42]], 12, C.deepRose, { smooth: 40 }).ink({ angle: 40, w: 0.7 }));
  m.add(ball(0.17, 6, 4, C.brass).move(0, 2.5, 0));
  // its light, a thin blade: broad from the side, a slit when it looks at you
  m.add(extrude([[1.0, -0.4], ...[-9, -4.5, 0, 4.5, 9].map((a): Vec2 => [Math.cos(a * DEG) * 7.1, Math.sin(a * DEG) * 7.1]), [1.0, 0.4]], 0.12, C.lampPale).glow(1).outline(0).turnZ(-7).turnY(-90).move(0, 0.76, 0));
  return m;
};

/** Sentry box: corbel, body with slits, dome and ball. */
const sentry = (): Mesh => {
  const m = lathe([[0, -0.85], [0.3, -0.45], [0.5, -0.12], [0.58, -0.08], [0.58, 0.08], [0.46, 0.12]], 10, C.blush, { smooth: 40 });
  m.add(lathe([[0.46, 0.1], [0.44, 0.98]], 10, C.rose, { smooth: 40 }));
  m.add(lathe([[0.44, 0.95], [0.58, 1.0], [0.58, 1.1]], 10, C.blush, { smooth: 40 }), lathe([[0.58, 1.1], [0.46, 1.34], [0.24, 1.53], [0.05, 1.62]], 10, C.deepRose, { smooth: 40 }));
  m.ink({ angle: 50, w: 0.6, borders: false });
  m.add(ball(0.13, 6, 4, C.brass).move(0, 1.7, 0));
  for (const t of [0, 72, -72]) m.add(box(0.14, 0.4, 0.08, C.hollow).move(0, 0.42, 0.43).turnY(t));
  return m;
};

const lower = (p: Part): Part => ({ ...p, pos: p.pos ? [p.pos[0], p.pos[1] - DROP, p.pos[2]] : [0, -DROP, 0] });

export const parts = (): Part[] => {
  const ground = rock();
  return [
    { name: 'proj-bastion-rock', mesh: ground.clone() },
    { name: 'proj-bastion-ledge', mesh: hive(ground).add(quay(ground)) },
    { name: 'proj-bastion-outworks', mesh: contact(outworks().move(0, -DROP, 0), ground, 0.7) },
    lower({ name: 'proj-bastion-walls', mesh: walls() }),
    lower({ name: 'proj-bastion-gate', mesh: gate().add(bridge()) }),
    lower({ name: 'proj-bastion-keep', mesh: keep() }),
    lower({ name: 'proj-bastion-lamp', mesh: lamp(), pos: [0, YARD + 4.05, 0], motion: { kind: 'spin', axis: [0, 1, 0], period: 48 } }),
    {
      name: 'proj-bastion-sentry',
      mesh: sentry(),
      places: BASTIONS.map((t) => {
        const p = out(dir(TIP, t), 12.05);
        return { pos: [p[0], p[1] - DROP, p[2]] as Vec3, quat: stood(dir(TIP, t), t) };
      }),
    },
  ];
};
export const stop: StopView = { pos: [8.5, 13, 38], look: [-0.8, 2.8, 0], up: [0, 1, 0] };
export const space = true;

// Eureka: an armillary sphere floating free, with the real Earth in the middle. Goods leap from port to port over the
// globe; one port is marked red. Round it stand a fixed meridian ring and a cage of moving rings: the equator with its
// upright hoop, and the ecliptic riding on them at 23.5 degrees.
// Everything is modelled upright, with the pole along Y and the meridian ring in the XY plane, then tilted as a whole.
import { type Quat, type Vec3, DEG, cross, dot, norm, qaxis, qbasis, qbetween, qmul, rotate } from '../../../../src/math.ts';
import { Bvh } from '../../bvh.ts';
import { type Color, Mesh } from '../../mesh.ts';
import type { StopView } from '../../model.ts';
import type { Part } from '../../pack.ts';
import { C } from '../../palette.ts';
import { type Vec2, ball, box, extrude, lathe, torus, tube } from '../../shapes.ts';
import { LANDS } from './eureka-land.ts';

const unit = (v: Vec3): Vec3 => norm([0, 0, 0] as Vec3, v);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const along = (v: Vec3, r: number): Vec3 => [v[0] * r, v[1] * r, v[2] * r];

/* ---------- how it stands ---------- */

const STOP = unit([0.1, 0.1, 1]);
/** The pole leans right and a little toward the visitor, so the north and the inside of the rings show. */
const POLE = unit([Math.sin(21 * DEG), Math.cos(21 * DEG), 0.24]);
/** The fixed ring is seen at an angle, its face turned to the sun. */
const FRAME = ((): Quat => {
  const side = unit(cross([0, 0, 0] as Vec3, POLE, STOP));
  const front = cross([0, 0, 0] as Vec3, side, POLE);
  const face = unit([0, 1, 2].map((i) => front[i] * Math.cos(36 * DEG) - side[i] * Math.sin(36 * DEG)) as Vec3);
  return qbasis([0, 0, 0, 1] as Quat, cross([0, 0, 0] as Vec3, POLE, face), POLE, face);
})();
const tilted = (p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, p, FRAME);
/** Where the visitor stands as the globe sees it, and the turn that brings the Greenwich meridian round to face there. */
const VIEW = rotate([0, 0, 0] as Vec3, STOP, [-FRAME[0], -FRAME[1], -FRAME[2], FRAME[3]] as Quat);
const TURN = Math.atan2(VIEW[0], VIEW[2]) / DEG;
/** How far the cage has turned at the start: the ecliptic slants across the equator and leaves the face of the globe free. */
const CAGE = 112;

/* ---------- the globe ---------- */

const SEA = 8.7;
const LAND = 0.2;

const place = (lon: number, lat: number): Vec3 => {
  const a = (lon + TURN) * DEG;
  return [Math.cos(lat * DEG) * Math.sin(a), Math.sin(lat * DEG), Math.cos(lat * DEG) * Math.cos(a)];
};

/** Even ball: an icosahedron, each face split and pushed out. */
const sphere = (r: number, times: number, color: Color): Mesh => {
  const m = new Mesh();
  const g = (1 + Math.sqrt(5)) / 2;
  for (const [x, y, z] of [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]]) m.vertex(x, y, z);
  for (const [a, b, c] of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) m.tri(a, b, c, color, 180);
  for (let i = 0; i < times; i += 1) m.divide(1).warp((p) => along(unit(p), r));
  return m;
};

/** A raised plate the shape of a land: cut out flat round its own middle, then laid on the ball. */
const land = (coast: readonly Vec2[]): Mesh => {
  const dirs = coast.map(([lon, lat]) => place(lon, lat));
  const up = unit(dirs.reduce((s, d) => [s[0] + d[0], s[1] + d[1], s[2] + d[2]], [0, 0, 0] as Vec3));
  const east = unit(cross([0, 0, 0] as Vec3, Math.abs(up[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], up));
  const north = cross([0, 0, 0] as Vec3, up, east);
  const flat = dirs.map((d): Vec2 => {
    const [x, y] = [dot(d, east), dot(d, north)];
    const far = Math.acos(Math.min(1, dot(d, up))) / (Math.hypot(x, y) || 1);
    return [x * far * SEA, y * far * SEA];
  });
  const m = extrude(flat, 2, C.rose, { smooth: 0 });
  // the underside is never seen
  const top = m.keep((p) => p[2] > -0.9);
  top.refine((a, b) => a[2] > 0.9 && b[2] > 0.9 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.3);
  for (let f = 0; f < top.triangles; f += 1) {
    const side = Math.abs(top.faceNormal(f)[2]) < 0.5;
    if (side) top.c[f * 3] = top.c[f * 3 + 1] = top.c[f * 3 + 2] = C.deepRose;
    else top.k[f] = 180;
  }
  const lay = (p: Vec3): Vec3 => {
    const l = Math.hypot(p[0], p[1]);
    const [a, s] = [l / SEA, l ? Math.sin(l / SEA) / l : 0];
    const r = SEA + (p[2] > 0 ? LAND : -0.12);
    return [0, 1, 2].map((i) => (up[i] * Math.cos(a) + (east[i] * p[0] + north[i] * p[1]) * s) * r) as Vec3;
  };
  top.warp(lay);
  return top.line(dirs.map((d) => along(d, SEA + LAND)), { w: 0.7, closed: true });
};

/** Mountains and dunes as a map maker marks them: a few strokes in a group. */
const PEAKS = [[-116, 50], [-111, 45], [-107, 39], [-75, -9], [-69, -18], [-70, -27], [38, 10], [36, 4], [10, 47], [79, 32], [85, 30], [92, 29], [60, 61], [59, 55], [29, -28]] as const;
const DUNES = [[2, 26], [10, 23], [5, 20], [21, 24], [134, -24], [129, -22], [46, 21]] as const;
const marks = (m: Mesh): Mesh => {
  const draw = (lon: number, lat: number, pts: readonly Vec2[]): void => {
    m.line(pts.map(([x, y]) => along(place(lon + x / Math.cos(lat * DEG), lat + y), SEA + LAND + 0.01)), { w: 0.55, taper: 0.2 });
  };
  for (const [lon, lat] of PEAKS) draw(lon, lat, [[-2.3, -1.4], [0, 1.6], [0.6, 0.6], [2, -1.2]]);
  for (const [lon, lat] of DUNES) draw(lon, lat, [[-2.4, -0.4], [-1, 0.5], [0.6, 0.4], [2.2, -0.6]]);
  return m;
};

/* ---------- ports and routes ---------- */

const PORTS = {
  newYork: [-74, 41],
  rotterdam: [4, 52],
  suez: [33, 31],
  santos: [-46, -24],
  capeTown: [18, -34],
  mumbai: [73, 19],
  singapore: [104, 1],
  shanghai: [121, 31],
  losAngeles: [-118, 34],
  panama: [-80, 9],
} as const;
type Port = keyof typeof PORTS;
const port = (p: Port): Vec3 => place(PORTS[p][0], PORTS[p][1]);
/** Trouble here. */
const ALERT: Port = 'suez';
const ROUTES: readonly [Port, Port][] = [
  ['newYork', 'rotterdam'],
  ['rotterdam', 'suez'],
  ['suez', 'mumbai'],
  ['santos', 'rotterdam'],
  ['santos', 'capeTown'],
  ['newYork', 'panama'],
  ['losAngeles', 'shanghai'],
  ['shanghai', 'singapore'],
  ['mumbai', 'singapore'],
  ['losAngeles', 'panama'],
];

/** A route is part of a circle that stands on the globe: its middle, its radius, half its sweep and the plane it lies in. */
const route = (from: Port, to: Port) => {
  const base = SEA + LAND * 0.5;
  const [a, b] = [port(from), port(to)];
  const top = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  const half = Math.acos(dot(a, b)) / 2;
  const high = base + 2.7 * Math.sin(half);
  const c = (high * high - base * base) / (2 * (high - base * Math.cos(half)));
  const ahead = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  return { middle: along(top, c), top, ahead, r: high - c, sweep: Math.atan2(base * Math.sin(half), base * Math.cos(half) - c) };
};

const arc = (from: Port, to: Port): Mesh => {
  const { middle, top, ahead, r, sweep } = route(from, to);
  const n = Math.max(8, Math.round((sweep * r) / 0.55));
  const path = range(n + 1).map((i) => {
    const a = -sweep + (i / n) * 2 * sweep;
    return [0, 1, 2].map((k) => middle[k] + (top[k] * Math.cos(a) + ahead[k] * Math.sin(a)) * r) as Vec3;
  });
  return tube(path, 0.135, 5, C.dial, { smooth: 180, caps: false });
};

const pin = (color: Color, k: number): Mesh => lathe([[0, 0], [0.1 * k, 0.5 * k], [0.3 * k, 0.66 * k], [0.34 * k, 0.86 * k], [0.2 * k, 1.08 * k], [0, 1.14 * k]], 10, color, { smooth: 60 });

/* ---------- rings ---------- */

/** Flat-sided ring round Y, from radius `r0` to `r1`, `h` high. */
const ring = (r0: number, r1: number, h: number, seg: number, color: Color): Mesh => lathe([[r0, -h / 2], [r1, -h / 2], [r1, h / 2], [r0, h / 2], [r0, -h / 2]], seg, color, { smooth: 0 });
const onRing = (r: number, deg: number, y: number): Vec3 => [Math.sin(deg * DEG) * r, y, Math.cos(deg * DEG) * r];

const MERIDIAN = [13.2, 14.4] as const;
const HOOP = [11.75, 12.05] as const;
const BAND = [12.45, 12.7] as const;

/** The fixed ring, graduated on both faces, and the axis with its finial and drop. */
const frame = (): Mesh => {
  const [r0, r1] = MERIDIAN;
  const m = ring(r0, r1, 0.55, 80, C.brass);
  for (const y of [0.28, -0.28]) {
    for (const [r, w] of [[r0, 0.7], [r1 - 0.62, 0.5], [r1, 0.7]]) m.line(range(48).map((i) => onRing(r, i * 7.5, y)), { w, closed: true });
    for (const i of range(72)) m.line([onRing(r1, i * 5, y), onRing(r1 - (i % 6 ? 0.32 : 0.62), i * 5, y)], { w: 0.6, taper: 0 });
  }
  // the ring stands up: its poles go to +Y and -Y
  m.turnX(90);
  const brass = C.brass;
  const rod = (y0: number, y1: number): Mesh => lathe([[0.2, y0], [0.2, y0 + 1.5], [0.42, y0 + 1.65], [0.42, y0 + 1.95], [0.2, y0 + 2.1], [0.2, y1]], 8, brass, { smooth: 50 });
  m.add(rod(SEA - 0.1, r0 + 0.1), rod(SEA - 0.1, r0 + 0.1).scale(1, -1, 1));
  m.add(
    lathe(
      [[0, 12.95], [0.8, 12.95], [0.8, 14.75], [0.5, 15], [0.3, 15.3], [0.3, 15.55], [0.7, 15.7], [0.98, 16.05], [1.02, 16.45], [0.86, 16.82], [0.5, 17.08], [0.24, 17.2], [0.46, 17.4], [0.46, 17.55], [0.2, 17.75], [0, 19.4]],
      14,
      [brass, brass, brass, brass, brass, brass, C.rose, C.rose, C.rose, C.rose, C.rose, brass],
      { smooth: 50 },
    ).ink({ angle: 70, w: 0.6, borders: false }),
    lathe(
      [[0, 12.95], [0.8, 12.95], [0.8, 14.7], [1.2, 14.85], [1.2, 15.15], [0.45, 15.4], [0.4, 15.7], [0.95, 15.95], [1.3, 16.4], [1.34, 16.9], [1.1, 17.4], [0.6, 17.8], [0.34, 17.95], [0.52, 18.15], [0.4, 18.4], [0, 18.7]],
      14,
      [brass, brass, brass, brass, brass, brass, C.violet, C.violet, C.violet, C.violet, C.violet, C.violet, brass],
      { smooth: 50 },
    )
      .ink({ angle: 70, w: 0.6, borders: false })
      .scale(1, -1, 1),
  );
  return m;
};

/** The moving cage: equator and upright hoop. */
const cage = (): Mesh => {
  const [r0, r1] = HOOP;
  const m = ring(r0, r1, 1, 64, C.ringCream);
  for (const i of range(72)) m.line([onRing(r1 + 0.01, i * 5, -0.5), onRing(r1 + 0.01, i * 5, i % 3 ? -0.18 : 0.1)], { w: 0.55, taper: 0 });
  for (const i of range(24)) m.line([onRing(r0 - 0.01, i * 15, -0.5), onRing(r0 - 0.01, i * 15, -0.1)], { w: 0.55, taper: 0 });
  // the upright hoop runs just inside the equator and goes through the highest point of the ecliptic
  const hoop = ring(r0 - 0.3, r0 + 0.1, 0.7, 64, C.brass).turnZ(90);
  const bearing = lathe([[0.95, r0 - 0.35], [0.95, r1 + 0.35], [0.5, r1 + 0.6], [0.25, r1 + 0.6]], 12, C.brass, { smooth: 40 });
  return m.add(hoop, bearing, bearing.clone().scale(1, -1, 1));
};

/** The ecliptic: a broad band in twelve fields, light and dark by turns, with the sun riding on it. */
const ecliptic = (): Mesh => {
  const [r0, r1] = BAND;
  const m = ring(r0, r1, 1.5, 60, C.rose);
  for (let f = 0; f < m.triangles; f += 1) {
    const p = m.center(f);
    const field = Math.floor((((Math.atan2(p[0], p[2]) / DEG + 360) % 360) / 360) * 12);
    if (field % 2) m.c[f * 3] = m.c[f * 3 + 1] = m.c[f * 3 + 2] = C.blush;
  }
  for (const i of range(12)) for (const r of [r1 + 0.01, r0 - 0.01]) m.line([onRing(r, i * 30, -0.75), onRing(r, i * 30, 0.75)], { w: 0.6, taper: 0 });
  for (const i of range(72)) if (i % 6) m.line([onRing(r1 + 0.01, i * 5, 0.75), onRing(r1 + 0.01, i * 5, 0.45)], { w: 0.5, taper: 0 });
  // the sun: a dome in a crown of rays, flat enough to pass under the fixed ring
  const rays = extrude(range(20).map((i): Vec2 => [Math.cos(i * 18 * DEG) * (i % 2 ? 0.85 : 1.4), Math.sin(i * 18 * DEG) * (i % 2 ? 0.85 : 1.4)]), 0.2, C.lamp, { smooth: 0 });
  const sun = rays.add(ball(0.68, 14, 8, C.lampPale).scale(1, 1, 0.35).move(0, 0, 0.06)).move(0, 0, r1 + 0.12);
  return m.add(sun.turnY(TURN - 48 - CAGE));
};

/* ---------- putting it together ---------- */

export const parts = (): Part[] => {
  const globe = sphere(SEA, 3, C.violet);
  const lands = LANDS.map(land);
  // a broken net of meridians and parallels on the sea
  const tree = new Bvh(new Mesh().add(lands));
  const sea = (lon: number, lat: number): boolean => {
    const d = place(lon, lat);
    return tree.ray(along(d, 12), along(d, -1), 5) < 0;
  };
  const net = (at: (t: number) => [number, number], from: number, to: number): void => {
    let run: Vec3[] = [];
    const end = (): void => {
      if (run.length > 1) globe.line(run, { w: 0.4, taper: 0.1 });
      run = [];
    };
    for (let t = from; t <= to; t += 7.5) {
      const [lon, lat] = at(t);
      if (sea(lon, lat)) run.push(along(place(lon, lat), SEA));
      else end();
    }
    end();
  };
  for (const lat of [-60, -30, 0, 30, 60]) net((t) => [t, lat], -180, 180);
  for (const lon of range(12)) net((t) => [lon * 30, t], -75, 75);
  globe.add(lands, marks(new Mesh()), ROUTES.map(([a, b]) => arc(a, b)));

  const ports = (Object.keys(PORTS) as Port[]).filter((p) => p !== ALERT);
  const stand = (p: Port) => {
    const d = port(p);
    return { pos: tilted(along(d, SEA + LAND - 0.02)), quat: qmul([0, 0, 0, 1] as Quat, FRAME, qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], d)) };
  };
  /** A crate with a strap, going to and fro on a route. */
  const crate = (name: string, from: Port, to: Port, period: number, phase: number): Part => {
    const { middle, top, ahead, r, sweep } = route(from, to);
    const side = cross([0, 0, 0] as Vec3, ahead, top);
    const mesh = box(0.8, 0.56, 0.56, C.lamp).add(box(0.2, 0.62, 0.62, C.brass)).move(0, r, 0);
    return { name, mesh, pos: tilted(middle), quat: qmul([0, 0, 0, 1] as Quat, FRAME, qbasis([0, 0, 0, 1] as Quat, ahead, top, side)), motion: { kind: 'swing', axis: [0, 0, 1], degrees: sweep / DEG - 4, period, phase } };
  };
  return [
    { name: 'eureka-globe', mesh: globe, quat: FRAME },
    { name: 'eureka-frame', mesh: frame(), quat: FRAME },
    { name: 'eureka-pin', mesh: pin(C.dial, 0.85), places: ports.map(stand) },
    { name: 'eureka-alert', mesh: pin(C.red, 1.5).add(torus(0.95, 0.08, 20, 4, C.red).move(0, 0.06, 0)), ...stand(ALERT) },
    { name: 'eureka-cage', mesh: cage(), quat: qmul([0, 0, 0, 1] as Quat, FRAME, qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], CAGE * DEG)), motion: { kind: 'spin', axis: [0, 1, 0], period: 80 } },
    { name: 'eureka-ecliptic', mesh: ecliptic(), quat: qaxis([0, 0, 0, 1] as Quat, [1, 0, 0], 23.5 * DEG), motion: { kind: 'spin', axis: [0, -1, 0], period: 50 }, on: 'eureka-cage' },
    crate('eureka-crate-a', 'newYork', 'rotterdam', 22, 0),
    crate('eureka-crate-b', 'santos', 'rotterdam', 30, 0.4),
  ];
};

export const stop: StopView = { pos: [STOP[0] * 45, STOP[1] * 45, STOP[2] * 45], look: [0, 0, 0], up: [0, 1, 0] };
export const space = true;

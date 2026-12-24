// Standing things on a planet.
import { type Quat, type Vec3, DEG, cross, norm, qaxis, qbetween, qmul, rotate } from '../../src/math.ts';
import type { Mesh } from './mesh.ts';
import type { Model } from './model.ts';
import type { Part } from './pack.ts';
import type { Height } from './terrain.ts';

/** A spot on the ground with its own axes: Y up, turned about it. */
export interface Site {
  dir: Vec3;
  up: Vec3;
  pos: Vec3;
  quat: Quat;
}
/** `turn` in degrees swings +Z, an asset's front. With `toward` the front faces that point instead, then `turn` adds to it. */
export const site = (height: Height, dir: Vec3, turn = 0, toward?: Vec3, sink = 0, up?: Vec3): Site => {
  const d = norm([0, 0, 0] as Vec3, dir);
  const u = up ?? height.up?.(d) ?? d;
  const h = height(d);
  const pos: Vec3 = [d[0] * h - u[0] * sink, d[1] * h - u[1] * sink, d[2] * h - u[2] * sink];
  const stand = qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], u);
  let face = 0;
  if (toward) {
    const z = rotate([0, 0, 0] as Vec3, [0, 0, 1], stand);
    const x = cross([0, 0, 0] as Vec3, u, z);
    const v: Vec3 = [toward[0] - pos[0], toward[1] - pos[1], toward[2] - pos[2]];
    face = Math.atan2(v[0] * x[0] + v[1] * x[1] + v[2] * x[2], v[0] * z[0] + v[1] * z[1] + v[2] * z[2]);
  }
  return { dir: d, up: u, pos, quat: qmul([0, 0, 0, 1] as Quat, stand, qaxis([0, 0, 0, 1] as Quat, [0, 1, 0], face + turn * DEG)) };
};
/**
 * A site whose front is turned so the sun stands `left` degrees to the left of a visitor facing it (negative: to the
 * right). 40 to 65 lights a landmark best: a bright face, a shaded side, the shadow falling away.
 */
export const litSite = (height: Height, dir: Vec3, sun: Vec3, left = 50, sink = 0, up?: Vec3): Site => {
  const d = norm([0, 0, 0] as Vec3, dir);
  const u = up ?? height.up?.(d) ?? d;
  const k = sun[0] * u[0] + sun[1] * u[1] + sun[2] * u[2];
  const flat = norm([0, 0, 0] as Vec3, [sun[0] - u[0] * k, sun[1] - u[1] * k, sun[2] - u[2] * k]);
  const f = rotate([0, 0, 0] as Vec3, flat, qaxis([0, 0, 0, 1] as Quat, u, left * DEG));
  const h = height(d);
  return site(height, d, 0, [d[0] * h + f[0], d[1] * h + f[1], d[2] * h + f[2]], sink, u);
};
/** A point given in the site's own axes, in the planet's. */
export const from = (s: Site, p: Vec3): Vec3 => {
  const q = rotate([0, 0, 0] as Vec3, p, s.quat);
  return [q[0] + s.pos[0], q[1] + s.pos[1], q[2] + s.pos[2]];
};
/** A point of the planet in the site's axes. */
export const into = (s: Site, p: Vec3): Vec3 => rotate([0, 0, 0] as Vec3, [p[0] - s.pos[0], p[1] - s.pos[1], p[2] - s.pos[2]], [-s.quat[0], -s.quat[1], -s.quat[2], s.quat[3]]);
/** A copy of a mesh modelled in the site's axes, moved onto the planet. */
export const stand = (m: Mesh, s: Site): Mesh => m.clone().warp((p) => from(s, p));
/**
 * A thing standing `x`, `z` away from the middle of a site, moved so that it is upright on the ground there: a small
 * planet falls away within a few steps. The result is still in the site's own axes.
 */
export const settle = (m: Mesh, height: Height, s: Site, x: number, z: number, turn = 0, sink = 0): Mesh => {
  // keep the site's own front as the front
  const there = site(height, from(s, [x, 0, z]), turn, from(s, [x, 0, z + 1]), sink);
  return m.warp((q) => into(s, from(there, q)));
};
/** Unit direction `deg` away from `dir`, on compass bearing `turn` round it. */
export const beside = (dir: Vec3, deg: number, turn: number): Vec3 => {
  const d = norm([0, 0, 0] as Vec3, dir);
  const q = qbetween([0, 0, 0, 1] as Quat, [0, 1, 0], d);
  const [a, t] = [deg * DEG, turn * DEG];
  return rotate([0, 0, 0] as Vec3, [Math.sin(a) * Math.sin(t), Math.cos(a), Math.sin(a) * Math.cos(t)], q);
};

/* ---------- whole landmarks ---------- */

/** Everything that makes up a landmark, `size` times as large and turned, still round the same middle. */
export const enlarge = (parts: readonly Part[], size: number, turn: Quat = [0, 0, 0, 1]): Part[] =>
  parts.map((p) => {
    // what rides on another part goes where that one goes
    if (p.on) return p;
    const places = p.places ?? [{ pos: p.pos ?? ([0, 0, 0] as Vec3), quat: p.quat ?? ([0, 0, 0, 1] as Quat) }];
    return {
      ...p,
      pos: undefined,
      quat: undefined,
      lines: (p.lines ?? 160) * size,
      ...(p.reach ? { reach: p.reach * size } : {}),
      ...(p.motion?.kind === 'slide' ? { motion: { ...p.motion, amount: p.motion.amount * size } } : {}),
      places: places.map((l) => ({ pos: turned(l.pos, size, turn), quat: qmul([0, 0, 0, 1] as Quat, turn, l.quat), scale: (l.scale ?? 1) * size })),
    };
  });
/** A point of such a landmark. */
export const turned = (p: Vec3, size: number, turn: Quat): Vec3 => {
  const q = rotate([0, 0, 0] as Vec3, p, turn);
  return [q[0] * size, q[1] * size, q[2] * size];
};
/** A whole model that way, with its shadows and its stops. */
export const grown = (m: Model, size: number, turn: Quat = [0, 0, 0, 1]): Model => ({
  ...m,
  parts: enlarge(m.parts, size, turn),
  reach: m.reach * size,
  solid: m.solid * size,
  close: m.close.map((c) => ({ ...c, pos: turned(c.pos, size, turn), reach: c.reach * size })),
  stops: Object.fromEntries(Object.entries(m.stops).map(([id, s]) => [id, { ...s, pos: turned(s.pos, size, turn), look: turned(s.look, size, turn), ...(s.mark ? { mark: { pos: turned(s.mark.pos, size, turn), radius: s.mark.radius * size } } : {}) }])),
});

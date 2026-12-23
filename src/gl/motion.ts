// Keeps the moving parts moving. Every motion is a plain function of time, so nothing drifts and nothing is stored.
import { AXES, type Quat, type V, type Vec3, DEG, TAU, mat4, mmul, modelMatrix, norm, qaxis, qbetween, qmul, rotate, unrotate } from '../math.ts';
import type { Item } from './renderer.ts';

const q: Quat = [0, 0, 0, 1];
const p: Vec3 = [0, 0, 0];
const v: Vec3 = [0, 0, 0];
const local = mat4();

export const move = (items: readonly Item[], time: number, eye: V): void => {
  for (const it of items) {
    const m = it.chunk.motion;
    if (!m || m.kind === 'wave') {
      if (it.on) mmul(it.model, it.on.model, modelMatrix(local, it.pos, it.quat, it.scale));
      continue;
    }
    p[0] = it.pos[0];
    p[1] = it.pos[1];
    p[2] = it.pos[2];
    if (m.kind === 'spin') qmul(q, it.quat, qaxis(q, m.axis, (time / m.period) * TAU));
    else if (m.kind === 'swing') qmul(q, it.quat, qaxis(q, m.axis, Math.sin((time / m.period + (m.phase ?? 0)) * TAU) * m.degrees * DEG));
    else if (m.kind === 'slide') {
      rotate(v, m.axis, it.quat);
      const d = Math.sin((time / m.period + (m.phase ?? 0)) * TAU) * m.amount;
      for (let a = 0; a < 3; a += 1) p[a] += v[a] * d;
      for (let a = 0; a < 4; a += 1) q[a] = it.quat[a];
    } else {
      // the way to the visitor in the part's own axes, held within a cone round +Z
      for (let a = 0; a < 3; a += 1) v[a] = eye[a] - p[a];
      unrotate(v, v, it.quat);
      norm(v, v);
      const most = m.limit * DEG;
      const off = Math.acos(Math.max(-1, Math.min(1, v[2])));
      if (off > most) {
        const side = Math.hypot(v[0], v[1]) || 1;
        v[0] = (v[0] / side) * Math.sin(most);
        v[1] = (v[1] / side) * Math.sin(most);
        v[2] = Math.cos(most);
      }
      qmul(q, it.quat, qbetween(q, AXES[2], v));
    }
    if (it.on) mmul(it.model, it.on.model, modelMatrix(local, p, q, it.scale));
    else modelMatrix(it.model, p, q, it.scale);
  }
};

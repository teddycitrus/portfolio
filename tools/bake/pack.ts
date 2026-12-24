// Turns finished meshes into the one file the site loads. Only what cannot be worked out again is stored: the points on a
// fine grid, how they join up, and a material per face. src/gl/world.ts makes the vertices from that.
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import { type Quat, type Vec3, DEG, cross, dist, len, sub } from '../../src/math.ts';
import { type Chunk, type Header, type Material, type Motion, type PackedChunk, unpack } from '../../src/gl/world.ts';
import { type Stroke, tidy } from './ink.ts';
import type { Mesh } from './mesh.ts';

export interface Part {
  name: string;
  mesh: Mesh;
  /** Where the part's own origin sits on its body. */
  pos?: Vec3;
  quat?: Quat;
  /** Or several places: one shape in the file, drawn many times. */
  places?: readonly { pos: Vec3; quat: Quat; scale?: number }[];
  /** Moves for ever; such a part casts no shadow. */
  motion?: Motion;
  /** Name of an earlier moving part this one rides on: its place is then given in that part's axes. */
  on?: string;
  /** Not drawn from farther than this (small things nobody would see). */
  reach?: number;
  /** Distance at which its strokes have faded away. 160 suits a house; the lines of a whole planet carry farther. */
  lines?: number;
  /** Its strokes are drawn with the light pen, for lines out in the open. */
  light?: boolean;
  /** One can fly through it, so it is no part of the measured ground; the world's `posts` say where it is solid. */
  open?: boolean;
  /** The site moves it, so it is no part of the measured ground, and its shadows are not among those drawn once. */
  live?: boolean;
  /** Grid its points are rounded to, in units. By default it follows the size; things seen from very close need less. */
  step?: number;
}

await MeshoptEncoder.ready;

/** Growing list of bytes. */
class Bytes {
  data = new Uint8Array(1 << 16);
  length = 0;
  push(x: number): void {
    if (this.length === this.data.length) {
      const more = new Uint8Array(this.length * 2);
      more.set(this.data);
      this.data = more;
    }
    this.data[this.length++] = x;
  }
  get bytes(): Uint8Array {
    return this.data.subarray(0, this.length);
  }
}
/** Signed 16-bit numbers as low bytes then high bytes, small ones of either sign near zero. */
class Wide {
  low = new Bytes();
  high = new Bytes();
  push(x: number): void {
    const s = (x << 16) >> 16;
    const z = ((s << 1) ^ (s >> 15)) & 0xffff;
    this.low.push(z & 255);
    this.high.push(z >> 8);
  }
  get all(): Uint8Array[] {
    return [this.low.bytes, this.high.bytes];
  }
}

const coarse = (color: number): number => [16, 8, 0].reduce((n, at) => n | (Math.round(Math.round(((color >> at) & 255) / 8.5) * 8.5) << at), 0);

const varint = (out: Bytes, x: number): void => {
  let v = x;
  while (v > 127) {
    out.push((v & 127) | 128);
    v >>>= 7;
  }
  out.push(v);
};

/**
 * Strokes with whole-number ends, put in an order where each carries on the last wherever it can. `w` is the width of
 * each point, with the byte that says what it follows on a figure above it.
 */
const chain = (list: readonly Stroke[], grid: (p: Vec3) => Vec3): { p: Vec3[]; w: number[] }[] => {
  const wide = (w: number, skin = 0): number => Math.round(Math.min(2, w) * 127.5) | (skin << 8);
  const segs = list.map((s) => ({ a: grid(s.a), b: grid(s.b), wa: wide(s.wa, s.ba), wb: wide(s.wb, s.bb) })).filter((s) => s.a.some((x, i) => x !== s.b[i]));
  const at = new Map<string, number[]>();
  const key = (p: Vec3, w: number): string => `${p.join()},${w}`;
  segs.forEach((s, i) => {
    for (const k of [key(s.a, s.wa), key(s.b, s.wb)]) {
      const l = at.get(k);
      if (l) l.push(i);
      else at.set(k, [i]);
    }
  });
  const done = new Uint8Array(segs.length);
  const out: { p: Vec3[]; w: number[] }[] = [];
  const grow = (line: { p: Vec3[]; w: number[] }): void => {
    for (;;) {
      const [p, w] = [line.p[line.p.length - 1], line.w[line.w.length - 1]];
      const n = at.get(key(p, w))!.find((i) => !done[i]);
      if (n === undefined) return;
      done[n] = 1;
      const s = segs[n];
      const fromA = key(s.a, s.wa) === key(p, w);
      line.p.push(fromA ? s.b : s.a);
      line.w.push(fromA ? s.wb : s.wa);
    }
  };
  segs.forEach((s, i) => {
    if (done[i]) return;
    done[i] = 1;
    const line = { p: [s.a, s.b], w: [s.wa, s.wb] };
    grow(line);
    line.p.reverse();
    line.w.reverse();
    grow(line);
    out.push(line);
  });
  return out;
};

export interface Packed {
  file: Uint8Array;
  chunks: Chunk[];
  report: string[];
}
/** A blob is a list of bytes; with `columns` it is a map of that width, and is stored as differences. */
export interface Blob {
  data: Uint8Array;
  columns?: number;
}

/** `extra` is any JSON the runtime needs next to the geometry, `blobs` raw byte arrays it names (height maps). */
export const pack = async (parts: readonly Part[], extra: object = {}, blobs: Readonly<Record<string, Blob>> = {}): Promise<Packed> => {
  const materials: Material[] = [];
  const kinds = new Map<string, number>();
  /** Number of the kind of face `f` is, its corners taken in the order given. */
  const kindOf = (m: Mesh, f: number, corners: readonly number[]): number => {
    let [a, b, c] = corners.map((k) => m.c[f * 3 + k]);
    // blends make do with thirty steps a channel, or every facet would be a kind of its own
    if (b !== a || c !== a) [a, b, c] = [a, b, c].map(coarse);
    const mat: Material = [m.k[f] < 1 ? 1 : +Math.cos(m.k[f] * DEG).toFixed(4), Math.round(Math.min(2, m.o[f]) * 63), Math.round(m.g[f] * 15) * 17, a];
    if (b !== a || c !== a) mat.push(b, c);
    const key = mat.join();
    let id = kinds.get(key);
    if (id === undefined) {
      kinds.set(key, (id = materials.length));
      materials.push(mat);
    }
    return id;
  };
  const chunks: PackedChunk[] = [];
  const [codes, kindLow, kindHigh, more, links, widths] = [new Bytes(), new Bytes(), new Bytes(), new Bytes(), new Bytes(), new Bytes()];
  const gap = [new Wide(), new Wide(), new Wide()];
  const move = [new Wide(), new Wide(), new Wide()];

  const arrays: Record<string, Blob> = { ...blobs };
  for (const part of parts) {
    const m = part.mesh;
    /** what the points of a figure and those of its strokes follow */
    const skins = m.b.length ? { points: new Bytes(), marks: new Bytes() } : null;
    if (!m.p.every(Number.isFinite) || !m.s.every((l) => [...l.a, ...l.b, l.wa, l.wb].every(Number.isFinite))) throw new Error(`${part.name} has a point that is no number`);
    const box = m.bounds();
    const span = Math.max(1e-3, box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
    const step = Math.max(span / 65535, part.step ?? Math.min(0.012, Math.max(0.0015, span / 7000)));
    const grid = (p: Vec3): Vec3 => [0, 1, 2].map((a) => Math.max(0, Math.min(65535, Math.round((p[a] - box.min[a]) / step)))) as Vec3;

    /* points on the grid, and the faces that are still faces there */
    const ids = new Map<string, number>();
    const pts: Vec3[] = [];
    const follows: number[] = [];
    const of = new Uint32Array(m.p.length / 3);
    for (let i = 0; i < of.length; i += 1) {
      const g = grid(m.at(i));
      const k = skins ? `${g.join()},${m.b[i] ?? 0}` : g.join();
      let id = ids.get(k);
      if (id === undefined) {
        ids.set(k, (id = pts.length));
        pts.push(g);
        follows.push(m.b[i] ?? 0);
      }
      of[i] = id;
    }
    const tri: number[] = [];
    /** which face of the mesh each one was */
    const face: number[] = [];
    for (let f = 0; f < m.triangles; f += 1) {
      const [a, b, c] = [of[m.t[f * 3]], of[m.t[f * 3 + 1]], of[m.t[f * 3 + 2]]];
      if (a === b || b === c || c === a) continue;
      const u = sub([0, 0, 0] as Vec3, pts[b], pts[a]);
      const v = sub([0, 0, 0] as Vec3, pts[c], pts[a]);
      if (len(cross([0, 0, 0] as Vec3, u, v)) < 1e-6) continue;
      tri.push(a, b, c);
      face.push(f);
    }

    /* an order that is good for the graphics card and keeps neighbours together */
    const order = new Uint32Array(tri);
    const [remap] = tri.length ? MeshoptEncoder.reorderMesh(order, true, true) : [new Uint32Array(0)];
    const undo = new Uint32Array(pts.length);
    remap.forEach((to, from) => to !== 0xffffffff && (undo[to] = from));
    /** The same face whichever corner it starts from. */
    const name = (a: number, b: number, c: number): string => (a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`);
    const was = new Map<string, number[]>();
    face.forEach((_, i) => {
      const k = name(tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]);
      const l = was.get(k);
      if (l) l.push(i);
      else was.set(k, [i]);
    });

    /* faces, told by the edges and points met last */
    const id = new Int32Array(pts.length).fill(-1);
    const ea = new Int32Array(16).fill(-1);
    const eb = new Int32Array(16);
    const eo = new Int32Array(16);
    const recent = new Int32Array(16).fill(-1);
    let [eh, rh, next] = [0, 0, 0];
    const place: Vec3[] = [];
    const born = (p: number, from: Vec3): void => {
      for (let a = 0; a < 3; a += 1) gap[a].push(pts[p][a] - from[a]);
      place.push(pts[p]);
      skins?.points.push(follows[p]);
      recent[rh++ & 15] = next;
      id[p] = next++;
    };
    const old = (p: number): void => {
      varint(more, next - 1 - id[p]);
      recent[rh++ & 15] = id[p];
    };
    const edge = (a: number, b: number, o: number): void => {
      const k = eh++ & 15;
      [ea[k], eb[k], eo[k]] = [a, b, o];
    };
    /** Writes down what the face is made of, its corners in the order the reader will meet them. */
    const dress = (i: number, corners: readonly number[]): void => {
      const own = [tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]];
      const k = kindOf(m, face[i], corners.map((c) => own.indexOf(c)));
      kindLow.push(k & 255);
      kindHigh.push(k >> 8);
    };
    for (let f = 0; f < order.length; f += 3) {
      const c = [undo[order[f]], undo[order[f + 1]], undo[order[f + 2]]];
      const i = was.get(name(c[0], c[1], c[2]))!.pop()!;
      let hit = -1;
      let r = 0;
      for (let e = 0; e < 15 && hit < 0; e += 1) {
        const k = (eh - 1 - e) & 15;
        if (ea[k] < 0) continue;
        for (r = 0; r < 3; r += 1)
          if (id[c[r]] === ea[k] && id[c[(r + 1) % 3]] === eb[k]) {
            hit = e;
            break;
          }
      }
      if (hit >= 0) {
        const [a, b, d] = [c[r], c[(r + 1) % 3], c[(r + 2) % 3]];
        const k = (eh - 1 - hit) & 15;
        if (id[d] < 0) {
          codes.push(hit << 4);
          const [p, q, o] = [place[id[a]], place[id[b]], place[eo[k]]];
          born(d, [p[0] + q[0] - o[0], p[1] + q[1] - o[1], p[2] + q[2] - o[2]]);
        } else {
          let w = 1;
          while (w < 15 && recent[(rh - w) & 15] !== id[d]) w += 1;
          codes.push((hit << 4) | w);
          if (w === 15) old(d);
        }
        edge(id[d], id[b], id[a]);
        edge(id[a], id[d], id[b]);
        dress(i, [a, b, d]);
      } else {
        // known points first, so a new one is expected next to them
        r = [0, 1, 2].sort((x, y) => Number(id[c[y]] >= 0) - Number(id[c[x]] >= 0))[0];
        const s = [c[r], c[(r + 1) % 3], c[(r + 2) % 3]];
        const fresh = s.map((p) => id[p] < 0);
        codes.push(0xf0 | (fresh[0] ? 1 : 0) | (fresh[1] ? 2 : 0) | (fresh[2] ? 4 : 0));
        s.forEach((p, j) => (fresh[j] ? born(p, j ? pts[s[j - 1]] : (place[next - 1] ?? [0, 0, 0])) : old(p)));
        dress(i, s);
        const [a, b, d] = s.map((p) => id[p]);
        edge(b, a, d);
        edge(d, b, a);
        edge(a, d, b);
      }
    }

    /* strokes */
    let count = 0;
    let last: Vec3 = [0, 0, 0];
    // on a figure every point of a line counts, as the line bends there
    const lines = chain(skins ? m.s : tidy(m.s, Math.max(step, part.lines && part.lines > 400 ? 0.03 : 0.005)), grid);
    for (const l of lines) {
      let d: Vec3 = [0, 0, 0];
      l.p.forEach((p, i) => {
        if (i > 0) {
          links.push(i > 1 ? 1 : 0);
          count += 1;
        }
        for (let a = 0; a < 3; a += 1) move[a].push(p[a] - last[a] - d[a]);
        d = i ? ([0, 1, 2].map((a) => (p[a] - last[a]) >> 1) as Vec3) : [0, 0, 0];
        last = p;
        widths.push(l.w[i] & 255);
        skins?.marks.push(l.w[i] >> 8);
      });
    }

    if (skins) {
      arrays[`skin-${part.name}`] = { data: skins.points.bytes.slice() };
      arrays[`marks-${part.name}`] = { data: skins.marks.bytes.slice() };
    }
    const half = [0, 1, 2].map((a) => (box.max[a] - box.min[a]) / 2);
    const mid = [0, 1, 2].map((a) => box.min[a] + half[a]) as Vec3;
    let far = 0;
    for (let i = 0; i < m.p.length; i += 3) far = Math.max(far, Math.hypot(m.p[i] - mid[0], m.p[i + 1] - mid[1], m.p[i + 2] - mid[2]));
    if (!m.p.length) for (const s of m.s) far = Math.max(far, dist(s.a, mid), dist(s.b, mid));
    // a figure reaches out further than it does at rest
    if (skins) far += 0.45;
    const places = part.places ?? (part.pos || part.quat ? [{ pos: part.pos ?? ([0, 0, 0] as Vec3), quat: part.quat ?? ([0, 0, 0, 1] as Quat), scale: 1 }] : null);
    chunks.push({
      name: part.name,
      min: box.min.map((x) => +x.toFixed(4)) as Vec3,
      step: +step.toPrecision(6),
      ...(places ? { at: places.flatMap((p) => [...p.pos.map((x) => +x.toFixed(3)), ...p.quat.map((x) => +x.toFixed(5)), +(p.scale ?? 1).toFixed(3)]) } : {}),
      ...(part.motion ? { motion: part.motion } : {}),
      ...(part.on ? { on: part.on } : {}),
      ...(part.reach ? { reach: part.reach } : {}),
      ...(part.lines ? { lines: part.lines } : {}),
      ...(part.light ? { light: true } : {}),
      ...(skins ? { bones: true } : {}),
      ...(part.live ? { live: true } : {}),
      ball: [...mid.map((x) => +x.toFixed(2)), +(far + step).toFixed(2)] as Chunk['ball'],
      n: [next, order.length / 3, count],
    });
  }

  // maps as differences from what the cells to the left and above suggest
  const maps = Object.entries(arrays).map(([name, { data, columns = 0 }]): [string, Uint8Array, number] => {
    const out = data.slice();
    if (columns)
      for (let i = 1; i < data.length; i += 1)
        out[i] -= i < columns ? data[i - 1] : i % columns === 0 ? data[i - columns] : data[i - 1] + data[i - columns] - data[i - columns - 1];
    return [name, out, columns];
  });
  const write = (vertices: number): Buffer => {
    const head: Header = {
      chunks,
      materials,
      streams: { points: gap[0].low.length, faces: codes.length, strokes: links.length, marks: widths.length, extra: more.length },
      vertices,
      blobs: maps.map(([name, data, columns]) => [name, data.length, columns]),
    };
    const json = Buffer.from(JSON.stringify({ ...head, ...extra }));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(json.length);
    return Buffer.concat([size, json, codes.bytes, kindLow.bytes, kindHigh.bytes, more.bytes, ...gap.flatMap((g) => g.all), links.bytes, ...move.flatMap((g) => g.all), widths.bytes, ...maps.map(([, data]) => data)]);
  };

  // opened the way the site will do it: this counts the vertices, and proves the file is sound
  const count = (await unpack(write(codes.length * 3), async () => undefined)).chunks.reduce((n, c) => n + c.v[1], 0);
  const raw = write(count);
  const t = performance.now();
  const test = await unpack(raw, async () => undefined);
  const ms = performance.now() - t;
  const file = deflateRawSync(raw, { level: 9 });
  // read the finished file back: the maps have to come out as they went in
  const back = await unpack(new Uint8Array(inflateRawSync(file)), async () => undefined);
  for (const [name, b] of Object.entries(arrays)) if (Buffer.compare(back.blobs[name], b.data)) throw new Error(`${name} changed on the way`);
  const report = test.chunks.map((c) => `${c.name.padEnd(22)} ${String(c.v[1]).padStart(6)} vertices ${String(c.i[1] / 3).padStart(6)} triangles ${String(c.s[1]).padStart(5)} strokes`);
  report.push(`total ${count} vertices, ${codes.length} triangles, ${links.length} strokes, ${(raw.length / 1024).toFixed(0)} KB raw, ${(file.length / 1024).toFixed(0)} KB packed, opens in ${ms.toFixed(0)} ms`);
  return { file, chunks: test.chunks, report };
};

// Unpacks the baked world file (tools/bake/pack.ts writes it). The file holds only what cannot be worked out: where the
// points are, how they join up, and what each face is made of. Normals, outline directions and the final vertices follow
// from that, and are made here.
import type { V, Vec3 } from '../math.ts';

/**
 * How a part moves, about its own origin and axes. Periods are seconds for one full round. `watch` turns the part's +Z
 * toward the visitor, at most `limit` degrees from rest. `wave` bends cloth or a tail: points move along Z in a wave of
 * the given length running along +X, fixed at the origin and `amount` units strong for every unit away from it.
 */
export type Motion =
  | { kind: 'spin'; axis: V; period: number }
  | { kind: 'swing'; axis: V; degrees: number; period: number; phase?: number }
  | { kind: 'slide'; axis: V; amount: number; period: number; phase?: number }
  | { kind: 'watch'; limit: number }
  | { kind: 'wave'; amount: number; length: number; period: number };

export interface Chunk {
  name: string;
  /** the corner that the 16-bit coordinates count from, and how far they reach on every axis */
  corner: Float32Array;
  /** eight numbers per copy: x y z, x y z w of the turn, scale; missing when the part sits at its body's middle */
  at?: number[];
  motion?: Motion;
  /** name of the moving part it rides on */
  on?: string;
  reach?: number;
  /** distance at which its strokes have faded away; 160 when missing */
  lines?: number;
  /** strokes in the light pen */
  light?: boolean;
  /** a figure: its points follow the bones of src/bones.ts */
  bones?: boolean;
  /** moved by the site itself: its shadows are drawn anew for every picture */
  live?: boolean;
  ball: [number, number, number, number];
  /** first and count in the buffers */
  v: [number, number];
  i: [number, number];
  s: [number, number];
}
/**
 * One kind of face: the cosine of the sharpest fold it still rounds off, outline weight 0..127, glow 0..255, and its
 * colour, or one for each corner where it blends.
 */
export type Material = [fold: number, outline: number, glow: number, color: number, second?: number, third?: number];
/** Sizes of the streams of the file, in the order they are stored. */
export interface Streams {
  points: number;
  faces: number;
  strokes: number;
  /** stroke points: one per stroke that carries on the last, two for a fresh start */
  marks: number;
  extra: number;
}
/** A chunk as it is in the file: counts instead of places in the buffers. */
export type PackedChunk = Omit<Chunk, 'v' | 'i' | 's' | 'corner'> & { min: Vec3; step: number; n: [points: number, faces: number, strokes: number] };
export interface Header {
  chunks: PackedChunk[];
  materials: Material[];
  streams: Streams;
  /** vertices there will be */
  vertices: number;
  blobs: [name: string, bytes: number, columns: number][];
}
export interface WorldFile {
  chunks: Chunk[];
  verts: Uint8Array<ArrayBuffer>;
  strokes: Uint8Array<ArrayBuffer>;
  index: Uint32Array<ArrayBuffer>;
  blobs: Record<string, Uint8Array>;
  /** the header, for whatever else the bake put there */
  head: Record<string, unknown>;
}

/** Lets the page breathe between two pieces of work. */
export const breath = (): Promise<void> => new Promise((done) => setTimeout(done));

/** Angle whose cosine is x, close enough for weights and the same in every browser. */
const angle = (x: number): number => {
  const a = x < 0 ? -x : x;
  const r = a >= 1 ? 0 : Math.sqrt(1 - a) * (1.5707288 + a * (-0.2121144 + a * (0.074261 - 0.0187293 * a)));
  return x < 0 ? 3.14159265 - r : r;
};

/** The streams of the file and how far each has been read. */
interface Reader {
  codes: Uint8Array;
  code: number;
  /** varints: how many points ago an old point was met */
  more: Uint8Array;
  far: number;
  /** what each point is off from where it was expected */
  x: Int16Array;
  y: Int16Array;
  z: Int16Array;
  point: number;
}

/** Points (three grid numbers each) and faces (three points each) of the next part. */
const join = (r: Reader, np: number, nf: number): { p: Int32Array; t: Int32Array } => {
  const { codes, more, x: gx, y: gy, z: gz } = r;
  const p = new Int32Array(np * 3);
  const t = new Int32Array(nf * 3);
  // the last edges and points met: each face is told by them
  const ea = new Int32Array(16).fill(-1);
  const eb = new Int32Array(16);
  const eo = new Int32Array(16);
  const recent = new Int32Array(16);
  let eh = 0;
  let rh = 0;
  let next = 0;
  /** A new point: where it was expected, plus the difference. */
  const born = (x: number, y: number, z: number): number => {
    const k = r.point++;
    p[next * 3] = (x + gx[k]) & 0xffff;
    p[next * 3 + 1] = (y + gy[k]) & 0xffff;
    p[next * 3 + 2] = (z + gz[k]) & 0xffff;
    recent[rh++ & 15] = next;
    return next++;
  };
  const after = (q: number): number => (q < 0 ? born(0, 0, 0) : born(p[q * 3], p[q * 3 + 1], p[q * 3 + 2]));
  const old = (): number => {
    let x = 0;
    for (let shift = 0; ; shift += 7) {
      const b = more[r.far++];
      x |= (b & 127) << shift;
      if (b < 128) break;
    }
    recent[rh++ & 15] = next - 1 - x;
    return next - 1 - x;
  };
  const edge = (a: number, b: number, o: number): void => {
    const k = eh++ & 15;
    ea[k] = a;
    eb[k] = b;
    eo[k] = o;
  };
  for (let f = 0; f < nf * 3; f += 3) {
    const code = codes[r.code++];
    const e = code >> 4;
    const w = code & 15;
    let a = 0;
    let b = 0;
    let d = 0;
    if (e < 15) {
      const k = (eh - 1 - e) & 15;
      a = ea[k];
      b = eb[k];
      if (w === 0) {
        const o = eo[k] * 3;
        d = born(p[a * 3] + p[b * 3] - p[o], p[a * 3 + 1] + p[b * 3 + 1] - p[o + 1], p[a * 3 + 2] + p[b * 3 + 2] - p[o + 2]);
      } else d = w < 15 ? recent[(rh - w) & 15] : old();
    } else {
      a = w & 1 ? after(next - 1) : old();
      b = w & 2 ? after(a) : old();
      d = w & 4 ? after(b) : old();
      edge(b, a, d);
    }
    edge(d, b, a);
    edge(a, d, b);
    t[f] = a;
    t[f + 1] = b;
    t[f + 2] = d;
  }
  return { p, t };
};

interface Fan {
  /** slope of each face */
  slope: Float32Array;
  /** angle of each corner, which is how much it counts */
  turn: Float32Array;
  /** corners round point i are round[first[i]] up to round[first[i + 1]] */
  first: Int32Array;
  round: Int32Array;
}
const fan = (p: Int32Array, t: Int32Array): Fan => {
  const slope = new Float32Array(t.length);
  const turn = new Float32Array(t.length);
  const np = p.length / 3;
  const first = new Int32Array(np + 1);
  for (let f = 0; f < t.length; f += 3) {
    const a = t[f] * 3;
    const b = t[f + 1] * 3;
    const d = t[f + 2] * 3;
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[d] - p[a];
    const vy = p[d + 1] - p[a + 1];
    const vz = p[d + 2] - p[a + 2];
    const wx = vx - ux;
    const wy = vy - uy;
    const wz = vz - uz;
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    slope[f] = x * l;
    slope[f + 1] = y * l;
    slope[f + 2] = z * l;
    const lu = Math.sqrt(ux * ux + uy * uy + uz * uz);
    const at0 = angle((ux * vx + uy * vy + uz * vz) / (lu * Math.sqrt(vx * vx + vy * vy + vz * vz) || 1));
    const at1 = angle(-(ux * wx + uy * wy + uz * wz) / (lu * Math.sqrt(wx * wx + wy * wy + wz * wz) || 1));
    turn[f] = at0;
    turn[f + 1] = at1;
    turn[f + 2] = 3.14159265 - at0 - at1;
  }
  for (let k = 0; k < t.length; k += 1) first[t[k] + 1] += 1;
  for (let i = 0; i < np; i += 1) first[i + 1] += first[i];
  const fill = first.slice();
  const round = new Int32Array(t.length);
  for (let k = 0; k < t.length; k += 1) round[fill[t[k]]++] = k;
  return { slope, turn, first, round };
};

/** Which way each point moves to make the outline: the mean slope of everything round it. */
const outward = ({ slope, turn, first, round }: Fan): Int8Array => {
  const np = first.length - 1;
  const out = new Int8Array(np * 3);
  for (let i = 0; i < np; i += 1) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let j = first[i]; j < first[i + 1]; j += 1) {
      const k = round[j];
      const f = k - (k % 3);
      x += slope[f] * turn[k];
      y += slope[f + 1] * turn[k];
      z += slope[f + 2] * turn[k];
    }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-4) continue;
    out[i * 3] = Math.round((x * 127) / l);
    out[i * 3 + 1] = Math.round((y * 127) / l);
    out[i * 3 + 2] = Math.round((z * 127) / l);
  }
  return out;
};

/** Slope at each corner of a face, rounded off over the folds that are not too sharp. False when it is plain flat. */
const soften = ({ slope, turn, first, round }: Fan, t: Int32Array, f: number, fold: number, out: Int8Array): boolean => {
  const x = slope[f];
  const y = slope[f + 1];
  const z = slope[f + 2];
  let soft = false;
  for (let k = 0; k < 3; k += 1) {
    const i = t[f + k];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let j = first[i]; j < first[i + 1]; j += 1) {
      const o = round[j];
      const g = o - (o % 3);
      if (g !== f && slope[g] * x + slope[g + 1] * y + slope[g + 2] * z < fold) continue;
      sx += slope[g] * turn[o];
      sy += slope[g + 1] * turn[o];
      sz += slope[g + 2] * turn[o];
    }
    const l = 1 / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1);
    out[k * 3] = Math.round(sx * l * 127);
    out[k * 3 + 1] = Math.round(sy * l * 127);
    out[k * 3 + 2] = Math.round(sz * l * 127);
    if ((sx * x + sy * y + sz * z) * l < 0.9994) soft = true;
  }
  return soft;
};

/** What the graphics card gets, and what faces are made of. */
interface Writer {
  b: Int8Array;
  h: Uint16Array;
  w: Uint32Array<ArrayBuffer>;
  index: Uint32Array<ArrayBuffer>;
  vertex: number;
  folds: Float32Array;
  outlines: Uint8Array;
  /** colour and glow of the three corners of each kind */
  paint: Uint32Array;
}
/** One vertex for every different corner at a point. `skin` tells what the points of a figure follow. */
const corners = (out: Writer, p: Int32Array, t: Int32Array, around: Fan, low: Uint8Array, high: Uint8Array, at: number, skin?: Uint8Array): void => {
  const { b, h, w, index } = out;
  const v0 = out.vertex;
  const push = outward(around);
  const newest = new Int32Array(p.length / 3).fill(-1);
  const older = new Int32Array(t.length);
  const nor = new Int8Array(9);
  let count = 0;
  for (let f = 0; f < t.length; f += 3) {
    const kind = low[at + f / 3] | (high[at + f / 3] << 8);
    const outline = out.outlines[kind];
    // a face none of whose corners is rounded off needs no slope: the shader takes it from the screen. On a figure that
    // is not close enough to what the faces beside it have
    const flat = out.folds[kind] < 1 && (soften(around, t, f, out.folds[kind], nor) || skin) ? 0 : 127;
    if (flat) nor.fill(0);
    for (let k = 0; k < 3; k += 1) {
      const i = t[f + k];
      const x = nor[k * 3];
      const y = nor[k * 3 + 1];
      const z = nor[k * 3 + 2];
      const paint = out.paint[kind * 3 + k];
      let v = newest[i];
      for (; v >= 0; v = older[v]) {
        const o = (v0 + v) * 20;
        if (b[o + 8] === x && b[o + 9] === y && b[o + 10] === z && b[o + 11] === flat && b[o + 15] === outline && w[(o >> 2) + 4] === paint) break;
      }
      if (v < 0) {
        v = count++;
        older[v] = newest[i];
        newest[i] = v;
        const o = (v0 + v) * 20;
        h[o >> 1] = p[i * 3];
        h[(o >> 1) + 1] = p[i * 3 + 1];
        h[(o >> 1) + 2] = p[i * 3 + 2];
        if (skin) h[(o >> 1) + 3] = skin[i];
        b[o + 8] = x;
        b[o + 9] = y;
        b[o + 10] = z;
        b[o + 11] = flat;
        const own = push[i * 3] || push[i * 3 + 1] || push[i * 3 + 2];
        for (let a = 0; a < 3; a += 1) b[o + 12 + a] = own ? push[i * 3 + a] : Math.round(around.slope[f + a] * 127);
        b[o + 15] = outline;
        w[(o >> 2) + 4] = paint;
      }
      index[at * 3 + f + k] = v0 + v;
    }
  }
  out.vertex += count;
};

/** Strokes: each carries on from the last unless it is told to start afresh. The fourth number of an end is its width, times 256, and what it follows on a figure. */
const trace = (out: Uint16Array, from: number, to: number, mark: number, links: Uint8Array, mx: Int16Array, my: Int16Array, mz: Int16Array, widths: Uint8Array, skin?: Uint8Array): number => {
  let m = mark;
  let x = 0;
  let y = 0;
  let z = 0;
  let dx = 0;
  let dy = 0;
  let dz = 0;
  for (let i = from * 2; i < to * 2; i += 1) {
    const o = i * 4;
    const start = !(i & 1);
    if (start && links[i >> 1]) {
      out.copyWithin(o, o - 4, o);
      continue;
    }
    if (start) dx = dy = dz = 0;
    const nx = (x + dx + mx[m]) & 0xffff;
    const ny = (y + dy + my[m]) & 0xffff;
    const nz = (z + dz + mz[m]) & 0xffff;
    dx = start ? 0 : (nx - x) >> 1;
    dy = start ? 0 : (ny - y) >> 1;
    dz = start ? 0 : (nz - z) >> 1;
    out[o] = x = nx;
    out[o + 1] = y = ny;
    out[o + 2] = z = nz;
    out[o + 3] = (widths[m] << 8) | (skin ? skin[m - mark] : 0);
    m += 1;
  }
  return m;
};

/** Undoes the differences a map is stored as. */
const spread = (map: Uint8Array, columns: number): Uint8Array => {
  if (columns)
    for (let i = 1; i < map.length; i += 1)
      map[i] += i < columns ? map[i - 1] : i % columns === 0 ? map[i - columns] : map[i - 1] + map[i - columns] - map[i - columns - 1];
  return map;
};

export const unpack = async (raw: Uint8Array, pause: () => Promise<void> = breath): Promise<WorldFile> => {
  const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + size))) as Header;
  let at = 4 + size;
  const take = (n: number): Uint8Array => raw.subarray(at, (at += n));
  /** Signed 16-bit numbers, low bytes then high bytes. */
  const wide = (n: number): Int16Array => {
    const b = take(n * 2);
    const out = new Int16Array(n);
    for (let i = 0; i < n; i += 1) {
      const z = b[i] | (b[n + i] << 8);
      out[i] = (z >>> 1) ^ -(z & 1);
    }
    return out;
  };
  const { points, faces, strokes: lines, marks, extra } = head.streams;
  const codes = take(faces);
  const low = take(faces);
  const high = take(faces);
  const read: Reader = { codes, code: 0, more: take(extra), far: 0, x: wide(points), y: wide(points), z: wide(points), point: 0 };
  const links = take(lines);
  const [mx, my, mz] = [wide(marks), wide(marks), wide(marks)];
  const widths = take(marks);
  const blobs = Object.fromEntries(head.blobs.map(([name, n, columns]) => [name, spread(new Uint8Array(take(n)), columns)]));

  const verts = new Uint8Array(head.vertices * 20);
  const write: Writer = {
    b: new Int8Array(verts.buffer),
    h: new Uint16Array(verts.buffer),
    w: new Uint32Array(verts.buffer),
    index: new Uint32Array(faces * 3),
    vertex: 0,
    folds: Float32Array.from(head.materials, (m) => m[0]),
    outlines: Uint8Array.from(head.materials, (m) => m[1]),
    paint: Uint32Array.from(head.materials.flatMap((m) => [3, 4, 5].map((k) => m[k] ?? m[3]).map((c) => (c >> 16) + (c & 0xff00) + (c & 255) * 0x10000 + m[2] * 0x1000000))),
  };
  const strokes = new Uint8Array(lines * 16);
  const s16 = new Uint16Array(strokes.buffer);
  const chunks: Chunk[] = [];
  let [face, line, mark, work] = [0, 0, 0, 0];
  for (const { min, step, n, ...rest } of head.chunks) {
    const [np, nf, ns] = n;
    const { p, t } = join(read, np, nf);
    const v0 = write.vertex;
    corners(write, p, t, fan(p, t), low, high, face, blobs[`skin-${rest.name}`]);
    mark = trace(s16, line, line + ns, mark, links, mx, my, mz, widths, blobs[`marks-${rest.name}`]);
    chunks.push({ ...rest, corner: new Float32Array([...min, step * 65535]), v: [v0, write.vertex - v0], i: [face * 3, nf * 3], s: [line, ns] });
    face += nf;
    line += ns;
    if ((work += nf) > 9000) {
      work = 0;
      await pause();
    }
  }
  return { chunks, verts, strokes, index: write.index, blobs, head: head as unknown as Record<string, unknown> };
};

const receive = async (coming: Promise<Response>): Promise<ArrayBuffer> => {
  const res = await coming;
  if (!res.ok || !res.body) throw new Error(`world: ${res.status}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
};
/** Fetches the file, twice if the connection breaks off. */
export const loadWorld = async (url: string): Promise<WorldFile> => {
  const coming = window.world ?? fetch(url);
  window.world = undefined;
  return unpack(new Uint8Array(await receive(coming).catch(() => receive(fetch(url)))));
};

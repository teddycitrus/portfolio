// Draws the world straight to the canvas: one buffer, a handful of small programs, no passes in between.
import { AXES, type Quat, TAU, type V, type Vec3, add, dist, mat4, mmul, modelMatrix, norm, perspective, qlook, set, sub, viewMatrix } from '../math.ts';
import { DEFINES, LOOK, rgb } from './look.ts';
import { DEPTH_F, DEPTH_V, DUST_F, DUST_V, SKY_F, SKY_V, SOLID_F, SOLID_V, STAR_F, STAR_V, STROKE_F, STROKE_V } from './shaders.ts';
import type { Chunk, WorldFile } from './world.ts';

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  id: WebGLProgram;
  u: Uniforms;
}

/** A square of the shadow sheet and what it covers. */
export interface Shade {
  pos: Vec3;
  home?: Vec3;
  /** half the side of the square, in units */
  reach: number;
  /** side in texels */
  size: number;
}
/** A place with its own air, light and shadows. */
export interface Body {
  id: string;
  pos: Vec3;
  /** where it was made, once it has been carried somewhere else */
  home?: Vec3;
  /** everything that belongs to it fits in this radius */
  reach: number;
  /** nothing inside this radius can be seen through: hides what is on the far side */
  solid: number;
  /** shadow square for all of it, in texels */
  shadow: number;
  /** finer squares round its landmarks (positions in the world); the nearest one to the viewer is used */
  close: Shade[];
  air?: { low: V; mid: V; top: V; /** haze per unit near the ground */ haze: number };
  /** colour and strength of the light its air catches at the edge */
  rim: [number, number, number, number];
  /** drawn over everything else: the visitor's own suit */
  front?: boolean;
  /** toward its light, when that is not the sun */
  sun?: Vec3;
  /** how far from the viewer it begins */
  near?: number;
}

/** Something alive on a body. What it is made of moves all the time, and so do its shadows. */
export interface Figure {
  body: number;
  items: Item[];
  /** middle and half the side of the square its shadows are drawn in, and how far they are followed */
  pos: Vec3;
  reach: number;
  deep: number;
}

/** One drawn thing: a chunk of the world file with a place of its own. */
export interface Item {
  chunk: Chunk;
  body: number;
  /** place at rest: in the world, or in the axes of the part it rides on; and the same before its body was carried off */
  pos: Vec3;
  home: Vec3;
  quat: Quat;
  scale: number;
  on?: Item;
  model: Float32Array;
  /** the bones of a figure in the pose it has now, three rows of four numbers each */
  bones?: Float32Array;
  visible: boolean;
  /** in the picture right now */
  shown: boolean;
  /** how far from the viewer it begins, and that with the bodies kept apart, to sort by */
  far: number;
  key: number;
}

export interface Camera {
  pos: Vec3;
  quat: Quat;
  /** vertical field of view, radians */
  fov: number;
  /** moves the picture sideways and up, in half screens, to make room for a panel */
  shiftX: number;
  shiftY: number;
}

/** Air round the viewer, mixed by whoever knows where the viewer is. */
export interface Air {
  amount: number;
  /** how far the bands of the sky have sunk toward the edge of the world, 0 near the ground */
  thin: number;
  up: Vec3;
  low: Vec3;
  mid: Vec3;
  top: Vec3;
  haze: number;
  body: number;
}

/** A box of dust round the viewer. */
export interface Dust {
  drift: Vec3;
  box: number;
  amount: number;
  count: number;
}

interface Tile {
  /** offset and size in the sheet, 0..1 */
  rect: Float32Array;
  /** world to 0..1 in the square, and the same when the shadows were drawn */
  mat: Float32Array;
  home: Float32Array;
}

/** The pen of loose strokes, and the one for lines out in the open. */
const INK = rgb(LOOK.ink);
const LIGHT = rgb(LOOK.night);
/** Side of the figure's sheet of shadows, in texels. */
const LIVE = 1024;
const NEAR = 0.3;
const FAR = 6000;
// smoothstep is only defined for rising edges; this one may also fall
const HEAD = `#version 300 es
precision highp float;
float fade(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
`;
const NOTHING: Tile = { rect: new Float32Array(4), mat: mat4(), home: mat4() };
const FRAME = ['uVP', 'uEye', 'uView', 'uGaze', 'uUp', 'uAir', 'uThin', 'uAirLow', 'uAirMid', 'uAirTop'];
const ITEM = ['uModel', 'uCorner', 'uWave', 'uBound', 'uBone'];

/** Drivers that draw with the processor, on machines without a graphics card: two frames a second at best. */
const SOFTWARE = /swiftshader|llvmpipe|basic render|software/i;
/** What does the drawing. Firefox says so when asked, the others only through an extension. */
const cardOf = (gl: WebGL2RenderingContext): string => {
  const name: string = gl.getParameter(gl.RENDERER);
  const more = name.startsWith('WebKit') ? gl.getExtension('WEBGL_debug_renderer_info') : null;
  return more ? gl.getParameter(more.UNMASKED_RENDERER_WEBGL) : name;
};

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly vp = mat4();
  readonly items: Item[] = [];
  bodies: Body[] = [];
  readonly air: Air = { amount: 0, thin: 0, up: [0, 1, 0], low: [0, 0, 0], mid: [0, 0, 0], top: [0, 0, 0], haze: 0, body: -1 };
  sunPos: Vec3 = [0, 0, 0];
  /** seconds, for cloth and tails */
  time = 0;
  dust: Dust[] = [];
  /** how much of its colour a far thing loses to space; at 1 it cannot be seen */
  deep = 0.26;
  width = 1;
  height = 1;
  dpr = 1;
  /** the graphics card has dropped everything */
  gone = false;
  private readonly view = mat4();
  private readonly proj = mat4();
  private readonly inv = mat4();
  private readonly tmp: Vec3 = [0, 0, 0];
  private readonly down: Vec3 = [0, 0, 0];
  private readonly turn: Quat = [0, 0, 0, 1];
  /** for shadows: the flat view along the light, that in the world, and what takes the screen of it to 0..1 */
  private readonly flat = mat4();
  private readonly clip = mat4();
  private readonly half = mat4();
  private readonly planes = new Float32Array(24);
  /** all items, as sorted for the last frame, and those of them in view */
  private readonly order: Item[] = [];
  private readonly seen: Item[] = [];
  private solid!: Program;
  private stroke!: Program;
  private skyP!: Program;
  private star!: Program;
  private depth!: Program;
  private motes!: Program;
  private solidVao!: WebGLVertexArrayObject;
  private strokeVao!: WebGLVertexArrayObject;
  private starVao!: WebGLVertexArrayObject;
  private strokeBuffer!: WebGLBuffer;
  private none!: WebGLVertexArrayObject;
  private stars = 0;
  private sheet: WebGLTexture | null = null;
  private wide: Tile[] = [];
  private close: Tile[][] = [];
  figure: Figure | null = null;
  private live: { sheet: WebGLTexture; buffer: WebGLFramebuffer; tile: Tile } | null = null;
  private pending: [WebGLProgram, string[], (p: Program) => void][] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' });
    if (!gl || SOFTWARE.test(cardOf(gl))) throw new Error('no graphics card to draw with');
    this.gl = gl;
    for (const i of [0, 5, 10, 12, 13, 14]) this.half[i] = 0.5;
    canvas.addEventListener('webglcontextlost', (e) => {
      // or it would never be given back
      e.preventDefault();
      this.gone = true;
    });
    this.compile();
  }

  /** All compiles are started before any is waited on, so the driver can do them side by side. */
  compile(): void {
    this.program(SOLID_V, SOLID_F, [...FRAME, ...ITEM, 'uSun', 'uInk', 'uShadow', 'uLiveShadow', 'uWide', 'uClose', 'uLive', 'uWideTile', 'uCloseTile', 'uLiveTile', 'uFog', 'uRim'], (p) => (this.solid = p));
    this.program(STROKE_V, STROKE_F, [...FRAME, ...ITEM, 'uFog', 'uFar', 'uPen'], (p) => (this.stroke = p));
    this.program(SKY_V, SKY_F, [...FRAME, 'uInvVP'], (p) => (this.skyP = p));
    this.program(STAR_V, STAR_F, FRAME, (p) => (this.star = p));
    this.program(DUST_V, DUST_F, [...FRAME, 'uDrift', 'uBox'], (p) => (this.motes = p));
    this.program(DEPTH_V, DEPTH_F, ['uVP', ...ITEM], (p) => (this.depth = p));
  }

  private program(vs: string, fs: string, names: string[], use: (p: Program) => void): void {
    const { gl } = this;
    const id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, HEAD + DEFINES + src);
      gl.compileShader(s);
      gl.attachShader(id, s);
    }
    gl.linkProgram(id);
    this.pending.push([id, names, use]);
  }

  /** Resolves once every program is linked, polling so the page never blocks on the compiler. */
  async compiled(): Promise<void> {
    const { gl } = this;
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    if (ext) while (this.pending.some(([id]) => !gl.getProgramParameter(id, ext.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 4));
    for (const [id, names, use] of this.pending) {
      if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
        const logs = (gl.getAttachedShaders(id) ?? []).map((s) => gl.getShaderInfoLog(s));
        throw new Error(`program: ${gl.getProgramInfoLog(id)} ${logs.join(' ')}`);
      }
      use({ id, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(id, n)])) });
    }
    this.pending = [];
  }

  private buffer(target: number, data: ArrayBufferView<ArrayBuffer>): WebGLBuffer {
    const { gl } = this;
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  /** The stars need no download, so the sky can be drawn before the world is there. */
  uploadStars(stars: Float32Array<ArrayBuffer>): void {
    const { gl } = this;
    this.none = gl.createVertexArray();
    this.starVao = gl.createVertexArray();
    gl.bindVertexArray(this.starVao);
    this.buffer(gl.ARRAY_BUFFER, stars);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    this.stars = stars.length / 4;
    gl.bindVertexArray(null);
  }

  /** Hands the geometry to the GPU. */
  upload(world: WorldFile): void {
    const { gl } = this;
    this.solidVao = gl.createVertexArray();
    gl.bindVertexArray(this.solidVao);
    this.buffer(gl.ARRAY_BUFFER, world.verts);
    this.buffer(gl.ELEMENT_ARRAY_BUFFER, world.index);
    const attr = (loc: number, type: number, at: number) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, type, true, 20, at);
    };
    attr(0, gl.UNSIGNED_SHORT, 0);
    attr(1, gl.BYTE, 8);
    attr(2, gl.BYTE, 12);
    attr(3, gl.UNSIGNED_BYTE, 16);

    this.strokeVao = gl.createVertexArray();
    gl.bindVertexArray(this.strokeVao);
    this.strokeBuffer = this.buffer(gl.ARRAY_BUFFER, world.strokes);
    for (const loc of [0, 1]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
  }

  /** An empty sheet for shadows, ready to be drawn into. */
  private blank(w: number, h: number): { sheet: WebGLTexture; buffer: WebGLFramebuffer } {
    const { gl } = this;
    const sheet = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sheet);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sheet, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return { sheet, buffer };
  }
  /** Gets ready to draw depths alone. */
  private begin(): void {
    const { gl } = this;
    // the sky has been drawn by now and left writing of depths off, which stops a clear too
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 2);
    gl.useProgram(this.depth.id);
    gl.bindVertexArray(this.solidVao);
  }
  /** Looks along the light at a square round `pos`, `back` deep to either side of it, and sets `tile` to find things there. */
  private aim(toClip: Float32Array, tile: Tile, pos: V, dir: V, reach: number, back: number, size: number): void {
    const { half, flat, tmp } = this;
    viewMatrix(this.view, set(tmp, pos[0] - dir[0] * back, pos[1] - dir[1] * back, pos[2] - dir[2] * back), qlook(this.turn, dir, Math.abs(dir[1]) < 0.9 ? AXES[1] : AXES[0]));
    flat[0] = flat[5] = 1 / reach;
    flat[10] = -1 / back;
    flat[14] = -1;
    mmul(toClip, flat, this.view);
    mmul(tile.mat, half, toClip);
    // lifts what is looked up by a texel and a half, and by what the depths are rounded to
    tile.mat[14] -= (1.5 * (2 * reach)) / size / (2 * back) + 1.5 / 65536;
  }

  /** Draws the shadows of the figure as it is now. */
  private castLive(): void {
    const { gl, figure: f, live } = this;
    if (!f || !live) return;
    // out of sight, or too small to see any
    live.tile.rect[2] = live.tile.rect[3] = f.items[0].far < 60 ? 1 : 0;
    if (!live.tile.rect[2]) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, live.buffer);
    gl.viewport(0, 0, LIVE, LIVE);
    this.begin();
    const b = this.bodies[f.body];
    const sun = b.sun ?? this.toSun(b.pos);
    this.aim(this.clip, live.tile, f.pos, set(this.down, -sun[0], -sun[1], -sun[2]), f.reach, f.deep, LIVE);
    gl.uniformMatrix4fv(this.depth.u.uVP, false, this.clip);
    for (const it of f.items) {
      this.shape(this.depth.u, it);
      gl.drawElements(gl.TRIANGLES, it.chunk.i[1], gl.UNSIGNED_INT, it.chunk.i[0] * 4);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Draws every body's shadows once. The sun never moves, and a body that does takes its shadows along. */
  castShadows(): void {
    const { gl } = this;
    const jobs: { body: number; pos: Vec3; reach: number; size: number; tile: Tile; x: number; y: number }[] = [];
    const add = (body: number, s: Shade): Tile => {
      if (!s.size) return NOTHING;
      const tile = { rect: new Float32Array(4), mat: mat4(), home: mat4() };
      jobs.push({ body, ...s, tile, x: 0, y: 0 });
      return tile;
    };
    this.wide = this.bodies.map((b, i) => add(i, { pos: b.pos, reach: b.reach, size: b.shadow }));
    this.close = this.bodies.map((b, i) => b.close.map((s) => add(i, s)));
    // sides are powers of two: the largest first and laid out along a Z of Zs, squares leave no gaps between them
    jobs.sort((a, b) => b.size - a.size);
    const [W, CELL] = [4096, 256];
    let [n, H] = [0, 1];
    for (const j of jobs) {
      for (let b = 0; b < 4; b += 1) {
        j.x += (((n >> (2 * b)) & 1) * CELL) << b;
        j.y += (((n >> (2 * b + 1)) & 1) * CELL) << b;
      }
      j.y += (n >> 8) * W;
      n += (j.size / CELL) ** 2;
      H = Math.max(H, j.y + j.size);
    }
    const { sheet, buffer } = this.blank(W, H);
    this.sheet = sheet;
    this.begin();
    gl.enable(gl.SCISSOR_TEST);
    for (const j of jobs) {
      const b = this.bodies[j.body];
      j.tile.rect.set([j.x / W, j.y / H, j.size / W, j.size / H]);
      const dir = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, b.pos, this.sunPos));
      // deep enough for the whole body, whatever small part of it the square covers
      this.aim(this.clip, j.tile, j.pos, dir, j.reach, b.reach * 1.1 + dist(j.pos, b.pos), j.size);
      j.tile.home.set(j.tile.mat);
      gl.viewport(j.x, j.y, j.size, j.size);
      gl.scissor(j.x, j.y, j.size, j.size);
      gl.uniformMatrix4fv(this.depth.u.uVP, false, this.clip);
      for (const it of this.items) {
        if (it.body !== j.body || it.chunk.motion || it.chunk.on || it.chunk.live) continue;
        this.shape(this.depth.u, it);
        gl.drawElements(gl.TRIANGLES, it.chunk.i[1], gl.UNSIGNED_INT, it.chunk.i[0] * 4);
      }
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.deleteFramebuffer(buffer);
    this.live = { ...this.blank(LIVE, LIVE), tile: { rect: new Float32Array(4), mat: mat4(), home: mat4() } };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Moves a body by `by` from where it was made, with everything on it and the light it has there. */
  carry(body: number, by: V): void {
    const b = this.bodies[body];
    b.home ??= [...b.pos];
    b.sun ??= [...this.toSun(b.home)];
    add(b.pos, b.home, by);
    for (const s of b.close) add(s.pos, (s.home ??= [...s.pos]), by);
    for (const it of this.items) {
      if (it.body !== body || it.on) continue;
      add(it.pos, it.home, by);
      it.model.set(it.pos, 12);
    }
    for (const t of [this.wide[body], ...this.close[body]])
      for (let i = 12; i < 15; i += 1) t.mat[i] = t.home[i] - t.home[i - 12] * by[0] - t.home[i - 8] * by[1] - t.home[i - 4] * by[2];
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = Math.max(1, Math.round(w * dpr));
    this.height = Math.max(1, Math.round(h * dpr));
    this.dpr = dpr;
    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      this.canvas.width = this.width;
      this.canvas.height = this.height;
    }
  }

  draw(cam: Camera): void {
    const { gl, vp, seen } = this;
    if (!this.gone) this.castLive();
    perspective(this.proj, cam.fov, this.width / this.height, NEAR, FAR, cam.shiftX, cam.shiftY);
    viewMatrix(this.view, cam.pos, cam.quat);
    mmul(vp, this.proj, this.view);
    this.cull(cam.pos);
    if (this.gone) return;
    gl.viewport(0, 0, this.width, this.height);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    // solids, near ones first, then the outlines round them
    const s = this.solid;
    if (seen.length) {
      this.frame(s, cam);
      gl.bindVertexArray(this.solidVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sheet);
      gl.uniform1i(s.u.uShadow, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.live?.sheet ?? null);
      gl.uniform1i(s.u.uLiveShadow, 1);
    }
    for (let ink = 0; ink < 2; ink += 1) {
      if (!seen.length) break;
      gl.uniform1f(s.u.uInk, ink);
      gl.cullFace(ink ? gl.FRONT : gl.BACK);
      let body = -1;
      for (const it of seen) {
        if (it.body !== body) this.light(s.u, (body = it.body), cam.pos, !ink);
        this.shape(s.u, it);
        gl.drawElements(gl.TRIANGLES, it.chunk.i[1], gl.UNSIGNED_INT, it.chunk.i[0] * 4);
      }
    }
    gl.depthRange(0, 1);

    // what is left is sky
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    const k = this.skyP;
    this.frame(k, cam);
    gl.bindVertexArray(this.none);
    gl.uniformMatrix4fv(k.u.uInvVP, false, this.directions(cam));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    const t = this.star;
    this.frame(t, cam);
    gl.bindVertexArray(this.starVao);
    gl.drawArrays(gl.POINTS, 0, this.stars);
    gl.bindVertexArray(this.none);
    const m = this.motes;
    this.frame(m, cam);
    for (const d of this.dust) {
      if (d.amount < 0.01) continue;
      gl.uniform3fv(m.u.uDrift, d.drift);
      gl.uniform2f(m.u.uBox, d.box, d.amount);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.count);
    }

    // ink strokes last, feathered over whatever is behind them
    const r = this.stroke;
    if (!seen.length) return;
    this.frame(r, cam);
    gl.bindVertexArray(this.strokeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.strokeBuffer);
    let body = -1;
    for (const it of seen) {
      const first = it.chunk.s[0];
      const count = it.chunk.s[1];
      const far = it.chunk.lines ?? 160;
      if (!count || it.far > far) continue;
      if (it.body !== body) this.fog(r.u, (body = it.body));
      this.shape(r.u, it);
      gl.uniform1f(r.u.uFar, far);
      gl.uniform3fv(r.u.uPen, it.chunk.light ? LIGHT : INK);
      gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, true, 16, first * 16);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_SHORT, true, 16, first * 16 + 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.depthRange(0, 1);
  }

  /** What every program needs once per frame. */
  private frame(p: Program, cam: Camera): void {
    const { gl, air } = this;
    const { u } = p;
    gl.useProgram(p.id);
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniform3fv(u.uEye, cam.pos);
    // the pen is 1.5 thousandths of the view high, within reason
    const w = this.width / this.dpr;
    const h = this.height / this.dpr;
    gl.uniform3f(u.uView, 2 / this.width, 2 / this.height, 0.0015 * Math.min(1600, Math.max(640, Math.min(h, w * 0.75))) * this.dpr);
    gl.uniform3fv(u.uGaze, this.toSun(cam.pos));
    gl.uniform3fv(u.uUp, air.up);
    gl.uniform1f(u.uAir, air.amount);
    gl.uniform1f(u.uThin, air.thin);
    gl.uniform3fv(u.uAirLow, air.low);
    gl.uniform3fv(u.uAirMid, air.mid);
    gl.uniform3fv(u.uAirTop, air.top);
  }

  private shape(u: Uniforms, it: Item): void {
    const { gl } = this;
    gl.uniform1f(u.uBound, it.bones ? 1 : 0);
    if (it.bones) gl.uniform4fv(u.uBone, it.bones);
    gl.uniformMatrix4fv(u.uModel, false, it.model);
    gl.uniform4fv(u.uCorner, it.chunk.corner);
    const m = it.chunk.motion;
    if (m?.kind === 'wave') gl.uniform3f(u.uWave, m.amount, TAU / m.length, ((this.time / m.period) % 1) * TAU);
    else gl.uniform3f(u.uWave, 0, 0, 0);
  }

  private fog(u: Uniforms, body: number): void {
    const { gl } = this;
    const { front } = this.bodies[body];
    const inside = this.air.body === body;
    // seen from under another world's sky, a body is mostly sky
    gl.uniform3f(u.uFog, inside ? this.air.haze : 0, inside || front ? 0 : 0.62, this.deep);
    gl.depthRange(front ? 0 : 0.02, front ? 0.02 : 1);
  }

  private light(u: Uniforms, body: number, eye: V, shadows: boolean): void {
    const { gl } = this;
    this.fog(u, body);
    if (!shadows) return;
    const b = this.bodies[body];
    gl.uniform3fv(u.uSun, b.sun ?? this.toSun(b.pos));
    gl.uniform4fv(u.uRim, b.rim);
    // the finer shadows go to the landmark looked at, which is not always the nearest one
    const v = this.view;
    const ahead = set(this.tmp, eye[0] - v[2] * 16, eye[1] - v[6] * 16, eye[2] - v[10] * 16);
    let near = NOTHING;
    let best = Infinity;
    for (let i = 0; i < b.close.length; i += 1) {
      const d = dist(b.close[i].pos, ahead);
      if (d >= best) continue;
      best = d;
      near = this.close[body][i];
    }
    const wide = this.wide[body];
    gl.uniformMatrix4fv(u.uWide, false, wide.mat);
    gl.uniform4fv(u.uWideTile, wide.rect);
    gl.uniformMatrix4fv(u.uClose, false, near.mat);
    gl.uniform4fv(u.uCloseTile, near.rect);
    const own = this.figure?.body === body && this.live ? this.live.tile : NOTHING;
    gl.uniformMatrix4fv(u.uLive, false, own.mat);
    gl.uniform4fv(u.uLiveTile, own.rect);
  }

  private toSun(p: V): Vec3 {
    return norm(this.tmp, sub(this.tmp, this.sunPos, p));
  }

  /** Clip space back to view directions, for the sky. */
  private directions(cam: Camera): Float32Array {
    const { inv: m, view: v } = this;
    const [fx, fy] = [this.proj[0], this.proj[5]];
    // the eye's axes in the world are the rows of the view matrix
    for (let i = 0; i < 3; i += 1) {
      const [right, up, back] = [v[i * 4], v[i * 4 + 1], v[i * 4 + 2]];
      m[i] = right / fx;
      m[4 + i] = up / fy;
      m[8 + i] = 0;
      m[12 + i] = -back - (cam.shiftX / fx) * right - (cam.shiftY / fy) * up;
    }
    m[3] = m[7] = m[11] = 0;
    m[15] = 1;
    return m;
  }

  /** Fills `seen` with what is in view, body by body, near ones first. */
  private cull(eye: Vec3): void {
    const { vp: m, planes: p, seen, order, bodies } = this;
    for (let i = 0; i < 6; i += 1) {
      const row = i >> 1;
      const sign = i & 1 ? -1 : 1;
      let l = 0;
      for (let c = 0; c < 4; c += 1) {
        const x = m[c * 4 + 3] + sign * m[c * 4 + row];
        p[i * 4 + c] = x;
        if (c < 3) l += x * x;
      }
      l = 1 / Math.sqrt(l || 1);
      for (let c = 0; c < 4; c += 1) p[i * 4 + c] *= l;
    }
    if (order.length !== this.items.length) {
      order.length = 0;
      order.push(...this.items);
    }
    for (const b of bodies) b.near = dist(b.pos, eye) - b.reach;
    let n = 0;
    for (let i = 0; i < order.length; i += 1) {
      const it = order[i];
      const ball = it.chunk.ball;
      const bx = ball[0];
      const by = ball[1];
      const bz = ball[2];
      const k = it.model;
      // as large as it is drawn, whatever it rides on
      const r = ball[3] * Math.sqrt(k[0] * k[0] + k[1] * k[1] + k[2] * k[2]);
      const x = k[0] * bx + k[4] * by + k[8] * bz + k[12];
      const y = k[1] * bx + k[5] * by + k[9] * bz + k[13];
      const z = k[2] * bx + k[6] * by + k[10] * bz + k[14];
      const dx = x - eye[0];
      const dy = y - eye[1];
      const dz = z - eye[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const b = bodies[it.body];
      it.far = d - r;
      it.key = (b.near! + it.body * 1e-3) * 1e4 + it.far;
      // hardly anything changes places from one frame to the next, so each goes a step or two at most
      let at = i;
      for (; at > 0 && order[at - 1].key > it.key; at -= 1) order[at] = order[at - 1];
      order[at] = it;
      it.shown = it.visible && !(it.chunk.reach && d > it.chunk.reach) && this.inside(x, y, z, r * 1.02) && !this.behind(b, eye, x, y, z, r);
    }
    for (const it of order) if (it.shown) seen[n++] = it;
    seen.length = n;
  }

  /** Does a ball reach into the picture? */
  private inside(x: number, y: number, z: number, r: number): boolean {
    const p = this.planes;
    for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
    return true;
  }

  /** Is a ball over the horizon of the body it stands on? */
  private behind(b: Body, eye: Vec3, x: number, y: number, z: number, r: number): boolean {
    const s = b.solid - r;
    if (s <= 0) return false;
    const ex = eye[0] - b.pos[0];
    const ey = eye[1] - b.pos[1];
    const ez = eye[2] - b.pos[2];
    const h = ex * ex + ey * ey + ez * ez - s * s;
    if (h <= 0) return false;
    const tx = x - eye[0];
    const ty = y - eye[1];
    const tz = z - eye[2];
    const t = -(tx * ex + ty * ey + tz * ez);
    return t > h && t * t > h * (tx * tx + ty * ty + tz * tz);
  }

  /** Screen place of a point in CSS pixels; the third number is the depth, below 0 when behind the viewer. */
  project(out: Vec3, p: V): Vec3 {
    const m = this.vp;
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w;
    const y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
    return set(out, ((x + 1) / 2) * (this.width / this.dpr), ((1 - y) / 2) * (this.height / this.dpr), w);
  }
}

/** Items for one body's chunks, placed in the world. */
export const itemsOf = (chunks: readonly Chunk[], body: number, at: V): Item[] => {
  const items: Item[] = [];
  for (const chunk of chunks) {
    const p = chunk.at ?? [0, 0, 0, 0, 0, 0, 1, 1];
    const on = chunk.on ? items.find((i) => i.chunk.name === chunk.on) : undefined;
    for (let i = 0; i < p.length; i += 8) {
      const pos: Vec3 = on ? [p[i], p[i + 1], p[i + 2]] : [at[0] + p[i], at[1] + p[i + 1], at[2] + p[i + 2]];
      const quat: Quat = [p[i + 3], p[i + 4], p[i + 5], p[i + 6]];
      items.push({ chunk, body, visible: true, shown: false, far: 0.1, key: 0.1, scale: p[i + 7], pos, home: [...pos], quat, on, model: modelMatrix(mat4(), pos, quat, p[i + 7]) });
    }
  }
  return items;
};

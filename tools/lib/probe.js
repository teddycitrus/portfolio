// Injected before any page script. Wraps WebGL and requestAnimationFrame to count and time
// what a site really does, whatever engine it uses.
(() => {
  const P = (window.__probe = {
    programs: 0,
    linkMs: 0,
    linkMax: 0,
    draws: 0,
    tris: 0,
    frames: [],
    cpu: [],
    gpu: [],
    long: [],
    marks: {},
    on: false,
  });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => P.long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
  } catch {
    // no long task support
  }
  // the context being drawn with; a site may open others just to look at the GPU
  let gl = null;
  let ext = null;
  let free = [];
  let live = [];
  const seen = new WeakSet();
  const use = (ctx) => {
    if (gl === ctx) return;
    gl = ctx;
    window.__gl = ctx;
    ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2');
    free = [];
    live = [];
  };
  const patch = (ctx) => {
    if (seen.has(ctx)) return;
    seen.add(ctx);
    const wrap = (name, fn) => {
      const orig = ctx[name];
      if (orig) ctx[name] = fn(orig.bind(ctx));
    };
    const TRI = { 4: (n) => n / 3, 5: (n) => n - 2, 6: (n) => n - 2 };
    const count = (mode, n, inst = 1) => {
      use(ctx);
      P.draws += 1;
      P.tris += (TRI[mode] ? TRI[mode](n) : 0) * inst;
    };
    wrap('drawElements', (o) => (m, n, t, off) => (count(m, n), o(m, n, t, off)));
    wrap('drawArrays', (o) => (m, f, n) => (count(m, n), o(m, f, n)));
    wrap('drawElementsInstanced', (o) => (m, n, t, off, i) => (count(m, n, i), o(m, n, t, off, i)));
    wrap('drawArraysInstanced', (o) => (m, f, n, i) => (count(m, n, i), o(m, f, n, i)));
    const timed = (o) => (...a) => {
      const t = performance.now();
      const r = o(...a);
      const d = performance.now() - t;
      P.linkMs += d;
      P.linkMax = Math.max(P.linkMax, d);
      return r;
    };
    wrap('linkProgram', (o) => {
      const f = timed(o);
      return (p) => ((P.programs += 1), f(p));
    });
    // where a synchronous engine actually waits for the compiler
    wrap('getProgramParameter', timed);
    wrap('getShaderParameter', timed);
    wrap('getProgramInfoLog', timed);
    wrap('getUniformLocation', timed);
  };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    const c = get.call(this, type, attrs);
    if (type === 'webgl2' && c) patch(c);
    return c;
  };
  const poll = () => {
    while (live.length && gl.getQueryParameter(live[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = live.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) P.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      free.push(q);
    }
  };
  const raf = window.requestAnimationFrame.bind(window);
  let last = 0;
  let queue = [];
  let pending = false;
  let id = 1;
  let burst = null;
  /** Draws frames in a row on one tick, with the clock going on as if they had been shown. */
  const flat = (t, { n, done }) => {
    const px = new Uint8Array(4);
    // reading a pixel back waits until the card is done with everything before it
    const wait = () => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    pending = true;
    wait();
    const from = performance.now();
    for (let i = 0; i < n; i += 1) {
      const run = queue;
      queue = [];
      run.forEach((e) => e.fn && e.fn(t + i * 16.7));
    }
    wait();
    done((performance.now() - from) / n);
    last = 0;
    raf(flush);
  };
  const flush = (t) => {
    if (burst && gl) {
      const b = burst;
      burst = null;
      return flat(t, b);
    }
    pending = false;
    const run = queue;
    queue = [];
    if (P.on && last) P.frames.push(t - last);
    last = t;
    let q = null;
    const on = gl;
    if (P.on && ext && gl && !gl.isContextLost()) {
      poll();
      q = free.pop() ?? gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    }
    const s = performance.now();
    run.forEach((e) => e.fn && e.fn(t));
    if (P.on) P.cpu.push(performance.now() - s);
    if (q) {
      on.endQuery(0x88bf);
      if (on === gl) live.push(q);
    }
  };
  window.requestAnimationFrame = (fn) => {
    queue.push({ id, fn });
    if (!pending) {
      pending = true;
      raf(flush);
    }
    return id++;
  };
  window.cancelAnimationFrame = (n) => {
    queue.forEach((e) => {
      if (e.id === n) e.fn = null;
    });
  };
  const stat = (a) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y);
    const at = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2);
    return { n: s.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
  };
  /** Milliseconds a frame takes, script and card together, when `n` of them are drawn without waiting for the display. */
  P.burst = (n) => new Promise((done) => (burst = { n, done }));
  P.start = () => {
    P.frames = [];
    P.cpu = [];
    P.gpu = [];
    P.draws = 0;
    P.tris = 0;
    P.on = true;
  };
  P.stop = () => {
    P.on = false;
    const n = P.cpu.length || 1;
    return {
      frame: stat(P.frames),
      cpu: stat(P.cpu),
      gpu: stat(P.gpu),
      drawsPerFrame: Math.round(P.draws / n),
      trisPerFrame: Math.round(P.tris / n),
    };
  };
})();

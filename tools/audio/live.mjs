// Plays the score in a real AudioContext and checks how it behaves over time.   node tools/audio/live.mjs
import { fileURLToPath } from 'node:url';
import { sleep } from '../lib/chrome.mjs';
import { open } from './page.mjs';

const { page, close } = await open(fileURLToPath(new URL('../../src/audio/index.ts', import.meta.url)));
let failed = 0;
const check = (what, ok, detail = '') => {
  failed += ok ? 0 : 1;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${what.padEnd(52)} ${detail}`);
};

const logged = [];
await page.send('Log.enable');
page.on('Log.entryAdded', ({ entry }) => logged.push(`${entry.level}: ${entry.text}`));

// probes: every context made, the level reaching the speakers, every call that moves a parameter, every struck note
await page.eval(() => {
  const probe = (window.probe = { contexts: [], calls: 0, starts: [], tasks: [] });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(options) {
      super(options);
      probe.contexts.push(this);
      probe.meter = this.createAnalyser();
      probe.meter.fftSize = 2048;
    }
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === probe.contexts[0]?.destination) connect.call(this, probe.meter);
    return connect.call(this, to, ...rest);
  };
  for (const name of ['setValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
    const real = AudioParam.prototype[name];
    AudioParam.prototype[name] = function (...args) {
      probe.calls += 1;
      return real.apply(this, args);
    };
  }
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (at, ...rest) {
    // struck sounds only, with the note they play: the tine was made at 69
    if (this.context === probe.contexts[0] && !this.loop) probe.starts.push([at, Math.round(69 + 12 * Math.log2(this.playbackRate.value))]);
    return start.call(this, at, ...rest);
  };
  const samples = new Float32Array(2048);
  window.level = () => {
    probe.meter.getFloatTimeDomainData(samples);
    return 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length + 1e-12);
  };
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.average = async (ms) => {
    const until = performance.now() + ms;
    let [sum, n] = [0, 0];
    while (performance.now() < until) {
      sum += 10 ** (window.level() / 10);
      n += 1;
      await window.wait(25);
    }
    return 10 * Math.log10(sum / n);
  };
  new PerformanceObserver((list) => probe.tasks.push(...list.getEntries().map((e) => e.duration))).observe({ type: 'longtask' });
  window.score = window.audio.createScore();
  window.weights = { about: 0, experience: 0, projects: 0, awards: 0, contact: 0 };
  window.speed = 0;
  const frame = () => {
    window.score.update(window.weights, window.speed);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  addEventListener(
    'click',
    () => {
      probe.clicked = performance.now();
      window.score.start();
      probe.startMs = performance.now() - probe.clicked;
      window.score.sfx('launch');
    },
    { once: true },
  );
});
const state = () => page.eval(() => window.probe.contexts[0]?.state);

await sleep(3000);
check('ready but asleep before the first click', (await state()) === 'suspended', await state());
check('and nothing in the console', logged.length + page.logs.length === 0, [...logged, ...page.logs].join(' | '));

await page.click(300, 300);
const bloom = await page.eval(async () => {
  const curve = [];
  while (performance.now() - window.probe.clicked < 6000) {
    if (window.probe.meter) curve.push([performance.now() - window.probe.clicked, window.level()]);
    await window.wait(10);
  }
  const first = (dB) => curve.find(([, level]) => level > dB)?.[0];
  const over = (a, b) => 10 * Math.log10(curve.filter(([t]) => t >= a && t < b).reduce((s, [, l], _, all) => s + 10 ** (l / 10) / all.length, 0));
  const { sampleRate, baseLatency, outputLatency } = window.probe.contexts[0];
  return { heard: first(-60), steps: [500, 1000, 1500, 2000, 2500, 3000, 4000].map((t) => over(t - 250, t + 250).toFixed(0)), start: window.probe.startMs, sampleRate, baseLatency, outputLatency };
});
check('start() returns quickly', bloom.start < 30, `${bloom.start.toFixed(0)} ms, ${bloom.sampleRate} Hz, latency ${(1000 * (bloom.baseLatency + bloom.outputLatency)).toFixed(0)} ms`);
// opening the sound card is the browser's share of this, 60 ms on a warm one and up to 350 on a cold one
check('sound blooms right after the click', bloom.heard < 500, `${bloom.heard?.toFixed(0)} ms above -60 dBFS; at 0.5 1 1.5 2 2.5 3 4 s: ${bloom.steps.join(' ')} dB`);

const quietCalls = await page.eval(async () => {
  await window.wait(1500);
  const before = window.probe.calls;
  for (let i = 0; i < 1000; i += 1) window.score.update(window.weights, window.speed);
  return window.probe.calls - before;
});
check('update() leaves parameters alone when nothing moves', quietCalls === 0, `${quietCalls} calls in 1000 updates`);

const run = (n) =>
  page.eval((times) => {
    const t = performance.now();
    for (let i = 0; i < times; i += 1) window.score.update(window.weights, window.speed);
    return ((performance.now() - t) / times) * 1000;
  }, n);
// memory taken by the score itself, sampled and counted by function, so that nothing else in the page is blamed on it
await run(20000);
await page.send('HeapProfiler.startSampling', { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
const each = await run(200000);
const { profile } = await page.send('HeapProfiler.stopSampling');
const taken = ({ callFrame, selfSize, children }) => (['update', 'setWeight'].includes(callFrame.functionName) ? selfSize : 0) + children.reduce((sum, child) => sum + taken(child), 0);
const bytes = taken(profile.head) / 200000;
check('update() allocates nothing', bytes < 0.1, `${bytes.toFixed(3)} bytes and ${each.toFixed(2)} microseconds each`);

// a minute of flying from place to place at 60 updates a second, with effects on the way
const minute = await page.eval(async () => {
  const names = Object.keys(window.weights);
  const effects = ['travel', 'arrive', 'dock', 'select', 'hover', 'undock', 'hover'];
  const begun = performance.now();
  const before = window.probe.calls;
  window.probe.tasks.length = 0;
  let [frames, next] = [0, 0];
  while (performance.now() - begun < 60000) {
    const t = (performance.now() - begun) / 1000;
    names.forEach((name, i) => (window.weights[name] = Math.max(0, Math.min(1, 1.6 - Math.abs(t / 10 - i - 0.8) * 3))));
    window.speed = Math.abs(Math.sin((t / 10) * Math.PI));
    if (t > next) {
      window.score.sfx(effects[Math.floor(next / 1.7) % effects.length]);
      next += 1.7;
    }
    await new Promise(requestAnimationFrame);
    frames += 1;
  }
  names.forEach((name) => (window.weights[name] = 0));
  window.speed = 0;
  return { frames, calls: window.probe.calls - before, tasks: window.probe.tasks.filter((ms) => ms > 50).length, state: window.probe.contexts[0].state };
});
check('a minute of flight at full frame rate', minute.state === 'running' && page.errors.length === 0, `${minute.frames} frames, ${(minute.calls / 60).toFixed(0)} parameter calls a second, ${minute.tasks} long tasks`);

await page.eval(() => window.wait(4000));
const loud = await page.eval(() => window.average(4000));
await page.eval(() => window.score.duck(true));
await sleep(1500);
const ducked = await page.eval(() => window.average(3000));
await page.eval(() => window.score.duck(false));
await sleep(1500);
const back = await page.eval(() => window.average(3000));
check('duck lowers the music and gives it back', loud - ducked > 15 && Math.abs(back - loud) < 6, `${loud.toFixed(0)}, ${ducked.toFixed(0)}, ${back.toFixed(0)} dB`);

await page.eval(() => window.score.setMuted(true));
await sleep(500);
const fading = await state();
await sleep(1000);
check('mute fades, then suspends', fading === 'running' && (await state()) === 'suspended', `${fading} at 0.5 s, ${await state()} at 1.5 s`);
await page.eval(() => window.score.setMuted(false));
await sleep(2500);
const again = await page.eval(() => window.average(2500));
check('unmute brings it back', (await state()) === 'running' && again > loud - 8, `${again.toFixed(0)} dB`);

const hide = (hidden) =>
  page.eval((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
await hide(true);
await sleep(1500);
const hidden = await state();
await hide(false);
await sleep(1000);
check('a hidden page suspends, a visible one resumes', hidden === 'suspended' && (await state()) === 'running', `${hidden}, ${await state()}`);

await page.eval(async () => {
  for (const muted of [true, false, true, false, true, false, true]) {
    window.score.setMuted(muted);
    await window.wait(60);
  }
});
await sleep(1500);
const settled = await state();
await page.eval(() => window.score.setMuted(false));
await sleep(1000);
check('fast toggling ends in the last state', settled === 'suspended' && (await state()) === 'running', `${settled}, ${await state()}`);

// a phone call stops the audio clock behind the page's back; the next touch must bring it back without a burst of notes
await page.eval(async () => {
  window.weights.experience = 1;
  await window.probe.contexts[0].suspend();
  await window.wait(12000);
  window.probe.starts.length = 0;
});
await page.click(300, 300);
const burst = await page.eval(async () => {
  while (window.probe.contexts[0].state !== 'running') await window.wait(20);
  await window.wait(1000);
  return window.probe.starts.length;
});
check('an interruption ends with the next touch, quietly', (await state()) === 'running' && burst < 5, `${burst} notes in the first second`);

// after all that, the pendulum: a low note at its far left, every 4.8 s of the page clock, a fifth higher at its far right
const swings = await page.eval(async () => {
  await window.wait(6000);
  window.probe.starts.length = 0;
  await window.wait(24000);
  const ctx = window.probe.contexts[0];
  const { contextTime, performanceTime } = ctx.getOutputTimestamp();
  const ahead = performanceTime / 1000 - contextTime;
  const other = performance.now() / 1000 - ctx.currentTime + ctx.outputLatency;
  const phase = (note, at) => window.probe.starts.filter(([, n]) => n === note).map(([when]) => 1000 * (((((when + ahead - at) / 4.8) % 1) + 1.5) % 1 - 0.5) * 4.8);
  return { left: phase(52, 0), right: phase(59, 2.4), other: 1000 * (other - ahead) };
});
const off = Math.max(...[...swings.left, ...swings.right].map(Math.abs));
check('the metronome swings with the page clock', swings.left.length > 3 && swings.right.length > 3 && off < 10, `${swings.left.length} left, ${swings.right.length} right, at most ${off.toFixed(1)} ms off (${swings.other.toFixed(0)} ms by the coarser clock)`);

const contexts = await page.eval(() => window.probe.contexts.length);
check('only one context was ever made', contexts === 1, String(contexts));
await page.eval(() => window.score.setMuted(true));

// ten minutes of music flying through every place, rendered offline, with a head count of live audio nodes on the way
await page.send('Performance.enable');
await page.eval(async () => {
  const seconds = 600;
  const ctx = new OfflineAudioContext(2, seconds * 24000, 24000);
  const engine = window.audio.createEngine(ctx, 7);
  const names = ['about', 'experience', 'projects', 'awards', 'contact'];
  const weights = Object.fromEntries(names.map((name) => [name, 0]));
  window.passed = 0;
  const frame = (t) => {
    names.forEach((name, i) => (weights[name] = Math.max(0, Math.min(1, 3 - Math.abs(((t / 20) % 5) - i - 0.5) * 5))));
    engine.update(weights, Math.abs(Math.sin(t / 7)));
    engine.tick();
    if (t % 5 === 0) engine.sfx(['travel', 'select', 'arrive', 'hover', 'dock'][(t / 5) % 5]);
  };
  frame(0);
  for (let t = 0.25; t < seconds; t += 0.25) {
    void ctx.suspend(t).then(async () => {
      frame(t);
      if (t % 60 === 0) await new Promise((r) => ((window.passed = t), (window.resume = r)));
      void ctx.resume();
    });
  }
  window.soak = ctx.startRendering().then(() => (window.passed = seconds));
});
const alive = [];
for (let t = 60; t < 600; t += 60) {
  while ((await page.eval(() => window.passed)) < t) await sleep(50);
  await page.send('HeapProfiler.collectGarbage');
  const { metrics } = await page.send('Performance.getMetrics');
  alive.push(metrics.find((m) => m.name === 'AudioHandlers').value);
  await page.eval(() => window.resume());
}
await page.eval(() => window.soak);
check('ten minutes leave no nodes behind', Math.max(...alive.slice(-3)) <= Math.max(...alive.slice(0, 3)) + 20, `live nodes each minute: ${alive.join(' ')}`);
check('no errors in the page', page.errors.length === 0, page.errors.join(' | '));

// visitors with the sound off, and browsers without Web Audio, each in a fresh page
const url = await page.eval(() => location.href);
const visit = async (before) => {
  await page.goto(url);
  return page.eval(async (source) => {
    const heard = [];
    addEventListener('unhandledrejection', (e) => heard.push(String(e.reason)));
    const made = [];
    for (const name of ['AudioContext', 'OfflineAudioContext']) {
      const Real = window[name];
      window[name] = function (...args) {
        made.push(name);
        return new Real(...args);
      };
    }
    (0, eval)(source);
    try {
      const score = window.audio.createScore(true);
      score.start();
      const flight = async () => {
        score.update({ about: 1, experience: 0, projects: 0, awards: 0, contact: 0 }, 1);
        score.sfx('launch');
        score.duck(true);
        await new Promise((r) => setTimeout(r, 700));
      };
      await flight();
      const muted = made.length;
      score.setMuted(false);
      await flight();
      await flight();
      score.setMuted(true);
      await flight();
      return { heard, muted, after: made.length };
    } catch (error) {
      return { heard: [...heard, String(error)] };
    }
  }, before);
};
const mutedVisit = await visit('');
check('a visitor with the sound off costs nothing', mutedVisit.muted === 0 && mutedVisit.after > 0 && !mutedVisit.heard.length, `${mutedVisit.muted} audio objects while muted, ${mutedVisit.after} after unmuting ${mutedVisit.heard}`);

// a click that beats a slow sound card: nothing may be made, or the page would freeze, until the devices are known
await page.goto(url);
const slow = await page.eval(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const made = [];
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(options) {
      super(options);
      made.push(this);
    }
  };
  const seen = [];
  for (const wakes of [true, false]) {
    let awake;
    navigator.mediaDevices.enumerateDevices = () => new Promise((r) => (awake = r));
    made.length = 0;
    const score = window.audio.createScore();
    await wait(200);
    score.start();
    score.sfx('launch');
    await wait(800);
    const before = made.length;
    if (wakes) awake([]);
    await wait(wakes ? 1500 : 5000);
    seen.push([before, made.length, made[0]?.state]);
    score.setMuted(true);
  }
  return seen;
});
check('a click that beats the sound card waits for it', slow.every(([before, after, now]) => before === 0 && after === 1 && now === 'running'), slow.map(([before, after, now]) => `${before} then ${after} context, ${now}`).join('; '));

for (const lost of ['window.AudioContext = undefined', 'window.OfflineAudioContext = undefined', 'window.AudioContext = window.OfflineAudioContext = undefined']) {
  const { heard } = await visit(lost);
  check('nothing throws without Web Audio', heard.length === 0, `${lost} ${heard.join(' | ')}`);
}
check('no errors in those pages either', page.errors.length === 0, page.errors.join(' | '));

await close();
process.exit(failed ? 1 : 0);

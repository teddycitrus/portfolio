// Renders the score offline, driven the way the live page drives it, and writes WAV files.
//   node tools/audio/render.mjs [--takes n] [--cost] [scenario ...]     AUDIO_OUT=dir changes where the files go
// --cost gives the run a browser of its own and times each scenario instead of saving it.
import { fileURLToPath } from 'node:url';
import { OUT, open } from './page.mjs';

const PLACES = ['about', 'experience', 'projects', 'awards', 'contact'];
const EFFECTS = ['launch', 'arrive', 'travel', 'dock', 'undock', 'hover', 'select', 'jet', 'land'];

/** Weights as key frames: [second, place, weight ...]. Whatever is left belongs to open space. */
const SCENARIOS = {
  space: { seconds: 180, keys: [[0]] },
  ...Object.fromEntries(PLACES.map((name) => [name, { seconds: 180, keys: [[0, name, 1]] }])),
  ...Object.fromEntries(PLACES.map((name) => [`to_${name}`, { seconds: 70, keys: [[0], [22], [29, name, 1], [48, name, 1], [55]] }])),
  about_projects: { seconds: 60, keys: [[0, 'about', 1], [24, 'about', 1], [34, 'projects', 1]] },
  awards_experience: { seconds: 60, keys: [[0, 'awards', 1], [24, 'awards', 1], [34, 'experience', 1]] },
  ...Object.fromEntries(EFFECTS.map((name) => [`sfx_${name}`, { seconds: 9, mute: true, keys: [[0]], sfx: [[1, name]] }])),
  sfx_all: { seconds: 60, keys: [[0]], speed: 0.5, sfx: EFFECTS.map((name, i) => [10 + i * 5, name]) },
  busiest: { seconds: 60, keys: [[0, 'about', 0.5, 'experience', 0.5]], speed: 1, sfx: [[10, 'launch'], [30, 'dock'], [40, 'arrive']] },
  engine: { seconds: 40, keys: [[0]], speeds: [[0, 0], [10, 0], [18, 1], [30, 1], [36, 0]] },
  // a restless hand on the controls
  jets: { seconds: 60, keys: [[0]], speed: 0.3, sfx: Array.from({ length: 30 }, (_, i) => [15 + i * 0.7, 'jet']) },
  journey: {
    seconds: 420,
    keys: [[0], [30], [36, 'about', 1], [80, 'about', 1], [86], [100], [106, 'experience', 1], [150, 'experience', 1], [156], [170], [176, 'projects', 1], [220, 'projects', 1], [226], [240], [246, 'awards', 1], [290, 'awards', 1], [296], [310], [316, 'contact', 1], [360, 'contact', 1], [366]],
    speeds: [[0, 0], [28, 0.8], [36, 0], [80, 0], [88, 0.9], [106, 0]],
    sfx: [[0.1, 'launch'], [34, 'arrive'], [40, 'dock'], [70, 'undock'], [82, 'travel'], [104, 'arrive']],
  },
};

const wanted = process.argv.slice(2);
const takes = wanted[0] === '--takes' ? Number(wanted.splice(0, 2)[1]) : 1;
const cost = wanted[0] === '--cost' && !!wanted.shift();
const names = Object.keys(SCENARIOS).filter((name) => !wanted.length || wanted.some((w) => name === w || (w.endsWith('*') && name.startsWith(w.slice(0, -1)))));
const { page, cpu, close } = await open(fileURLToPath(new URL('../../src/audio/index.ts', import.meta.url)), { own: cost });

for (const [name, take] of names.flatMap((name) => Array.from({ length: takes }, (_, i) => [name, i + 1]))) {
  await page.eval(
    async ({ scenario, take }) => {
      const { seconds, keys, speeds = [[0, scenario.speed ?? 0]], sfx = [], mute } = scenario;
      const rate = 24000;
      const ctx = new OfflineAudioContext(2, seconds * rate, rate);
      // everyone on stage first: rendering does not wait for a player the way real time does
      await Promise.all(['struck', 'cellos', 'violins', 'men', 'women', 'glass', 'horns'].map(window.audio.hire));
      const engine = window.audio.createEngine(ctx, take);
      if (mute) engine.music.gain.value = 0;
      const at = (frames, t, read) => {
        const i = Math.max(0, frames.findLastIndex(([when]) => when <= t));
        const [a, b] = [frames[i], frames[i + 1] ?? frames[i]];
        return read(a) + (read(b) - read(a)) * Math.min(1, (t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      };
      const weights = { about: 0, experience: 0, projects: 0, awards: 0, contact: 0 };
      const queue = sfx.map((s) => [...s]);
      const frame = (t) => {
        for (const place in weights) weights[place] = at(keys, t, (key) => (key.includes(place) ? key[key.indexOf(place) + 1] : 0));
        engine.update(weights, at(speeds, t, (key) => key[1]));
        engine.tick();
        while (queue.length && queue[0][0] <= t + 1e-6) engine.sfx(queue.shift()[1]);
      };
      frame(0);
      for (let t = 0.25; t < seconds; t += 0.25) void ctx.suspend(t).then(() => (frame(t), ctx.resume()));
      window.ready = ctx;
    },
    { scenario: SCENARIOS[name], take },
  );
  const before = cost && (await cpu());
  const waited = await page.eval(async () => {
    const t = performance.now();
    window.sound = await window.ready.startRendering();
    return performance.now() - t;
  });
  const minutes = SCENARIOS[name].seconds / 60;
  if (cost) console.log(`${name.padEnd(20)} a minute of music takes ${((((await cpu()) - before) * 1000) / minutes).toFixed(0)} ms of processor time, ${(waited / minutes).toFixed(0)} ms on the clock`);
  else await page.eval((file) => window.save(file, window.sound), takes > 1 ? `${name}_${take}` : name);
}
if (page.errors.length) console.log('errors', page.errors);
if (!cost) console.log(OUT);
await close();
process.exit(0);

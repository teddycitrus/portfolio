// The players. Each sound is worked out once in an OfflineAudioContext, which renders off the main thread, and is then
// played back as a sample. A looped stereo sample costs about as much as one oscillator, so a section of ten singers, or
// a bell with its whole hall behind it, is as cheap to play as a single sine.
import { hz, randomFrom } from './harmony.ts';

/** Samples a second: half the usual rate. The score has next to nothing above 5 kHz, and every node costs half as much. */
export const RATE = 24000;
/** Seconds of seamless loop in a held sound. */
export const LOOP_S = 6;
/** Seconds each struck sound may ring; by then it has fallen more than 50 dB. */
export const RING_S = 4.5;
/** Seconds the hall takes to fall 60 dB, and how much of that is kept: the end of a ring is faded out anyway. */
const HALL_S = 5;
const KEPT_S = 4;
/** Time for every player to come in before the loop starts. */
const LEAD_S = 0.5;

export interface Sample {
  buffer: AudioBuffer;
  /** Note the sample was made at. */
  note: number;
  /** Where the sound, or its loop, starts inside the buffer, seconds. */
  offset: number;
}

/** A place where a throat or a horn rings. */
type Formant = readonly [centre: number, width: number, level: number];
/** Tuning spread and vibrato are in cents either way. */
type Section = readonly [note: number, players: number, spread: number, vibrato: number, wave: OscillatorType, formants: readonly Formant[]];

const HELD = {
  /** Dark strings, bowed far from the bridge. Two sections, so that vibrato keeps a natural speed high and low. */
  cellos: [55, 12, 6, 12, 'sawtooth', [[250, 400, 1], [800, 600, 0.2]]],
  violins: [71, 12, 6, 12, 'sawtooth', [[500, 600, 1], [1100, 800, 0.2]]],
  /** A wordless choir singing "ah" from the chest. Vibrato is what tells a choir from an organ. */
  men: [55, 10, 5, 15, 'sawtooth', [[230, 300, 0.8], [600, 130, 1], [1040, 140, 0.5]]],
  women: [65, 10, 5, 15, 'sawtooth', [[260, 300, 0.8], [650, 130, 1], [1080, 140, 0.5]]],
  /** Odd harmonics only: hollow, night glass. */
  glass: [59, 8, 6, 8, 'square', [[300, 500, 1]]],
  /** Muted horns over low strings. */
  horns: [57, 9, 6, 9, 'sawtooth', [[430, 600, 1], [900, 700, 0.3]]],
} as const satisfies Record<string, Section>;

/**
 * Note made at, attack (seconds), softness of the mallet (lowpass, Hz), share of hall, then partials as [multiple of the
 * pitch, level, seconds to fall 60 dB].
 */
const STRUCK = {
  /** Nylon string plucked a quarter of the way along by a fingertip. */
  pluck: [69, 0.01, 1300, 0.32, Array.from({ length: 12 }, (_, i) => [i + 1, Math.abs(Math.sin((Math.PI * (i + 1)) / 4.3)) / (i + 1) ** 1.7, 2.8 / (1 + 0.35 * i)])],
  /** Electric piano played softly: a tuned bar, a warm octave, a tine that is gone in a moment. */
  tine: [69, 0.012, 1500, 0.28, [[1, 0.9, 4.5], [2, 0.15, 2.6], [3, 0.035, 1.5], [6.27, 0.015, 0.2]]],
  /** Struck glass bar, its overtone tuned two octaves up; two nearly equal modes make it shimmer. */
  bell: [74, 0.006, 3000, 0.5, [[1, 0.7, 4.5], [1.0012, 0.25, 5], [4, 0.1, 1.3], [9.2, 0.015, 0.2]]],
  /** A pulse heard from far away. */
  ping: [78, 0.02, 3000, 0.9, [[1, 0.7, 2], [2, 0.02, 0.6]]],
} as const satisfies Record<string, readonly [number, number, number, number, readonly (readonly number[])[]]>;

export type Held = keyof typeof HELD;
export type Struck = keyof typeof STRUCK;

/** The players who are ready to be heard. */
export const band: Partial<Record<Held | Struck, Sample>> = {};

/** One side of a soft hall: noise that blooms for a moment, then dies away with the highs first. */
const makeHall = (seed: number): Float32Array<ArrayBuffer> => {
  const random = randomFrom(seed);
  const out = new Float32Array(RATE * KEPT_S);
  // per sample: while the level falls 60 dB, a lowpass closes from 4.5 kHz to 450 Hz
  const fall = 10 ** (-3 / (RATE * HALL_S));
  const close = 10 ** (-1 / (RATE * HALL_S));
  const settle = Math.exp(-1 / (0.03 * RATE));
  let [level, open, rise, y, energy] = [1, 1 - Math.exp((-6.283 * 4500) / RATE), 1, 0, 0];
  for (let i = 0; i < out.length; i += 1) {
    y += open * (random() * 2 - 1 - y);
    out[i] = y * level * (1 - rise);
    energy += out[i] * out[i];
    level *= fall;
    open *= close;
    rise *= settle;
  }
  const scale = 1 / Math.sqrt(energy);
  for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  return out;
};

/** Lets the page draw before the next piece of work. */
const nextTask = () => new Promise((done) => setTimeout(done));

/** All struck sounds one after another in a single buffer, so they share one pass through the hall. */
const makeStruck = async () => {
  const names = Object.keys(STRUCK) as Struck[];
  const ctx = new OfflineAudioContext(2, names.length * RING_S * RATE, RATE);
  const room = ctx.createConvolver();
  const hall = ctx.createBuffer(2, KEPT_S * RATE, RATE);
  room.normalize = false;
  for (const side of [0, 1]) {
    hall.copyToChannel(makeHall(side + 1), side);
    await nextTask();
  }
  room.buffer = hall;
  const out = ctx.createGain();
  room.connect(out).connect(ctx.destination);
  names.forEach((name, i) => {
    const [note, attack, soft, wet, partials] = STRUCK[name];
    const at = i * RING_S;
    out.gain.setValueAtTime(1, at);
    out.gain.setValueAtTime(1, at + RING_S - 1.5);
    out.gain.linearRampToValueAtTime(0, at + RING_S - 0.05);
    const dry = ctx.createBiquadFilter();
    const send = ctx.createGain();
    dry.frequency.value = soft;
    dry.Q.value = -3;
    send.gain.value = wet;
    dry.connect(out);
    dry.connect(send).connect(room);
    for (const [ratio, level, fall] of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.value = hz(note) * ratio;
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(level, at + attack);
      env.gain.exponentialRampToValueAtTime(level / 1000, at + attack + fall);
      osc.connect(env).connect(dry);
      osc.start(at);
      osc.stop(at + Math.min(attack + fall, RING_S));
    }
  });
  const buffer = await ctx.startRendering();
  names.forEach((name, i) => (band[name] = { buffer, note: STRUCK[name][0], offset: i * RING_S }));
};

/**
 * A section holding one note, as a seamless loop. Every rate in it, vibrato included, is a whole number of cycles per
 * loop, so the end meets the start exactly.
 */
const makeHeld = async (name: Held) => {
  const [note, players, spread, vibrato, wave, formants] = HELD[name];
  const ctx = new OfflineAudioContext(2, (LEAD_S + LOOP_S) * RATE, RATE);
  const random = randomFrom(note);
  const whole = (hertz: number) => Math.round(hertz * LOOP_S) / LOOP_S;
  const wobble = (hertz: number, depth: number, param: AudioParam) => {
    const osc = ctx.createOscillator();
    const amount = ctx.createGain();
    osc.frequency.value = whole(hertz);
    amount.gain.value = depth;
    osc.connect(amount).connect(param);
    osc.start(random() * LEAD_S * 0.8);
  };
  // the resonances stay put while the pitch moves, so vibrato also makes the colour shimmer
  const section = ctx.createBiquadFilter();
  section.frequency.value = 1800;
  section.Q.value = -3;
  for (const [centre, width, level] of formants) {
    const ringing = ctx.createBiquadFilter();
    const amount = ctx.createGain();
    ringing.type = 'bandpass';
    ringing.frequency.value = centre;
    ringing.Q.value = centre / width;
    amount.gain.value = level / Math.sqrt(players);
    section.connect(ringing).connect(amount).connect(ctx.destination);
  }
  for (let i = 0; i < players; i += 1) {
    const osc = ctx.createOscillator();
    const swell = ctx.createGain();
    const pan = ctx.createStereoPanner();
    osc.type = wave;
    osc.frequency.value = whole(hz(note + ((random() * 2 - 1) * spread) / 100));
    pan.pan.value = (1.8 * i) / (players - 1) - 0.9;
    wobble(4.6 + random(), (osc.frequency.value * vibrato) / 1731, osc.frequency);
    wobble(0.17 + random() * 0.5, 0.35, swell.gain);
    osc.connect(swell).connect(pan).connect(section);
    osc.start(random() * LEAD_S * 0.8);
  }
  band[name] = { buffer: await ctx.startRendering(), note, offset: LEAD_S };
};

const hired: Partial<Record<Held | 'struck', Promise<void>>> = {};

/** Makes a player, or all the struck sounds, once per visit. One that cannot be made is simply never heard. */
export const hire = (who: Held | 'struck'): Promise<void> => (hired[who] ??= (who === 'struck' ? makeStruck() : makeHeld(who)).catch(() => {}));

// The machinery that performs score.ts. One clock and one chord for the whole system: every place plays that chord in
// its own way, on its own bus, and only while it can be heard. Works on any BaseAudioContext, so tests render offline.
import { D, grates, hz, lead, randomFrom, tune, walk, type Chord } from './harmony.ts';
import { band, hire, LOOP_S, RING_S, type Held, type Sample, type Struck } from './instruments.ts';
import { EFFECTS, FIVE, PLACES, type Hands, type Place, type Region, type Sfx } from './score.ts';

export type Weights = Readonly<Record<Exclude<Region, 'space'>, number>>;

/** Seconds in a beat: 50 to the minute. */
export const BEAT = 1.2;
/** Notes are booked this far ahead, so a busy main thread cannot make the music stumble. */
const AHEAD = BEAT;
/** Weights and speed are counted in whole steps this fine; anything finer would only cost work. */
const STEPS = 64;
/** Level of the bass, and of the hum that comes with speed when it is highest. */
const BASS = 0.022;
const HUM = 0.02;

interface Voice {
  note: number;
  source: AudioBufferSourceNode;
  level: AudioParam;
}

interface Stage extends Place {
  bus: GainNode;
  hands: Hands;
  /** 0 to STEPS. */
  weight: number;
  voices: Voice[];
}

export const createEngine = (ctx: BaseAudioContext, seed: number) => {
  const random = randomFrom(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const gain = (level: number, to: AudioNode): GainNode => {
    const node = ctx.createGain();
    node.gain.value = level;
    node.connect(to);
    return node;
  };
  const pan = (side: number, to: AudioNode): StereoPannerNode => {
    const node = ctx.createStereoPanner();
    node.pan.value = side;
    node.connect(to);
    return node;
  };
  const soon = () => ctx.currentTime + 0.02;
  /** Equal power, so two places passing each other keep one loudness. */
  const share = (weight: number) => Math.sqrt(weight / STEPS);

  const out = gain(1, ctx.destination);
  const music = gain(1, out);

  /* ---------- echo: one repeat to the left, the next to the right, each one duller ---------- */

  const repeat = (side: number): DelayNode => {
    const delay = ctx.createDelay(BEAT);
    delay.delayTime.value = BEAT * 0.75;
    delay.connect(pan(side, music));
    return delay;
  };
  const echo = repeat(-0.6);
  const answer = repeat(0.6);
  const dull = ctx.createBiquadFilter();
  dull.frequency.value = 1500;
  dull.Q.value = -3;
  echo.channelCount = 1;
  echo.channelCountMode = 'explicit';
  echo.connect(gain(0.7, answer));
  answer.connect(dull).connect(gain(0.7, echo));

  /* ---------- the clock and the chord ---------- */

  let root = D;
  /** Beats into this chord, beats it lasts, which chord of the phrase it is, and the next beat's number on the page clock. */
  let beat = 12;
  let length = 12;
  let quarter = 3;
  let count = 0;
  let mood = 0;
  /** When the beat being booked will sound. */
  let now = 0;

  const chordOf = (place: Place): Chord => ({ root, open: !!place.open });

  /** One chord is one breath: rise, then ebb to leave room for the next. */
  const breathe = (param: AudioParam, level: number, { ease, ebb }: Place, at: number) => {
    param.cancelScheduledValues(at);
    param.setTargetAtTime(level, at, ease);
    param.setTargetAtTime(level * ebb, at + length * BEAT * 0.4, ease * 2);
  };

  /* ---------- players ---------- */

  const rate = (note: number, sample: Sample, chord: Chord): number => hz(note + (tune(note, chord) ?? 0) / 100 - sample.note) / hz(0);

  const sing = (player: Held, note: number, chord: Chord, at: number, to: AudioNode): Voice => {
    const sample = band[player]!;
    const source = ctx.createBufferSource();
    const env = gain(0, to);
    source.buffer = sample.buffer;
    source.loop = true;
    source.loopStart = sample.offset;
    source.loopEnd = sample.offset + LOOP_S;
    source.playbackRate.value = rate(note, sample, chord);
    source.onended = () => env.disconnect();
    source.connect(env);
    source.start(at, sample.offset + random() * LOOP_S);
    return { note, source, level: env.gain };
  };

  const hush = ({ level, source }: Voice, at: number, ease: number) => {
    level.cancelScheduledValues(at);
    level.setTargetAtTime(0, at, ease);
    source.stop(at + ease * 8);
  };

  const ring = (player: Struck, note: number, chord: Chord, level: number, at: number, side: number, to: AudioNode): AudioNode => {
    const sample = band[player]!;
    const source = ctx.createBufferSource();
    const spot = pan(side, to);
    source.buffer = sample.buffer;
    source.playbackRate.value = rate(note, sample, chord);
    source.onended = () => spot.disconnect();
    source.connect(gain(level, spot));
    source.start(at, sample.offset, RING_S);
    return spot;
  };

  /** Every note held now, so that a new one can keep clear of it. */
  const sounding = (except?: Stage): number[] => places.flatMap((place) => (place === except ? [] : place.voices.map(({ note }) => note)));

  const seat = (place: Place): Stage => {
    const touch = (player: Struck, note: number, level: number, side: number, at: number) => {
      if (!band[player]) return;
      const spot = ring(player, note, chordOf(place), level * (0.85 + random() * 0.3), at, side, stage.bus);
      if (place.echo) spot.connect(gain(place.echo * share(stage.weight), echo));
    };
    const stage: Stage = {
      ...place,
      bus: gain(0, music),
      weight: 0,
      voices: [],
      hands: {
        strike: (player, from, steps, level, side, late = 0) => touch(player, walk(from, steps, place.scale, sounding()), level, side, now + late * BEAT),
        swell: (from, level, side) => {
          if (!band.violins) return;
          const note = walk(from, random() < 0.4 ? 1 : 0, place.scale, sounding());
          const tone = sing('violins', note, chordOf(place), now, stage.bus);
          tone.level.setTargetAtTime(level, now, 1.8);
          hush(tone, now + 6, 2.2);
          touch('tine', note, level * 2, side, now);
        },
      },
    };
    return stage;
  };
  const places = PLACES.map(seat);
  /** The place that chooses the chords: the one heard best. */
  let host = places[0];

  /* ---------- bass, and the hum of flying ---------- */

  /** The bass note, kept between D2 and C sharp 3. Everything held stands clear of it. */
  let floor = 38;
  const low = gain(1, music);
  const hum = (type: OscillatorType, detune: number, to: AudioNode): AudioParam => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz(floor);
    osc.detune.value = detune;
    osc.connect(to);
    osc.start();
    return osc.frequency;
  };
  const bassLevel = gain(0, low);
  const humLevel = gain(0, low);
  // the hum an octave above the bass, where small speakers can still carry it
  const tones = [hum('sine', 0, bassLevel), hum('triangle', 1200, humLevel)];

  const moveBass = (at: number) => {
    breathe(bassLevel.gain, BASS, host, at);
    const note = 38 + (((host.pedal ?? root) - D + 12) % 12);
    if (note === floor) return;
    floor = note;
    // no sliding: fade out, change the note, fade in
    low.gain.setTargetAtTime(0, at, 0.2);
    for (const tone of tones) tone.setValueAtTime(hz(note), at + 0.9);
    low.gain.setTargetAtTime(1, at + 0.9, 0.4);
  };

  /* ---------- held voices ---------- */

  const homes = (place: Place): number[] => place.choir.map(([home]) => home);

  /** Brings a place in on the chord of the moment, once it can be heard and all its players are there. */
  const enter = (place: Stage) => {
    if (!place.weight || place.voices.length || !place.choir.every(([, player]) => band[player])) return;
    const at = soon();
    place.voices = lead(homes(place), homes(place), chordOf(place), floor, sounding(place), random).map((note, i) => {
      const voice = sing(place.choir[i][1], note, chordOf(place), at, place.bus);
      breathe(voice.level, place.level, place, at + i * 0.2);
      return voice;
    });
  };

  /** Takes a place to the next chord: shared notes stay, the others move one after another. */
  const move = (place: Stage, at: number) => {
    const chord = chordOf(place);
    const from = place.voices.map(({ note }) => note);
    const notes = lead(from, homes(place), chord, floor, sounding(place), random);
    notes.forEach((note, i) => {
      const voice = place.voices[i];
      const player = place.choir[i][1];
      const level = place.level * (0.75 + random() * 0.25);
      const fall = voice.note - note;
      const above = (note - root + 12) % 12;
      let when = at + i * 0.3;
      if (!fall) {
        voice.source.playbackRate.setTargetAtTime(rate(note, band[player]!, chord), when, 0.3);
        return breathe(voice.level, level, place, when);
      }
      if (place.leans && (above === 3 || above === 4) && (fall === 1 || fall === 2) && !notes.some((other) => grates(other, voice.note))) {
        breathe(voice.level, level, place, at);
        when = at + 3 * BEAT;
      }
      hush(voice, when, 0.6);
      place.voices[i] = sing(player, note, chord, when + 0.3, place.bus);
      breathe(place.voices[i].level, level, place, when + 0.3);
    });
  };

  const step = () => {
    if (beat >= length) {
      beat = 0;
      length = pick([10, 12, 12, 14]);
      quarter = (quarter + 1) % 4;
      if (!quarter) mood = random();
      root = pick(host.phrase[quarter]);
      moveBass(now);
      for (const place of places) if (place.voices.length) move(place, now);
    }
    const moment = { beat, gone: beat / length, quarter, mood, count };
    for (const place of places) if (place.weight) place.play(place.hands, moment);
    beat += 1;
    count += 1;
  };

  /** Sends for the players a place still lacks. */
  const summon = (place: Stage) => {
    for (const [, player] of place.choir) if (!band[player]) void hire(player).then(() => enter(place));
    enter(place);
  };

  const leave = (place: Stage) => {
    for (const voice of place.voices) hush(voice, ctx.currentTime + 0.5, 0.3);
    place.voices = [];
  };

  const setWeight = (place: Stage, weight: number) => {
    const silent = !place.weight;
    place.weight = weight;
    place.bus.gain.setTargetAtTime(share(weight), ctx.currentTime, 0.2);
    if (!weight) leave(place);
    else if (silent) summon(place);
  };
  setWeight(host, STEPS);

  /** Weights asked for, in steps and in the order of PLACES. The array rounds and clamps, and holds no boxed numbers. */
  const asked = new Uint8ClampedArray(6);
  let speedNow = 0;
  /** until when an effect that may come often keeps quiet */
  const quiet: Partial<Record<Sfx, number>> = {};

  return {
    out,
    music,
    /**
     * Books everything due within `AHEAD`; call at least once a second. Beat n falls when the page clock, which runs
     * `ahead` seconds ahead of the audio clock, reads n * BEAT. Beats missed while asleep are skipped, not caught up.
     */
    tick: (ahead = 0) => {
      count = Math.max(count, Math.ceil((soon() + ahead) / BEAT));
      for (now = count * BEAT - ahead; now < ctx.currentTime + AHEAD; now = count * BEAT - ahead) step();
    },
    /** Safe to call every frame: allocates nothing and touches a parameter only when it has to move. */
    update: (weights: Weights, speed: number) => {
      asked[1] = weights.about * STEPS;
      asked[2] = weights.experience * STEPS;
      asked[3] = weights.projects * STEPS;
      asked[4] = weights.awards * STEPS;
      asked[5] = weights.contact * STEPS;
      asked[0] = STEPS - asked[1] - asked[2] - asked[3] - asked[4] - asked[5];
      let best = host;
      for (let i = 0; i < 6; i += 1) {
        if (asked[i] !== places[i].weight) setWeight(places[i], asked[i]);
        if (places[i].weight > best.weight + 6) best = places[i];
      }
      if (best !== host) {
        host = best;
        // go home to its first chord within four beats
        quarter = 3;
        length = Math.min(length, beat + 4);
      }
      const fast = Math.round(speed * STEPS);
      if (fast === speedNow) return;
      speedNow = fast;
      humLevel.gain.setTargetAtTime((HUM * fast) / STEPS, ctx.currentTime, 0.4);
    },
    sfx: (name: Sfx) => {
      const start = soon();
      const hover = name === 'hover';
      // sweeping across a row of things should ring like a wind chime, not rattle, and jets are heard once a beat at most
      if (start < (quiet[name] ?? 0)) return;
      if (hover || name === 'jet') quiet[name] = start + (hover ? 0.08 : BEAT);
      const chord = { root, open: false };
      for (const [player, steps, delay, level, side = 0, long = 1.2] of EFFECTS[name]) {
        const note = walk(62, steps + (hover ? Math.floor(random() * 4) : 0), FIVE, sounding());
        const at = start + delay;
        const struck = player === 'tine' || player === 'bell' || player === 'ping' || player === 'pluck';
        const play = () => {
          if (!band[player]) return;
          if (struck) return void ring(player, note, chord, level, at, side, out);
          const breath = sing(player, note, chord, at, out);
          breath.level.setTargetAtTime(level, at, long * 0.3);
          hush(breath, at + long, long * 0.5);
        };
        if (band[player]) play();
        else void hire(struck ? 'struck' : player).then(play);
      }
    },
  };
};

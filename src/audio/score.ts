// The music itself: what every place plays, and the sounds of travelling between them. Nothing here touches Web Audio;
// engine.ts is the machinery that performs it.
import { A, B, C, D, E, F, G } from './harmony.ts';
import type { Held, Struck } from './instruments.ts';

export type Region = 'space' | 'about' | 'experience' | 'projects' | 'awards' | 'contact';
export type Sfx = 'launch' | 'arrive' | 'travel' | 'dock' | 'undock' | 'hover' | 'select' | 'jet' | 'land';

/** Where the music is. */
export interface Moment {
  /** Beats since the last change of chord, and how much of the chord has gone by, 0 to 1. */
  beat: number;
  gone: number;
  /** Which chord of the four in a phrase, and a number from 0 to 1 drawn anew for every phrase. */
  quarter: number;
  mood: number;
  /** The beat's number on the page clock. */
  count: number;
}

export interface Hands {
  /** Strikes the note `steps` up the scale from `from`, `late` beats after this one. */
  strike(player: Struck, from: number, steps: number, level: number, side: number, late?: number): void;
  /** A long tone on the violins that begins with a soft touch of the tine, swells and fades. */
  swell(from: number, level: number, side: number): void;
}

export interface Place {
  name: Region;
  /** Chord roots to choose from in each quarter of a phrase. The first quarter is home. */
  phrase: readonly (readonly number[])[];
  /** Bass note held under every chord. Without one the bass walks with the roots. */
  pedal?: number;
  /** Leaves the thirds out. */
  open?: boolean;
  /** The old church cadence: a voice about to fall onto the third leans on the note above it first. */
  leans?: boolean;
  /** Notes its melodies may use: five at most, never a semitone apart, so any order of them sounds right. */
  scale: readonly number[];
  /** Held voices from low to high: where each one lives and who sings it. */
  choir: readonly (readonly [home: number, player: Held])[];
  /** Level of a held voice, how slowly it rises (time constant, seconds), and what is left of it before the next chord. */
  level: number;
  ease: number;
  ebb: number;
  /** How much of each struck note is repeated by the echo. */
  echo?: number;
  /** Everything that is not held, asked for once a beat. */
  play(hands: Hands, moment: Moment): void;
}

/** Plucked calls as [beat, step up the scale]. One is chosen per phrase, varied, half remembered, then let go. */
const CALLS = [
  [[5, 0], [5.5, 1], [6.5, 3]],
  [[5, 3], [6, 2], [7, 0]],
  [[5, 2], [5.5, 1], [6.5, 0], [8, 1]],
  [[5, 0], [6, 3], [6.5, 2]],
] as const;

/** Four moons as steps up the scale, in the order they rise, and the beats they rise on in each quarter. */
const MOONS = [[0, 1, 3, 4], [1, 0, 3, 4], [0, 3, 1, 4], [4, 3, 1, 0], [3, 4, 1, 0]] as const;
const RISES: readonly (readonly number[])[] = [[2, 3, 4, 5], [4, 6], [2, 3, 5, 8], [5]];

const choose = <T>(list: readonly T[], mood: number): T => list[Math.floor(mood * list.length)];

/** Open space first; it fills whatever the other places leave. The engine counts on this order. */
export const PLACES: readonly Place[] = [
  {
    name: 'space',
    phrase: [[D], [G, B], [D], [A, G]],
    open: true,
    scale: [D, E, A, B],
    choir: [[50, 'cellos'], [57, 'cellos'], [64, 'violins']],
    level: 0.088,
    ease: 1.8,
    ebb: 0.5,
    echo: 0.6,
    // three long tones on cycles that do not line up again for hours
    play: ({ swell }, { count }) => {
      if (count % 19 === 3) swell(69, 0.051, -0.4);
      if (count % 22 === 9) swell(74, 0.051, 0);
      if (count % 25 === 15) swell(81, 0.051, 0.4);
    },
  },
  {
    name: 'about',
    phrase: [[A], [D, F], [B, G, E], [D, G]],
    leans: true,
    scale: [A, B, C, E, F],
    choir: [[52, 'men'], [57, 'men'], [61, 'women'], [66, 'women']],
    level: 0.1,
    ease: 0.9,
    ebb: 0.5,
    // the choir breathes in, and as it ebbs a plucked string answers; the third chord is left to the choir
    play: ({ strike }, { beat, quarter, mood }) => {
      if (quarter === 2) return;
      choose(CALLS, mood).forEach(([when, steps], i) => {
        if (Math.floor(when) === beat && (quarter < 3 || i < 2)) strike('pluck', 69, steps + (quarter === 1 ? 1 : 0), 0.095, 0.2, when - beat);
      });
    },
  },
  {
    name: 'experience',
    phrase: [[E], [A, D], [G, B], [A, D]],
    pedal: E,
    scale: [E, G, A, B, D],
    choir: [[59, 'cellos'], [64, 'violins']],
    level: 0.063,
    ease: 0.9,
    ebb: 0.5,
    // the great metronome touches its far left on beat 0 of 4 and its far right on beat 2; between the beats, three
    // gears turn at their own pace
    play: ({ strike }, { count, gone }) => {
      const soft = 0.062 * (1 - 0.5 * gone);
      if (count % 4 === 0) strike('tine', 52, 0, soft, -0.4);
      if (count % 4 === 2) strike('tine', 59, 0, soft, 0.4);
      if (count % 5 === 0) strike('tine', 71, 0, 0.07, -0.3, 0.5);
      if (count % 7 === 1) strike('tine', 64, 0, 0.07, 0, 0.5);
      if (count % 11 === 2) strike('tine', 67, 0, 0.07, 0.3, 0.5);
    },
  },
  {
    name: 'projects',
    phrase: [[B], [G], [D, E], [A, F]],
    scale: [B, D, E, F, A],
    choir: [[50, 'glass'], [57, 'glass'], [62, 'glass'], [66, 'glass']],
    level: 0.043,
    ease: 1.1,
    ebb: 0.45,
    echo: 0.6,
    play: ({ strike }, { beat, quarter, mood }) => {
      const moon = choose(MOONS, mood)[RISES[quarter].indexOf(beat)];
      if (moon !== undefined) strike('bell', 71, moon, 0.085, moon * 0.25 - 0.5);
    },
  },
  {
    name: 'awards',
    phrase: [[G], [A], [B, D, E], [A, D]],
    pedal: G,
    scale: [G, A, B, D, E],
    choir: [[50, 'horns'], [55, 'horns'], [59, 'horns'], [62, 'horns']],
    level: 0.106,
    ease: 1.8,
    ebb: 0.25,
    // three glints at the crest of every other swell
    play: ({ strike }, { beat, quarter }) => {
      if (beat !== 4 || quarter % 2) return;
      [0, 0.5, 1.5].forEach((late, i) => strike('tine', 74, i * 2 + quarter / 2, 0.08, i * 0.3 - 0.3, late));
    },
  },
  {
    name: 'contact',
    phrase: [[D], [B], [E, G], [A]],
    open: true,
    scale: [D, E, F, A, B],
    // low and high with nothing between: a small rock in a very large room
    choir: [[50, 'cellos'], [69, 'violins'], [76, 'violins']],
    level: 0.09,
    ease: 1.8,
    ebb: 0.4,
    echo: 0.6,
    // a signal goes out, and more often than not something far away answers
    play: ({ strike }, { count, quarter, mood }) => {
      if (count % 6 === 0) strike('ping', quarter % 2 ? 76 : 78, 0, 0.145, -0.3);
      if (count % 6 === 3 && (count * 0.37 + mood) % 1 < 0.6) strike('ping', 71, 0, 0.05, 0.6);
    },
  },
];

/** Player, steps up the scale from D4, delay in seconds, level, side; for a held voice how long it is held, in seconds. */
type Cue = readonly [player: Struck | Held, steps: number, delay: number, level: number, side?: number, long?: number];

/** The five notes no chord of the score argues with. */
export const FIVE = [D, E, F, A, B];

/** Every effect is played by the band, in key: no noise, and nothing louder than the music it sits in. */
export const EFFECTS: Readonly<Record<Sfx, readonly Cue[]>> = {
  // fifths stacking up from the ground, then a rising handful of notes as the sky opens
  launch: [
    ['cellos', -5, 0, 0.07],
    ['cellos', -2, 0.4, 0.06],
    ['violins', 1, 0.8, 0.05],
    ['violins', 4, 1.2, 0.04],
    ['tine', 3, 1.3, 0.05, -0.4],
    ['tine', 5, 1.6, 0.05, -0.1],
    ['tine', 6, 1.9, 0.05, 0.2],
    ['tine', 8, 2.3, 0.05, 0.4],
  ],
  // the same idea coming down and slowing to rest
  arrive: [
    ['cellos', -2, 0, 0.05],
    ['bell', 8, 0, 0.05, 0.3],
    ['bell', 6, 0.3, 0.05],
    ['bell', 5, 0.7, 0.05, -0.3],
  ],
  travel: [
    ['violins', 0, 0, 0.05],
    ['violins', 3, 0.25, 0.05],
    ['violins', 6, 0.5, 0.04],
  ],
  dock: [
    ['tine', -2, 0, 0.045, 0.15],
    ['tine', -5, 0.18, 0.06, -0.15],
    ['violins', 0, 0.18, 0.03],
  ],
  undock: [
    ['tine', -5, 0, 0.045, -0.15],
    ['tine', -2, 0.18, 0.045, 0.15],
    ['violins', 3, 0.18, 0.03],
  ],
  // the jets: a breath over the top of a bottle
  jet: [['glass', -3, 0, 0.04, 0, 0.16]],
  land: [['tine', -5, 0, 0.05]],
  hover: [['ping', 8, 0, 0.015]],
  select: [
    ['tine', 3, 0, 0.05, -0.1],
    ['tine', 5, 0.11, 0.05, 0.1],
  ],
};

// The notes. The whole score lives in the seven notes of D major and every place shares one chord at a time, so any two
// places can sound together. A place differs by the bass it stands on, its register, its scale and its players.

export type Random = () => number;

/** Small seeded generator (mulberry32): the same seed always plays the same music. */
export const randomFrom = (seed: number): Random => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Frequency of a MIDI note; fractions are allowed. */
export const hz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** The notes in use, as semitones above C. F is F sharp, C is C sharp. */
export const D = 2;
export const E = 4;
export const F = 6;
export const G = 7;
export const A = 9;
export const B = 11;
export const C = 1;

/** Semitones above the root, and the cents that turn each equal tempered interval into a pure one. */
type Shape = Readonly<Record<number, number>>;
const MAJOR: Shape = { 0: 0, 2: 4, 4: -14, 7: 2 };
const MINOR: Shape = { 0: 0, 3: 16, 7: 2, 10: 18 };
/** Open chords have no third: stacked fifths, neither bright nor sad. */
const OPEN_MAJOR: Shape = { 0: 0, 2: 4, 7: 2, 9: 6 };
const OPEN_MINOR: Shape = { 0: 0, 5: -2, 7: 2, 10: -4 };

export interface Chord {
  root: number;
  open: boolean;
}

const shape = ({ root, open }: Chord): Shape =>
  root === E || root === F || root === B ? (open ? OPEN_MINOR : MINOR) : open ? OPEN_MAJOR : MAJOR;

const above = (note: number, root: number): number => (((note - root) % 12) + 12) % 12;

/** Cents to add to a chord tone, or undefined for a note outside the chord. */
export const tune = (note: number, chord: Chord): number | undefined => shape(chord)[above(note, chord.root)];

/** A minor second or minor ninth: the only two intervals of the scale that grate in soft, slow sounds. */
export const grates = (a: number, b: number): boolean => Math.abs(a - b) === 1 || Math.abs(a - b) === 13;

/** The note `steps` up or down a five note scale from `from`, moved on if it would grate with what already sounds. */
export const walk = (from: number, steps: number, scale: readonly number[], sounding: readonly number[]): number => {
  const way = steps < 0 ? -1 : 1;
  let note = from;
  for (let left = Math.abs(steps); ; note += way) {
    if (!scale.includes(note % 12)) continue;
    if (left <= 0 && !sounding.some((other) => grates(note, other))) return note;
    left -= 1;
  }
};

/** What a chord loses, in semitones of movement, when a voicing leaves out its root, colour or third, fifth, colour. */
const MISSING = [0.5, 3, 1, 3];
const THIRD = 8;

/**
 * Moves a set of voices to the next chord the way a choir would: shared notes stay, the rest take the shortest step,
 * nobody crosses, and the third is not forgotten. Close notes turn to mud low down, so low voices keep their distance:
 * the lowest one doubles the bass or stays a fifth above it. Tries every voicing in reach.
 */
export const lead = (from: readonly number[], homes: readonly number[], chord: Chord, bass: number, sounding: readonly number[], random: Random): number[] => {
  const tones = Object.keys(shape(chord)).map(Number);
  let best: number[] = [];
  let least = Infinity;
  const place = (i: number, picked: number[], cost: number) => {
    if (cost >= least) return;
    if (i === homes.length) {
      tones.forEach((tone, k) => {
        if (!picked.some((note) => above(note, chord.root) === tone)) cost += tone === 3 || tone === 4 ? THIRD : MISSING[k];
      });
      if (cost < least) [least, best] = [cost, picked];
      return;
    }
    for (let note = homes[i] - 6; note <= homes[i] + 6; note += 1) {
      const gap = note - (picked[i - 1] ?? bass);
      if (tune(note, chord) === undefined || (i ? gap < (note < 57 ? 5 : 3) : gap && gap < 7)) continue;
      const clash = [...picked, ...sounding].filter((other) => grates(note, other)).length;
      place(i + 1, [...picked, note], cost + Math.abs(note - from[i]) + 0.4 * Math.abs(note - homes[i]) + 50 * clash + 1.5 * random());
    }
  };
  place(0, [], 0);
  return best;
};

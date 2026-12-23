// The look every shader and asset shares. Values were measured on inked science-fiction plates, not guessed.
export type Color = number;

export const rgb = (c: Color): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

export const LOOK = {
  /** the one pen */
  ink: 0x1b1535,
  /** the pen turns light where both sides of an edge are dark */
  night: 0x9c97d2,
  /** shade = lit colour times this, everywhere */
  shade: 0x9a8fc9,
  /** far side of a world sinks toward this */
  sink: 0x26346e,
  /** open space by angle from the sun, degrees: 180, 110, 60, 24, 11, 6, 3.5 */
  space: [0x161e49, 0x1c285d, 0x263a74, 0x40538a, 0x8d6d95, 0xe3997f, 0xf9cd98] as const,
  sun: 0xfff2c9,
  corona: 0xffe1a8,
  glow: 0xffd79a,
  /** warm white: highlights and text */
  cream: 0xfff8e8,
};

const v3 = (c: Color): string => `vec3(${rgb(c).map((x) => x.toFixed(4)).join(', ')})`;

export const DEFINES = [
  `INK ${v3(LOOK.ink)}`,
  `NIGHT ${v3(LOOK.night)}`,
  `SHADE ${v3(LOOK.shade)}`,
  `SINK ${v3(LOOK.sink)}`,
  ...LOOK.space.map((c, i) => `S${i} ${v3(c)}`),
  `SUN ${v3(LOOK.sun)}`,
  `CORONA ${v3(LOOK.corona)}`,
  `GLOW ${v3(LOOK.glow)}`,
  `CREAM ${v3(LOOK.cream)}`,
]
  .map((d) => `#define ${d}\n`)
  .join('');

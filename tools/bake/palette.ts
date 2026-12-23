// Every colour an asset may use, as it looks in the sun. Shade is the same violet over all of them (src/gl/look.ts).
// Each world has one ruling hue and one opposite accent; the accent marks the thing to visit.
export const C = {
  // dark insides: slots, windows by day, pipe mouths
  hollow: 0x2e2a57,
  /** warm window or lamp light: use with glow */
  lamp: 0xffc95a,
  lampPale: 0xffe9b8,
  red: 0xec463c,
  leaf: 0x7fa574,
  leafDark: 0x4c7f6b,

  // about: terracotta and teal
  bone: 0xf6e8cd,
  sand: 0xedb182,
  sandPale: 0xf5c697,
  terracotta: 0xd87c57,
  rust: 0x9c4b3e,
  teal: 0x3e8d93,
  tealPale: 0x93cbbe,
  brass: 0xd9a94f,
  brassPale: 0xf0cb77,
  wood: 0x8e5f4c,

  // experience: mint and orange
  mintPale: 0xd3f0e1,
  mint: 0x9bd6c0,
  jade: 0x4a9f90,
  deepTeal: 0x23595e,
  steel: 0xa9a8c2,
  orange: 0xf48440,
  burnt: 0xb94e2c,

  // projects: rose and violet, cream rings
  blush: 0xfbe0d4,
  rose: 0xefa5ab,
  deepRose: 0xc9698a,
  lilac: 0xc5a8dc,
  violet: 0x8468b2,
  plum: 0x5b3a6b,
  ringCream: 0xf3daac,
  ringRose: 0xd9a0ae,

  // awards: ochre and amethyst
  crustPale: 0xebc983,
  ochre: 0xd09a45,
  umber: 0x8d5936,
  amethystPale: 0xd0b3f2,
  amethyst: 0x9767d4,
  amethystDeep: 0x432c84,
  gold: 0xffd352,
  hot: 0xfff4c2,

  // contact: ice blue and red
  frost: 0xf0f8fa,
  icePale: 0xcee7f2,
  ice: 0x9fc9e4,
  glacier: 0x6294c5,
  crater: 0x3f5a94,
  dish: 0xf8f2e3,
  mast: 0x7a839b,

  // the visitor's own boat
  hull: 0xf3e3c1,
  coral: 0xee7257,
  boatTeal: 0x2a7d88,
  deck: 0x8e5f4c,
  dial: 0xfbf4df,
  pennant: 0xf9b53c,
} as const;

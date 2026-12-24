// Every colour an asset may use, as it looks in the sun. Shade is the same violet over all of them (src/gl/look.ts).
// Each world has one ruling hue and one opposite accent; the accent marks the thing to visit.
export const C = {
  // dark insides: slots, windows by day, pipe mouths
  hollow: 0x2e2a57,
  /** warm window or lamp light: use with glow */
  lamp: 0xffc95a,
  lampPale: 0xffe9b8,
  red: 0xec463c,
  amber: 0xf9b53c,
  dial: 0xfbf4df,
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
  dish: 0xf8f2e3,
  mast: 0x7a839b,

  // john: skin, black hair, open brown hoodie with a woolly lining, white tee, black cargos
  skin: 0xc9906a,
  skinDeep: 0xa56c50,
  lips: 0xba7363,
  lipsDeep: 0x9d5a4e,
  brow: 0x2a2233,
  eyeWhite: 0xeee3d6,
  iris: 0x2e1c19,
  hair: 0x2b2536,
  hairLit: 0x373045,
  hairShine: 0x4d4760,
  hoodie: 0x4c2b19,
  hoodieDeep: 0x3a2115,
  wool: 0x7f5f42,
  tee: 0xf7f2e8,
  cargo: 0x262531,
  cargoSeam: 0x4d4a62,
  shoe: 0xf2ebdf,
  sole: 0xd9cdbb,
  frame: 0x272a40,
  frameLit: 0x4b5070,

  // the visitor's spacesuit
  suit: 0xf5ead4,
  suitDeep: 0xdccbb0,
  suitBand: 0xee7257,
  suitJoint: 0x2a7d88,
  glove: 0xeadfc9,
  grip: 0x4a4560,
} as const;

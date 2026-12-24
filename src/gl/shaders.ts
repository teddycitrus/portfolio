// All the looks of the site. Colours are plain display values: what is picked is what shows, no tone mapping.
// Kept free of loops and heavy noise, so Direct3D compiles each in milliseconds, and free of maths Metal leaves
// undefined (pow of negatives, normalize of zero).

/** Background colour in a direction: open space, blending into the sky of the world the viewer is at. */
const SKY = /* glsl */ `
uniform vec3 uGaze;       // toward the sun from the viewer
uniform vec3 uUp;         // up where the viewer is
uniform float uAir;       // 0 in space, 1 deep in a world's air
uniform float uThin;      // how far the bands of the sky have sunk toward the edge of the world, seen from high up
uniform vec3 uAirLow;     // sky at the horizon
uniform vec3 uAirMid;
uniform vec3 uAirTop;

vec3 space(vec3 d) {
  // slow waves push the bands about so they read as brushed, not computed
  float w = 0.09 * sin(d.x * 4.1 + d.z * 3.1 + 0.6) + 0.06 * sin(d.z * 7.3 - d.y * 5.1 + 2.1) + 0.03 * sin(d.x * 13.7 + d.y * 10.3);
  float a = distance(d, uGaze);  // 2 sin(angle / 2)
  float b = a + w * smoothstep(0.2, 1.0, a) * 1.4;
  vec3 c = mix(S2, S1, smoothstep(1.0, 1.64, b));
  c = mix(c, S0, smoothstep(1.64, 2.0, b));
  // a pale river of far stars
  float h = dot(d, vec3(0.31, 0.90, -0.30)) + w * 0.8;
  float r = 1.0 - smoothstep(0.0, 0.26, abs(h + 0.04));
  c = mix(c, S3, r * r * 0.42);
  c = mix(S3, c, smoothstep(0.416, 1.0, b));
  c = mix(S4, c, smoothstep(0.192, 0.416, a));
  c = mix(S5, c, smoothstep(0.105, 0.192, a));
  c = mix(S6, c, smoothstep(0.061, 0.105, a));
  return c;
}

vec3 sky(vec3 d) {
  vec3 c = space(d);
  if (uAir > 0.001) {
    float t = dot(d, uUp);
    float h = t + uThin;
    vec3 a = mix(uAirLow, uAirMid, smoothstep(-0.02, 0.26, h));
    a = mix(a, uAirTop, smoothstep(0.2, 0.95, h));
    a = mix(a, S6, 0.55 * (1.0 - smoothstep(0.05, 0.7, distance(d, uGaze))));
    c = mix(c, a, uAir * (1.0 - 0.3 * smoothstep(0.35, 1.0, t)) * (1.0 - smoothstep(1.0, 1.6, h)));
  }
  return c;
}
`;

/** Breaks up banding in the wide soft gradients; the pattern is fixed to the screen. */
const GRAIN = /* glsl */ `
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
`;

/** Distance swallows colour: haze of the air the viewer stands in, or the deep of space. */
const HAZE = /* glsl */ `
uniform vec3 uFog;        // haze per unit, how far the viewer's sky swallows this body, haze of deep space
float haze(float dist) {
  float h = max((1.0 - exp(-dist * uFog.x)) * uAir, uFog.y * uAir);
  return max(h, uFog.z * smoothstep(150.0, 1500.0, dist));
}
`;

/** Where a packed point is in its part's own axes, bent when the part is cloth or a tail, or belongs to a figure. */
const POINT = /* glsl */ `
uniform mat4 uModel;
uniform vec4 uCorner;     // where the packed numbers count from, and how far they reach
uniform vec3 uWave;       // strength, waves per unit, where in the round
uniform float uBound;     // 1 for a figure, whose points follow its bones
uniform vec4 uBone[96];   // three rows for each bone
/** What a point follows. Its number holds a bone, and how many sevenths of it go with the bone before that one. */
mat3x4 follow(float number) {
  if (uBound < 0.5) return mat3x4(1.0);
  int n = int(number + 0.5);
  int b = (n & 31) * 3;
  mat3x4 m = mat3x4(uBone[b], uBone[b + 1], uBone[b + 2]);
  int part = n >> 5;
  if (part == 0) return m;
  float k = float(part) / 7.0;
  b = max(b, 3);
  return m * (1.0 - k) + mat3x4(uBone[b - 3], uBone[b - 2], uBone[b - 1]) * k;
}
vec4 point(vec3 packed_, mat3x4 bone) {
  vec3 p = uCorner.xyz + packed_ * uCorner.w;
  p.z += uWave.x * p.x * sin(p.x * uWave.y - uWave.z);
  return uModel * vec4(vec4(p, 1.0) * bone, 1.0);
}
`;

/** Everything solid. One program does the filled shape and, with uInk above 0, the outline round it. */
export const SOLID_V = /* glsl */ `
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec4 aNor;
layout(location = 2) in vec4 aHull;
layout(location = 3) in vec4 aCol;
uniform mat4 uVP;
uniform mat4 uWide;       // into the shadow square of the whole body
uniform mat4 uClose;      // into the finer one of the landmark nearest the viewer
uniform mat4 uLive;       // into the one of the figure, which is drawn anew for every picture
uniform vec3 uEye;
uniform vec3 uView;       // 2/width, 2/height, width of the pen in px
uniform float uInk;
out vec3 vPos;            // counted from the eye: far from the origin the slopes of small steps would drown in rounding
out vec4 vNor;            // normal, 1 = take the slope from the screen instead
out vec4 vCol;            // colour, glow
out vec3 vWide;
out vec3 vClose;
out vec3 vLive;
${POINT}

void main() {
  mat3x4 bone = follow(aPos.w * 65535.0);
  vec4 w = point(aPos.xyz, bone);
  vPos = w.xyz - uEye;
  vNor = vec4(mat3(uModel) * (vec4(aNor.xyz, 0.0) * bone), aNor.w);
  vCol = aCol;
  vec3 hull = mat3(uModel) * (vec4(aHull.xyz, 0.0) * bone);
  vec4 lifted = vec4(w.xyz + hull * 0.05, 1.0);
  vWide = (uWide * lifted).xyz;
  vClose = (uClose * lifted).xyz;
  vLive = (uLive * vec4(w.xyz + hull * 0.012, 1.0)).xyz;
  gl_Position = uVP * w;
  if (uInk > 0.5) {
    vNor = vec4(hull, 0.0);
    vec2 s = (uVP * vec4(hull, 0.0)).xy / uView.xy;
    float l = length(s);
    // behind the shape a little, so inner folds do not fill with ink
    gl_Position.z += 0.0006 * gl_Position.w;
    gl_Position.xy += (l > 1e-6 ? s / l : vec2(0.0)) * uView.z * aHull.w * 2.0159 * uView.xy * gl_Position.w;
  }
}
`;

export const SOLID_F = /* glsl */ `
precision highp sampler2DShadow;
in vec3 vPos;
in vec4 vNor;
in vec4 vCol;
in vec3 vWide;
in vec3 vClose;
in vec3 vLive;
uniform vec3 uSun;        // toward the sun from this body
uniform float uInk;
uniform sampler2DShadow uShadow;
uniform sampler2DShadow uLiveShadow;
uniform vec4 uWideTile;   // place in the shadow sheet: offset, size (0 = none)
uniform vec4 uCloseTile;
uniform vec4 uLiveTile;
uniform vec4 uRim;        // colour the body's air lends its edge, strength
out vec4 oCol;
${SKY}
${GRAIN}
${HAZE}

bool within(vec3 s, vec4 tile) { return tile.z > 0.0 && min(min(s.x, s.y), min(1.0 - s.x, 1.0 - s.y)) > 0.01 && s.z < 1.0; }

/** How much sun a square of a sheet lets through, and how blurred that answer is. One pixel covers as much of it as span says. */
vec2 through(sampler2DShadow sheet, vec3 s, vec4 tile, vec2 span) {
  // nine taps weighted to a 5x5 tent: wide enough that its middle value draws a smooth contour, then sharpened again
  vec2 size = vec2(textureSize(sheet, 0));
  vec2 uv = (tile.xy + s.xy * tile.zw) * size;
  vec2 b = floor(uv + 0.5);
  vec2 f = uv + 0.5 - b;
  b -= 0.5;
  vec3 wx = vec3(4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x);
  vec3 wy = vec3(4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y);
  // spread over all the pixel covers, so a thin shadow fades out there instead of breaking up into dots
  vec2 k = clamp(span * tile.zw * size * 0.45, 1.0, 6.0);
  vec3 x = (uv.x + k.x * (b.x - uv.x + vec3((3.0 - 2.0 * f.x) / wx.x - 2.0, (3.0 + f.x) / 7.0, f.x / wx.z + 2.0))) / size.x;
  vec3 y = (uv.y + k.y * (b.y - uv.y + vec3((3.0 - 2.0 * f.y) / wy.x - 2.0, (3.0 + f.y) / 7.0, f.y / wy.z + 2.0))) / size.y;
  float v = wy.x * (wx.x * texture(sheet, vec3(x.x, y.x, s.z)) + wx.y * texture(sheet, vec3(x.y, y.x, s.z)) + wx.z * texture(sheet, vec3(x.z, y.x, s.z)))
          + wy.y * (wx.x * texture(sheet, vec3(x.x, y.y, s.z)) + wx.y * texture(sheet, vec3(x.y, y.y, s.z)) + wx.z * texture(sheet, vec3(x.z, y.y, s.z)))
          + wy.z * (wx.x * texture(sheet, vec3(x.x, y.z, s.z)) + wx.y * texture(sheet, vec3(x.y, y.z, s.z)) + wx.z * texture(sheet, vec3(x.z, y.z, s.z)));
  return vec2(v / 144.0, max(k.x, k.y) - 1.0);
}
/** How much sun gets here, and how blurred that answer is. */
vec2 sunlit() {
  // a pixel covers a lot, where the ground is seen nearly edge on
  vec2 close = fwidth(vClose.xy);
  vec2 wide = fwidth(vWide.xy);
  vec2 live = fwidth(vLive.xy);
  vec2 sun = vec2(1.0, 0.0);
  if (within(vClose, uCloseTile)) sun = through(uShadow, vClose, uCloseTile, close);
  else if (within(vWide, uWideTile)) sun = through(uShadow, vWide, uWideTile, wide);
  if (within(vLive, uLiveTile)) {
    vec2 own = through(uLiveShadow, vLive, uLiveTile, live);
    if (own.x < sun.x) sun = own;
  }
  return sun;
}

float light(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  float dist = length(vPos);
  vec3 v = -vPos / max(dist, 1e-4);
  vec3 n = vNor.xyz;
  if (vNor.w > 0.99) {
    n = cross(dFdx(vPos), dFdy(vPos));
    n = dot(n, v) < 0.0 ? -n : n;
  }
  n = normalize(n + vec3(0.0, 1e-9, 0.0));
  float nl = dot(n, uSun);
  vec3 base = vCol.rgb;
  vec3 col;
  if (uInk > 0.5) {
    // the pen fades toward the colour it borders with distance, and turns light where dark meets dark
    vec3 side = base * (nl > 0.0 ? vec3(1.0) : SHADE);
    float dark = 1.0 - smoothstep(0.24, 0.32, max(light(side), light(sky(-v))));
    col = mix(mix(INK, NIGHT, dark), side * SHADE, 0.6 * smoothstep(40.0, 400.0, dist));
  } else {
    float e = fwidth(nl) * 0.8 + 0.004;
    float lit = smoothstep(0.05 - e, 0.05 + e, nl);
    vec2 s = sunlit();
    e = clamp(max(fwidth(s.x) * 0.7, s.y * 0.3), 0.03, 0.5);
    lit *= smoothstep(0.5 - e, 0.5 + e, s.x);
    // one violet over everything out of the sun; on a world's far side it sinks into the sky
    vec3 shade = base * SHADE;
    shade = mix(shade, SINK, 0.65 * fade(0.1, -1.0, dot(uSun, uUp) * uAir + nl * (1.0 - uAir)) * uRim.w);
    vec3 full = mix(base * 0.96, vec3(1.0, 0.965, 0.87), 0.12 * nl);
    col = mix(shade, full, lit);
    // the air catches the edge
    float f = 1.0 - max(dot(n, v), 0.0);
    col = mix(col, uRim.rgb, f * f * f * uRim.w * (0.25 + 0.75 * lit));
    col = mix(col, base, vCol.a);
  }
  float h = haze(dist);
  if (h > 0.002) col = mix(col, sky(-v), h * (1.0 - 0.7 * vCol.a));
  oCol = vec4(col + grain(gl_FragCoord.xy) * 0.008, 1.0);
}
`;

/** Depth only, for the shadow sheet. */
export const DEPTH_V = /* glsl */ `
layout(location = 0) in vec4 aPos;
uniform mat4 uVP;
${POINT}
void main() { gl_Position = uVP * point(aPos.xyz, follow(aPos.w * 65535.0)); }
`;
export const DEPTH_F = /* glsl */ `
out vec4 oCol;
void main() { oCol = vec4(1.0); }
`;

/** Ink strokes: each a quad stretched between two points, as wide on screen whatever the distance, feathered. */
export const STROKE_V = /* glsl */ `
layout(location = 0) in vec4 aA;
layout(location = 1) in vec4 aB;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uView;
uniform float uFar;       // distance at which this part's lines have faded away
out float vSide;
out float vHalf;
out float vFade;
out vec3 vPos;
${POINT}

void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);   // along, across
  vec2 wide = floor(vec2(aA.w, aB.w) * 65535.0 / 256.0 + 0.001);   // the rest of it says what the end follows
  vec3 a = point(aA.xyz, follow(aA.w * 65535.0 - wide.x * 256.0)).xyz;
  vec3 b = point(aB.xyz, follow(aB.w * 65535.0 - wide.y * 256.0)).xyz;
  // a hair toward the eye, so the line lies on the surface rather than in it
  a = mix(a, uEye, 0.0022);
  b = mix(b, uEye, 0.0022);
  vec4 ca = uVP * vec4(a, 1.0);
  vec4 cb = uVP * vec4(b, 1.0);
  // cut at the near plane before dividing
  float na = ca.z + ca.w;
  float nb = cb.z + cb.w;
  if (na < 0.0 && nb > 0.0) ca = mix(ca, cb, na / (na - nb) + 1e-4);
  else if (nb < 0.0 && na > 0.0) cb = mix(cb, ca, nb / (nb - na) + 1e-4);
  vec2 sa = ca.xy / ca.w / uView.xy;
  vec2 sb = cb.xy / cb.w / uView.xy;
  vec2 dir = sb - sa;
  float l = length(dir);
  dir = l > 1e-5 ? dir / l : vec2(1.0, 0.0);
  float d = distance(mix(a, b, q.x), uEye);
  float w = mix(wide.x, wide.y, q.x) / 127.5 * uView.z;
  // thinner than a pixel: keep it a pixel wide and fade it instead
  vFade = min(w, 1.0) * mix(1.0, 0.45, smoothstep(0.1 * uFar, 0.6 * uFar, d)) * smoothstep(uFar, 0.6 * uFar, d);
  vHalf = max(w, 1.0) * 0.5;
  vSide = (q.y * 2.0 - 1.0) * (vHalf + 0.75);
  vec2 off = vec2(-dir.y, dir.x) * vSide + dir * (q.x * 2.0 - 1.0) * vHalf * 0.6;
  vec4 p = q.x < 0.5 ? ca : cb;
  p.xy += off * uView.xy * p.w;
  if (na < 0.0 && nb < 0.0 || vFade <= 0.003) p = vec4(2.0, 2.0, 2.0, 1.0);
  vPos = mix(a, b, q.x);
  gl_Position = p;
}
`;
export const STROKE_F = /* glsl */ `
in float vSide;
in float vHalf;
in float vFade;
in vec3 vPos;
uniform vec3 uEye;
uniform vec3 uPen;
out vec4 oCol;
${SKY}
${HAZE}
void main() {
  float a = clamp(vHalf + 0.5 - abs(vSide), 0.0, 1.0) * vFade;
  vec3 d = vPos - uEye;
  float dist = length(d);
  float h = haze(dist);
  oCol = vec4(h > 0.002 ? mix(uPen, sky(d / max(dist, 1e-4)), h) : uPen, a * 0.94);
}
`;

/** Fills what nothing else covered. */
export const SKY_V = /* glsl */ `
uniform mat4 uInvVP;
out vec3 vDir;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vec4 f = uInvVP * vec4(p, 1.0, 1.0);
  vDir = f.xyz / f.w;
  gl_Position = vec4(p, 1.0, 1.0);
}
`;
export const SKY_F = /* glsl */ `
in vec3 vDir;
out vec4 oCol;
${SKY}
${GRAIN}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = sky(d);
  // the sun: a flat disc, one flat step round it, a short glow
  float a = distance(d, uGaze);
  float e = fwidth(a) * 0.8;
  c = mix(c, GLOW, 0.75 * exp(-max(a - 0.05, 0.0) * 22.0));
  c = mix(c, CORONA, smoothstep(0.065 + e, 0.065 - e, a));
  c = mix(c, SUN, smoothstep(0.05 + e, 0.05 - e, a));
  oCol = vec4(c + grain(gl_FragCoord.xy) * 0.014, 1.0);
}
`;

/** Stars as small crisp flecks, a few with four short points. */
export const STAR_V = /* glsl */ `
layout(location = 0) in vec4 aStar;  // direction, size in thousandths of the view height; the whole part picks the tint
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uUp;
uniform vec3 uView;
uniform float uAir;
out float vSize;
out float vFade;
out vec3 vTint;
void main() {
  gl_Position = uVP * vec4(uEye + aStar.xyz * 100.0, 1.0);
  gl_Position.z = gl_Position.w * 0.999999;
  float tint = floor(aStar.w / 100.0);
  float s = aStar.w - tint * 100.0;
  vTint = tint < 0.5 ? vec3(0.914, 0.925, 1.0) : tint < 1.5 ? vec3(0.749, 0.816, 0.961) : vec3(1.0, 0.89, 0.722);
  vSize = max(s * uView.z / 1.5, 1.5);
  gl_PointSize = s > 5.0 ? vSize * 4.0 : vSize + 1.5;
  if (s > 5.0) vSize = -vSize;
  vFade = 1.0 - uAir * (1.0 - 0.45 * smoothstep(0.3, 1.0, dot(aStar.xyz, uUp)));
}
`;
export const STAR_F = /* glsl */ `
in float vSize;
in float vFade;
in vec3 vTint;
out vec4 oCol;
void main() {
  float a;
  if (vSize < 0.0) {
    vec2 q = abs(gl_PointCoord - 0.5) * 4.0;
    float core = fade(0.44, 0.30, length(q));
    float ray = max(fade(0.07 * (2.0 - q.x), 0.0, q.y), fade(0.07 * (2.0 - q.y), 0.0, q.x)) * fade(2.0, 0.2, max(q.x, q.y));
    a = max(core, ray * 0.85);
  } else {
    float r = length(gl_PointCoord - 0.5) * (vSize + 1.5);
    a = smoothstep(vSize * 0.5 + 0.6, vSize * 0.5 - 0.6, r);
  }
  oCol = vec4(vTint, a * vFade);
}
`;

/** Dust that shows the speed: motes in a box that wraps round the viewer, drawn out along the way they went by. */
export const DUST_V = /* glsl */ `
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uView;
uniform vec3 uDrift;      // how far the viewer moved while the picture was exposed
uniform vec2 uBox;        // side of the box, strength
out float vSide;
out float vHalf;
out float vFade;
float roll(uint n) {
  n = (n ^ 61u) ^ (n >> 16u);
  n *= 9u;
  n ^= n >> 4u;
  n *= 0x27d4eb2du;
  return float((n ^ (n >> 15u)) & 65535u) / 65536.0;
}
void main() {
  uint id = uint(gl_InstanceID) * 3u;
  vec3 seed = vec3(roll(id), roll(id + 1u), roll(id + 2u));
  vec3 a = (fract(seed - uEye / uBox.x) - 0.5) * uBox.x;
  vec3 b = a + uDrift * (0.6 + 0.8 * seed.z);
  float d = length(a);
  vec4 ca = uVP * vec4(uEye + a, 1.0);
  vec4 cb = uVP * vec4(uEye + b, 1.0);
  float na = ca.z + ca.w;
  float nb = cb.z + cb.w;
  if (na < 0.0 && nb > 0.0) ca = mix(ca, cb, na / (na - nb) + 1e-3);
  else if (nb < 0.0 && na > 0.0) cb = mix(cb, ca, nb / (nb - na) + 1e-3);
  vec2 sa = ca.xy / ca.w / uView.xy;
  vec2 sb = cb.xy / cb.w / uView.xy;
  vec2 dir = sb - sa;
  float l = length(dir);
  dir = l > 1e-4 ? dir / l : vec2(1.0, 0.0);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // thick in front, a hair at the tail
  float w = uView.z * mix(1.5, 0.5, q.x) * (0.6 + 0.6 * seed.x);
  vHalf = max(w, 1.0) * 0.5;
  vSide = (q.y * 2.0 - 1.0) * (vHalf + 0.75);
  vFade = min(w, 1.0) * uBox.y * fade(0.5, 0.34, d / uBox.x) * smoothstep(1.0, 4.0, d) * mix(1.0, 0.0, q.x * 0.85);
  vec4 p = q.x < 0.5 ? ca : cb;
  p.xy += (vec2(-dir.y, dir.x) * vSide + dir * (q.x * 2.0 - 1.0) * vHalf) * uView.xy * p.w;
  if (na < 0.0 && nb < 0.0 || vFade <= 0.004) p = vec4(2.0, 2.0, 2.0, 1.0);
  gl_Position = p;
}
`;
export const DUST_F = /* glsl */ `
in float vSide;
in float vHalf;
in float vFade;
out vec4 oCol;
void main() { oCol = vec4(CREAM, clamp(vHalf + 0.5 - abs(vSide), 0.0, 1.0) * vFade); }
`;

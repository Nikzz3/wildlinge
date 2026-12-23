/**
 * GLSL for the lit renderer. Every target stores the picture with row 0 at the top, so texel (x, y) is screen pixel
 * (x, y) everywhere; only the last pass flips. `p` is always a position in game pixels (240 × 160).
 */
import { ENV_LEVELS } from './moods';
import { MAT } from './surface';

export const MAX_LIGHTS = 24;
export const MAX_WINDOWS = 6;
/** Side of the atlas textures in px. */
export const ATLAS = 2048;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
/** 1 below lo, 0 above hi. (smoothstep with swapped edges is undefined.) */
float fade(float lo, float hi, float v) { return 1. - smoothstep(lo, hi, v); }
vec2 fade(vec2 lo, vec2 hi, vec2 v) { return 1. - smoothstep(lo, hi, v); }
`;

/** Shared by all passes that look at the scene. */
const SCENE = `${HEAD}
#define MAT_GROUND ${MAT.ground}
#define MAT_WATER ${MAT.water}
#define MAT_SNOW ${MAT.snow}
#define MAT_FLOOR ${MAT.floor}
#define MAT_PAINTED ${MAT.painted}
#define MAT_GLOW ${MAT.glow}
#define MAT_OBJECT ${MAT.object}
#define MAT_FOLIAGE ${MAT.foliage}
#define MAT_CRYSTAL ${MAT.crystal}
#define MAT_METAL ${MAT.metal}
#define MAT_GLASS ${MAT.glass}
const vec2 SIZE = vec2(240., 160.);
uniform sampler2D uAlbedo;   // painted colour, sRGB
uniform sampler2D uNormal;   // normal x, normal y, height limit / 127.5
uniform sampler2D uData;     // material * 16 + roughness, emission / 4, ground line (+48) / 256
uniform sampler2D uShadow;   // nearest caster's ground line (+48) / 256, its height / 96
uniform sampler2D uNoise;    // tileable value noise
uniform float uTime;         // seconds
uniform vec2 uCam;           // map position of the screen corner
uniform float uHorizon;      // side view: first ground row; -1 = map seen from above
uniform vec2 uSlope;         // shadow offset per px of height
uniform vec3 uSunColor;      // on level ground, linear
uniform vec3 uSunDir;
uniform float uClouds, uDapple;
uniform vec4 uWindows[${MAX_WINDOWS}]; // centre x, foot y
uniform int uWindowCount;
uniform float uIndoor;

vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
float noise(vec2 q) { return texture(uNoise, q / 64.).r; }
/** Turned against the pixel grid, so soft shapes do not line up with it. */
float drift(vec2 q) { return noise(mat2(.8, .6, -.6, .8) * q); }

/** Share of sunlight that clouds and leaves let through at a ground position. */
float skyOpening(vec2 q) {
  vec2 m = q + uCam;
  float open = 1.;
  if (uClouds > 0.) {
    float c = drift(m * .11 + vec2(-uTime * .55, uTime * .12)) * .65 + drift(m * .27 + vec2(-uTime * .8, 7.)) * .35;
    open *= 1. - uClouds * .5 * smoothstep(.4, .7, c);
  }
  if (uDapple > 0.) {
    vec2 sway = vec2(sin(uTime * .7 + m.y * .03), cos(uTime * .5 + m.x * .03)) * .8;
    // broad, slow shapes with wide edges: shade from crowns far above, not a pattern on the ground
    float leaves = drift((m + sway) * .24) * .62 + noise(mat2(.6, -.8, .8, .6) * (m - sway) * .6 + 9.) * .2 + drift(m * .1 + 31.) * .3;
    open *= 1. - uDapple * .6 * fade(.42, .68, leaves);
  }
  return open;
}

/** Light falling into a room through the panes: a slanted prism per window with the cross bars cut out. */
float windowBeam(vec3 P, float blur) {
  float sum = 0.;
  for (int i = 0; i < uWindowCount; i++) {
    float t = P.y - uWindows[i].y;
    if (t < 0.) continue;
    float x = P.x - t * .5 - uWindows[i].x;
    float z = P.z + t * .4;
    float s = blur + t * .02;
    vec2 e = fade(vec2(4.4 - s, 4.6 - s), vec2(4.4 + s, 4.6 + s), abs(vec2(x, z - 9.2)));
    vec2 bars = smoothstep(vec2(.35 - s * .3), vec2(.55 + s), abs(vec2(x, z - 9.2)));
    sum += e.x * e.y * bars.x * bars.y * fade(20., 74., t);
  }
  return sum;
}

/** 1 = open, 0 = behind a caster whose ground line lies before \`line\` (encoded). */
float shadowTap(vec2 q, float line) {
  // four texels compared, then blended: smooth edges without blending unrelated casters
  vec2 t = q * 2. - .5;
  vec2 f = fract(t);
  ivec2 i = clamp(ivec2(floor(t)), ivec2(0), ivec2(478, 318));
  vec4 c = step(line, vec4(texelFetch(uShadow, i, 0).r, texelFetch(uShadow, i + ivec2(1, 0), 0).r,
    texelFetch(uShadow, i + ivec2(0, 1), 0).r, texelFetch(uShadow, i + ivec2(1, 1), 0).r));
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
}
`;

const QUAD = `${HEAD}
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.;
  gl_Position = vec4(c, 0., 1.);
}`;

// ---------------------------------------------------------------------------
// Sprites → layers
// ---------------------------------------------------------------------------

const SPRITE_IN = `${HEAD}
layout(location=0) in vec4 iDst;
layout(location=1) in vec4 iSrc;
layout(location=2) in vec4 iTint;
layout(location=3) in vec4 iSurface; // material override or -1, glow, ground line or -999, height
layout(location=4) in vec4 iExtra;   // tint mode, velocity x, velocity y, sweep height
flat out vec4 vTint;
flat out vec4 vSurface;
flat out vec4 vExtra;
flat out vec4 vSrcBox;
out vec2 vSrc;
`;
const SPRITE_VS = `${SPRITE_IN}
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = iDst.xy + iDst.zw * c;
  vSrc = iSrc.xy + iSrc.zw * c;
  vSrcBox = vec4(min(iSrc.xy, iSrc.xy + iSrc.zw), max(iSrc.xy, iSrc.xy + iSrc.zw) - 1.);
  vTint = iTint; vSurface = iSurface; vExtra = iExtra;
  gl_Position = vec4(p / vec2(120., 80.) - 1., 0., 1.);
}`;

/** An upright picture thrown on the ground: each row lands further from the ground line the higher it is. */
const SHADOW_VS = `${SPRITE_IN}
uniform vec2 uSlope;
out float vHeight;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = iDst.xy + iDst.zw * c;
  float sweep = iExtra.w;
  vHeight = sweep >= 0. ? sweep : iSurface.z - p.y;
  float foot = sweep >= 0. ? p.y : iSurface.z;
  p = vec2(p.x, foot) + uSlope * vHeight;
  vSrc = iSrc.xy + iSrc.zw * c;
  vSrcBox = vec4(min(iSrc.xy, iSrc.xy + iSrc.zw), max(iSrc.xy, iSrc.xy + iSrc.zw) - 1.);
  vTint = iTint; vSurface = iSurface; vExtra = iExtra;
  gl_Position = vec4(p / vec2(120., 80.) - 1., 0., 1.);
}`;

const SPRITE_HEAD = `${HEAD}
uniform sampler2D uArt;
uniform sampler2D uSurf;
flat in vec4 vTint;
flat in vec4 vSurface;
flat in vec4 vExtra;
flat in vec4 vSrcBox;
in vec2 vSrc;
ivec2 texel() { return ivec2(clamp(floor(vSrc), vSrcBox.xy, vSrcBox.zw)); }
vec4 paint(ivec2 t) {
  vec4 c = texelFetch(uArt, t, 0);
  return vec4(mix(c.rgb, vTint.rgb, vExtra.x), c.a * vTint.a);
}
`;
const UI_FS = `${SPRITE_HEAD}
layout(location=0) out vec4 oColor;
void main() { vec4 c = paint(texel()); oColor = vec4(c.rgb * c.a, c.a); }`;

const GBUFFER_FS = `${SPRITE_HEAD}
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oNormal;
layout(location=2) out vec4 oData;
void main() {
  ivec2 t = texel();
  vec4 c = paint(t);
  oColor = vec4(c.rgb * c.a, c.a);
  // translucent paint tints the picture but keeps the surface beneath it
  float solid = step(.5, c.a);
  vec4 s = texelFetch(uSurf, t, 0);
  bool baked = vSurface.x < 0.;
  float material = baked ? s.b : vSurface.x / 255.;
  bool all = int(material * 255. + .5) / 16 == ${MAT.glow};
  float line = vSurface.z > -900. ? (vSurface.z + 48.) / 256. : 0.;
  oNormal = vec4(baked ? s.rg : vec2(128. / 255.), vSurface.w / 127.5, 1.) * solid;
  oData = vec4(material, min(1., (all ? 1. : s.a) * vSurface.y / 4.), line, 1.) * solid;
}`;

const EFFECT_FS = `${SPRITE_HEAD}
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oVelocity;
void main() {
  vec4 c = paint(texel());
  oColor = vec4(c.rgb * c.a, c.a);
  oVelocity = vec4(clamp(vExtra.yz / 16. * .5 + .5, 0., 1.), 0., 1.) * step(.4, c.a);
}`;

const SHADOW_FS = `${SPRITE_HEAD}
in float vHeight;
layout(location=0) out vec4 oShadow;
void main() {
  if (vExtra.w < 0. && texelFetch(uArt, texel(), 0).a < .5) discard;
  oShadow = vec4((vSurface.z + 48.) / 256., clamp(vHeight / 96., 0., 1.), 0., 1.);
}`;

// ---------------------------------------------------------------------------
// Ambient occlusion (240 × 160)
// ---------------------------------------------------------------------------

/** Where pixel g sits in the world: x, ground line, height. */
const PLACE = `
vec3 placeOf(ivec2 g, out int mat) {
  vec4 d = texelFetch(uData, g, 0);
  mat = int(d.r * 255. + .5) >> 4;
  float y = float(g.y) + .5;
  float top = texelFetch(uNormal, g, 0).b * 127.5;
  if (mat < MAT_OBJECT) return vec3(float(g.x) + .5, y + top, top);
  float line = d.b * 256. - 48.;
  return vec3(float(g.x) + .5, line, clamp(line - y, 0., top));
}
`;
const AO_FS = `${SCENE}${PLACE}
out vec4 oAo;
void main() {
  ivec2 g = ivec2(gl_FragCoord.xy);
  int mat;
  vec3 P = placeOf(g, mat);
  vec3 N = mat < MAT_OBJECT ? vec3(0., 0., 1.) : vec3(0., .9, .43);
  float sum = 0.;
  for (int i = 0; i < 14; i++) {
    float a = float(i) * 2.39996;
    float r = 1.2 + float(i) * .52;
    ivec2 q = ivec2(vec2(g) + .5 + vec2(cos(a), sin(a)) * r);
    if (any(lessThan(q, ivec2(0))) || q.x > 239 || q.y > 159) continue;
    int m;
    vec3 v = placeOf(q, m) - P;
    float d = length(v);
    if (d < .5) continue;
    sum += max(0., dot(N, v / d) - .12) * max(0., 1. - d / 11.);
  }
  oAo = vec4(max(.25, 1. - sum * .3), 0., 0., 1.);
}`;

// ---------------------------------------------------------------------------
// Haze: light scattered in the air, at 2 px per game pixel, accumulated over time
// ---------------------------------------------------------------------------

const HAZE_FS = `${SCENE}${PLACE}
uniform vec3 uHazeColor;
uniform vec2 uHaze;          // density, height
uniform float uShafts;
uniform int uSteps;
uniform float uJitter;
uniform vec2 uGlare;
uniform vec4 uLightPos[${MAX_LIGHTS}];   // x, ground line, height, radius
uniform vec4 uLightColor[${MAX_LIGHTS}];
uniform int uLightCount;
out vec4 oHaze;

/** Sunlight at a point in the air above the map. */
float airLight(vec3 A) {
  vec2 q = clamp(A.xy + uSlope * A.z, vec2(0.), SIZE - .5);
  float caster = texelFetch(uShadow, ivec2(q * 2.), 0).r;
  float open = step(min(.984, (A.y + 47.) / 256.), caster);
  // only wide gaps between clouds or crowns count: seen from above they stretch into shafts
  vec2 along = normalize(uSlope + vec2(0., 1.));
  vec2 m = q + uCam;
  float gap = noise(vec2(dot(m, vec2(along.y, -along.x)) * .3 + uTime * .12, dot(m, along) * .035));
  return open * smoothstep(.5, .74, gap) * 1.6 * (uDapple > 0. ? 1. : skyOpening(q));
}

void main() {
  vec2 p = gl_FragCoord.xy / 2.;
  int mat;
  vec3 P = placeOf(ivec2(p), mat);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uJitter);
  vec3 glow = vec3(0.);
  float through = 1.;
  if (uHorizon < 0.) {
    // from the surface towards the viewer through the lit air above it
    float dz = 52. / float(uSteps);
    for (int i = 0; i < uSteps; i++) {
      float t = (float(i) + jitter) * dz;
      vec3 A = P + vec3(0., t, t);
      float lit = uIndoor > 0. ? windowBeam(A, .5) : airLight(A);
      float mist = .55 + .9 * noise(vec2(A.x + uCam.x + uTime * 3., (A.y + uCam.y) * 1.6 + A.z) * .35);
      float dens = uHaze.x * exp(-A.z / uHaze.y) * mist;
      glow += through * dens * dz * (uHazeColor * .34 + uSunColor * lit * uShafts);
      through *= 1. - dens * dz;
    }
  } else {
    // side view: a veil over the far ground, and shafts from the bright spot in the sky
    float far = p.y < uHorizon ? .8 : exp(-(p.y - uHorizon) / 16.);
    float mist = .4 + 1.2 * noise(vec2(p.x * .3 + uTime * 1.6, p.y * 1.1));
    float dens = uHaze.x * 42. * far * mist * smoothstep(uHorizon - 46., uHorizon, p.y);
    through = 1. - dens;
    glow = uHazeColor * dens * .85;
    if (uGlare.x > -900.) {
      float ray = 0.;
      for (int i = 0; i < uSteps; i++) {
        vec2 q = mix(p, uGlare, (float(i) + jitter) / float(uSteps));
        ivec2 g = ivec2(clamp(q, vec2(0.), SIZE - 1.));
        int m = int(texelFetch(uData, g, 0).r * 255. + .5) >> 4;
        vec3 c = texelFetch(uAlbedo, g, 0).rgb;
        ray += m == MAT_PAINTED ? smoothstep(.72, 1., dot(c, vec3(.35, .5, .15))) : 0.;
      }
      ray /= float(uSteps);
      float near = max(0., 1. - distance(p * vec2(1., 1.3), uGlare * vec2(1., 1.3)) / 150.);
      glow += toLinear(vec3(1., .93, .74)) * ray * near * near * uShafts * .34;
    }
    if (uIndoor > 0.) {
      float u = p.x + .51 * p.y + 17.;
      float beam = fade(2., 9., abs(mod(u, 62.) - 6.5)) * fade(20., 118., p.y);
      glow += uSunColor * beam * uShafts * .05 * (.5 + noise(vec2(u, p.y * .4 + uTime * 2.) * .5));
    }
  }
  for (int i = 0; i < uLightCount; i++) {
    vec4 l = uLightPos[i];
    float f = max(0., 1. - distance(p, vec2(l.x, l.y - l.z)) / l.w);
    glow += uLightColor[i].rgb * f * f * f * (uHaze.x * 14. + (uHorizon < 0. ? .008 : .03));
  }
  oHaze = vec4(glow, through);
}`;

/** Temporal anti-aliasing of the haze: last frame's result, moved with the camera and clamped to what is there now. */
const TEMPORAL_FS = `${HEAD}
uniform sampler2D uNow, uBefore;
uniform vec2 uMoved;
uniform float uKeep;
out vec4 oHaze;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uNow, 0) - 1;
  vec4 lo = vec4(1e3), hi = vec4(0.), sum = vec4(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec4 c = texelFetch(uNow, clamp(t + ivec2(x, y), ivec2(0), last), 0);
    lo = min(lo, c); hi = max(hi, c); sum += c;
  }
  vec2 uv = (gl_FragCoord.xy + uMoved * 2.) / vec2(last + 1);
  float keep = any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.))) ? 0. : uKeep;
  oHaze = mix(sum / 9., clamp(texture(uBefore, uv), lo, hi), keep);
}`;

// ---------------------------------------------------------------------------
// Fast effects: blurred along their own motion (2 px per game pixel)
// ---------------------------------------------------------------------------

/** Fastest motion in each 8 px cell and its neighbours. */
const VELOCITY_FS = `${HEAD}
uniform sampler2D uVelocity;
out vec4 oVelocity;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy) * 8;
  vec2 best = vec2(0.);
  for (int y = -8; y < 16; y += 2) for (int x = -8; x < 16; x += 2) {
    ivec2 g = c + ivec2(x, y);
    if (any(lessThan(g, ivec2(0))) || g.x > 239 || g.y > 159) continue;
    vec4 v = texelFetch(uVelocity, g, 0);
    if (v.a < .5) continue;
    vec2 d = (v.rg - .5) * 32.;
    if (dot(d, d) > dot(best, best)) best = d;
  }
  oVelocity = vec4(best / 32. + .5, 0., 1.);
}`;
const MOTION_FS = `${HEAD}
uniform sampler2D uEffect, uFastest;
out vec4 oGlow;
void main() {
  vec2 p = gl_FragCoord.xy / 2.;
  vec2 v = (texture(uFastest, p / vec2(240., 160.)).rg - .5) * 32.;
  if (dot(v, v) < .1) { oGlow = vec4(0.); return; }
  vec4 sum = vec4(0.);
  for (int i = 0; i < 16; i++) {
    // light left behind: a point glows if the effect was here a moment ago
    vec2 q = p + v * (float(i) / 15. * 2.1 - .3);
    sum += texture(uEffect, q / vec2(240., 160.)) * (1. - float(i) / 20.);
  }
  oGlow = sum / 9.6;
}`;

// ---------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------

const LIGHT_FS = `${SCENE}${PLACE}
uniform sampler2D uAo, uEnv, uHazeMap, uEffect, uEffectGlow;
uniform float uScale;
uniform vec3 uGain;          // side views are painted fully lit: level ground in the sun shows its own colour
uniform vec3 uSh[9];
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];
uniform int uLightCount;
uniform vec3 uGlass;         // glow of window panes
uniform int uMirror;         // steps of the reflection march
uniform bool uHasEffects;
out vec4 oColor;

vec3 ambient(vec3 n) {
  return max(vec3(0.), uSh[0] * .282095 + (uSh[1] * n.y + uSh[2] * n.z + uSh[3] * n.x) * .325735
    + (uSh[4] * n.x * n.y + uSh[5] * n.y * n.z + uSh[7] * n.x * n.z) * .273137
    + uSh[6] * .078848 * (3. * n.z * n.z - 1.) + uSh[8] * .136569 * (n.x * n.x - n.y * n.y));
}
/** The sky picture, blurrier the rougher the surface. */
vec3 sky(vec3 d, float rough) {
  vec2 uv = vec2(atan(d.x, -d.y) / 6.2831853 + .5, acos(clamp(d.z, -1., 1.)) / 3.1415927);
  return textureLod(uEnv, uv, rough * float(${ENV_LEVELS - 1})).rgb;
}
/** GGX with a Smith-like visibility term; returns the reflected share for unit light. */
float specular(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float a = max(rough * rough, .012);
  float nh = max(0., dot(N, H)), nl = max(0., dot(N, L)), nv = max(.05, dot(N, V));
  float d = nh * nh * (a * a - 1.) + 1.;
  float vis = .25 / mix(nl * nv, 1., a) ;
  return min(60., a * a / (3.14159 * d * d) * vis * nl);
}
/** Karis' fit of the environment part of the split-sum approximation. */
vec2 envShare(float rough, float nv) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}

/** Sun reaching a surface point: 12 taps, wider the higher the caster (contact-hardening soft shadow). */
float sunShadow(vec3 P, bool upright) {
  vec2 q = P.xy + uSlope * P.z;
  if (any(lessThan(q, vec2(.5))) || any(greaterThan(q, SIZE - .5))) return 1.;
  float line = upright ? (P.y - 1.5 + 48.) / 256. : .985;
  float tall = 0., found = 0.;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0472 + .4;
    vec2 s = texelFetch(uShadow, ivec2(clamp(q + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1.1 : 3.), vec2(0.), SIZE - .5) * 2.), 0).rg;
    if (s.r < line) { tall += s.g * 96.; found += 1.; }
  }
  if (found == 0.) return shadowTap(q, line);
  float radius = clamp(.35 + tall / found * .075, .4, 4.);
  float open = 0.;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    open += shadowTap(q + vec2(cos(a), sin(a)) * radius * sqrt((float(i) + .5) / 12.), line);
  }
  return open / 12.;
}

/** Slope of the water surface: three trains of ripples. */
vec2 ripples(vec2 m) {
  vec2 e = vec2(.6, 0.);
  vec2 a = m * vec2(.55, 1.25) + vec2(uTime * 1.9, uTime * 1.3);
  vec2 b = m * vec2(1.05, 1.9) + vec2(-uTime * 2.6, uTime * 1.7);
  vec2 s = vec2(noise(a + e.xy) - noise(a - e.xy), noise(a + e.yx) - noise(a - e.yx)) * .9;
  s += vec2(noise(b + e.xy) - noise(b - e.xy), noise(b + e.yx) - noise(b - e.yx)) * .6;
  return s;
}

/** What stands on the far side of a level surface, mirrored in it. a = how much of it is there. */
vec4 mirror(vec2 p, vec2 bend, float soft) {
  for (int i = 1; i <= uMirror; i++) {
    float s = float(i) * 2. - 1.;
    vec2 q = p + vec2(bend.x * min(s, 16.), -s);
    if (q.y < 0. || q.x < 0. || q.x >= 240.) break;
    ivec2 g = ivec2(q);
    int m = int(texelFetch(uData, g, 0).r * 255. + .5) >> 4;
    if (m < MAT_OBJECT) continue;
    int unused;
    vec3 O = placeOf(g, unused);
    // the mirrored ray is s/2 high after s/2 px of ground
    if (O.z + .8 >= s * .5 && O.y <= p.y + 1.) {
      // the image softens with its distance from the bank: average what stands around the hit
      vec3 c = vec3(0.);
      float n = 0.;
      float r = soft * (.7 + s * .05);
      for (int k = 0; k < 9; k++) {
        ivec2 t = clamp(ivec2(q + vec2(k % 3 - 1, k / 3 - 1) * r), ivec2(0), ivec2(239, 159));
        if (int(texelFetch(uData, t, 0).r * 255. + .5) >> 4 < MAT_OBJECT) continue;
        c += toLinear(texelFetch(uAlbedo, t, 0).rgb);
        n += 1.;
      }
      c /= max(n, 1.);
      vec3 l = ambient(vec3(0., .8, .6)) + uSunColor * .7;
      l += texelFetch(uData, g, 0).g * 2.5;
      return vec4(c * l + (m == MAT_GLASS ? uGlass * .45 : vec3(0.)), fade(float(uMirror), float(uMirror) * 2., s));
    }
  }
  return vec4(0.);
}

void main() {
  vec2 p = gl_FragCoord.xy / uScale;
  ivec2 g = ivec2(p);
  vec4 n4 = texelFetch(uNormal, g, 0);
  vec4 d4 = texelFetch(uData, g, 0);
  vec3 paint = toLinear(texelFetch(uAlbedo, g, 0).rgb);
  int material = int(d4.r * 255. + .5);
  int mat = material >> 4;
  float rough = float(material & 15) / 15.;
  float glow = d4.g * 4.;
  bool upright = mat >= MAT_OBJECT;
  bool side = uHorizon >= 0.;
  bool figure = side && upright; // the Wildlinge and people of a battle or story scene

  vec3 color;
  if (mat == MAT_PAINTED || mat == MAT_GLOW) {
    // already a picture of light: keep it, let its brightest spots exceed white
    float hot = smoothstep(.72, 1., dot(paint, vec3(.3, .55, .15)));
    color = paint * (1. + glow + (side ? hot * 1.6 : 0.));
    if (mat == MAT_PAINTED) for (int i = 0; i < uLightCount; i++) {
      float f = max(0., 1. - distance(p, vec2(uLightPos[i].x, uLightPos[i].y - uLightPos[i].z)) / (uLightPos[i].w * 1.3));
      color += paint * uLightColor[i].rgb * f * f * .5;
    }
  } else {
    float top = n4.b * 127.5;
    float line = d4.b * 256. - 48.;
    vec3 P = upright ? vec3(p.x, line, clamp(line - p.y, 0., top)) : vec3(p.x, p.y + top, top);
    vec2 t = n4.rg * 2. - 256. / 255.;
    float tz = sqrt(max(.05, 1. - dot(t, t)));
    vec3 N = upright ? normalize(vec3(t.x, tz * .88 + t.y * .3, -t.y + tz * .42)) : vec3(t, tz);
    const vec3 V = vec3(0., .7071, .7071);
    vec2 bend = vec2(0.);
    if (mat == MAT_WATER) {
      bend = ripples(p + uCam) * (side ? .55 : 1.);
      if (side) {
        // the painted reflection wavers in whole pixels, more towards the shore
        ivec2 w = g + ivec2(int(round(bend.x * clamp((p.y - uHorizon) * .22, .5, 9.))), 0);
        w.x = clamp(w.x, 0, 239);
        if (int(texelFetch(uData, w, 0).r * 255. + .5) >> 4 == MAT_WATER) paint = toLinear(texelFetch(uAlbedo, w, 0).rgb);
      }
      N = normalize(vec3(-bend * 1.1, 1.));
    } else if (mat == MAT_SNOW || mat == MAT_GROUND) {
      // grain finer than the paint
      vec2 m = p + uCam;
      N = normalize(N + vec3(noise(m * 6.1) - noise(m * 6.1 + 1.7), noise(m * 6.1 + 5.) - noise(m * 6.1 + 6.7), 0.) * (mat == MAT_SNOW ? .3 : .22));
    }

    // Sunlight. Things standing up are lit from the viewer's side of the sun, like the art was painted;
    // their shadows and the light on the ground use the sun's true direction.
    vec3 S = upright ? normalize(vec3(uSunDir.x, abs(uSunDir.y) * .9 + .25, uSunDir.z)) : uSunDir;
    vec3 plain = upright ? vec3(0., .9024, .4309) : vec3(0., 0., 1.);
    float facing = max(0., dot(N, S)) / max(.2, dot(plain, S));
    if (mat == MAT_FOLIAGE) facing = mix(facing, 1., .25);
    facing = mix(1., min(facing, 1.9), !upright ? .9 : side ? .42 : .72);
    float shade = sunShadow(P, upright);
    float open = side ? shade : uIndoor > 0. ? min(1.3, windowBeam(P, .16)) : shade * skyOpening(P.xy + uSlope * P.z);
    // whoever stands in the shade still catches light from the side: people stay easy to see
    bool person = mat == MAT_OBJECT && !side;
    if (person && uIndoor <= 0.) open = mix(open, 1., .6);
    vec3 sun = uSunColor * open;

    float ao = upright ? texelFetch(uAo, g, 0).r : texture(uAo, p / SIZE).r;
    // without a sun the soft light from above throws the shadows
    if (uSunColor.g <= 0. || (uIndoor > 0. && !side)) ao *= mix(.62, 1., shade);
    vec3 light = ambient(upright ? normalize(N + vec3(0., 0., .6)) : N) * ao + sun * facing * mix(1., ao, .5);
    // leaves let the low sun through
    if (mat == MAT_FOLIAGE) light += sun * vec3(.5, .62, .12) * .22 * max(0., N.x * uSunDir.x + .3);

    light *= uGain * (figure ? 1.07 : person ? 1.12 : 1.);
    float shine = 0.;
    vec3 gleam = vec3(0.);
    if (rough < .75 && uSunColor.g > 0.) shine = specular(N, V, uIndoor > 0. ? normalize(vec3(-.3, -.8, .7)) : (mat == MAT_WATER || mat == MAT_FLOOR) ? normalize(vec3(uSunDir.xy * .55, uSunDir.z)) : S, rough);
    for (int i = 0; i < uLightCount; i++) {
      vec3 v = vec3(uLightPos[i].xyz - P);
      if (side) v.y *= 1.6;
      float d = length(v);
      float f = max(0., 1. - d / uLightPos[i].w);
      if (f <= 0.) continue;
      vec3 L = v / max(d, 1.);
      vec3 c = uLightColor[i].rgb * f * f * 1.6;
      light += c * max(0., (dot(N, L) + .35) / 1.35) * (mat == MAT_CRYSTAL ? .25 : 1.);
      if (rough < .75) gleam += c * specular(N, V, L, max(rough, .22));
    }

    float nv = max(0., dot(N, V));
    float base = mat == MAT_METAL ? .5 : mat == MAT_CRYSTAL || mat == MAT_GLASS ? .16 : mat == MAT_WATER ? .09 : .04;
    vec3 f0 = mat == MAT_METAL ? mix(vec3(.3), paint, .7) : vec3(base);
    vec2 share = envShare(rough, nv);
    vec3 R = reflect(-V, N);
    float damp = mix(1., ao, .7);
    color = paint * light * (mat == MAT_METAL ? .8 : 1.);
    if (mat == MAT_WATER) {
      // the bed shows through where you look straight down, the mirrored world where you look across
      // the mirror image lies on the game's pixel grid, like all art; only its waver is new
      vec2 cell = vec2(g) + .5;
      vec4 m = mirror(cell, vec2(ripples(cell + uCam).x * .4, 0.), 1.4);
      float grazing = .02 + 2.4 * pow(1. - nv, 3.);
      vec3 above = mix(sky(R, .05) * (uSunColor.g > 0. ? .9 : .45), m.rgb, m.a);
      float lines = noise((p + uCam) * vec2(1.3, 1.6) + bend * 26. + uTime) ;
      color = paint * light * (side ? 1. + .25 * smoothstep(.6, .75, lines) : .95 + .55 * smoothstep(.55, .72, lines) * open);
      if (side) grazing *= .25;
      color = mix(color, above, clamp(grazing + m.a * .38, 0., .75));
      color += uSunColor * open * min(shine, 14.) * (side ? .12 : .5);
    } else if (mat == MAT_FLOOR) {
      vec4 m = mirror(vec2(g) + .5, vec2(0.), 1.);
      float polish = .16 + .3 * pow(1. - nv, 3.);
      color = mix(color, mix(sky(R, rough), m.rgb, m.a), polish * mix(side ? .08 : .35, 1., m.a) * ao);
      color += (uSunColor * open * shine + gleam) * .25;
    } else {
      color += sky(R, rough) * (f0 * share.x + share.y) * damp * (figure ? .15 : 1.) * (mat == MAT_CRYSTAL ? .7 : mat == MAT_GLASS || mat == MAT_METAL ? 1.5 : .5);
      color += (sun * shine + gleam) * f0 * 2.2;
      if (mat == MAT_CRYSTAL) color += paint * (glow * (.3 + .7 * smoothstep(.1, .9, P.z / 12.)) + pow(1. - nv, 3.) * .3);
      else if (mat == MAT_GLASS) color += toLinear(vec3(.95, .9, .8)) * uGlass * (.35 + dot(paint, vec3(.4)));
      else color += paint * glow;
      if (mat == MAT_SNOW) {
        vec2 m = floor((p + uCam) * 3.);
        float s = fract(sin(dot(m, vec2(12.9898, 78.233))) * 43758.5453);
        color += uSunColor * open * smoothstep(.9965, 1., s) * (1. + sin(uTime * 2.5 + s * 4e3)) * 1.6;
      }
    }
  }

  vec4 haze = texture(uHazeMap, p / SIZE);
  // In a side view the haze hangs far behind the Wildlinge, and so does the glow around the sun: what stands in
  // front keeps the contrast it was painted with. Alpha tells the last pass how much glow may spill over a pixel.
  if (figure) haze = vec4(0., 0., 0., 1.);
  float spill = figure ? 0. : 1.;
  if (!(uIndoor > 0. && mat == MAT_GLOW)) color = color * haze.a + haze.rgb;
  if (uHasEffects) {
    vec4 e = texelFetch(uEffect, g, 0);
    vec4 b = texture(uEffectGlow, p / SIZE);
    color = color * (1. - b.a * .35) + toLinear(b.rgb) * 4.;
    vec3 c = toLinear(e.rgb / max(e.a, .004));
    color = mix(color, c * 2.3, e.a);
    spill = mix(spill, 1., e.a);
  }
  oColor = vec4(min(color, vec3(30.)), spill);
}`;

// ---------------------------------------------------------------------------
// Bloom and the finished picture
// ---------------------------------------------------------------------------

const BLOOM_DOWN_FS = `${HEAD}
uniform sampler2D uSource;
uniform float uFirst;
uniform vec2 uStep;
out vec4 oColor;
void main() {
  vec2 uv = gl_FragCoord.xy * uStep;
  vec3 sum = vec3(0.);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec3 c = texture(uSource, uv + (vec2(x, y) * 2. - 1.) * uStep * .25).rgb;
    if (uFirst > 0.) {
      float l = max(c.r, max(c.g, c.b));
      float k = clamp(l - .92, 0., .3);
      c *= max(l - 1.07, k * k * 1.6) / max(l, 1e-3);
      c = min(c, vec3(9.));
    }
    sum += c;
  }
  oColor = vec4(sum * .25, 1.);
}`;

const BLOOM_UP_FS = `${HEAD}
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uGain;
out vec4 oColor;
void main() {
  vec2 px = 1. / vec2(textureSize(uSource, 0));
  vec2 uv = gl_FragCoord.xy * uStep;
  vec3 sum = texture(uSource, uv).rgb * 4.;
  sum += (texture(uSource, uv + vec2(px.x, 0.)).rgb + texture(uSource, uv - vec2(px.x, 0.)).rgb
    + texture(uSource, uv + vec2(0., px.y)).rgb + texture(uSource, uv - vec2(0., px.y)).rgb) * 2.;
  sum += texture(uSource, uv + px).rgb + texture(uSource, uv - px).rgb
    + texture(uSource, uv + vec2(px.x, -px.y)).rgb + texture(uSource, uv + vec2(-px.x, px.y)).rgb;
  oColor = vec4(sum / 16. * uGain, 1.);
}`;

const FINISH_FS = `${HEAD}
uniform sampler2D uLit, uBloom, uUi;
uniform vec2 uOut;           // canvas size in device px
uniform float uScale;
uniform bool uWorld;
uniform float uBloomGain, uVignette, uSaturation;
uniform vec3 uTint;
out vec4 oColor;

vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
/** Khronos PBR Neutral without its black offset: colours stay as painted up to 0.76, highlights roll off to white. */
vec3 toneMap(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak < .76) return c;
  float next = 1. - .0576 / (peak - .52);
  c *= next / peak;
  return mix(c, vec3(next), 1. - 1. / (.09 * (peak - next) + 1.));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y) * vec2(240., 160.) / uOut;
  vec2 cell = min(floor(p), vec2(239., 159.));
  vec3 color = vec3(0.);
  if (uWorld) {
    // stay inside the game pixel, so upscaling never softens its edges
    vec2 t = clamp(p * uScale, cell * uScale + .5, (cell + 1.) * uScale - .5);
    vec4 lit = texture(uLit, t / (vec2(240., 160.) * uScale));
    color = lit.rgb;
    vec2 uv = p / vec2(240., 160.);
    color += texture(uBloom, uv).rgb * uBloomGain * lit.a;
    vec2 d = uv * 2. - 1.;
    color *= 1. - uVignette * smoothstep(.35, 1.9, dot(d, d));
    color = max(vec3(0.), mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, uSaturation)) * uTint;
    color = toSrgb(toneMap(color));
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    color += (grain - .5) / 255.;
  }
  // text and menus: exact pixels, only a device pixel that straddles two game pixels blends them
  vec2 k = uOut / vec2(240., 160.);
  vec2 f = p - cell;
  vec2 a = clamp(f * k, 0., .5) + clamp((f - 1.) * k + .5, 0., .5);
  vec4 ui = texture(uUi, (cell + a) / vec2(240., 160.));
  oColor = vec4(color * (1. - ui.a) + ui.rgb, 1.);
}`;

export const PROGRAMS = {
  ui: [SPRITE_VS, UI_FS],
  scene: [SPRITE_VS, GBUFFER_FS],
  effect: [SPRITE_VS, EFFECT_FS],
  shadow: [SHADOW_VS, SHADOW_FS],
  ao: [QUAD, AO_FS],
  haze: [QUAD, HAZE_FS],
  temporal: [QUAD, TEMPORAL_FS],
  velocity: [QUAD, VELOCITY_FS],
  motion: [QUAD, MOTION_FS],
  light: [QUAD, LIGHT_FS],
  bloomDown: [QUAD, BLOOM_DOWN_FS],
  bloomUp: [QUAD, BLOOM_UP_FS],
  finish: [QUAD, FINISH_FS],
} as const satisfies Record<string, readonly [string, string]>;
export type ProgramId = keyof typeof PROGRAMS;

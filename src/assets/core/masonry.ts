// Built surfaces laid piece by piece in the shader (the realistic look): every ashlar block, field stone, brick, slate and
// clay tile is its own piece with its own size, tone, tilt and grain, set in recessed mortar, so a wall never repeats like
// printed paper and costs no triangles. On top of it the wear of years: rain streaks, moss at the foot, a stone gone here
// and there, plaster fallen off its bricks or its wattle. The photo layers (surfaceTextures.ts) only give the grain of each
// piece, sampled at a place of its own. The authored colour still rules: everything here multiplies it.
//
// Spliced into the building material (materials.ts, GLSL_SURF_FRAG) when the pixel look is off.
import { SURF } from './surfaceTextures';

export const GLSL_MASONRY_PARS = /* glsl */ `
#define ML_MASONRY
varying float vPlace;
float mmH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float mmN(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mmH(i), mmH(i + vec2(1.0, 0.0)), w.x), mix(mmH(i + vec2(0.0, 1.0)), mmH(i + vec2(1.0, 1.0)), w.x), w.y);
}
/** Grain of one piece: a photo layer read at the piece's own place (explicit slopes: the jump between pieces is no slope). */
vec3 mmGrain(int L, vec2 uv, vec2 dx, vec2 dy, float k) {
  vec3 t = textureGrad(uSurfAlb, vec3(uv, float(L)), dx, dy).rgb;
  float l = dot(t, vec3(0.2126, 0.7152, 0.0722)) * uSurfMean[L].w;
  return vec3(mix(1.0, clamp(l, 0.3, 2.0), k));
}
vec2 mmBump(int L, vec2 uv, vec2 dx, vec2 dy) { return textureGrad(uSurfNor, vec3(uv, float(L)), dx, dy).xy * 2.0 - 1.0; }

/**
 * A wall of separate pieces at p (metres; y up the wall). kind 0 ashlar, 1 field stone, 2 brick. Gives the colour multiplier
 * and the slope (tangent plane) of the face there.
 */
void mmWall(int kind, vec2 p, vec2 ddx, vec2 ddy, out vec3 mul, out vec2 tilt) {
  float H = kind == 0 ? 0.36 : kind == 1 ? 0.22 : 0.082;
  float W = kind == 0 ? 0.72 : kind == 1 ? 0.4 : 0.25;
  float J = kind == 0 ? 0.008 : kind == 1 ? 0.017 : 0.0065;
  float jit = kind == 0 ? 0.42 : kind == 1 ? 0.6 : 0.05;
  float px = max(length(ddx), length(ddy));
  vec2 q = p;
  if (kind == 1) q += (vec2(mmN(p * 1.9), mmN(p * 1.9 + 7.7)) - 0.5) * vec2(0.1, 0.13);
  // courses of uneven height
  float y = q.y / H, wv = kind == 0 ? 0.16 : kind == 1 ? 0.3 : 0.0;
  float yy = y + wv * sin(y * 1.9) + wv * 0.5 * sin(y * 0.71 + 1.3);
  float h = H / (1.0 + wv * 1.9 * cos(y * 1.9) + wv * 0.355 * cos(y * 0.71 + 1.3));
  float row = floor(yy), fy = yy - row;
  float w = kind == 2 ? W : W * (0.72 + 0.62 * mmH(vec2(row, 3.7)));
  float x = q.x / w + (kind == 2 ? 0.5 * mod(row, 2.0) : mmH(vec2(row, 9.1)) * 7.0);
  // (each length of wall its own stones: a repeated model does not repeat its odd ones; the courses run on)
  float own = floor(vPlace * 97.0);
  float col = floor(x), fx = x - col;
  float l = jit * (mmH(vec2(col, row)) - 0.5);
  if (fx < l) { col -= 1.0; fx += 1.0; l = jit * (mmH(vec2(col, row)) - 0.5); }
  float r = 1.0 + jit * (mmH(vec2(col + 1.0, row)) - 0.5);
  if (fx > r) { col += 1.0; fx -= 1.0; l = r - 1.0; r = 1.0 + jit * (mmH(vec2(col + 1.0, row)) - 0.5); }
  vec2 a = vec2((fx - l) * w, fy * h), b = vec2((r - fx) * w, (1.0 - fy) * h);
  vec2 e = min(a, b);
  vec2 dir = vec2(a.x < b.x ? -1.0 : 1.0, a.y < b.y ? -1.0 : 1.0);
  // rounded corners, ragged arrises
  float rr = kind == 0 ? 0.03 : kind == 1 ? 0.075 : 0.008;
  float d = min(e.x, e.y);
  if (e.x < rr && e.y < rr) d = rr - length(vec2(rr) - e);
  float seen = 1.0 - smoothstep(0.12, 0.5, px / h);       // the joints, while they are wider than nothing
  float each = 1.0 - smoothstep(0.35, 1.1, px / h);       // the pieces' own tones, farther
  float fine = 1.0 - smoothstep(0.004, 0.02, px);
  if (fine > 0.0) d += (mmN(p * 34.0) - 0.5) * (kind == 0 ? 0.012 : kind == 1 ? 0.03 : 0.006) * fine;
  float in1 = smoothstep(J - px * 0.6, J + max(px, 0.003), d);
  vec2 id = vec2(col + own, row);
  float h1 = mmH(id + 0.31), h2 = mmH(id + 5.17), h3 = mmH(id + 11.9);
  float tone = kind == 2 ? 0.66 + 0.62 * h1 : kind == 1 ? 0.64 + 0.66 * h1 : 0.78 + 0.4 * h1;
  if (h3 < 0.07) tone *= 0.72; else if (h3 > 0.94) tone *= 1.18;
  vec3 hue = kind == 2 ? mix(vec3(0.86, 0.98, 1.1), vec3(1.12, 0.96, 0.84), h2) : mix(vec3(0.93, 0.99, 1.08), vec3(1.09, 1.0, 0.86), h2);
  // the grain of the stone, and stains across it
  int G = kind == 2 ? ${SURF.sand} : ${SURF.rock};
  float gs = kind == 2 ? 0.9 : kind == 1 ? 1.05 : 0.62;
  vec2 gu = p * gs + vec2(h1, h2) * 17.0;
  vec3 grain = mmGrain(G, gu, ddx * gs, ddy * gs, kind == 0 ? 0.85 : 1.0);
  vec3 body = tone * hue * grain;
  // worn, paler arrises where the light catches the edge of a block
  body *= 1.0 + 0.16 * (1.0 - smoothstep(J, J + 0.03, d)) * fine;
  vec3 mortar = kind == 2 ? vec3(1.45, 1.75, 1.95) * (0.62 + 0.2 * mmN(p * 9.0)) : kind == 1 ? vec3(0.72, 0.7, 0.66) * (0.7 + 0.5 * mmN(p * 7.0)) : vec3(0.52, 0.5, 0.47);
  // a stone fallen out: a dark socket
  float gone = step(kind == 0 ? 0.9985 : 0.994, mmH(id + 23.7));
  body = mix(body, vec3(0.2, 0.19, 0.18) * (0.6 + 0.8 * fy), gone);
  vec3 near1 = mix(mortar, body, in1);
  vec3 mean1 = mix(vec3(0.92), tone * hue, each);
  mul = mix(mean1, near1, seen);
  // the slope: the face rolls over at its edge, and no two blocks are set quite true
  float br = kind == 0 ? 0.028 : kind == 1 ? 0.075 : 0.011;
  float roll = (1.0 - smoothstep(J * 0.5, J + br, d)) * in1;
  vec2 ed = e.x < e.y ? vec2(dir.x, 0.0) : vec2(0.0, dir.y);
  tilt = ed * roll * (gone > 0.5 ? -0.9 : 0.75) + (vec2(h2, h3) - 0.5) * (kind == 2 ? 0.16 : 0.24) + mmBump(G, gu, ddx * gs, ddy * gs) * (kind == 0 ? 0.55 : 0.85);
  tilt *= seen;
}

/** A roof of lapped slates (kind 0) or half-round clay tiles (kind 1) at p (metres; y up the slope). */
void mmRoof(int kind, vec2 p, vec2 ddx, vec2 ddy, out vec3 mul, out vec2 tilt) {
  float H = kind == 0 ? 0.23 : 0.31, W = kind == 0 ? 0.27 : 0.19;
  float px = max(length(ddx), length(ddy));
  float y = p.y / H, row = floor(y);
  float slip = (mmH(vec2(floor(p.x / W + 0.5 * mod(row, 2.0)), row) + 2.2) - 0.5) * 0.16;
  float fy = y - row + slip;
  if (fy < 0.0) { row -= 1.0; fy += 1.0; } else if (fy > 1.0) { row += 1.0; fy -= 1.0; }
  float x = p.x / W + (kind == 0 ? 0.5 * mod(row, 2.0) : 0.0) + (kind == 0 ? (mmH(vec2(row, 4.4)) - 0.5) * 0.3 : 0.0);
  float col = floor(x), fx = x - col;
  float h1 = mmH(vec2(col, row) + 0.7), h2 = mmH(vec2(col, row) + 6.1), h3 = mmH(vec2(col, row) + 13.3);
  float seen = 1.0 - smoothstep(0.12, 0.45, px / H), each = 1.0 - smoothstep(0.4, 1.2, px / H);
  float tone = kind == 0 ? 0.7 + 0.55 * h1 : 0.72 + 0.5 * h1;
  vec3 hue = kind == 0 ? mix(vec3(0.94, 0.99, 1.08), vec3(1.07, 1.0, 0.9), h2) : mix(vec3(0.84, 0.98, 1.06), vec3(1.1, 1.0, 0.86), h2);
  vec2 gu = p * 0.9 + vec2(h1, h2) * 13.0;
  vec3 body = tone * hue * mmGrain(${SURF.rock}, gu, ddx * 0.9, ddy * 0.9, 0.7);
  // the course above throws its shadow on the head of this one; its own foot shows its broken edge
  float lap = smoothstep(0.86, 1.0, fy) * 0.62, foot = 1.0 - smoothstep(0.0, 0.07 + px / H, fy);
  float gap = kind == 0 ? 1.0 - smoothstep(0.012, 0.03 + px / W, min(fx, 1.0 - fx)) : pow(abs(fx - 0.5) * 2.0, 5.0);
  body *= (1.0 - lap) * (1.0 + 0.25 * foot) * (1.0 - gap * 0.6);
  // one slipped away: the dark of the battens
  if (h3 > 0.993) body *= 0.35;
  mul = mix(mix(vec3(0.9), tone * hue * 0.92, each), body, seen);
  tilt = vec2(kind == 1 ? (fx - 0.5) * 1.7 : (h2 - 0.5) * 0.22, -0.16 - foot * 0.5 + (h3 - 0.5) * 0.12) + mmBump(${SURF.rock}, gu, ddx * 0.9, ddy * 0.9) * 0.5;
  tilt *= seen;
}

/** How old and ill kept a building is (0 kept, 1 let go), from where it stands: about half are kept, one in six is let go. */
float mmAge() { return smoothstep(0.45, 0.95, fract(vPlace * 61.7)); }

/** The years on a wall: rain streaks from above, moss and damp at the foot (p.y up from the ground). */
vec3 mmWeather(vec2 p, vec2 at, float wall, float k) {
  float streak = smoothstep(0.52, 0.86, mmN(vec2(p.x * 1.7, p.y * 0.16) + vPlace * 31.0) * 0.7 + mmN(vec2(p.x * 6.1, p.y * 0.3)) * 0.3);
  vec3 c = vec3(1.0 - 0.3 * streak * wall);
  float broad = mmN(p * 0.23 + vPlace * 17.0);
  c *= 0.86 + 0.28 * broad;
  float damp = (1.0 - smoothstep(0.1, 1.9, p.y + (mmN(p * 1.3) - 0.5) * 2.2)) * wall;
  c = mix(c, vec3(0.62, 0.72, 0.42) * (0.75 + 0.5 * mmN(p * 11.0)), damp * 0.62 * smoothstep(0.3, 0.6, mmN(at * 0.35 + 4.0)));
  c *= 1.0 - 0.22 * damp;
  return mix(vec3(1.0), c, k * (0.3 + 0.7 * mmAge()));
}

/** Every quarter of the land quarries its own stone, and every house has its own wash and its own weather. */
vec3 mmStoneOfPlace(vec2 at) {
  float n = mmN(at * 0.00085 + 3.3), m = mmN(at * 0.0011 + 19.1);
  vec3 c = mix(vec3(0.86, 0.93, 1.04), vec3(1.1, 1.0, 0.82), smoothstep(0.3, 0.7, n));
  return mix(c, vec3(1.12, 0.92, 0.8), smoothstep(0.66, 0.85, m));
}
vec3 mmWash(float s) {
  float a = fract(s * 7.31), b = fract(s * 23.7);
  vec3 c = a < 0.3 ? vec3(1.0) : a < 0.48 ? vec3(1.05, 0.96, 0.8) : a < 0.62 ? vec3(1.06, 0.88, 0.78) : a < 0.74 ? vec3(0.93, 0.98, 1.0) : a < 0.87 ? vec3(1.02, 0.9, 0.66) : vec3(0.92, 0.97, 0.84);
  return c * (0.9 + 0.16 * b);
}
`;

/**
 * In the fragment shader, where the face's layer is `sl` and its slopes are known: sets `mmMul` (colour) and `mmTilt`, and
 * returns whether the face is laid piece by piece (else the photo layer is used).
 */
export const GLSL_MASONRY_FRAG = /* glsl */ `
bool mmOn = false;
vec3 mmMul = vec3(1.0);
vec2 mmTilt = vec2(0.0);
if (uSurfOn > 0.5 && uSurfGrime < 0.5) {
  int sl = int(vTex - 0.5);
  vec2 mdx = dFdx(vTexUV), mdy = dFdy(vTexUV);
  if (sl == ${SURF.ashlar} || sl == ${SURF.stone} || sl == ${SURF.brick}) {
    mmOn = true;
    mmWall(sl == ${SURF.ashlar} ? 0 : sl == ${SURF.stone} ? 1 : 2, vTexUV, mdx, mdy, mmMul, mmTilt);
    if (sl != ${SURF.brick}) mmMul *= mmStoneOfPlace(vWPos.xz);
    // every kiln its own clay: brown, orange, old rose
    else mmMul *= mix(mix(vec3(0.82, 1.45, 1.75), vec3(1.0, 1.5, 1.35), fract(vPlace * 7.9)), vec3(0.86, 1.3, 1.7), step(0.72, fract(vPlace * 3.3)));
    mmMul *= mmWeather(vTexUV, vWPos.xz, vTexWall, 1.0);
  } else if (sl == ${SURF.slate} || sl == ${SURF.tiles}) {
    mmOn = true;
    mmRoof(sl == ${SURF.slate} ? 0 : 1, vTexUV, mdx, mdy, mmMul, mmTilt);
    // moss and lichen in drifts, more on some roofs than others
    float moss = smoothstep(0.62, 0.86, mmN(vTexUV * 0.55 + vPlace * 41.0) * 0.7 + mmN(vTexUV * 3.1) * 0.3) * mmAge();
    mmMul *= mix(vec3(1.0), vec3(0.72, 0.92, 0.5), moss) * mix(vec3(0.86, 0.92, 1.0), vec3(1.08, 1.0, 0.92), fract(vPlace * 13.1));
  } else if (sl == ${SURF.plaster} && vTexWall > 0.5) {
    // limewash in the house's own colour; where the damp has had it, it has come away in scabs from the bricks or stones
    vec3 wash = mmWash(vPlace);
    float ruin = 1.02 - 0.42 * mmAge() + 0.13 * smoothstep(0.4, 2.6, vTexUV.y);
    float n = mmN(vTexUV * 0.95 + vPlace * 57.0) * 0.6 + mmN(vTexUV * 3.3 + 2.0) * 0.28 + mmN(vTexUV * 11.0) * 0.12;
    float edge = n - ruin;
    vec3 wm = wash * mmWeather(vTexUV, vWPos.xz, 1.0, 0.75);
    if (edge > 0.0) {
      vec3 bm; vec2 bt;
      mmWall(fract(vPlace * 9.7) < 0.55 ? 2 : 1, vTexUV, mdx, mdy, bm, bt);
      float inn = smoothstep(0.0, 0.012, edge);
      mmOn = true;
      // (the wall is the colour of plaster here: bring it down to that of brick or stone)
      mmMul = mix(wm * 0.72, bm * (fract(vPlace * 9.7) < 0.55 ? vec3(0.5, 0.27, 0.2) : vec3(0.5, 0.48, 0.45)) * (0.6 + 0.4 * smoothstep(0.0, 0.05, edge)), inn);
      mmTilt = bt * inn;
    } else {
      diffuseColor.rgb *= wm * (1.0 - 0.12 * smoothstep(-0.03, 0.0, edge));
    }
  } else if (sl == ${SURF.thatch}) {
    diffuseColor.rgb *= mix(vec3(0.72, 0.74, 0.76), vec3(1.12, 1.04, 0.9), 0.35 * mmN(vTexUV * 0.4 + vPlace * 11.0) + 0.65 * fract(vPlace * 17.7));
    // a roof is thatched afresh in patches: new straw let into the old, a sunken corner gone dark and mossy
    vec2 tp = vTexUV / vec2(1.9, 1.5) + vPlace * 43.0, tc = floor(tp), tf = abs(tp - tc - 0.5) + (mmN(vTexUV * 5.0) - 0.5) * 0.12;
    float th = mmH(tc + floor(vPlace * 311.0)), tin = 1.0 - smoothstep(0.36, 0.42, max(tf.x, tf.y));
    diffuseColor.rgb *= mix(vec3(1.0), th < 0.09 ? vec3(1.32, 1.24, 1.0) : vec3(0.62, 0.72, 0.52), tin * (th < 0.02 + 0.07 * mmAge() || th > 1.0 - 0.1 * mmAge() ? 1.0 : 0.0));
  } else if (sl == ${SURF.timber} || sl == ${SURF.planks}) {
    diffuseColor.rgb *= mix(vec3(0.74, 0.76, 0.8), vec3(1.14, 1.02, 0.9), fract(vPlace * 29.3));
  }
}
if (mmOn) {
  diffuseColor.rgb *= mmMul;
  vec3 mT = normalize(vTexT), mB = normalize(vTexB);
  normal = normalize(normal + mT * mmTilt.x + mB * mmTilt.y);
} else {`;

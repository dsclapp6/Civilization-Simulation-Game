// The stone and the timber of bridges and fords. Their shape is one merged mesh a tile (bridges.ts) with, at every corner, `aFace`:
// metres along and up (or across) the face it belongs to, what it is made of, and how high it stands over the water. The courses, the
// single blocks, the joints, the planks and the damp foot are drawn from that: no picture is loaded, and no two blocks are alike.
import * as THREE from 'three';

export const BRIDGE_STONE = 0, BRIDGE_TIMBER = 1, BRIDGE_ROCK = 2, BRIDGE_DECK = 3;

const PARS = /* glsl */`
varying vec4 vFace;
float bh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1.0, 0.0)), f.x), mix(bh(i + vec2(0.0, 1.0)), bh(i + 1.0), f.x), f.y); }
// how high the face stands out at p, and the block it belongs to
float bridgeRelief(vec2 p, float kind, out vec2 id) {
  vec2 size = kind > 2.5 ? vec2(0.34, 0.27) : vec2(0.62, 0.31);
  if (kind > 0.5 && kind < 1.5) size = vec2(3.4, 0.23);
  float row = floor(p.y / size.y);
  // (the courses are not ruled: each block has its own length)
  float x = p.x / size.x + bh(vec2(row, 7.0)) * 3.0, c = floor(x), cut = 0.16 * (bh(vec2(c, row)) - 0.5), cut2 = 0.16 * (bh(vec2(c + 1.0, row)) - 0.5);
  float fx = x - c;
  if (fx < cut) { c -= 1.0; fx += 1.0; cut2 = cut; cut = 0.16 * (bh(vec2(c, row)) - 0.5); }
  else if (fx > 1.0 + cut2) { c += 1.0; fx -= 1.0; cut = cut2; cut2 = 0.16 * (bh(vec2(c + 1.0, row)) - 0.5); }
  id = vec2(c, row);
  float ex = min(fx - cut, 1.0 + cut2 - fx) * size.x, ey = min(fract(p.y / size.y), 1.0 - fract(p.y / size.y)) * size.y;
  float round_ = kind > 2.5 ? 0.09 : 0.035;
  return smoothstep(0.004, round_, min(ex, ey) + (bn(p * 14.0) - 0.5) * 0.018);
}`;

const COLOR = /* glsl */`
{
  float kind = vFace.z; vec2 p = vFace.xy; float px = max(length(dFdx(p)), length(dFdy(p)));
  float near_ = 1.0 - smoothstep(0.05, 0.22, px);
  float grain = bn(p * 5.0) * 0.6 + bn(p * 23.0) * 0.4;
  if (kind < 1.5 || kind > 2.5) {
    vec2 id; float h = bridgeRelief(p, kind, id);
    float r = bh(id + 3.7), r2 = bh(id.yx + 11.3);
    if (kind > 0.5 && kind < 1.5) {
      float g = bn(vec2(p.x * 1.6, p.y * 46.0 + r * 40.0));
      diffuseColor.rgb *= mix(1.0, (0.74 + r * 0.4) * (0.72 + g * 0.5), near_ * 0.95);
      diffuseColor.rgb *= mix(1.0, mix(0.34, 1.0, h), near_);
    } else {
      vec3 tone = mix(vec3(0.86, 0.84, 0.8), vec3(1.14, 1.05, 0.9), r) * (0.82 + r2 * 0.36);
      if (r2 > 0.9) tone *= vec3(1.06, 0.88, 0.74);
      diffuseColor.rgb *= mix(vec3(1.0), tone, 0.35 + 0.65 * near_) * (0.8 + grain * 0.36);
      diffuseColor.rgb *= mix(0.9, mix(0.46, 1.0, h), near_);
      // lichen in rounds, and rain run down from the coping
      float li = smoothstep(0.66, 0.78, bn(p * 1.7 + 9.0)) * smoothstep(0.35, 0.7, grain);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.3), li * 0.4);
      if (kind > 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.145, 0.09) * (0.7 + grain * 0.6), smoothstep(0.3, 0.62, bn(p * 0.9)) * 0.75);
    }
  } else diffuseColor.rgb *= 0.72 + grain * 0.5;
  // green and dark where the water reaches
  float wet = 1.0 - smoothstep(0.1, 0.9, vFace.w + (bn(p * 2.2) - 0.5) * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.5, 0.36), wet);
}`;

const NORMAL = /* glsl */`
if (vFace.z < 1.5 || vFace.z > 2.5) {
  vec2 p = vFace.xy, id; vec2 px = dFdx(p), py = dFdy(p); float near_ = 1.0 - smoothstep(0.02, 0.1, max(length(px), length(py)));
  if (near_ > 0.0) {
    float h0 = bridgeRelief(p, vFace.z, id) + bn(p * 19.0) * 0.35, hx = bridgeRelief(p + px, vFace.z, id) + bn((p + px) * 19.0) * 0.35, hy = bridgeRelief(p + py, vFace.z, id) + bn((p + py) * 19.0) * 0.35;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 grad = sign(det) * ((hx - h0) * r1 + (hy - h0) * r2) * 0.022 * near_;
    normal = normalize(abs(det) * normal - grad);
  }
}`;

export function bridgeMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFace;\nvarying vec4 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`);
  };
  m.customProgramCacheKey = () => 'bridge-1';
  return m;
}

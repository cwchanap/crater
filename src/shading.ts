/** Uniforms and GLSL shared by every material that reacts to the time of day and the night glow map. */
import { Color, Vector4, type Material, type Object3D, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Bounds } from './collision';

export interface SharedUniforms {
  [name: string]: { value: unknown };
  /** 0 = day, 1 = night */
  uNight: { value: number };
  uTime: { value: number };
  uGlow: { value: Texture };
  /** minX, minZ, 1/width, 1/depth */
  uGlowRect: { value: Vector4 };
  uSkyZenith: { value: Color };
  uSkyHorizon: { value: Color };
}

/** Draws a mesh once, in view or not, which hands it to the GPU before it is first needed. */
export function drawOnce(mesh: Object3D): void {
  mesh.frustumCulled = false;
  mesh.onAfterRender = () => {
    mesh.frustumCulled = true;
  };
}

export function createSharedUniforms(glow: Texture, b: Bounds): SharedUniforms {
  return {
    uNight: { value: 1 },
    uTime: { value: 0 },
    uGlow: { value: glow },
    uGlowRect: { value: new Vector4(b.minX, b.minZ, 1 / (b.maxX - b.minX), 1 / (b.maxZ - b.minZ)) },
    uSkyZenith: { value: new Color() },
    uSkyHorizon: { value: new Color() },
  };
}

export const COMMON_GLSL = /* glsl */ `
uniform float uNight;
uniform float uTime;
uniform sampler2D uGlow;
uniform vec4 uGlowRect;
varying vec3 vWorld;

/* City haze and moonlight: the least any street-level surface is lit at night, so nothing goes black. */
const vec3 NIGHT_FILL = vec3(0.27, 0.27, 0.46);

vec3 glowAt(vec2 xz) {
  vec3 g = texture2D(uGlow, (xz - uGlowRect.xy) * uGlowRect.zw).rgb;
  // soft knee: the densest blocks would otherwise light their alleys like midday
  return g / (1.0 + 1.2 * max(max(g.r, max(g.g, g.b)) - 0.2, 0.0));
}
/* Lamp light with the night fill under it, which gives way as the lamps grow so bright streets stay as they are. */
vec3 lifted(vec3 lamps, float fill) {
  return lamps + NIGHT_FILL * fill * max(1.0 - max(lamps.r, max(lamps.g, lamps.b)), 0.0);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
}
/* Box-filtered coverage of [a, b] by a footprint of width w centred on x. */
float span(float x, float a, float b, float w) {
  return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
}
float trainIntegral(float x, float period, float a, float b) {
  float k = floor(x / period);
  return k * (b - a) + clamp(x - k * period - a, 0.0, b - a);
}
/* The same for [a, b] repeating every period (0 <= a < b <= period); tends to the duty cycle far away. */
float train(float x, float period, float a, float b, float w) {
  x -= period * floor(x / period);
  return clamp((trainIntegral(x + 0.5 * w, period, a, b) - trainIntegral(x - 0.5 * w, period, a, b)) / w, 0.0, 1.0);
}
`;

/**
 * Light below ground, on whatever is not part of the station itself (characters): from the lamps overhead, the same by
 * day and night. `uRoom` is their colour.
 */
export const ROOM_GLSL = /* glsl */ `
uniform vec3 uRoom;
vec3 roomLit(vec3 albedo) {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  return albedo * uRoom * (0.62 + 0.3 * n.y + 0.14 * abs(n.x));
}
`;

interface Patch {
  /** Distinguishes programs that differ only in the injected code. */
  key: string;
  vertexPars?: string;
  /** Runs after the vertex has been transformed (`transformed` is in object space). */
  vertex?: string;
  /** Runs right after `#include <begin_vertex>`, to move vertices. */
  displace?: string;
  fragmentPars?: string;
  /** Code inserted after the named `#include <...>` chunk of the fragment shader. */
  after: Record<string, string>;
}

/** Extends a built-in three.js material, keeping its lighting, fog and shadows. */
export function patchMaterial(material: Material, uniforms: Record<string, { value: unknown }>, patch: Patch): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\n${patch.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${patch.displace ?? ''}`)
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        {
          vec4 worldAt = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            worldAt = instanceMatrix * worldAt;
          #endif
          vWorld = (modelMatrix * worldAt).xyz;
        }
        ${patch.vertex ?? ''}`,
      );
    let fragment = shader.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${patch.fragmentPars ?? ''}`);
    for (const [chunk, code] of Object.entries(patch.after)) {
      fragment = fragment.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    }
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => patch.key;
}

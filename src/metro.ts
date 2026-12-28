/**
 * The `metro` material: the tunnels and stations of the lines under the streets (tools/metro_mesh.py). Nothing there depends
 * on the sky, so it is unlit and makes its own light, as the station's halls do. A corner has where it is on its surface in
 * uv0: metres along it, and up from the floor or across it; uv1 says what the surface is and how strongly it is lit, or of
 * which line the band along a wall is.
 */
import { DoubleSide, MeshBasicMaterial } from 'three';
import { patchMaterial, type SharedUniforms } from './shading';

/** What a surface is: the numbers of metro_mesh.py. */
const KIND = { plain: 0, tiles: 1, wall: 2, ceiling: 3, glow: 4, tunnel: 5, bed: 6, pillar: 7 } as const;

const is = (kind: keyof typeof KIND): string => `abs(vStyle.x - ${KIND[kind].toFixed(1)}) < 0.5`;

const PARS = /* glsl */ `
varying vec2 vWallUv;
flat varying vec2 vStyle;

const vec3 LAMP = vec3(1.0, 0.95, 0.86);
/* The bands of the Marunouchi and the Ginza Line. */
const vec3 LINES[2] = vec3[2](vec3(0.86, 0.02, 0.03), vec3(0.95, 0.3, 0.0));

/* How much of a pattern of that scale (m) can still be made out in a pixel. */
float resolved(float scale, float footprint) {
  return 1.0 - smoothstep(0.35 * scale, 1.1 * scale, footprint);
}
float joints(vec2 p, vec2 size, float width, vec2 fw) {
  return 1.0 - (1.0 - train(p.x, size.x, 0.0, width, fw.x)) * (1.0 - train(p.y, size.y, 0.0, width, fw.y));
}
/* Two rows of lamps along the platform. */
float lampRows(vec2 p, vec2 fw) {
  return train(p.y + 0.6, 2.6, 0.0, 0.16, fw.y) * train(p.x, 3.0, 0.2, 2.8, fw.x);
}
`;

const SURFACE = /* glsl */ `
{
  vec2 uv = vWallUv;
  vec2 fw = max(fwidth(uv), vec2(1e-3));
  float foot = max(fw.x, fw.y);
  vec3 tint = diffuseColor.rgb;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 view = normalize(vWorld - cameraPosition);
  vec3 seen;
  if (${is('tiles')}) {
    float tone = mix(0.5, hash21(floor(uv / 0.6)), resolved(0.6, foot));
    seen = tint * (0.84 + 0.16 * tone) * (1.0 - 0.28 * joints(uv, vec2(0.6), 0.01, fw)) * LAMP * 0.78;
    // the polished tiles mirror the lamps
    float up = max(-view.y, 0.12);
    seen += LAMP * lampRows(uv, max(fw, vec2(0.7))) * 0.22 * pow(1.0 - clamp(up, 0.0, 1.0), 3.0);
  } else if (${is('wall')} || ${is('pillar')}) {
    float h = uv.y;
    vec2 size = ${is('pillar')} ? vec2(0.28, 0.14) : vec2(0.6, 0.3);
    seen = tint * (0.98 + 0.08 * mix(0.5, hash21(floor(uv / size)), resolved(size.y, foot)));
    seen *= 1.0 - 0.22 * joints(uv, size, 0.008, fw);
    seen = mix(seen, vec3(0.06), span(h, -0.3, 0.12, fw.y));
    seen = mix(seen, LINES[int(vStyle.y + 0.5) - 1], span(h, 2.12, 2.3, fw.y));
    seen *= LAMP * (0.5 + 0.34 * smoothstep(0.1, 2.6, h)) * (0.88 + 0.14 * abs(n.x));
  } else if (${is('ceiling')}) {
    float bar = lampRows(uv, fw);
    float away = (fract((uv.y + 0.52) / 2.6 + 0.5) - 0.5) * 2.6;
    seen = tint * (1.0 - 0.25 * joints(uv, vec2(0.6), 0.012, fw));
    seen *= LAMP * vStyle.y * (0.46 + 0.22 * mix(0.3, exp(-away * away * 4.0), resolved(1.6, fw.y)));
    seen = mix(seen, LAMP * 1.5, bar * step(0.8, vStyle.y));
  } else if (${is('glow')}) {
    seen = tint * 1.1 * vStyle.y;
  } else if (${is('tunnel')}) {
    // ribs of concrete, cables along the wall, and a lamp every so often
    float rib = train(uv.x, 1.5, 0.0, 0.12, fw.x);
    float cable = train(uv.y, 0.24, 0.0, 0.07, fw.y) * span(uv.y, 1.2, 2.2, fw.y);
    float from = (fract(uv.x / 15.0) - 0.5) * 15.0;
    float lamp = step(0.01, vStyle.y) * step(abs(from), 0.6) * span(uv.y, 3.0, 3.14, fw.y);
    float pool = exp(-(from * from * 0.09 + (uv.y - 3.0) * (uv.y - 3.0) * 0.3));
    seen = tint * (1.0 - 0.35 * rib) * (1.0 - 0.6 * cable) * LAMP * (0.035 + 0.5 * pool * vStyle.y + 0.02 * (1.0 - vStyle.y));
    seen += LAMP * lamp * 1.6;
  } else if (${is('bed')}) {
    float sleeper = train(uv.x, 0.75, 0.0, 0.26, fw.x) * span(uv.y, -1.15, 1.15, fw.y);
    float grain = mix(0.5, vnoise(vWorld.xz * 9.0), resolved(0.1, foot));
    seen = tint * mix(0.55 + 0.6 * grain, 1.1, sleeper) * LAMP * 0.16;
  } else {
    seen = tint * LAMP * vStyle.y * (0.6 + 0.2 * n.y + 0.1 * abs(n.x));
  }
  diffuseColor.rgb = seen;
}
`;

export function createMetroMaterial(uniforms: SharedUniforms): MeshBasicMaterial {
  // what is thin, such as a handrail, is seen from both sides
  const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false });
  patchMaterial(material, uniforms, {
    key: 'metro',
    vertexPars: 'attribute vec2 aWall;\nattribute vec2 aStyle;\nvarying vec2 vWallUv;\nflat varying vec2 vStyle;',
    vertex: 'vWallUv = aWall;\nvStyle = aStyle;',
    fragmentPars: PARS,
    after: { color_fragment: SURFACE },
  });
  return material;
}

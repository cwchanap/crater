/** Ground and infrastructure materials, one per node name in the tiles, detailed from world position. */
import { Color, MeshLambertMaterial } from 'three';
import { patchMaterial, type SharedUniforms } from './shading';

export const SURFACES = [
  'road',
  'sidewalk',
  'marking',
  'path',
  'gravel',
  'park',
  'water',
  'rail_deck',
  'keikyu_deck',
  'rail_track',
  'concourse',
  'viaduct',
  'canopy',
] as const;

export type Surface = (typeof SURFACES)[number];

const COLORS: Record<Surface, number> = {
  road: 0x494b50,
  sidewalk: 0x77736d,
  marking: 0xd8d6cc,
  path: 0x8d8578,
  gravel: 0xaaa18c,
  park: 0x3d5a34,
  water: 0x1c3340,
  rail_deck: 0x6f6b66,
  keikyu_deck: 0x74706a,
  rail_track: 0x463c35,
  concourse: 0xa8a296,
  viaduct: 0x8a877f,
  // the colours are the vertices'
  canopy: 0xffffff,
};

/**
 * The ground layers are at most a few cm apart, below depth precision far away, so these are also drawn nearer by a
 * polygon offset of so many steps. Pavement goes over paint, as a stripe can run a little under its edge.
 */
const NEARER: Partial<Record<Surface, number>> = {
  marking: 1,
  sidewalk: 2,
  path: 2,
  gravel: 2,
  park: 2,
  water: 2,
  concourse: 2,
  rail_track: 3,
};

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
varying vec2 vSurfaceUv;
vec3 surfaceEmit = vec3(0.0);

float detail(float scale, float footprint) {
  return 1.0 - smoothstep(0.35 * scale, 1.1 * scale, footprint);
}
float grain(vec2 p, float scale, float footprint) {
  return mix(0.5, vnoise(p / scale), detail(scale, footprint));
}
/* Coverage of the joints of a paving grid. */
float joints(vec2 p, vec2 size, float width, vec2 fw) {
  return 1.0 - (1.0 - train(p.x, size.x, 0.0, width, fw.x)) * (1.0 - train(p.y, size.y, 0.0, width, fw.y));
}
/* Wet asphalt: lights smear towards the viewer. Cheap stand-in for a reflection pass. */
vec3 wetStreaks(vec2 p, float footprint) {
  vec3 toEye = cameraPosition - vWorld;
  vec2 away = -toEye.xz / max(length(toEye.xz), 1e-3);
  float grazing = pow(1.0 - clamp(toEye.y / length(toEye), 0.0, 1.0), 3.0);
  vec2 across = vec2(away.y, -away.x);
  float wobble = (vnoise(p * 0.45) - 0.5) * 1.4;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float d = 3.0 + float(i * i) * 2.6;
    // only the brighter sources leave a visible reflection
    vec3 s = max(glowAt(p + away * d + across * wobble) - 0.1, 0.0);
    sum = max(sum, s * (0.3 + s) * (1.0 - float(i) * 0.14));
  }
  float puddle = smoothstep(0.42, 0.72, vnoise(p * 0.19) * 0.75 + vnoise(p * 0.9) * 0.25);
  float ripple = 0.75 + 0.5 * grain(p, 0.45, footprint);
  return sum * grazing * (0.15 + puddle) * ripple;
}
`;

/** A railway's deck, with the band in its line's colour along the side. */
const deck = (colour: string): string => /* glsl */ `
    vec3 facing = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    // derivatives are only defined outside the branches
    float along = p.x + p.y;
    float alongFw = fwidth(along);
    float yFw = fwidth(vWorld.y);
    if (facing.y < -0.5) {
      // the ceiling of the underpass: fluorescent battens between concrete beams
      vec2 cellSize = vec2(4.5, 6.0);
      float batten = train(p.x, cellSize.x, 1.6, 2.9, fw.x) * train(p.y, cellSize.y, 2.8, 3.1, fw.y);
      float beam = train(p.y, cellSize.y, 0.0, 0.7, fw.y);
      diffuseColor.rgb *= 0.8 - 0.35 * beam;
      surfaceEmit += vec3(1.0, 0.95, 0.84) * (batten * mix(1.2, 3.2, uNight) + 0.05 * (1.0 - beam));
    } else if (facing.y < 0.5) {
      diffuseColor.rgb *= 0.85 + 0.25 * grain(vec2(along, vWorld.y), 0.5, foot) - 0.3 * span(vWorld.y, 4.8, 5.05, yFw);
      diffuseColor.rgb *= 1.0 - 0.25 * train(along, 3.0, 0.0, 0.06, alongFw);
      // the line colour band along the girder
      float band = span(vWorld.y, 5.35, 5.55, yFw);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${colour}, band);
      surfaceEmit += diffuseColor.rgb * 0.25 * uNight;
    } else {
      diffuseColor.rgb *= 0.75 + 0.4 * grain(p, 1.3, foot) + 0.2 * grain(p, 0.1, foot);
    }
`;

/** Each snippet may change diffuseColor.rgb and add to surfaceEmit. `p` is world xz in metres. */
const DETAIL: Record<Surface, string> = {
  road: /* glsl */ `
    float patches = hash21(floor(p / vec2(7.0, 4.5)));
    diffuseColor.rgb *= 0.78 + 0.3 * grain(p, 0.07, foot) + 0.2 * grain(p, 1.7, foot) + 0.14 * patches * detail(5.0, foot);
    surfaceEmit += wetStreaks(p, foot) * 1.7 * uNight;
  `,
  sidewalk: /* glsl */ `
    vec2 slab = vec2(0.45);
    float tone = mix(0.5, hash21(floor(p / slab)), detail(0.45, foot));
    float zone = hash21(floor(p / 9.0));
    diffuseColor.rgb *= 0.84 + 0.26 * tone + 0.12 * (grain(p, 3.0, foot) - 0.5);
    diffuseColor.rgb *= mix(vec3(1.0), zone < 0.3 ? vec3(1.12, 0.96, 0.86) : vec3(0.95, 0.98, 1.03), detail(6.0, foot));
    diffuseColor.rgb *= 1.0 - 0.4 * joints(p, slab, 0.014, fw);
    surfaceEmit += wetStreaks(p, foot) * 0.75 * uNight;
  `,
  marking: /* glsl */ `
    diffuseColor.rgb *= 0.66 + 0.3 * grain(p, 0.35, foot) + 0.2 * grain(p, 0.06, foot);
    surfaceEmit += wetStreaks(p, foot) * 0.9 * uNight;
  `,
  path: /* glsl */ `
    vec2 brick = vec2(0.4, 0.2);
    vec2 q = vec2(p.x + 0.2 * mod(floor(p.y / brick.y), 2.0), p.y);
    diffuseColor.rgb *= 0.85 + 0.3 * mix(0.5, hash21(floor(q / brick)), detail(0.25, foot));
    diffuseColor.rgb *= 1.0 - 0.35 * joints(q, brick, 0.012, fw);
    surfaceEmit += wetStreaks(p, foot) * 0.5 * uNight;
  `,
  gravel: /* glsl */ `
    // pale stones a few cm across, with darker ones strewn among them, over the drifts that treading and raking leave;
    // each size fades to its mean before it can shimmer
    float stones = grain(p, 0.045, foot);
    float dark = smoothstep(0.66, 0.82, grain(p + 31.0, 0.07, foot)) * detail(0.07, foot);
    diffuseColor.rgb *= 0.56 + 0.56 * stones + 0.2 * grain(p, 0.16, foot) + 0.08 * grain(p, 1.3, foot) + 0.04 * grain(p, 8.0, foot);
    diffuseColor.rgb *= 1.04 - 0.38 * dark;
  `,
  park: /* glsl */ `
    float clumps = grain(p, 4.0, foot);
    diffuseColor.rgb *= 0.55 + 0.45 * clumps + 0.35 * grain(p, 0.45, foot) + 0.3 * grain(p, 0.09, foot);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 1.05, 0.7), smoothstep(0.62, 0.8, grain(p, 11.0, foot)));
  `,
  water: /* glsl */ `
    vec2 drift = vec2(uTime * 0.25, uTime * 0.17);
    // waves of a metre and the ripples on them, each gone before it can shimmer
    vec2 waves = vec2(vnoise(p * 0.8 + drift), vnoise(p * 0.8 - drift + 9.0)) - 0.5;
    vec2 ripples = vec2(vnoise(p * 2.9 - drift * 2.0), vnoise(p * 2.9 + drift * 2.0 + 5.0)) - 0.5;
    vec2 bump = waves * 0.3 * detail(1.2, foot) + ripples * 0.45 * detail(0.35, foot);
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 mirrored = reflect(view, normalize(vec3(bump.x * 0.28, 1.0, bump.y * 0.28)));
    float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(-view.y, 0.0, 1.0), 4.0);
    surfaceEmit += mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.7, mirrored.y)) * fresnel * 0.85;
    surfaceEmit += wetStreaks(p + bump * 3.0, foot) * 2.0 * uNight;
  `,
  rail_deck: deck('vec3(0.25, 0.42, 0.05)'),
  keikyu_deck: deck('vec3(0.45, 0.02, 0.03)'),
  rail_track: /* glsl */ `
    diffuseColor.rgb *= 0.45 + 0.8 * grain(p, 0.09, foot) + 0.3 * grain(p, 1.1, foot);
  `,
  viaduct: /* glsl */ `
    vec3 facing = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float y = vWorld.y;
    float yFw = fwidth(y);
    float u = vSurfaceUv.x;
    float uFw = fwidth(u);
    diffuseColor.rgb *= 0.86 + 0.2 * grain(p, 2.6, foot) + 0.12 * grain(p, 0.12, foot);
    if (vSurfaceUv.y > 50.0) {
      // a lamp under the deck, by the metres from its middle: the fitting and its light on the ceiling around it
      vec2 d = vSurfaceUv - vec2(0.0, 100.0);
      float fitting = (1.0 - step(0.6, abs(d.x))) * (1.0 - step(0.22, abs(d.y)));
      diffuseColor.rgb *= 0.8 - 0.3 * fitting;
      surfaceEmit += vec3(1.0, 0.7, 0.4) * (fitting * (0.3 + 3.2 * uNight) + exp(-dot(d, d) * 1.7) * 0.6 * uNight);
    } else if (abs(facing.y) < 0.5) {
      // pillars and the long sides: pour joints, rain streaks, and the shadow line between edge beam and parapet, at
      // the heights that tools/expressway.py builds the deck at
      float streak = smoothstep(0.55, 0.85, vnoise(vec2(u * 1.6, y * 0.22)));
      diffuseColor.rgb *= 1.0 - 0.32 * train(u, 12.0, 0.0, 0.09, uFw) - 0.2 * streak * detail(1.5, foot);
      diffuseColor.rgb *= 1.0 - 0.45 * span(y, 13.4, 13.62, yFw) - 0.15 * span(y, 12.2, 12.45, yFw);
    } else if (facing.y < 0.0) {
      // the ceiling over the street: shuttering panels, dim by day, lit from below by night
      diffuseColor.rgb *= 0.82 - 0.22 * joints(p, vec2(3.6), 0.1, fw);
      surfaceEmit += diffuseColor.rgb * (0.16 - 0.08 * uNight);
    } else {
      diffuseColor.rgb *= 0.6;
    }
  `,
  canopy: /* glsl */ `
    vec3 facing = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    // leaves in two sizes, seen from above on the tops and from the side on the front; both fade out before they shimmer
    // (either size on screen is taken before the choice: a derivative of what hangs on another one is undefined)
    vec2 side = vec2(vWorld.x + vWorld.z, vWorld.y * 1.3);
    vec2 sideFw = fwidth(side);
    bool top = abs(facing.y) > 0.6;
    vec2 q = top ? p : side;
    float near = top ? foot : max(max(sideFw.x, sideFw.y), 1e-3);
    float leaves = grain(q, 0.28, near);
    float clumps = grain(q, 1.4, near);
    diffuseColor.rgb *= 0.35 + 0.75 * leaves + 0.55 * clumps;
    diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.62, 0.8, grain(q + 13.0, 0.6, near)) * detail(0.6, near);
    // under the moon the tops catch a cold light and the fronts stay dark
    surfaceEmit += diffuseColor.rgb * vec3(0.16, 0.2, 0.34) * max(facing.y, 0.0) * uNight;
  `,
  concourse: /* glsl */ `
    vec2 tile = vec2(0.9);
    diffuseColor.rgb *= 0.9 + 0.16 * mix(0.5, hash21(floor(p / tile)), detail(0.9, foot));
    diffuseColor.rgb *= 1.0 - 0.35 * joints(p, tile, 0.016, fw);
    vec2 toLamp = (fract(p / vec2(4.5, 6.0)) - 0.5) * vec2(4.5, 6.0);
    float pool = mix(0.35, exp(-dot(toLamp, toLamp) / 3.0), detail(5.0, foot));
    surfaceEmit += diffuseColor.rgb * vec3(1.0, 0.93, 0.8) * (0.18 + 0.75 * pool) * mix(0.35, 1.0, uNight);
  `,
};

export function createGroundMaterial(surface: Surface, uniforms: SharedUniforms): MeshLambertMaterial {
  const leafy = surface === 'canopy';
  const material = new MeshLambertMaterial({ color: new Color(COLORS[surface]), vertexColors: leafy, flatShading: leafy });
  const steps = NEARER[surface] ?? 0;
  material.polygonOffset = steps > 0;
  material.polygonOffsetFactor = -steps;
  material.polygonOffsetUnits = -4 * steps;
  patchMaterial(material, uniforms, {
    key: `ground-${surface}`,
    vertexPars: 'varying vec2 vSurfaceUv;',
    vertex: 'vSurfaceUv = uv;',
    fragmentPars: FRAGMENT_PARS,
    after: {
      color_fragment: /* glsl */ `
        {
          vec2 p = vWorld.xz;
          vec2 fw = max(fwidth(p), vec2(1e-3));
          float foot = max(fw.x, fw.y);
          ${DETAIL[surface]}
          // pools of coloured light from lamps, signs and shopfronts
          vec3 lamps = glowAt(p);
          surfaceEmit += (diffuseColor.rgb * lifted(lamps * 2.6, 1.0) + 0.004 * lamps) * uNight;
        }
      `,
      emissivemap_fragment: 'totalEmissiveRadiance += surfaceEmit;',
    },
  });
  return material;
}

/** The materials of the station: what each surface looks like, worked out in its shader. */
import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { WORDS_GLSL } from './boards';
import { patchMaterial, type SharedUniforms } from './shading';
import { PLAIN } from './stationFaces';

export const SURFACES = ['floor', 'steps', 'ceiling', 'wall', 'pillar', 'shopfront', 'shutter', 'gate'] as const;
export type Surface = (typeof SURFACES)[number];

/** The lamps of each zone, linear: cool white, warm white, amber. */
export const LAMPS: readonly [number, number, number][] = [
  [0.95, 0.98, 1.0],
  [1.0, 0.91, 0.76],
  [1.0, 0.82, 0.58],
];

const vec3 = (c: readonly number[]): string => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`;

const PARS = /* glsl */ `
uniform sampler2D uZones;
uniform vec4 uZoneRect;
varying vec2 vFace;
flat varying vec2 vSpan;
varying vec3 vNear;

/*
 * The height above the floor a wall stands on. "lined" is 0 where no floor line is to be drawn along it: there the
 * floor is given PLAIN too low.
 */
float aboveFloor(out float lined) {
  lined = step(${(-PLAIN / 2).toFixed(1)}, vFace.x);
  return vWorld.y - vFace.x - (1.0 - lined) * ${PLAIN.toFixed(1)};
}

vec3 zoneLamp(float zone) {
  return zone < 0.5 ? ${vec3(LAMPS[0])} : zone < 1.5 ? ${vec3(LAMPS[1])} : ${vec3(LAMPS[2])};
}
vec3 zoneTile(float zone) {
  return zone < 0.5 ? vec3(0.56, 0.58, 0.59) : zone < 1.5 ? vec3(0.62, 0.55, 0.43) : vec3(0.52, 0.38, 0.27);
}
/* JR green, Marunouchi red, the mall's orange. */
vec3 zoneBand(float zone) {
  return zone < 0.5 ? vec3(0.04, 0.3, 0.07) : zone < 1.5 ? vec3(0.55, 0.012, 0.012) : vec3(0.75, 0.22, 0.012);
}
float detail(float scale, float footprint) {
  return 1.0 - smoothstep(0.35 * scale, 1.1 * scale, footprint);
}
float joints(vec2 p, vec2 size, float width, vec2 fw) {
  return 1.0 - (1.0 - train(p.x, size.x, 0.0, width, fw.x)) * (1.0 - train(p.y, size.y, 0.0, width, fw.y));
}
/* World xz turned to run along the passage (x) and across it (y). */
vec2 alongPassage(vec2 p, float angle) {
  vec2 a = vec2(cos(angle), sin(angle));
  return vec2(dot(p, a), dot(p, vec2(-a.y, a.x)));
}
/* The rows of linear lamps in the ceiling, in the passage's coordinates. */
float lampRows(vec2 q, vec2 fw) {
  return train(q.y, 2.4, 0.0, 0.16, fw.y) * train(q.x, 2.4, 0.2, 2.2, fw.x);
}
`;

/**
 * Each body sets `albedo`, `light` (what falls on it) and `emit`. In scope: `n` (normal towards the viewer), `view`,
 * `right`, `zone`, `angle` (of the passage), `lamp` (the zone's light colour).
 */
const BODY: Record<Surface | 'tactile', string> = {
  floor: /* glsl */ `
    vec2 q = alongPassage(vWorld.xz, angle);
    vec2 fw = max(fwidth(q), vec2(1e-3));
    float foot = max(fw.x, fw.y);
    float tone = mix(0.5, hash21(floor(q / 0.6)), detail(0.6, foot));
    albedo = zoneTile(zone) * (0.86 + 0.18 * tone);
    // a darker course across the passage now and then
    albedo *= 1.0 - 0.22 * train(q.x, 7.2, 0.0, 0.6, fw.x);
    albedo *= 1.0 - 0.3 * joints(q, vec2(0.6), 0.008, fw);
    light = lamp * 0.74;
    // the polished tiles mirror the rows of lamps overhead
    vec3 mirrored = vec3(view.x, -view.y, view.z);
    vec2 hit = alongPassage(vWorld.xz + mirrored.xz * (2.5 / max(mirrored.y, 0.12)), angle);
    float shine = lampRows(hit, max(fwidth(hit), vec2(0.3)));
    emit = lamp * shine * (0.05 + 0.5 * pow(1.0 - clamp(mirrored.y, 0.0, 1.0), 3.0));
  `,
  ceiling: /* glsl */ `
    vec2 q = alongPassage(vWorld.xz, angle);
    vec2 fw = max(fwidth(q), vec2(1e-3));
    float bar = lampRows(q, fw);
    float away = (fract((q.y - 0.08) / 2.4 + 0.5) - 0.5) * 2.4;
    albedo = vec3(0.62) * (1.0 - 0.32 * joints(q, vec2(0.6), 0.012, fw)) * (1.0 - bar);
    // white panels, brightest beside the lamps
    light = lamp * (0.52 + 0.2 * mix(0.3, exp(-away * away * 4.0), detail(1.6, fw.y)));
    emit = lamp * bar * 1.45;
  `,
  wall: /* glsl */ `
    float u = vFace.y;
    float lined;
    float h = aboveFloor(lined);
    vec2 fw = max(vec2(fwidth(u), fwidth(h)), vec2(1e-3));
    vec2 tile = vec2(0.6, 0.3);
    albedo = zoneTile(zone) * (1.02 + 0.1 * mix(0.5, hash21(floor(vec2(u, h) / tile)), detail(0.3, max(fw.x, fw.y))));
    albedo *= 1.0 - 0.28 * joints(vec2(u, h), tile, 0.008, fw);
    albedo = mix(albedo, vec3(0.07), span(h, -0.3, 0.14, fw.y) * lined);
    albedo = mix(albedo, zoneBand(zone), span(h, 2.14, 2.34, fw.y) * lined);
    light = lamp * (0.46 + 0.32 * smoothstep(0.1, 2.6, h)) * (0.9 + 0.12 * abs(n.x));

    // lit poster panels, centred on the face and never cut by its ends
    const vec2 size = vec2(1.7, 1.15);
    const float period = 4.4;
    float len = vSpan.x;
    // none where the floor climbs, which the face's number tells by being negative
    if (len > size.x + 0.4 && lined > 0.5 && vSpan.y >= 0.0) {
      float count = floor((len - 0.4 - size.x) / period) + 1.0;
      float s = (gl_FrontFacing ? vFace.y : len - vFace.y) - (len - (count - 1.0) * period - size.x) * 0.5;
      float i = floor(s / period);
      float pick = hash21(vec2(i * 7.0 + 1.0, vSpan.y * 91.0));
      if (i >= 0.0 && i < count && pick < 0.7) {
        vec2 at = vec2(s - i * period, h - 0.78);
        float frame = span(at.x, -0.06, size.x + 0.06, fw.x) * span(at.y, -0.06, size.y + 0.06, fw.y);
        float face = span(at.x, 0.0, size.x, fw.x) * span(at.y, 0.0, size.y, fw.y);
        vec3 first = posterTone(fract(pick * 5.3));
        vec3 second = posterTone(fract(pick * 17.9));
        // abstract colour compositions: a disc, slanted stripes or stacked blocks, over a pale strip
        float kind = fract(pick * 3.7);
        vec2 from = at - size * vec2(0.3 + 0.4 * fract(pick * 11.0), 0.62);
        float shape = kind < 0.34 ? 1.0 - smoothstep(-fw.x, fw.x, length(from) - 0.3)
          : kind < 0.67 ? train(at.x + at.y * 0.8, 0.5, 0.0, 0.22, fw.x)
          : span(at.y, 0.55, 0.85, fw.y) * span(at.x, 0.15, 1.1, fw.x);
        vec3 art = mix(first, second, shape);
        float strip = span(at.y, 0.0, 0.3, fw.y);
        float bars = train(at.x, 0.21, 0.0, 0.15, fw.x) * span(at.y, 0.1, 0.19, fw.y) * span(at.x, 0.1, 1.0, fw.x);
        art = mix(art, mix(vec3(0.78), vec3(0.06), bars), strip);
        albedo = mix(albedo, vec3(0.06), frame) * (1.0 - face);
        light = mix(light, lamp * 0.6, frame);
        emit = art * face * 0.72;
      }
    }
  `,
  pillar: /* glsl */ `
    float u = vFace.y;
    float lined;
    float h = aboveFloor(lined);
    vec2 fw = max(vec2(fwidth(u), fwidth(h)), vec2(1e-3));
    albedo = mix(zoneTile(zone), vec3(0.46, 0.47, 0.5), 0.55);
    // the narrow facets of a round pillar take no upright joints of their own
    float upright = train(u, 0.45, 0.0, 0.008, fw.x) * step(0.6, vSpan.x);
    albedo *= 1.0 - 0.3 * max(upright, train(h, 0.9, 0.0, 0.008, fw.y));
    albedo = mix(albedo, vec3(0.06), span(h, -0.3, 0.22, fw.y) * lined);
    albedo = mix(albedo, zoneBand(zone), span(h, 2.14, 2.34, fw.y) * lined);
    light = lamp * (0.48 + 0.3 * smoothstep(0.1, 2.6, h)) * (0.74 + 0.34 * abs(n.x));
    // a soft upright gleam on the cladding
    emit = lamp * 0.06 * pow(1.0 - abs(dot(view.xz, n.xz)), 2.0);
  `,
  shopfront: /* glsl */ `
    float len = max(vSpan.x, 0.1);
    float lined;
    float h = aboveFloor(lined);
    float s = gl_FrontFacing ? vFace.y : len - vFace.y;
    float units = max(1.0, floor(len / 3.4 + 0.5));
    float width = len / units;
    float unit = floor(clamp(s, 0.0, len - 1e-3) / width);
    float ux = s - unit * width;
    vec2 fw = max(vec2(fwidth(s), fwidth(h)), vec2(1e-3));
    float r = hash21(vec2(unit + 3.0, vSpan.y * 57.0));
    float r2 = hash21(vec2(unit + 11.0, vSpan.y * 31.0));
    float far = smoothstep(0.3, 0.9, fw.x / width);
    float post = max(span(ux, -1.0, 0.09, fw.x), span(ux, width - 0.09, width + 1.0, fw.x));
    float glazing = span(h, 0.14, 2.36, fw.y) * (1.0 - post);

    // the inside, on a plane a little way behind the glass
    vec3 ray = vec3(dot(view.xz, right), view.y, dot(view, n));
    vec2 at = vec2(ux, h) + ray.xy * (1.1 / max(-ray.z, 0.25));
    vec3 warm = mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.9, 0.74), r2);
    vec3 inside = warm * (0.42 + 0.34 * smoothstep(0.2, 2.6, at.y));
    float near = 1.0 - smoothstep(0.04, 0.16, max(fw.x, fw.y));
    if (r < 0.45) {
      // goods on shelves
      float row = floor(at.y / 0.46);
      vec2 item = vec2(floor(at.x / 0.21 + row * 3.7), row + unit * 7.0);
      float tall = 0.13 + 0.2 * hash21(item);
      float goods = step(0.25, hash21(item + 4.1)) * step(at.y - row * 0.46, tall) * span(at.y, 0.4, 1.9, fw.y) * step(0.12, fract(at.x / 0.21 + row * 3.7));
      inside *= mix(vec3(1.0), posterTone(hash21(item * 1.7)) * 0.9 + 0.1, goods * 0.85 * near);
      inside *= 1.0 - 0.5 * train(at.y, 0.46, 0.0, 0.035, fw.y) * span(at.y, 0.4, 1.95, fw.y) * near;
    } else if (r < 0.75) {
      // dressed figures on a plinth
      float spot = floor(at.x / 0.95);
      vec2 p = vec2(at.x - (spot + 0.5) * 0.95, at.y);
      float body = max(
        span(p.y, 0.7, 1.55, fw.y) * span(abs(p.x), -1.0, 0.2 - 0.06 * smoothstep(1.2, 0.8, p.y), fw.x),
        1.0 - smoothstep(0.1, 0.12, length(p - vec2(0.0, 1.72))));
      float legs = span(p.y, 0.28, 0.7, fw.y) * span(abs(p.x), 0.02, 0.1, fw.x);
      vec3 cloth = posterTone(hash21(vec2(spot, unit + vSpan.y))) * 0.45;
      inside = mix(inside, cloth, max(body, legs) * near);
      inside = mix(inside, warm * 0.9, span(p.y, 0.14, 0.28, fw.y));
    } else {
      // a counter under hanging lamps
      vec2 p = vec2(fract(at.x / 0.8) - 0.5, at.y);
      float bulb = 1.0 - smoothstep(0.09, 0.13, length((p - vec2(0.0, 1.98)) * vec2(0.8, 1.0)));
      inside = mix(inside, vec3(0.16, 0.08, 0.04) * (1.0 + train(at.x, 0.2, 0.0, 0.03, fw.x)), span(at.y, -2.0, 1.05, fw.y));
      inside += warm * bulb * 1.3 * near;
    }
    // a display table or a counter front just behind the glass
    float table = span(h, 0.14, 0.62, fw.y) * step(r, 0.45) * span(ux, 0.35, width - 0.35, fw.x);
    inside = mix(inside, warm * (0.25 + 0.2 * train(ux, 0.3, 0.0, 0.22, fw.x)), table);
    float mullion = max(train(ux - 0.09, max(width - 0.18, 0.5) / 2.0, 0.0, 0.035, fw.x), span(h, 2.02, 2.07, fw.y)) * glazing;

    albedo = zoneTile(zone) * 0.8;
    albedo = mix(albedo, vec3(0.05), span(h, -0.3, 0.14, fw.y) * lined);
    albedo = mix(albedo, vec3(0.02), glazing);
    albedo = mix(albedo, vec3(0.3), mullion);
    light = lamp * (0.5 + 0.3 * smoothstep(0.1, 2.6, h));
    emit = mix(inside, warm * 0.6, far) * glazing * (1.0 - mullion) * 0.82;
    // a gleam across the glass
    emit += lamp * 0.05 * glazing * train(ux + h * 0.7, 1.9, 0.0, 0.25, fw.x);

    // the lit fascia over each shop, naming the trade
    float board = span(h, 2.42, 2.94, fw.y) * (1.0 - post);
    vec3 tone = mix(posterTone(hash21(vec2(unit, vSpan.y * 13.0))), vec3(0.5, 0.36, 0.26), far);
    float tall = min(0.4, (width - 0.3) / 4.0);
    float letters = word(vec2(ux - (width * 0.5 - tall * 2.0), h - 2.68 + tall * 0.5), tall, fw, floor(hash21(vec2(unit, vSpan.y * 67.0)) * ALL_WORDS));
    vec3 ink = dot(tone, vec3(0.3, 0.6, 0.1)) > 0.3 ? vec3(0.02) : vec3(0.95);
    albedo = mix(albedo, vec3(0.02), board);
    emit = mix(emit, mix(tone, ink, letters * (1.0 - far)) * 0.8, board);
    albedo = mix(albedo, zoneBand(zone), span(h, 3.0, 3.08, fw.y));
  `,
  shutter: /* glsl */ `
    float lined;
    float h = aboveFloor(lined);
    float u = vFace.y;
    vec2 fw = max(vec2(fwidth(u), fwidth(h)), vec2(1e-3));
    float rib = train(h, 0.1, 0.0, 0.035, fw.y);
    albedo = vec3(0.3, 0.31, 0.33) * (1.0 - 0.42 * rib) * (1.0 + 0.2 * train(h, 0.1, 0.035, 0.055, fw.y));
    // guide rails, the drum box above and a yellow line at the foot
    albedo = mix(albedo, vec3(0.1), train(u, 2.6, 0.0, 0.08, fw.x));
    albedo = mix(albedo, vec3(0.16), span(h, 2.6, 9.0, fw.y));
    albedo = mix(albedo, vec3(0.6, 0.42, 0.02), span(h, 0.02, 0.1, fw.y) * lined);
    light = lamp * (0.42 + 0.3 * smoothstep(0.1, 2.6, h));
  `,
  steps: /* glsl */ `
    float level = smoothstep(0.5, 0.8, abs(n.y));
    float fw = max(fwidth(vFace.x), 1e-3);
    float foot = max(fwidth(vWorld.x), fwidth(vWorld.z));
    albedo = vec3(0.3, 0.29, 0.28) * (0.9 + 0.22 * mix(0.5, vnoise(vWorld.xz * 24.0), detail(0.08, foot)));
    albedo *= mix(0.62, 1.0, level);
    // yellow nosing on the edge of every step
    float nosing = span(vFace.x, -1.0, mix(0.035, 0.065, level), fw);
    albedo = mix(albedo, vec3(0.8, 0.52, 0.01), nosing);
    light = lamp * (0.66 + 0.24 * max(n.y, 0.0) + 0.1 * abs(n.x));
  `,
  gate: /* glsl */ `
    albedo = diffuseColor.rgb;
    light = lamp * (0.56 + 0.3 * abs(n.y) + 0.14 * abs(n.x));
    // the strongly coloured parts are the card readers and lamps
    float chroma = max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b));
    emit = albedo * smoothstep(0.3, 0.6, chroma) * 0.8;
  `,
  tactile: /* glsl */ `
    // vFace: metres along the line and across it
    vec2 fw = max(fwidth(vFace.xy), vec2(1e-3));
    float bars = train(vFace.y - 0.022, 0.075, 0.0, 0.032, fw.y) * train(vFace.x, 0.3, 0.02, 0.28, fw.x);
    albedo = vec3(0.68, 0.43, 0.012) * (0.86 + 0.34 * bars);
    albedo *= 1.0 - 0.35 * max(train(vFace.x, 0.3, 0.0, 0.008, fw.x), 0.0);
    light = lamp * 0.8;
  `,
};

/** Bright, simple colours for posters, goods and fascias. */
const TONES = /* glsl */ `
vec3 posterTone(float r) {
  if (r < 0.14) return vec3(0.72, 0.05, 0.04);
  if (r < 0.28) return vec3(0.92, 0.36, 0.02);
  if (r < 0.42) return vec3(0.02, 0.24, 0.62);
  if (r < 0.54) return vec3(0.02, 0.4, 0.24);
  if (r < 0.66) return vec3(0.75, 0.08, 0.32);
  if (r < 0.78) return vec3(0.9, 0.66, 0.04);
  if (r < 0.9) return vec3(0.04, 0.42, 0.5);
  return vec3(0.8, 0.76, 0.66);
}
`;

/*
 * Faces that lie in all but one plane flicker between one another, so those that are to lose are put a little further
 * off along the line of sight: they stay where they are on screen, and no seam opens. A thin wall is two faces, one for
 * either side, and the floors on its sides need not be level with each other: the one seen from behind loses. The
 * upright faces of a stair, among them its sides, lose to any wall they lie in. "normal" is given for these faces only.
 */
const giveWay = (surface: Surface | 'tactile'): string => /* glsl */ `
  if (${surface === 'steps' ? 'abs(normal.y) < 0.5' : 'dot(normal, vNear) > 0.0'}) {
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + vNear * (1.0 + 0.02 / length(vNear)), 1.0);
  }
`;

export function stationMaterial(surface: Surface | 'tactile', uniforms: Record<string, { value: unknown }>): MeshBasicMaterial {
  // no fog: the haze is the sky's colour, which has no business down here
  const material = new MeshBasicMaterial({ fog: false, side: DoubleSide, vertexColors: surface === 'gate' });
  if (surface === 'tactile') {
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -8;
  }
  patchMaterial(material, uniforms, {
    key: `station-${surface}`,
    vertexPars: 'attribute vec4 aFace;\nvarying vec2 vFace;\nflat varying vec2 vSpan;\nvarying vec3 vNear;',
    vertex: `vFace = aFace.xy; vSpan = aFace.zw; vNear = vWorld - cameraPosition;${giveWay(surface)}`,
    fragmentPars: `${surface === 'shopfront' ? WORDS_GLSL : ''}${PARS}${TONES}`,
    after: {
      color_fragment: /* glsl */ `
        {
          vec3 view = normalize(vNear);
          // from positions near the camera: those in the world are too coarse to tell a direction from one pixel to the next
          vec3 n = normalize(cross(dFdx(vNear), dFdy(vNear)));
          // along an upright face, rightwards to whoever looks at it
          vec2 right = normalize(vec2(n.z, -n.x) + vec2(1e-6, 0.0));
          // a wall stands on the edge of its hall: look a little in front of it
          vec2 room = texture2D(uZones, (vWorld.xz + n.xz * 0.6 - uZoneRect.xy) * uZoneRect.zw).rg;
          float zone = room.x;
          float angle = room.y;
          vec3 lamp = zoneLamp(zone);
          vec3 albedo = vec3(0.5);
          vec3 light = vec3(1.0);
          vec3 emit = vec3(0.0);
          ${BODY[surface]}
          diffuseColor.rgb = albedo * light + emit;
        }
      `,
    },
  });
  return material;
}

/** Parapets and entrance frames stand in the street, and are lit as it is. */
export function stairwellMaterial(uniforms: SharedUniforms): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ color: 0x9d9a92, flatShading: true, side: DoubleSide });
  patchMaterial(material, uniforms, {
    key: 'stairwell',
    after: {
      color_fragment: /* glsl */ `
        {
          float fw = max(fwidth(vWorld.y), 1e-3);
          // stone courses under a dark steel handrail
          diffuseColor.rgb *= 1.0 - 0.18 * train(vWorld.y, 0.35, 0.0, 0.02, fw);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.07), span(vWorld.y, 0.95, 1.12, fw));
        }
      `,
      emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.6, 1.0) * uNight;',
    },
  });
  return material;
}

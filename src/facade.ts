/**
 * The `building` material: every facade is generated in the shader from wall metres (uv0),
 * style + seed + floor height (uv1) and the vertex tint. The only texture is the atlas of words on
 * boards; the rest is filtered analytically so distant towers fade to their average instead of shimmering.
 * tools/relief.py models the raised parts to the same measures: change both together.
 */
import { MeshStandardMaterial, type BufferGeometry, type Texture } from 'three';
import { WORDS_GLSL } from './boards';
import { SCREEN_GLSL } from './screens';
import { patchMaterial, type SharedUniforms } from './shading';

const VERTEX_PARS = /* glsl */ `
attribute vec2 aWall;
attribute vec2 aStyle;
varying vec2 vWallUv;
flat varying vec2 vStyle;
`;

const VERTEX = /* glsl */ `
vWallUv = aWall;
vStyle = aStyle;
`;

const FRAGMENT_PARS = /* glsl */ `
${WORDS_GLSL}
${SCREEN_GLSL}
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
varying vec2 vWallUv;
flat varying vec2 vStyle;

struct Facade {
  vec3 albedo;
  vec3 light;    // emitted at night, and dimly by day for open shopfronts
  float glass;   // coverage by reflective glazing
  float shine;   // how mirror-like that glazing is
};

vec3 lampTone(float r) {
  return r < 0.42 ? vec3(1.0, 0.62, 0.3) : r < 0.74 ? vec3(1.0, 0.84, 0.62) : vec3(0.7, 0.84, 1.0);
}

vec3 signTone(float r) {
  if (r < 0.2) return vec3(0.75, 0.04, 0.03);
  if (r < 0.34) return vec3(0.95, 0.35, 0.02);
  if (r < 0.46) return vec3(0.02, 0.3, 0.7);
  if (r < 0.56) return vec3(0.02, 0.45, 0.2);
  if (r < 0.66) return vec3(0.8, 0.05, 0.35);
  if (r < 0.8) return vec3(0.95, 0.7, 0.03);
  return vec3(0.82, 0.8, 0.74);
}

/* 0..1 lit state of a cell, fading to its mean once cells are smaller than a few pixels. */
float litCell(vec2 cell, float prob, vec2 size, vec2 fw) {
  float texels = max(fw.x / size.x, fw.y / size.y);
  float on = step(hash21(cell), prob);
  float coarse = clamp(prob * (0.4 + 1.2 * hash21(floor(cell / vec2(3.0, 4.0)) + 7.3)), 0.0, 1.0);
  float mean = mix(coarse, prob, smoothstep(0.35, 1.0, texels / 3.0));
  return mix(on, mean, smoothstep(0.4, 1.1, texels));
}

/*
 * Interior mapping: the shade of a box room seen through a window. p is the point on the window
 * plane in metres from the room's lower left corner, d the view ray in wall space (z < 0 is inwards).
 */
float roomShade(vec2 p, vec2 size, float depth, vec3 d, float id, float clutter) {
  float dz = max(-d.z, 0.08);
  vec2 dxy = vec2(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y);
  vec2 t2 = (step(0.0, dxy) * size - p) / dxy;
  float tz = depth / dz;
  float t = min(min(t2.x, t2.y), tz);
  vec3 q = vec3(p + dxy * t, dz * t);
  float shade;
  if (t >= tz) {
    // back wall with cabinets, shelves and people-sized blocks along the floor
    float column = floor(q.x / 0.65 + id * 17.0);
    float top = size.y * clutter * (0.15 + 0.45 * hash11(column * 3.1 + id * 91.7));
    shade = q.y < top ? 0.2 + 0.55 * hash11(column + id * 13.0) : 0.72;
    shade *= 1.0 - 0.3 * step(0.86, fract(q.y / 0.55)) * step(0.5, hash11(column * 0.37 + id));
  } else if (t2.y < t2.x) {
    if (dxy.y > 0.0) {
      // ceiling with light panels
      float panel = step(0.55, fract(q.x / 1.5)) * step(0.5, fract(q.z / 1.3));
      shade = 0.85 + panel * 1.6;
    } else {
      shade = 0.26;
    }
  } else {
    shade = 0.5;
  }
  return shade * (1.0 - 0.3 * clamp(q.z / depth, 0.0, 1.0));
}

/* Bronze and very pale glass give the sky back in their own colour, ordinary glass as it is. */
vec3 glassMirror(vec3 sky, vec3 tint) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  float lum = max(dot(tint, luma), 1e-3);
  float own = max(smoothstep(0.12, 0.25, tint.r - tint.b), smoothstep(0.62, 0.72, lum));
  return mix(sky, dot(sky, luma) * 1.25 * tint / lum, own);
}

/* The front of a tiny bar or noodle counter: timber lattice, patrons on stools, red paper lanterns. */
Facade eatery(vec2 uv, vec2 fw, float seed, vec3 tint, vec3 ray, float near) {
  Facade f;
  float width = 3.6;
  float unit = floor(uv.x / width);
  float ux = uv.x - unit * width;
  float r = hash21(vec2(unit, seed * 57.0 + 1.0));
  float far = smoothstep(0.35, 1.0, fw.x / width);
  float post = train(uv.x + 0.11, width, 0.0, 0.22, fw.x);
  float opening = span(uv.y, 0.4, 2.55, fw.y) * (1.0 - post);
  float lattice = max(train(ux, 0.16, 0.0, 0.03, fw.x) * step(0.55, r), span(uv.y, 1.98, 2.04, fw.y)) * opening;
  float shade = 0.6;
  float patrons = 0.0;
  if (near > 0.001 && opening > 0.001) {
    shade = mix(shade, roomShade(vec2(ux, uv.y), vec2(width, 2.7), 3.0, ray, r, 0.45), near);
    float seat = floor(ux / 0.62);
    vec2 head = vec2(ux - (seat + 0.5) * 0.62, uv.y - 1.45);
    float body = max(1.0 - smoothstep(0.1, 0.13, length(head)), step(length(head * vec2(0.55, 0.9) + vec2(0.0, 0.33)), 0.15));
    patrons = max(body * step(0.45, hash21(vec2(seat, unit + seed))), span(uv.y, 0.4, 1.05, fw.y)) * near;
  }
  float closed = step(0.82, r) * (1.0 - far);
  vec3 warm = vec3(1.0, 0.52, 0.2);
  vec3 timber = mix(vec3(0.09, 0.045, 0.022), tint * 0.35, 0.3);
  f.albedo = mix(timber * (1.0 - 0.3 * train(uv.y, 0.16, 0.0, 0.015, fw.y)), vec3(0.03), opening);
  f.albedo = mix(f.albedo, timber, lattice);
  f.light = warm * shade * opening * (1.0 - lattice) * (1.0 - 0.8 * patrons) * (1.0 - closed) * 0.6;
  f.glass = 0.0;
  f.shine = 0.0;

  // split curtain over the door
  float cloth = span(uv.y, 1.95, 2.55, fw.y) * span(ux, 0.3, width * 0.6, fw.x) * step(r, 0.6) * (1.0 - far);
  cloth *= 1.0 - train(ux - 0.3, 0.45, 0.0, 0.04, fw.x) * span(uv.y, 1.95, 2.35, fw.y);
  vec3 dye = fract(r * 7.0) < 0.55 ? vec3(0.22, 0.012, 0.008) : vec3(0.008, 0.018, 0.09);
  f.albedo = mix(f.albedo, dye, cloth);
  f.light = mix(f.light, dye * 0.7, cloth);

  float hung = floor(ux / 0.56);
  vec2 q = vec2(ux - (hung + 0.5) * 0.56, uv.y - 2.62) / vec2(0.17, 0.23);
  float soft = max(fw.x / 0.17, fw.y / 0.23);
  float lantern = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(q))) * step(0.35, fract(r * 13.0)) * (1.0 - post);
  float ribs = 1.0 - 0.35 * train(uv.y, 0.075, 0.0, 0.022, fw.y);
  float cap = smoothstep(0.72, 0.8, abs(q.y));
  lantern *= 1.0 - smoothstep(0.3, 0.8, soft);
  f.albedo = mix(f.albedo, mix(vec3(0.5, 0.03, 0.01), vec3(0.02), cap), lantern);
  f.light = mix(f.light, mix(vec3(1.5, 0.16, 0.03) * ribs, vec3(0.0), cap), lantern);

  // wooden name board above
  float board = span(uv.y, 2.95, 3.55, fw.y) * span(ux, 0.3, width - 0.3, fw.x);
  float words = board * word(vec2(ux - (width * 0.5 - 0.96), uv.y - 3.01), 0.48, fw, floor(fract(r * 29.0) * EATERY_WORDS));
  vec3 plank = fract(r * 3.0) < 0.5 ? vec3(0.55, 0.42, 0.22) : vec3(0.05, 0.025, 0.012);
  vec3 face = mix(plank, plank.r > 0.3 ? vec3(0.02) : vec3(0.8, 0.65, 0.35), words);
  f.albedo = mix(f.albedo, face, board);
  f.light += face * board * 0.3;

  float eave = span(uv.y, 3.72, 4.02, fw.y);
  f.albedo = mix(f.albedo, timber * 0.6, eave);
  return f;
}

/* Ground floor of a shop building: a row of individual shopfronts with signboards. */
Facade shopfront(vec2 uv, vec2 fw, float seed, vec3 tint, vec3 ray, float near) {
  Facade f;
  float width = mix(3.2, 5.6, hash11(seed * 3.7));
  float unit = floor(uv.x / width);
  float ux = uv.x - unit * width;
  float r = hash21(vec2(unit, seed * 57.0 + 1.0));
  float r2 = hash21(vec2(unit + 11.0, seed * 31.0));
  float far = smoothstep(0.35, 1.0, fw.x / width);
  float pilaster = train(uv.x, width, 0.0, 0.24, fw.x);
  float glazing = span(uv.y, 0.18, 2.85, fw.y) * (1.0 - pilaster);
  float board = span(uv.y, 2.98, 3.72, fw.y) * (1.0 - pilaster);
  float frame = max(train(uv.x - 0.24, (width - 0.24) / 3.0, 0.0, 0.06, fw.x), span(uv.y, 2.2, 2.27, fw.y)) * glazing;

  f.albedo = tint * 0.6;
  f.albedo = mix(f.albedo, vec3(0.03), span(uv.y, -1.0, 0.18, fw.y));

  float shutter = step(0.84, r);
  float noren = (1.0 - shutter) * step(r, 0.18);
  shutter *= 1.0 - far;
  noren *= 1.0 - far;

  vec3 warmth = mix(lampTone(mix(r2 * 0.74, r2, far)), vec3(1.0, 0.8, 0.55), far);
  float room = 0.8;
  if (near > 0.001 && glazing > 0.001) {
    float shade = roomShade(vec2(ux - 0.24, uv.y), vec2(width - 0.24, 3.0), 4.5, ray, r2, 0.4);
    // goods of uneven height standing on shelves
    float shelfRow = floor(uv.y / 0.44);
    vec2 item = vec2(floor(ux / 0.19 + shelfRow * 3.7), shelfRow + unit * 7.0);
    float tall = 0.14 + 0.22 * hash21(item);
    float goods = step(0.3, hash21(item + 4.1)) * step(uv.y - shelfRow * 0.44, tall) * span(uv.y, 0.44, 1.76, fw.y);
    float shelf = train(uv.y, 0.44, 0.0, 0.035, fw.y) * span(uv.y, 0.4, 1.8, fw.y);
    vec3 packs = mix(vec3(0.6), signTone(hash21(item * 1.7)), 0.6);
    vec3 interior = warmth * shade * mix(vec3(1.0), packs, goods * 0.8) * (1.0 - 0.6 * shelf);
    f.light = mix(warmth * 0.8, interior, near);
    room = 1.0;
  } else {
    f.light = warmth * room;
  }
  float open = (1.0 - shutter) * (1.0 - 0.5 * far);
  f.light *= glazing * (1.0 - frame) * open * 0.5;
  f.glass = glazing * (1.0 - frame) * (1.0 - shutter);
  f.shine = 0.5;
  f.albedo = mix(f.albedo, vec3(0.02, 0.025, 0.03), glazing);
  f.albedo = mix(f.albedo, vec3(0.16), frame);

  if (shutter > 0.0) {
    float ribs = train(uv.y, 0.11, 0.0, 0.035, fw.y);
    vec3 steel = mix(vec3(0.22, 0.23, 0.24), tint * 0.5, 0.3) * (1.0 - 0.45 * ribs);
    f.albedo = mix(f.albedo, steel, glazing * shutter);
  }
  if (noren > 0.0) {
    float cloth = span(uv.y, 1.75, 2.72, fw.y) * span(ux, width * 0.18, width * 0.82, fw.x);
    cloth *= 1.0 - train(ux - width * 0.18, width * 0.16, 0.0, 0.05, fw.x) * span(uv.y, 1.75, 2.45, fw.y);
    vec3 dye = r2 < 0.5 ? vec3(0.32, 0.015, 0.01) : r2 < 0.75 ? vec3(0.01, 0.025, 0.12) : vec3(0.55, 0.5, 0.4);
    f.albedo = mix(f.albedo, dye, cloth * noren);
    f.light = mix(f.light, dye * 0.9, cloth * noren);
    f.glass *= 1.0 - cloth * noren;
  }

  // signboard: a lit box naming the trade
  vec3 boardTone = mix(signTone(hash21(vec2(unit, seed * 13.0))), vec3(0.45, 0.33, 0.25), far);
  float letters = word(vec2(ux - (width * 0.5 - 1.1), uv.y - 3.075), 0.55, fw, floor(hash21(vec2(unit, seed * 67.0)) * ALL_WORDS));
  float bright = dot(boardTone, vec3(0.3, 0.6, 0.1));
  vec3 ink = bright > 0.35 ? vec3(0.03) : vec3(0.9);
  vec3 boardColor = mix(boardTone, ink, letters * (1.0 - far));
  f.albedo = mix(f.albedo, boardColor * 0.7, board);
  f.light += boardColor * board * 0.75;

  float canopy = span(uv.y, 3.78, 4.02, fw.y);
  f.albedo = mix(f.albedo, vec3(0.05), canopy);
  f.light *= 1.0 - canopy;
  return f;
}

/* Office lobby: tall glazing between stone piers. */
Facade lobby(vec2 uv, vec2 fw, float seed, vec3 tint, vec3 ray, float near) {
  Facade f;
  float pier = train(uv.x, 7.2, 0.0, 0.9, fw.x);
  float glazing = span(uv.y, 0.15, 3.7, fw.y) * (1.0 - pier);
  float mullion = max(train(uv.x, 1.8, 0.0, 0.07, fw.x), span(uv.y, 2.65, 2.73, fw.y));
  float shade = 0.75;
  if (near > 0.001 && glazing > 0.001) {
    shade = mix(shade, roomShade(vec2(mod(uv.x, 7.2), uv.y), vec2(7.2, 3.8), 7.0, ray, seed, 0.2), near);
  }
  vec3 stone = mix(tint, vec3(0.3, 0.27, 0.23), 0.5);
  f.albedo = mix(stone * (1.0 - 0.15 * train(uv.y, 0.9, 0.0, 0.02, fw.y)), vec3(0.02, 0.03, 0.04), glazing);
  f.albedo = mix(f.albedo, vec3(0.2), mullion * glazing);
  f.glass = glazing * (1.0 - mullion);
  f.shine = 0.7;
  float open = step(0.25, hash21(vec2(floor(uv.x / 14.4), seed * 5.0)));
  f.light = vec3(1.0, 0.86, 0.64) * shade * f.glass * mix(0.75, open, 1.0 - smoothstep(3.0, 9.0, fw.x)) * 0.42;
  return f;
}

Facade glassTower(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f;
  float gh = 4.6;
  float bay = mix(1.35, 2.1, hash11(seed * 7.1));
  float y = uv.y - gh;
  float floorId = floor(y / fh);
  float sill = mix(0.45, 1.05, hash11(seed * 3.3));
  float vision = train(y, fh, sill, fh - 0.1, fw.y);
  float mullion = train(uv.x, bay, 0.0, 0.08, fw.x);
  float transom = max(train(y, fh, 0.0, 0.09, fw.y), train(y, fh, sill - 0.04, sill + 0.04, fw.y));
  float metal = max(mullion, transom);
  vec3 glassTint = mix(vec3(0.025, 0.05, 0.085), tint * 0.3, 0.45);
  f.albedo = mix(glassTint * 0.65, glassTint, vision);
  f.albedo = mix(f.albedo, tint * 0.55 + 0.04, metal);
  f.glass = 1.0 - metal;
  f.shine = 1.0;

  // offices are lit in runs of bays, and whole floors are now and then all on or all off
  float group = bay * 4.0;
  float floorMood = hash21(vec2(floorId, seed * 37.0));
  float prob = floorMood < 0.14 ? 0.95 : floorMood < 0.36 ? 0.03 : 0.36;
  float perFloor = litCell(vec2(floor(uv.x / group), floorId) + seed * 37.0, prob, vec2(group, fh), fw);
  float farRows = smoothstep(0.4, 1.2, fw.y / fh);
  float lit = mix(perFloor, 0.34, farRows);
  float bayId = hash21(vec2(floor(uv.x / bay), floorId) + seed * 19.0);
  float dim = mix(0.55 + 0.6 * bayId, 0.85, smoothstep(0.3, 1.0, fw.x / bay));
  vec3 tone = hash11(seed * 11.0) < 0.74 ? vec3(0.72, 0.86, 1.0) : vec3(1.0, 0.85, 0.6);
  float shade = 0.8;
  if (near > 0.001 && lit > 0.001 && vision > 0.001) {
    vec2 p = vec2(mod(uv.x, group), mod(y, fh));
    shade = mix(shade, roomShade(p, vec2(group, fh - 0.2), 6.0, ray, bayId, 0.55), near);
  }
  f.light = tone * lit * dim * shade * vision * (1.0 - metal) * 0.55;
  return f;
}

Facade concreteOffice(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f;
  float gh = 4.6;
  float y = uv.y - gh;
  float floorId = floor(y / fh);
  float bay = mix(2.3, 3.7, hash11(seed * 5.7));
  float side = hash11(seed * 2.9) < 0.34 ? 0.04 : mix(0.3, 0.75, hash11(seed * 8.1));
  float y0 = mix(0.8, 1.15, hash11(seed * 6.3));
  float y1 = fh - mix(0.3, 0.65, hash11(seed * 4.9));
  float window = train(uv.x, bay, side, bay - side, fw.x) * train(y, fh, y0, y1, fw.y);
  float frame = max(0.0, train(uv.x, bay, side - 0.04, bay - side + 0.04, fw.x) * train(y, fh, y0 - 0.07, y1 + 0.07, fw.y) - window);
  float split = train(uv.x - bay * 0.5, bay, 0.0, 0.05, fw.x) * window;
  float tiles = max(train(uv.x, 0.24, 0.0, 0.012, fw.x), train(uv.y, 0.115, 0.0, 0.012, fw.y));
  float slab = train(y, fh, 0.0, 0.14, fw.y);
  vec3 wall = tint * (1.0 - 0.22 * tiles) * (1.0 - 0.25 * slab);
  f.albedo = mix(wall, vec3(0.09), frame);
  f.albedo = mix(f.albedo, vec3(0.022, 0.033, 0.05), window);
  f.albedo = mix(f.albedo, vec3(0.14), split);
  f.glass = window - split;
  f.shine = 0.75;

  vec2 cell = vec2(floor(uv.x / bay), floorId) + seed * 71.0;
  float floorMood = hash21(vec2(floorId, seed * 23.0));
  float lit = litCell(cell, floorMood < 0.2 ? 0.8 : floorMood < 0.45 ? 0.05 : 0.3, vec2(bay, fh), fw);
  vec3 tone = lampTone(mix(floorMood * 1.6 - 0.2, 0.85, smoothstep(0.4, 1.2, fw.y / fh)));
  float shade = 0.75;
  if (near > 0.001 && window > 0.001) {
    vec2 p = vec2(mod(uv.x, bay), mod(y, fh));
    shade = mix(shade, roomShade(p, vec2(bay, fh - 0.15), 5.0, ray, hash21(cell), 0.6), near);
    float blind = step(0.55, hash21(cell * 1.31)) * smoothstep(y1 - (y1 - y0) * hash21(cell * 2.7) - fw.y, y1 - (y1 - y0) * hash21(cell * 2.7) + fw.y, p.y);
    shade = mix(shade, 0.62, blind * near);
    f.albedo = mix(f.albedo, vec3(0.3, 0.29, 0.26), blind * window * near * 0.8);
  }
  f.light = tone * lit * shade * f.glass * 0.6;
  return f;
}

Facade apartments(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f;
  float unit = mix(4.8, 7.0, hash11(seed * 4.4));
  float floorId = floor(uv.y / fh);
  float fy = uv.y - floorId * fh;
  float kind = hash11(seed * 6.6);

  float slab = train(uv.y, fh, 0.0, 0.2, fw.y);
  float rail = train(uv.y, fh, 0.2, 1.2, fw.y);
  float recess = max(0.0, 1.0 - slab - rail);
  float door = train(uv.x, unit, 0.7, unit * 0.6, fw.x);
  float doorFrame = max(train(uv.x - 0.7, (unit * 0.6 - 0.7) * 0.5, 0.0, 0.07, fw.x) * door, train(uv.y, fh, 2.32, 2.4, fw.y) * door);
  float window = train(uv.x, unit, unit * 0.7, unit - 0.55, fw.x) * train(uv.y, fh, 1.3, 2.3, fw.y);
  float opening = max(door * train(uv.y, fh, 0.2, 2.32, fw.y), window);
  // deeper shade right under the slab above sells the depth of the balcony
  float under = mix(0.72, 0.4 + 0.6 * (1.0 - smoothstep(fh - 1.1, fh - 0.05, fy)), 1.0 - smoothstep(0.2, 0.7, fw.y));

  vec2 cell = vec2(floor(uv.x / unit), floorId) + seed * 53.0;
  float lit = litCell(cell, 0.36, vec2(unit, fh), fw);
  vec3 tone = lampTone(mix(hash21(cell * 1.7) * 0.8, 0.3, smoothstep(0.4, 1.2, fw.x / unit)));
  float curtainPick = hash21(cell * 2.3);
  vec3 curtain = curtainPick < 0.55 ? vec3(1.0, 0.82, 0.6) : curtainPick < 0.75 ? vec3(0.8, 0.45, 0.32) : vec3(0.55, 0.65, 0.6);
  float shade = 0.7;
  if (near > 0.001 && opening > 0.001) {
    vec2 p = vec2(mod(uv.x, unit), fy);
    float inside = roomShade(p, vec2(unit, fh - 0.2), 4.0, ray, hash21(cell), 0.7);
    float drawn = step(0.4, curtainPick) * step(abs(p.x - unit * 0.33), unit * 0.33) * (0.75 + 0.25 * sin(p.x * 26.0));
    shade = mix(shade, mix(inside, 0.55 * drawn + 0.15, step(0.001, drawn)), near);
  }

  vec3 back = mix(tint * 0.75, vec3(0.02, 0.028, 0.038), opening);
  back = mix(back, vec3(0.2), doorFrame);
  float solid = step(kind, 0.45);
  float glassRail = step(0.45, kind) * step(kind, 0.68);
  float bars = 1.0 - solid - glassRail;
  float barCover = max(train(uv.x, 0.13, 0.0, 0.035, fw.x), train(uv.y, fh, 1.1, 1.2, fw.y));
  float handrail = train(uv.y, fh, 1.14, 1.22, fw.y);
  vec3 railColor = solid * tint * 1.08 + glassRail * mix(back * under, vec3(0.05, 0.11, 0.12), 0.65) + bars * mix(back * under, vec3(0.07), barCover);
  railColor = mix(railColor, vec3(0.45), handrail * (1.0 - bars));

  f.albedo = back * under * recess + railColor * rail + tint * 1.18 * slab + vec3(0.0);
  float through = recess + rail * (glassRail * 0.4 + bars * (1.0 - barCover) * 0.8);
  f.light = tone * curtain * lit * shade * opening * (1.0 - doorFrame) * through * 0.55;
  f.glass = opening * recess * (1.0 - doorFrame) + rail * glassRail * 0.6;
  f.shine = 0.45;

  // party walls between flats, and the air conditioner every balcony has
  float wall = train(uv.x, unit, 0.0, 0.14, fw.x) * (1.0 - slab);
  f.albedo = mix(f.albedo, tint * 1.02, wall);
  f.light *= 1.0 - wall;
  float ac = train(uv.x, unit, unit * 0.73, unit * 0.73 + 0.75, fw.x) * train(uv.y, fh, 0.32, 0.92, fw.y) * bars;
  f.albedo = mix(f.albedo, vec3(0.42, 0.43, 0.42), ac);
  f.light *= 1.0 - ac;

  if (floorId < 0.5) {
    float entrance = train(uv.x, unit * 2.0, 1.0, 3.6, fw.x) * span(uv.y, 0.1, 2.6, fw.y);
    float lamp = train(uv.x, unit * 2.0, 2.0, 2.6, fw.x) * span(uv.y, 2.72, 2.9, fw.y);
    f.albedo = mix(tint * 0.7, vec3(0.025, 0.03, 0.04), entrance);
    f.light = vec3(1.0, 0.75, 0.45) * (entrance * 0.3 + lamp * 1.6);
    f.glass = entrance * 0.7;
  }
  return f;
}

Facade shopFloors(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f;
  float y = uv.y - 4.0;
  float floorId = floor(y / fh);
  float r = hash21(vec2(floorId, seed * 91.0));
  float fy = y - floorId * fh;
  float farRows = smoothstep(0.35, 1.0, fw.y / fh);
  float slab = train(y, fh, 0.0, 0.18, fw.y);
  if (r < 0.4) {
    // a venue with floor-to-ceiling glazing: karaoke, izakaya, salon
    float bay = mix(1.1, 2.4, hash11(seed * 9.1 + floorId * 0.37));
    float window = train(y, fh, 0.34, fh - 0.3, fw.y) * (1.0 - train(uv.x, bay, 0.0, 0.09, fw.x));
    float room = bay * 3.0;
    float id = hash21(vec2(floor(uv.x / room), floorId) + seed * 43.0);
    vec3 tone = id < 0.34 ? vec3(1.0, 0.6, 0.25) : id < 0.58 ? vec3(1.0, 0.9, 0.74) : id < 0.72 ? vec3(0.65, 0.85, 1.0)
      : id < 0.83 ? vec3(1.0, 0.3, 0.5) : id < 0.92 ? vec3(0.25, 0.8, 0.8) : vec3(0.55, 0.4, 1.0);
    float lit = litCell(vec2(floor(uv.x / room), floorId) + seed * 7.0, 0.78, vec2(room, fh), fw);
    tone = mix(tone, vec3(0.95, 0.68, 0.52), smoothstep(0.4, 1.2, fw.x / room));
    float shade = 0.75;
    if (near > 0.001 && window > 0.001) {
      shade = mix(shade, roomShade(vec2(mod(uv.x, room), fy), vec2(room, fh - 0.2), 5.0, ray, id, 0.9), near);
    }
    f.albedo = mix(tint * 0.55, vec3(0.025, 0.035, 0.05), window);
    f.albedo = mix(f.albedo, tint * 0.8, slab);
    f.light = tone * lit * shade * window * 0.75;
    f.glass = window;
    f.shine = 0.6;
  } else if (r < 0.52) {
    // a floor given over to advertising panels
    float panel = mix(2.2, 4.5, hash11(seed * 2.2 + floorId));
    float cell = floor(uv.x / panel);
    float face = train(uv.x, panel, 0.08, panel - 0.08, fw.x) * train(y, fh, 0.3, fh - 0.2, fw.y);
    vec3 tone = signTone(hash21(vec2(cell, floorId + seed * 17.0)));
    tone = mix(tone, vec3(0.5, 0.36, 0.3), smoothstep(0.35, 1.0, fw.x / panel));
    // bold blocks of colour over one everyday word
    float px = uv.x - cell * panel;
    float py = fy - 0.3;
    float height = fh - 0.5;
    float pick = hash21(vec2(cell + 3.0, floorId) + seed * 5.0);
    float radius = height * (0.24 + 0.16 * fract(pick * 7.0));
    vec2 from = vec2(px - panel * (0.25 + 0.5 * fract(pick * 3.0)), py - height * 0.66);
    // either a big disc or broad slanted stripes, in a second colour
    float shape = fract(pick * 13.0) < 0.55 ? length(from) - radius
      : (abs(fract((from.x + from.y) / (radius * 2.6)) - 0.5) - 0.25) * radius * 2.6;
    vec3 second = fract(pick * 5.0) < 0.6 ? tone.brg : vec3(0.85, 0.8, 0.68);
    vec3 art = mix(tone, second, 1.0 - smoothstep(-fw.x, fw.x, shape));
    float lettering = min((panel - 0.4) * 0.25, height * 0.32);
    vec3 ink = dot(tone, vec3(0.3, 0.6, 0.1)) > 0.35 ? vec3(0.04) : vec3(0.85);
    art = mix(art, tone, span(py, 0.0, lettering * 1.3, fw.y));
    art = mix(art, ink, word(vec2(px - panel * 0.5 + lettering * 2.0, py - lettering * 0.15), lettering, fw, floor(fract(pick * 31.0) * ALL_WORDS)));
    float on = step(0.3, hash21(vec2(cell * 3.0, floorId) + seed));
    f.albedo = mix(tint * 0.6, art * 0.55, face);
    f.light = art * face * mix(on, 0.7, farRows) * 0.34;
    f.glass = 0.0;
    f.shine = 0.0;
  } else {
    float bay = mix(1.7, 3.1, hash11(seed * 9.1));
    float window = train(uv.x, bay, 0.22, bay - 0.22, fw.x) * train(y, fh, 0.75, fh - 0.45, fw.y);
    vec2 cell = vec2(floor(uv.x / bay), floorId) + seed * 29.0;
    float lit = litCell(cell, 0.55, vec2(bay, fh), fw);
    vec3 tone = lampTone(mix(hash21(cell * 3.1), 0.5, smoothstep(0.4, 1.2, fw.x / bay)));
    float shade = 0.75;
    if (near > 0.001 && window > 0.001) {
      shade = mix(shade, roomShade(vec2(mod(uv.x, bay), fy), vec2(bay, fh - 0.2), 4.0, ray, hash21(cell), 0.7), near);
    }
    float tiles = max(train(uv.x, 0.3, 0.0, 0.012, fw.x), train(uv.y, 0.15, 0.0, 0.012, fw.y));
    f.albedo = mix(tint * (0.95 - 0.2 * tiles), vec3(0.022, 0.032, 0.048), window);
    f.albedo = mix(f.albedo, tint * 0.7, slab);
    f.light = tone * lit * shade * window * 0.62;
    f.glass = window;
    f.shine = 0.55;
  }
  return f;
}

Facade house(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f;
  float bay = mix(2.1, 3.2, hash11(seed * 5.1));
  float floorId = floor(uv.y / fh);
  float fy = uv.y - floorId * fh;
  vec2 cell = vec2(floor(uv.x / bay), floorId) + seed * 67.0;
  float wide = mix(0.8, bay - 0.5, hash11(seed * 3.9));
  float x0 = (bay - wide) * 0.5;
  float window = train(uv.x, bay, x0, x0 + wide, fw.x) * train(uv.y, fh, 0.95, 2.15, fw.y);
  float frame = max(0.0, train(uv.x, bay, x0 - 0.06, x0 + wide + 0.06, fw.x) * train(uv.y, fh, 0.89, 2.21, fw.y) - window);
  float grille = step(0.6, hash11(seed * 8.8)) * train(uv.x, 0.16, 0.0, 0.025, fw.x) * window;
  float boards = train(uv.y, 0.2, 0.0, 0.016, fw.y) * step(0.5, hash11(seed * 12.0));
  f.albedo = tint * (1.0 - 0.18 * boards) * (1.0 - 0.12 * train(uv.y, fh, 0.0, 0.12, fw.y));
  f.albedo = mix(f.albedo, vec3(0.2), frame);
  f.albedo = mix(f.albedo, vec3(0.022, 0.03, 0.042), window);
  f.albedo = mix(f.albedo, vec3(0.14), grille);
  float lit = litCell(cell, 0.3, vec2(bay, fh), fw);
  float shade = 0.75;
  if (near > 0.001 && window > 0.001) {
    shade = mix(shade, roomShade(vec2(mod(uv.x, bay), fy), vec2(bay, fh - 0.2), 3.5, ray, hash21(cell), 0.6), near);
  }
  f.light = lampTone(mix(hash21(cell * 1.9) * 0.8, 0.3, smoothstep(0.4, 1.2, fw.x / bay))) * lit * shade * (window - grille) * 0.55;
  f.glass = window - grille;
  f.shine = 0.4;

  float unit = step(0.55, hash21(cell * 2.9)) * train(uv.x, bay, x0, x0 + 0.72, fw.x) * train(uv.y, fh, 0.24, 0.76, fw.y);
  float fan = 1.0 - 0.6 * train(uv.y, 0.07, 0.0, 0.03, fw.y);
  f.albedo = mix(f.albedo, vec3(0.45, 0.45, 0.43) * fan, unit);
  float pipe = train(uv.x, 6.8, 0.0, 0.09, fw.x);
  f.albedo = mix(f.albedo, vec3(0.12), pipe);
  return f;
}

/* A house that somebody lives in: its front door under a lamp, and now and then the shutter of a garage beside it. */
Facade home(vec2 uv, vec2 fw, float seed, float fh, vec3 tint, vec3 ray, float near) {
  Facade f = house(uv, fw, seed, fh, tint, ray, near);
  float width = mix(6.6, 9.4, hash11(seed * 2.3));
  float unit = floor(uv.x / width);
  float r = hash21(vec2(unit, seed * 41.0 + 2.0));
  float x = uv.x - unit * width - 0.4 - r * (width - 5.4);
  float far = 1.0 - smoothstep(0.35, 1.0, fw.x);

  float garage = step(0.55, fract(r * 11.0)) * span(x, 1.9, 4.5, fw.x) * span(uv.y, 0.0, 2.3, fw.y) * far;
  float porch = span(x, 0.0, 1.6, fw.x) * span(uv.y, 0.0, 2.5, fw.y) * far;
  float door = span(x, 0.34, 1.26, fw.x) * span(uv.y, 0.06, 2.12, fw.y) * far;
  vec3 slats = mix(vec3(0.42, 0.42, 0.4), vec3(0.24, 0.22, 0.2), step(0.5, fract(r * 23.0))) * (1.0 - 0.35 * train(uv.y, 0.11, 0.0, 0.03, fw.y));
  vec3 leaf = fract(r * 5.0) < 0.5 ? vec3(0.13, 0.06, 0.03) : fract(r * 5.0) < 0.8 ? vec3(0.05, 0.055, 0.06) : vec3(0.3, 0.27, 0.22);
  float plain = max(garage, porch);
  f.albedo = mix(f.albedo, mix(tint * 0.62, slats, garage), plain);
  f.albedo = mix(f.albedo, leaf, door);
  f.albedo = mix(f.albedo, vec3(0.5), span(x, 1.08, 1.14, fw.x) * span(uv.y, 0.85, 1.35, fw.y) * door);
  f.light *= 1.0 - plain;
  f.glass *= 1.0 - plain;

  float lamp = span(x, 0.62, 0.98, fw.x) * span(uv.y, 2.22, 2.38, fw.y) * far;
  vec2 from = vec2(x - 0.8, uv.y - 2.25);
  f.light += vec3(1.0, 0.72, 0.42) * step(0.3, fract(r * 17.0)) * (lamp * 1.1 + porch * 0.16 * exp(-dot(from, from) * 0.9));
  return f;
}
`;

const FRAGMENT_SURFACE = /* glsl */ `
vec3 facadeEmit = vec3(0.0);
{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  vec3 toFragment = normalize(vWorld - cameraPosition);
  float style = floor(vStyle.x + 0.001);
  float seed = clamp(vStyle.x + 0.001 - style - 0.001, 0.0, 1.0);
  float fh = max(vStyle.y, 2.4);
  vec2 uv = vWallUv;
  vec2 fw = max(fwidth(uv), vec2(1e-3));
  // wall-space view ray; u grows to the right of someone facing the wall
  vec3 along = normalize(vec3(wn.z, 0.0, -wn.x) + vec3(1e-5, 0.0, 0.0));
  vec3 ray = vec3(dot(toFragment, along), toFragment.y, dot(toFragment, wn));
  float near = 1.0 - smoothstep(0.035, 0.12, max(fw.x, fw.y));
  vec3 tint = diffuseColor.rgb;
  // before the branches: derivatives are only defined where every pixel of a quad asks for them, and not of what comes
  // from another derivative, as the normal of a flat face does. It is the same all over the face, so it stays outside.
  vec2 screenFw = max(fwidth(vWallUv), vec2(1e-5)) * vec2(vStyle.y, 1.0);
  vec3 worldDx = dFdx(vWorld);
  vec3 worldDy = dFdy(vWorld);
  vec3 worldFw = abs(worldDx) + abs(worldDy);
  vec2 metreFw = vec2(abs(dot(worldDx.xz, along.xz)) + abs(dot(worldDy.xz, along.xz)), worldFw.y);
  float bouncedFw = abs(reflect(dFdx(toFragment), wn).y) + abs(reflect(dFdy(toFragment), wn).y);

  if (style > 7.5 && style < 8.5) {
    // a big screen: uv0 runs 0..1 across and up it, uv1.y is its width over its height
    float aspect = vStyle.y;
    vec2 p = vec2(vWallUv.x * aspect, vWallUv.y);
    vec3 picture = bigScreen(p, aspect, seed, uTime, screenFw);
    // the grid of its pixels, where it is near enough to be made out
    vec2 cell = vec2(dot(vWorld.xz, along.xz), vWorld.y) / 0.09;
    vec2 cellFw = max(metreFw / 0.09, vec2(1e-3));
    float resolved = 1.0 - smoothstep(0.25, 0.6, max(cellFw.x, cellFw.y));
    float gaps = max(train(cell.x, 1.0, 0.0, 0.16, cellFw.x), train(cell.y, 1.0, 0.0, 0.16, cellFw.y));
    picture *= 1.0 + resolved * (0.12 - 0.45 * gaps);
    // dark bezel
    float inset = min(min(p.x, aspect - p.x), min(p.y, 1.0 - p.y));
    picture *= smoothstep(0.016 - screenFw.y, 0.016 + screenFw.y, inset);
    diffuseColor.rgb = vec3(0.012);
    roughnessFactor = 0.45;
    metalnessFactor = 0.0;
    facadeEmit += picture * mix(0.72, 1.12, uNight);
  } else if (style > 6.5 && style < 7.5) {
    // lit trim: bulbs, lanterns and lightbox edges glow in their own colour, as strongly as uv0.x says
    roughnessFactor = 0.6;
    metalnessFactor = 0.0;
    facadeEmit += tint * (vWallUv.x * mix(0.12, 1.0, uNight) + vec3(0.07, 0.065, 0.13) * uNight);
  } else if (wn.y < -0.6 && style > 0.5) {
    // the underside of an overhang: a soffit with recessed downlights (style 0 leaves it unlit instead)
    vec2 soft = max(worldFw.xz, vec2(1e-3));
    float lamp = train(vWorld.x, 4.0, 1.75, 2.25, soft.x) * train(vWorld.z, 4.0, 1.75, 2.25, soft.y);
    diffuseColor.rgb = mix(tint, vec3(0.32, 0.3, 0.27), 0.7);
    roughnessFactor = 0.9;
    metalnessFactor = 0.0;
    facadeEmit += diffuseColor.rgb * 0.22 + vec3(1.0, 0.9, 0.72) * lamp * mix(0.6, 2.4, uNight);
  } else if (style < 0.5 || wn.y > 0.6) {
    float grain = mix(vnoise(vWorld.xz * 1.6), 0.5, smoothstep(0.2, 0.8, max(fw.x, fw.y)));
    float slabs = mix(hash21(floor(vWorld.xz / 3.5)), 0.5, smoothstep(1.0, 4.0, max(fw.x, fw.y)));
    diffuseColor.rgb = tint * (0.75 + 0.35 * grain + 0.25 * slabs);
    roughnessFactor = 0.95;
    metalnessFactor = 0.0;
    facadeEmit += diffuseColor.rgb * vec3(0.07, 0.065, 0.13) * uNight;
  } else {
    Facade f;
    if (style > 8.5) {
      f = home(uv, fw, seed, fh, tint, ray, near);
    } else if (style > 5.5) {
      float joints = max(train(uv.x, 3.4, 0.0, 0.05, fw.x), train(uv.y, 3.0, 0.0, 0.05, fw.y));
      float panel = mix(hash21(floor(uv / vec2(3.4, 3.0)) + seed * 9.0), 0.5, smoothstep(0.8, 3.0, max(fw.x, fw.y)));
      f = Facade(tint * (0.9 + 0.2 * panel) * (1.0 - 0.3 * joints), vec3(0.0), 0.0, 0.0);
    } else if (style > 4.5) {
      if (uv.y < 4.02) f = eatery(uv, fw, seed, tint, ray, near);
      else f = house(uv, fw, seed, fh, tint, ray, near);
    } else if (style > 3.5) {
      // about a third of the frontage is bars and counters rather than shops
      if (uv.y < 4.02) {
        if (hash21(vec2(floor(uv.x / 7.2), seed * 19.0)) < 0.36) f = eatery(uv, fw, seed, tint, ray, near);
        else f = shopfront(uv, fw, seed, tint, ray, near);
      }
      else f = shopFloors(uv, fw, seed, fh, tint, ray, near);
    } else if (style > 2.5) {
      f = apartments(uv, fw, seed, fh, tint, ray, near);
    } else {
      if (uv.y < 4.6) f = lobby(uv, fw, seed, tint, ray, near);
      else if (style > 1.5) f = concreteOffice(uv, fw, seed, fh, tint, ray, near);
      else f = glassTower(uv, fw, seed, fh, tint, ray, near);
      // stone fascia over the lobby hides the seam between the two
      float fascia = span(uv.y, 4.2, 4.75, fw.y);
      f.albedo = mix(f.albedo, tint * 0.8, fascia);
      f.light *= 1.0 - fascia;
      f.glass *= 1.0 - fascia;
    }

    // grime and contact shadow at the foot of the wall
    f.albedo *= 0.62 + 0.38 * smoothstep(0.0, 1.3, uv.y);

    diffuseColor.rgb = f.albedo;
    roughnessFactor = mix(0.88, 0.24, f.glass * f.shine);
    metalnessFactor = 0.0;

    // fake reflection of the sky and of the skyline across the street
    vec3 bounced = reflect(toFragment, wn);
    float fresnel = 0.06 + 0.94 * pow(1.0 - clamp(-dot(toFragment, wn), 0.0, 1.0), 4.0);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.02, 0.7, bounced.y));
    float azimuth = atan(bounced.z, bounced.x) * 7.0;
    float skyline = 0.04 + 0.34 * hash11(floor(azimuth) + 3.1) + 0.12 * hash11(floor(azimuth * 2.7));
    float soft = clamp(bouncedFw * 2.0 + 0.012, 0.0, 0.3);
    float open = smoothstep(skyline - soft, skyline + soft, bounced.y);
    float spark = step(0.86, hash21(floor(vec2(azimuth * 6.0, bounced.y * 55.0)))) * near;
    vec3 across = mix(sky * 0.28, vec3(0.5, 0.33, 0.18) * 0.4, spark * uNight);
    vec3 mirrored = mix(across, sky * (1.0 + 0.6 * (1.0 - uNight)), open);
    // at street level or at arm's length those dark blocks read as shadows of nothing: all but lose them
    float crisp = smoothstep(3.5, 12.0, uv.y) * smoothstep(6.0, 30.0, distance(vWorld, cameraPosition));
    mirrored = mix(sky * 0.75, mirrored, 0.12 + 0.88 * crisp);
    if (style < 1.5) mirrored = glassMirror(mirrored, tint);
    facadeEmit += mirrored * f.glass * f.shine * (0.22 + 0.78 * fresnel) * (0.7 + 0.3 * crisp);

    facadeEmit += f.light * mix(0.1, 1.55, uNight);
    // the city's own skyglow, so unlit walls never crush to black
    facadeEmit += f.albedo * vec3(0.07, 0.065, 0.13) * uNight;

    // light spilling up from the street
    vec3 spill = glowAt(vWorld.xz + wn.xz * 4.0);
    facadeEmit += (f.albedo * 3.2 + 0.012) * spill * exp(-max(uv.y, 0.0) / 7.5) * uNight;
  }
}
`;

/** Moves uv0/uv1 to names three.js does not treat specially. */
export function prepareBuildingGeometry(geometry: BufferGeometry): void {
  geometry.setAttribute('aWall', geometry.getAttribute('uv'));
  geometry.setAttribute('aStyle', geometry.getAttribute('uv1'));
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('uv1');
}

export function createBuildingMaterial(uniforms: SharedUniforms, words: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true });
  patchMaterial(
    material,
    { ...uniforms, uWords: { value: words } },
    {
      key: 'building',
      vertexPars: VERTEX_PARS,
      vertex: VERTEX,
      fragmentPars: FRAGMENT_PARS,
      after: {
        normal_fragment_maps: FRAGMENT_SURFACE,
        emissivemap_fragment: 'totalEmissiveRadiance += facadeEmit;',
      },
    },
  );
  return material;
}

/**
 * What the big screens show (facade style 8): made-up advertisements drawn in the shader from the time and the screen's
 * seed, out of blocks of colour, big shapes, silhouettes and the everyday words of the sign atlas. No brands.
 *
 * A screen is measured in its own height: p runs 0..aspect across and 0..1 up, and fw is the pixel footprint in the same
 * units, so that everything stays smooth however small the screen is on the display.
 */
export const SCREEN_GLSL = /* glsl */ `
vec3 adTone(float k) {
  k = mod(floor(k), 8.0);
  if (k < 1.0) return vec3(0.86, 0.015, 0.04);
  if (k < 2.0) return vec3(1.0, 0.2, 0.0);
  if (k < 3.0) return vec3(1.0, 0.66, 0.0);
  if (k < 4.0) return vec3(0.0, 0.5, 0.17);
  if (k < 5.0) return vec3(0.0, 0.46, 0.8);
  if (k < 6.0) return vec3(0.02, 0.06, 0.66);
  if (k < 7.0) return vec3(0.32, 0.02, 0.62);
  return vec3(0.95, 0.03, 0.3);
}

const vec3 AD_WHITE = vec3(0.86, 0.85, 0.8);
const vec3 AD_DARK = vec3(0.008, 0.008, 0.03);

/* Lettering that shows on the colour c. */
vec3 adInk(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722)) > 0.3 ? AD_DARK : AD_WHITE;
}

/* 1 inside a shape whose signed distance is d, edged over one pixel w. */
float adFill(float d, float w) {
  return 1.0 - smoothstep(-w, w, d);
}

float adBox(vec2 p, vec2 centre, vec2 extent, float corner, float w) {
  vec2 q = abs(p - centre) - extent + corner;
  return adFill(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner, w);
}

float adDisc(vec2 p, vec2 centre, float radius, float w) {
  return adFill(length(p - centre) - radius, w);
}

/* A word centred on a point, its letters h tall, shrunk until the longest of them fits into the width given. */
float adWord(vec2 p, vec2 centre, float h, float width, float index, vec2 fw) {
  h = min(h, width / 3.6);
  return word(p - centre + vec2(2.0 * h, 0.5 * h), h, fw, index);
}

/* One of the atlas's words that is a single character, to be shown huge. */
float adLetter(vec2 p, vec2 centre, float h, float pick, vec2 fw) {
  float which = floor(pick * 6.0);
  float index = which < 1.0 ? 0.0 : which < 2.0 ? 2.0 : which < 3.0 ? 3.0 : which < 4.0 ? 5.0 : which < 5.0 ? 8.0 : 9.0;
  return word(p - centre + vec2(2.0 * h, 0.5 * h), h, fw, EATERY_WORDS + index);
}

/* Three short lines of small print from the top left corner down, which only ever read as dashes. */
float adPrint(vec2 p, vec2 at, float width, float line, float seed, vec2 fw) {
  vec2 q = vec2(p.x - at.x, at.y - p.y);
  float row = floor(q.y / line);
  float gaps = step(0.22, hash21(vec2(floor(q.x / (line * 0.9)), row + seed)));
  float dashes = mix(train(q.x, line * 0.9, 0.0, line * 0.72, fw.x) * gaps, 0.6, smoothstep(0.3, 0.9, fw.x / line));
  return span(q.x, 0.0, width * (row > 1.5 ? 0.6 : 1.0), fw.x) * span(q.y, 0.0, line * 2.6, fw.y)
    * train(q.y, line, 0.0, line * 0.42, fw.y) * dashes;
}

/* One advertisement. r holds four random numbers of its own, t runs on in seconds. */
vec3 advert(vec2 p, float aspect, float kind, vec4 r, float t, vec2 fw) {
  float w = max(fw.x, fw.y);
  float wide = step(1.15, aspect);
  float tone = floor(r.x * 8.0);
  vec3 a = adTone(tone);
  vec3 b = adTone(tone + 2.0 + floor(r.y * 4.0));
  vec2 drift = vec2(sin(t * 0.5 + r.z * 6.0), cos(t * 0.37 + r.w * 6.0));
  float name = floor(r.z * ALL_WORDS);
  vec3 c;

  if (aspect > 5.0) {
    // a long thin band: words running along it
    float run = p.x + t * 0.2 + r.z * 40.0;
    float slot = floor(run / 2.6);
    vec2 q = vec2(run - slot * 2.6, p.y);
    c = mix(a, b, step(0.5, hash11(floor(run / 10.4) + r.x * 9.0)));
    float text = adWord(q, vec2(1.4, 0.5), 0.64, 2.2, floor(hash11(slot * 5.3 + r.y * 31.0) * ALL_WORDS), fw);
    return mix(c, adInk(c), max(text, adDisc(q, vec2(0.14, 0.5), 0.09, w)));
  }

  if (kind < 1.0) {
    // a headline under a big disc
    c = mix(a, a * 0.32 + b * 0.12, smoothstep(0.15, 1.0, p.y));
    vec2 sun = vec2(aspect * (0.5 + 0.16 * wide), 0.66) + 0.025 * drift;
    float off = length(p - sun);
    c = mix(c, b, adFill(off - 0.3, w));
    c = mix(c, AD_WHITE, adFill(abs(off - 0.36) - 0.012, w));
    c = mix(c, adInk(b), adLetter(p, sun, 0.36, r.w, fw));
    c = mix(c, AD_WHITE, adWord(p, vec2(aspect * 0.5, 0.21), 0.2, aspect * 0.94, name, fw));
    c = mix(c, AD_WHITE * 0.85, adPrint(p, vec2(aspect * 0.28, 0.1), aspect * 0.44, 0.026, r.w, fw));
  } else if (kind < 2.0) {
    // a bottle on a plain ground
    c = a;
    float at = mix(0.5, 0.32, wide) * aspect;
    float sway = 0.012 * drift.x;
    c = mix(c, mix(a, AD_WHITE, 0.4), adDisc(p, vec2(at, 0.44), 0.33 + sway, w));
    vec3 glass = b * 0.45 + 0.02;
    c = mix(c, glass, max(adBox(p, vec2(at, 0.34 + sway), vec2(0.12, 0.25), 0.07, w),
                          adBox(p, vec2(at, 0.63 + sway), vec2(0.042, 0.08), 0.015, w)));
    c = mix(c, AD_WHITE * 0.9, adBox(p, vec2(at, 0.72 + sway), vec2(0.055, 0.028), 0.01, w));
    c = mix(c, AD_WHITE, adBox(p, vec2(at, 0.32 + sway), vec2(0.12, 0.09), 0.0, w));
    c = mix(c, AD_DARK, adWord(p, vec2(at, 0.32 + sway), 0.09, 0.23, name, fw));
    c += 0.3 * adBox(p, vec2(at - 0.075, 0.36 + sway), vec2(0.012, 0.19), 0.012, w);
    vec2 line = mix(vec2(aspect * 0.5, 0.89), vec2(aspect * 0.71, 0.6), wide);
    float room = mix(0.92, 0.52, wide) * aspect;
    c = mix(c, adInk(a), adWord(p, line, 0.21, room, floor(r.w * ALL_WORDS), fw));
    c = mix(c, adInk(a), adPrint(p, vec2(line.x - room * 0.4, mix(0.075, 0.41, wide)), room * 0.8, 0.03, r.w, fw));
  } else if (kind < 3.0) {
    // somebody's head and shoulders against a ring
    c = mix(b * 0.5, a, smoothstep(0.0, 0.9, p.y));
    float at = mix(0.5, 0.7, wide) * aspect + 0.014 * drift.x;
    c = mix(c, AD_WHITE, adFill(abs(length(p - vec2(at, 0.56)) - 0.31) - 0.016, w));
    float head = adDisc(p, vec2(at, 0.55), 0.15, w);
    float hair = adBox(p, vec2(at, 0.48), vec2(0.17, 0.2), 0.15, w);
    float body = adBox(p, vec2(at, 0.02), vec2(0.34, 0.3), 0.22, w);
    float neck = adBox(p, vec2(at, 0.34), vec2(0.055, 0.1), 0.01, w);
    c = mix(c, AD_DARK * 2.0, max(hair, body));
    c = mix(c, vec3(0.8, 0.42, 0.26), max(head, neck));
    c = mix(c, AD_DARK * 2.0, adFill(max(length(p - vec2(at, 0.55)) - 0.158, 0.615 + 0.45 * (p.x - at) - p.y), w));
    c = mix(c, vec3(0.5, 0.02, 0.05), adBox(p, vec2(at, 0.475), vec2(0.04, 0.012), 0.012, w));
    c = mix(c, b, adBox(p, vec2(at, 0.11), vec2(0.34, 0.012), 0.0, w));
    vec2 line = mix(vec2(aspect * 0.5, 0.9), vec2(aspect * 0.26, 0.66), wide);
    float room = mix(0.92, 0.46, wide) * aspect;
    c = mix(c, AD_WHITE, adWord(p, line, 0.2, room, name, fw));
    c = mix(c, AD_WHITE, wide * adPrint(p, vec2(line.x - room * 0.4, 0.46), room * 0.8, 0.034, r.w, fw));
  } else if (kind < 4.0) {
    // a mountain at sunrise
    c = mix(vec3(1.0, 0.36, 0.05), mix(vec3(0.5, 0.03, 0.34), vec3(0.03, 0.03, 0.3), r.y), smoothstep(0.2, 0.95, p.y));
    float rise = 0.62 + 0.16 * sin(t * 0.21 + r.z * 6.0);
    c = mix(c, vec3(1.0, 0.8, 0.3), adDisc(p, vec2(aspect * (0.3 + 0.4 * r.w), rise), 0.17, w));
    float x = abs(p.x - aspect * 0.55);
    float peak = min(0.6, 0.72 - x * 0.62 - 0.12 * sqrt(max(x, 0.0)));
    float mountain = adFill((p.y - peak) * 0.8, w);
    float snow = step(0.0, p.y - 0.43 - 0.035 * abs(fract(p.x * 9.0) - 0.5) * 2.0);
    c = mix(c, mix(vec3(0.02, 0.03, 0.14), AD_WHITE, snow), mountain);
    float hills = 0.17 + 0.05 * sin(p.x * 5.0 + r.z * 9.0) + 0.025 * sin(p.x * 13.0);
    c = mix(c, AD_DARK, adFill((p.y - hills) * 0.8, w));
    c = mix(c, AD_WHITE, adWord(p, vec2(aspect * 0.5, 0.86), 0.2, aspect * 0.9, name, fw));
    c = mix(c, AD_WHITE * 0.8, adPrint(p, vec2(aspect * 0.3, 0.085), aspect * 0.4, 0.028, r.w, fw));
  } else if (kind < 5.0) {
    // rings spreading from a record, over a row of level meters
    c = AD_DARK * 2.0;
    vec2 centre = vec2(aspect * mix(0.5, 0.3, wide), 0.55);
    float off = length(p - centre);
    float rings = train(off - t * 0.045, 0.13, 0.0, 0.035, w);
    c = mix(c, mix(a, b, smoothstep(0.2, 0.9, off)), rings * (1.0 - smoothstep(0.4, 1.1, off)));
    c = mix(c, a, adDisc(p, centre, 0.26, w));
    c = mix(c, AD_DARK, adDisc(p, centre, 0.09, w));
    c = mix(c, AD_WHITE, adDisc(p, centre, 0.022, w));
    float bar = floor(p.x / 0.09);
    float level = 0.06 + 0.17 * (0.5 + 0.5 * sin(t * 1.8 + bar * 1.9 + r.z * 9.0)) * (0.4 + hash11(bar + r.w * 31.0));
    c = mix(c, b, train(p.x, 0.09, 0.012, 0.072, fw.x) * span(p.y, 0.0, level, fw.y));
    vec2 line = mix(vec2(aspect * 0.5, 0.9), vec2(aspect * 0.73, 0.62), wide);
    c = mix(c, AD_WHITE, adWord(p, line, 0.2, mix(0.9, 0.48, wide) * aspect, name, fw));
    c = mix(c, b, wide * adBox(p, vec2(line.x, 0.45), vec2(aspect * 0.18, 0.016), 0.016, w));
  } else if (kind < 6.0) {
    // a grid of colour blocks with a shape in each
    vec2 cells = mix(vec2(2.0, 3.0), vec2(3.0, 2.0), wide);
    vec2 size = vec2(aspect, 1.0) / cells;
    vec2 cell = floor(p / size);
    vec2 q = p - (cell + 0.5) * size;
    float pick = hash21(cell + r.xy * 41.0);
    float n = cell.x + cell.y * cells.x;
    c = adTone(tone + n * 3.0);
    vec3 second = adInk(c);
    float s = min(size.x, size.y) * (0.3 + 0.025 * sin(t * 0.8 + pick * 6.0));
    float shape = pick < 0.25 ? length(q) - s
      : pick < 0.5 ? max(abs(q.x) * 0.87 + q.y * 0.5, -q.y) - s * 0.6
      : pick < 0.75 ? max(length(q) - s, -q.y)
      : abs(length(q) - s * 0.8) - s * 0.25;
    float hero = step(abs(n - floor(r.w * cells.x * cells.y)), 0.1);
    c = mix(c, mix(second, c * 0.4, 0.35), adFill(shape, w) * (1.0 - hero));
    c = mix(c, second, hero * adLetter(q, vec2(0.0), s * 2.6, r.z, fw));
    float gap = max(1.0 - train(p.x, size.x, 0.008, size.x - 0.008, fw.x), 1.0 - train(p.y, size.y, 0.008, size.y - 0.008, fw.y));
    c = mix(c, AD_WHITE, gap);
  } else {
    // one giant character over slanting stripes
    float stripes = train((p.x + p.y * 0.7) - t * 0.035, 0.34, 0.0, 0.15, w * 1.2);
    c = mix(a, a * 0.55 + b * 0.25, stripes);
    vec2 centre = vec2(aspect * mix(0.5, 0.3, wide), mix(0.58, 0.5, wide)) + 0.012 * drift;
    c = mix(c, AD_WHITE, adDisc(p, centre, 0.34, w));
    c = mix(c, a, adLetter(p, centre, 0.56, r.w, fw));
    vec2 line = mix(vec2(aspect * 0.5, 0.13), vec2(aspect * 0.72, 0.6), wide);
    float room = mix(0.92, 0.5, wide) * aspect;
    c = mix(c, AD_DARK, adBox(p, line, vec2(room * 0.5, 0.11), 0.02, w));
    c = mix(c, AD_WHITE, adWord(p, line, 0.17, room * 0.9, name, fw));
    c = mix(c, AD_WHITE, wide * adPrint(p, vec2(line.x - room * 0.4, 0.4), room * 0.8, 0.036, r.z, fw));
  }

  // wide screens carry a ticker of words along the bottom
  if (aspect > 1.3 && r.y > 0.45) {
    float bar = span(p.y, 0.0, 0.085, fw.y);
    float run = p.x + t * 0.05;
    float slot = floor(run / 0.3);
    float text = adWord(vec2(run - slot * 0.3, p.y), vec2(0.15, 0.043), 0.062, 0.27, floor(hash11(slot * 3.7 + r.x * 17.0) * ALL_WORDS), fw);
    c = mix(c, mix(AD_DARK, b, text), bar);
    c = mix(c, a, span(p.y, 0.085, 0.097, fw.y));
  }
  return c;
}

/* The advertisement showing now. Each holds for some seconds; the next one wipes across or cuts in. */
vec3 bigScreen(vec2 p, float aspect, float seed, float t, vec2 fw) {
  float hold = 5.0 + 3.0 * hash11(seed * 53.0 + 0.3);
  float clock = t / hold + seed * 29.0;
  float id = floor(clock);
  float since = fract(clock) * hold;
  float wipe = hash11(id * 1.7 + seed * 11.0) < 0.6 ? 0.45 : 0.0;
  float edge = since < wipe ? aspect * since / wipe : aspect + 1.0;
  // the one coming in left of the edge, the one before it right of it
  float shown = p.x < edge ? id : id - 1.0;
  float n = mod(shown, 64.0) + seed * 127.0;
  vec4 r = vec4(hash11(n * 1.31 + 0.7), hash11(n * 2.17 + 3.1), hash11(n * 0.73 + 5.9), hash11(n * 3.01 + 1.3));
  // in steps of three through the seven kinds, so that no screen shows the same kind twice running
  float kind = mod(shown * 3.0 + floor(seed * 97.0), 7.0);
  vec3 c = advert(p, aspect, kind, r, t - (shown - seed * 29.0) * hold, fw);
  return mix(c, AD_WHITE, span(p.x, edge - 0.025, edge, fw.x) * step(since, wipe));
}
`;

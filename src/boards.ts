/**
 * Lettering for the painted shopfront boards and billboards: everyday words, no names or brands,
 * rasterised into one small atlas that the facade shader samples.
 */
import { CanvasTexture, type Texture } from 'three';
import { FONT } from './signs';

/** Food and drink come first: the little counters use only those. */
const EATERY = ['居酒屋', 'ラーメン', '焼鳥', '寿司', '喫茶', '酒場', 'そば', '定食', '餃子', '食堂', 'うどん', '焼肉', 'BAR', 'COFFEE'];
const SHOPS = ['薬', 'カラオケ', '本', '靴', '眼鏡', '花', 'パン', '時計', '酒', '服'];
const WORDS = [...EATERY, ...SHOPS];

/** Words sit two to a row in cells four times as wide as they are tall. */
const CELL_HEIGHT = 64;
const CELL_WIDTH = CELL_HEIGHT * 4;
const ROWS = Math.ceil(WORDS.length / 2);

export const WORDS_GLSL = /* glsl */ `
#define EATERY_WORDS ${EATERY.length}.0
#define ALL_WORDS ${WORDS.length}.0
uniform sampler2D uWords;
/* -1 on walls whose u runs right to left, so that lettering reads the same way on every wall. */
float reading = 1.0;

/*
 * Coverage of a word at p, metres from the lower left corner of its box, which is h tall and 4h wide.
 * fw is the pixel footprint in the same metres.
 */
float word(vec2 p, float h, vec2 fw, float index) {
  vec2 q = p / vec2(h * 4.0, h);
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  if (reading < 0.0) q.x = 1.0 - q.x;
  vec2 cells = vec2(2.0, ${ROWS}.0);
  vec2 at = (vec2(mod(index, 2.0), cells.y - 1.0 - floor(index / 2.0)) + q) / cells;
  vec2 size = fw / (vec2(h * 4.0, h) * cells);
  return inside * textureGrad(uWords, at, vec2(size.x, 0.0), vec2(0.0, size.y)).r;
}
`;

export function createWordAtlas(anisotropy: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_WIDTH * 2;
  canvas.height = CELL_HEIGHT * ROWS;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${CELL_HEIGHT * 0.82}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  WORDS.forEach((text, i) => {
    ctx.fillText(text, ((i % 2) + 0.5) * CELL_WIDTH, (Math.floor(i / 2) + 0.52) * CELL_HEIGHT, CELL_WIDTH - 16);
  });
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = anisotropy;
  return texture;
}

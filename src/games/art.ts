import onigiri from './art/onigiri.webp';
import egg from './art/egg.webp';
import plum from './art/plum.webp';
import beans from './art/beans.webp';
import shrimp from './art/shrimp.webp';
import aubergine from './art/aubergine.webp';
import chrysanthemum from './art/chrysanthemum.webp';
import willow from './art/willow.webp';
import peony from './art/peony.webp';
import starArt from './art/star.webp';
import ringArt from './art/ring.webp';
import pinwheel from './art/pinwheel.webp';

export { default as bentoCover } from './art/bento.webp';
export { default as fireworksCover } from './art/fireworks.webp';
export { default as trainCover } from './art/train.webp';
export { default as highRiseCover } from './art/high-rise.webp';
export { default as ticketsCover } from './art/tickets.webp';
export { default as numbersCover } from './art/sudoku.webp';

/** The order of the foods is also the order they appear in Bento Box. */
export const FOOD = { onigiri, egg, plum, beans, shrimp, aubergine };

/** The original 40-unit board coordinates also place the chopsticks and wasabi over a food. */
export function pieceImage(url: string, overlay = ''): string {
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><image href="${url}" width="40" height="40"/>${overlay}</svg>`;
}

type Throw = readonly [vx: number, vy: number, fall?: number];
const ring = (count: number, speed: number, turn = 0): Throw[] =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * Math.PI * 2;
    return [Math.cos(a) * speed, Math.sin(a) * speed];
  });
const star = Array.from({ length: 10 }, (_, i) => {
  const [a, r] = [(i / 10) * Math.PI * 2 - Math.PI / 2, i % 2 ? 5.4 : 13];
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});
const starThrows: Throw[] = star.flatMap(([x, y], i) => {
  const [u, v] = star[(i + 1) % 10];
  return [0, 0.33, 0.66].map((t): Throw => [(x + (u - x) * t) / 3.6, (y + (v - y) * t) / 3.6]);
});
/** The shells of Fireworks: how each looks on the board, and how it opens in the sky. */
export const SHELLS: readonly { colour: string; art: string; throws: Throw[] }[] = [
  { colour: '#ffcf4d', art: chrysanthemum, throws: [...ring(26, 3.4), ...ring(18, 2)] },
  {
    colour: '#7ee06a',
    art: willow,
    throws: Array.from({ length: 24 }, (_, i): Throw => [((i % 12) - 5.5) * 0.5, -2.4 - (i % 5) * 0.3, 0.00042]),
  },
  {
    colour: '#ff7fb0',
    art: peony,
    throws: [...ring(16, 3.2), ...ring(16, 2.9, 0.5), ...ring(10, 1.5)],
  },
  {
    colour: '#6fb7ff',
    art: starArt,
    throws: starThrows,
  },
  {
    colour: '#c79bff',
    art: ringArt,
    throws: [...ring(34, 3.3), ...ring(8, 0.7)],
  },
  {
    colour: '#ff8a4a',
    art: pinwheel,
    throws: Array.from({ length: 32 }, (_, i): Throw => {
      const a = ((i % 4) / 4) * Math.PI * 2 + (i >> 2) * 0.2;
      return [Math.cos(a) * (1 + (i >> 2) * 0.36), Math.sin(a) * (1 + (i >> 2) * 0.36)];
    }),
  },
];

/** Roofs along the far bank, as parts of the width and height. */
const ROOFS = [
  [0, 0.1],
  [0.06, 0.16],
  [0.13, 0.11],
  [0.19, 0.2],
  [0.25, 0.13],
  [0.33, 0.17],
  [0.4, 0.09],
  [0.52, 0.14],
  [0.58, 0.22],
  [0.65, 0.12],
  [0.72, 0.18],
  [0.8, 0.1],
  [0.86, 0.15],
  [0.94, 0.2],
  [1, 0],
];
function roofs(g: CanvasRenderingContext2D, w: number, base: number, tall: number, colour: string): void {
  g.fillStyle = colour;
  ROOFS.slice(0, -1).forEach(([x, up], i) => g.fillRect(x * w, base - up * tall, (ROOFS[i + 1][0] - x) * w + 1, up * tall));
}
/** A lattice tower on its feet at `x`. */
function tower(g: CanvasRenderingContext2D, x: number, base: number, tall: number, colour: string): void {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(x - tall * 0.2, base);
  g.quadraticCurveTo(x - tall * 0.04, base - tall * 0.4, x - 1, base - tall);
  g.lineTo(x + 1, base - tall);
  g.quadraticCurveTo(x + tall * 0.04, base - tall * 0.4, x + tall * 0.2, base);
  g.fill();
  g.fillRect(x - tall * 0.085, base - tall * 0.42, tall * 0.17, tall * 0.055);
}

/** The far bank is right over the board, or lower with the board `beside` the sky. */
export function skyline(g: CanvasRenderingContext2D, w: number, h: number, beside: boolean): void {
  const base = beside ? h * 0.8 : h - Math.min(h * 0.74, w - 16) - 34;
  const sky = g.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, '#0a0f2c');
  sky.addColorStop(1, '#43408c');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  roofs(g, w, base, Math.min(190, h * 0.45), '#0b1030');
  tower(g, w * (beside ? 0.12 : 0.46), base, Math.min(110, base * 0.68), '#0b1030');
  g.fillStyle = '#ffe9a0';
  for (let i = 0; i < 46; i++) g.fillRect(((i * 97) % 100) * 0.01 * w, base - 3 - ((i * 53) % 13), 2, 2);
  g.fillStyle = '#111a4a';
  g.fillRect(0, base, w, h - base);
}

export function dusk(g: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#5d6fa8');
  sky.addColorStop(0.55, '#e9a077');
  sky.addColorStop(1, '#f7cf8e');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  roofs(g, w, h, h * 1.5, '#a5637a');
  roofs(g, w * 1.3, h, h * 0.8, '#6e4468');
}

/** The letting agent's floor plan of an apartment, as SVG, drawn from the layout the room itself is built from. */
import type { FurnitureKind, Layout } from './apartments';
import { t } from './language';

/** Pieces too small, or too low, to be on a plan. */
const LEFT_OUT: ReadonlySet<FurnitureKind> = new Set(['chair', 'lamp', 'plant', 'rug', 'table']);
const FILL: Partial<Record<FurnitureKind, string>> = { bath: '#cfe3ea', bed: '#f0d9c4', screen: '#5b4a3a' };
const INK = '#1b1d22';
const WALL = 0.14;

/** From above with the window at the top, so that x runs to the left as it does for someone at the back of the room. */
export function floorPlan({ size, window: [w0, w1], door: [d0, d1], furniture }: Layout): string {
  const [width, depth] = size;
  const half = width / 2;
  const rect = (x0: number, x1: number, z0: number, z1: number, fill: string, stroke = 0.03): string =>
    `<rect x="${(half - x1).toFixed(2)}" y="${(-z1).toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(z1 - z0).toFixed(2)}" fill="${fill}" stroke="${INK}" stroke-width="${stroke}"/>`;
  const label = (text: string, x: number, z: number): string =>
    `<text x="${(half - x).toFixed(2)}" y="${(-z).toFixed(2)}" text-anchor="middle" dominant-baseline="middle">${text}</text>`;

  const bath = furniture.find(({ kind }) => kind === 'bath')?.at;
  const pieces = furniture.filter(({ kind }) => !LEFT_OUT.has(kind)).map(({ kind, at }) => rect(...at, FILL[kind] ?? '#e6dfcf'));
  const leaf = d1 - d0;
  // the door opens inwards, a quarter turn about its left side
  const hinge = half - d1;
  const door =
    `<path d="M${hinge.toFixed(2)} ${depth.toFixed(2)}V${(depth - leaf).toFixed(2)}A${leaf.toFixed(2)} ${leaf.toFixed(2)} 0 0 1 ` +
    `${(hinge + leaf).toFixed(2)} ${depth.toFixed(2)}" fill="none" stroke="${INK}" stroke-width="0.04"/>`;
  const line = (x0: number, x1: number, y: number, colour: string, thick: number): string =>
    `<path d="M${(half - x1).toFixed(2)} ${y.toFixed(2)}H${(half - x0).toFixed(2)}" stroke="${colour}" stroke-width="${thick}"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-WALL} ${-WALL} ${(width + 2 * WALL).toFixed(2)} ${(depth + 2 * WALL).toFixed(2)}" ` +
    `role="img" aria-label="${t(['間取り図', 'Floor plan', '平面圖'])}" font-size="0.34" font-family="var(--text)" fill="${INK}">` +
    `<rect x="${-WALL / 2}" y="${-WALL / 2}" width="${width + WALL}" height="${depth + WALL}" fill="#fffdf6" stroke="${INK}" stroke-width="${WALL}"/>` +
    pieces.join('') +
    line(w0, w1, -WALL / 2, '#4aa3c4', WALL * 0.8) +
    line(d0, d1, depth + WALL / 2, '#fffdf6', WALL * 1.1) +
    door +
    (bath ? label(t(['浴室', 'Bath', '浴室']), (bath[0] + bath[1]) / 2, (bath[2] + bath[3]) / 2) : '') +
    label(t(['玄関', 'Door', '玄關']), (d0 + d1) / 2, -depth + leaf + 0.25) +
    '</svg>'
  );
}

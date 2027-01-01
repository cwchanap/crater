/** The boards with words inside the stores (docs/stores.md): all of a kind's as one mesh, lettered onto one canvas. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { beforeToneMapping } from './filmic';
import { FONT } from './signs';
import type { StoreLabel } from './world';

/** Pixels: per metre of board unless told otherwise, across the canvas, and between two boards on it. */
const DENSITY = 170;
const WIDTH = 1024;
const GAP = 4;
/** How bright white comes out: lit like the paint round it. */
const BRIGHTNESS = 0.72;

interface Art {
  label: StoreLabel;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Boards that look the same share their artwork: rows of them from the top of the canvas down. */
function arrange(labels: readonly StoreLabel[], density: number): { arts: Map<string, Art>; height: number } {
  const arts = new Map<string, Art>();
  let [x, y, row] = [0, 0, 0];
  for (const label of [...labels].sort((a, b) => b.h - a.h)) {
    const key = keyOf(label);
    if (arts.has(key)) continue;
    const w = Math.min(Math.round(label.w * density), WIDTH);
    const h = Math.round(label.h * density);
    if (x + w > WIDTH) [x, y] = [0, y + row + GAP];
    if (x === 0) row = h;
    arts.set(key, { label, x, y, w, h });
    x += w + GAP;
  }
  return { arts, height: y + row };
}

const keyOf = ({ t, w, h, bg, fg }: StoreLabel): string => [t, w, h, bg, fg].join('|');

const toned = (hex: string): string => beforeToneMapping(new Color(hex).multiplyScalar(BRIGHTNESS)).getStyle();

function letter(ctx: CanvasRenderingContext2D, { label, x, y, w, h }: Art): void {
  const lines = label.t.split('\n');
  ctx.fillStyle = toned(label.fg);
  ctx.fillRect(x, y, w, h);
  const line = Math.max(3, Math.min(w, h) * 0.045);
  ctx.fillStyle = toned(label.bg);
  ctx.fillRect(x + line, y + line, w - line * 2, h - line * 2);
  ctx.fillStyle = toned(label.fg);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 100px ${FONT}`;
  const widest = Math.max(...lines.map((text) => ctx.measureText(text).width)) / 100;
  const pitch = (h * 0.86) / lines.length;
  const size = Math.min(pitch * 0.96, (w * 0.88) / widest);
  ctx.font = `900 ${size}px ${FONT}`;
  lines.forEach((text, i) => ctx.fillText(text, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * pitch + size * 0.04));
}

/** Null if there are none. Both sides of a board can be read. */
export function storeLabels(
  labels: readonly StoreLabel[],
  anisotropy: number,
  density = DENSITY,
): { geometry: BufferGeometry; material: MeshBasicMaterial } | null {
  if (!labels.length) return null;
  const { arts, height } = arrange(labels, density);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  for (const art of arts.values()) letter(ctx, art);

  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const label of labels) {
    const art = arts.get(keyOf(label))!;
    const yaw = (label.yaw * Math.PI) / 180;
    for (const way of [1, -1]) {
      // the direction of reading, as seen from this side
      const [ux, uz] = [(Math.cos(yaw) * label.w * way) / 2, (-Math.sin(yaw) * label.w * way) / 2];
      const first = position.length / 3;
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        position.push(label.x + ux * s, label.y + (label.h / 2) * t, label.z + uz * s);
        uv.push((art.x + (art.w * (s + 1)) / 2) / WIDTH, 1 - (art.y + (art.h * (1 - t)) / 2) / height);
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = anisotropy;
  // over the paint they lie on, which is itself drawn nearer (stores.ts)
  const material = new MeshBasicMaterial({ map, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -24 });
  return { geometry, material };
}

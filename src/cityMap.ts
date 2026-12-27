/**
 * The city from above, in pieces: the tiles of each section, from its one picture. A single picture for all of it would be
 * more than a phone can paint, and grow with every district.
 */
import { SRGBColorSpace, Texture, LinearFilter, type Vector4 } from 'three';
import type { Bounds } from './collision';

export interface Piece {
  bounds: Bounds;
  /** Pixels, of which the piece is the part `at`: its west and north edges, width and depth. */
  image: CanvasImageSource;
  at: readonly [x: number, y: number, width: number, height: number];
}

/** m across the part of the light map that is held round the player, and how far they go before it is painted anew. */
const HELD = 4096;
const STRAY = 500;

export class CityMap {
  constructor(private readonly pieces: readonly Piece[]) {}

  /** Paints what lies round a canvas's part of the city, with (x, z) at its origin and `scale` pixels to the metre. */
  draw(ctx: CanvasRenderingContext2D, x: number, z: number, scale: number, reach = Infinity): void {
    // half a pixel over its edges, or the ground colour would show between two pieces on a turned map
    const over = this.pieces.length > 1 ? 0.5 / scale : 0;
    for (const { bounds, image, at } of this.pieces) {
      const west = bounds.minX - over - x;
      const north = bounds.minZ - over - z;
      const width = bounds.maxX - bounds.minX + 2 * over;
      const depth = bounds.maxZ - bounds.minZ + 2 * over;
      if (west > reach || north > reach || west + width < -reach || north + depth < -reach) continue;
      ctx.drawImage(image, ...at, west * scale, north * scale, width * scale, depth * scale);
    }
  }
}

/** The light map as the shaders read it: a square of it round the player, dark at its rim and beyond. */
export class GlowWindow {
  readonly texture: Texture;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private x = Infinity;
  private z = Infinity;

  constructor(
    private readonly map: CityMap,
    private readonly metresPerPixel: number,
  ) {
    this.canvas.width = this.canvas.height = HELD / metresPerPixel;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new Texture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = LinearFilter;
  }

  /** Keeps the square round (x, z), and `rect` with it: its west and north edges, and one over its width and depth. */
  follow(x: number, z: number, rect: Vector4): void {
    if (Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) < STRAY) return;
    this.x = x;
    this.z = z;
    const { ctx, metresPerPixel } = this;
    const size = this.canvas.width;
    const west = x - HELD / 2;
    const north = z - HELD / 2;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    this.map.draw(ctx, west, north, 1 / metresPerPixel, HELD);
    // what lies outside takes the colour of the rim
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, size, size);
    this.texture.needsUpdate = true;
    rect.set(west, north, 1 / HELD, 1 / HELD);
  }
}

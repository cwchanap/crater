/**
 * The city from above, in pieces: the tiles of each section, from its one picture. A single picture for all of it would be
 * more than a phone can paint, and grow with every district. A section's is fetched when its ground first comes into view.
 */
import { SRGBColorSpace, Texture, LinearFilter, type Vector4 } from 'three';
import type { Bounds } from './collision';

export type Picture = ImageBitmap | HTMLCanvasElement;

export interface Sheet {
  /** What its picture shows. */
  bounds: Bounds;
  /** Its own ground in that: what is blank in the picture is another section's. */
  tiles: readonly Bounds[];
  /** Its picture, or how to fetch it. */
  picture: Picture | (() => Promise<Picture>);
}

/** m across the part of the light map that is held round the player, and how far they go before it is painted anew. */
const HELD = 4096;
const STRAY = 500;
/** ms until a picture that could not be fetched is asked for again. */
const RETRY = 5000;

const within = (b: Bounds, x: number, z: number, reach: number): boolean =>
  b.minX - x <= reach && b.minZ - z <= reach && b.maxX - x >= -reach && b.maxZ - z >= -reach;

export class CityMap {
  /** What has been fetched, or null while it is on its way. */
  private readonly fetched = new Map<Sheet, Picture | null>();
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly sheets: readonly Sheet[]) {}

  /**
   * `listener` is told when to draw again what was drawn without a picture: once that has come in, or, if it could not be
   * fetched, once drawing asks for it again.
   */
  onLoad(listener: () => void): void {
    this.listeners.push(listener);
  }

  /**
   * Paints what lies up to `reach` metres from (x, z), which is at the context's origin, with `scale` pixels to the metre. What
   * is not there yet is left out, and fetched.
   */
  draw(ctx: CanvasRenderingContext2D, x: number, z: number, scale: number, reach = Infinity): void {
    // half a pixel over its edges, or the ground colour would show between two pieces on a turned map
    const over = this.sheets.length > 1 ? 0.5 / scale : 0;
    for (const sheet of this.sheets) {
      const near = sheet.tiles.filter((tile) => within(tile, x, z, reach));
      const picture = near.length ? this.pictureOf(sheet) : null;
      if (!picture) continue;
      const { minX, minZ, maxX, maxZ } = sheet.bounds;
      const across = picture.width / (maxX - minX);
      const down = picture.height / (maxZ - minZ);
      for (const b of near) {
        const [width, depth] = [b.maxX - b.minX, b.maxZ - b.minZ];
        const from = [(b.minX - minX) * across, (b.minZ - minZ) * down, width * across, depth * down] as const;
        ctx.drawImage(
          picture,
          ...from,
          (b.minX - over - x) * scale,
          (b.minZ - over - z) * scale,
          (width + 2 * over) * scale,
          (depth + 2 * over) * scale,
        );
      }
    }
  }

  /** Lets go of the pictures of what is further than that from (x, z). */
  release(x: number, z: number, reach: number): void {
    for (const [sheet, picture] of this.fetched) {
      if (!picture || sheet.tiles.some((tile) => within(tile, x, z, reach))) continue;
      if ('close' in picture) picture.close();
      this.fetched.delete(sheet);
    }
  }

  private pictureOf(sheet: Sheet): Picture | null {
    const { picture } = sheet;
    if (typeof picture !== 'function') return picture;
    const have = this.fetched.get(sheet);
    if (have !== undefined) return have;
    this.fetched.set(sheet, null);
    picture().then(
      (loaded) => {
        this.fetched.set(sheet, loaded);
        this.tell();
      },
      () =>
        setTimeout(() => {
          this.fetched.delete(sheet);
          this.tell();
        }, RETRY),
    );
    return null;
  }

  private tell(): void {
    for (const listener of this.listeners) listener();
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
    map.onLoad(() => (this.x = Infinity));
  }

  /** Keeps the square round (x, z), and `rect` with it: its west and north edges, and one over its width and depth. */
  follow(x: number, z: number, rect: Vector4): void {
    if (Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) < STRAY) return;
    this.x = x;
    this.z = z;
    const { ctx, map, metresPerPixel } = this;
    const size = this.canvas.width;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    map.draw(ctx, x, z, 1 / metresPerPixel, HELD / 2);
    ctx.restore();
    map.release(x, z, HELD);
    // what lies outside takes the colour of the rim
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, size, size);
    this.texture.needsUpdate = true;
    rect.set(x - HELD / 2, z - HELD / 2, 1 / HELD, 1 / HELD);
  }
}

import { LinearFilter, SRGBColorSpace, Vector4 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { CityMap, GlowWindow } from '../src/cityMap';
import { FakeContext } from './canvas.fixture';

afterEach(() => vi.unstubAllGlobals());

it('holds the light map round the player and paints it anew only once they are far off', () => {
  let ctx!: FakeContext;
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext() {
        return (ctx = new FakeContext(this as unknown as HTMLCanvasElement));
      },
    }),
  });
  const image = {} as ImageBitmap;
  const piece = (minX: number) => ({ bounds: { minX, minZ: 0, maxX: minX + 1000, maxZ: 1000 }, image, at: [0, 0, 250, 250] as const });
  const glow = new GlowWindow(new CityMap([piece(0), piece(9000)]), 4);
  const rect = new Vector4();
  glow.follow(500, 500, rect);
  expect(ctx.of('drawImage')).toHaveLength(1);
  // the west edge of the map lies where the shaders look for it
  const [, left, , width] = ctx.of('drawImage')[0].args as number[];
  const seen = (left + 0.5) / 1024;
  expect((0 - rect.x) * rect.z).toBeCloseTo(seen, 5);
  expect(width).toBe(1000 / 4 + 1);

  // as the shaders sample it: in sRGB, the north row first, unmipped
  const { colorSpace, flipY, generateMipmaps, minFilter } = glow.texture;
  expect([colorSpace, flipY, generateMipmaps, minFilter]).toEqual([SRGBColorSpace, false, false, LinearFilter]);

  const { version } = glow.texture;
  glow.follow(900, 100, rect);
  expect(glow.texture.version).toBe(version);
  glow.follow(9500, 500, rect);
  expect(glow.texture.version).toBeGreaterThan(version);
  expect(ctx.of('drawImage')).toHaveLength(2);
  expect(rect.x).toBe(9500 - 2048);
});

import { LinearFilter, SRGBColorSpace, Vector4 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap, GlowWindow, type Picture, type Sheet } from '../src/cityMap';
import { FakeContext } from './canvas.fixture';

const image = () => ({ width: 250, height: 250, close: vi.fn() });
/** A square kilometre from `minX` on, at four metres to the pixel. */
const sheet = (minX: number, picture: unknown = image()): Sheet => {
  const bounds = { minX, minZ: 0, maxX: minX + 1000, maxZ: 1000 };
  return { bounds, tiles: [bounds], picture: picture as Sheet['picture'] };
};
/** What `map` paints of a circle round (x, z). */
const drawn = (map: CityMap, x: number, z: number, reach?: number): unknown[] => {
  const ctx = new FakeContext({} as HTMLCanvasElement);
  map.draw(ctx as unknown as CanvasRenderingContext2D, x, z, 1, reach);
  return ctx.of('drawImage').map(({ args }) => args[0]);
};

afterEach(() => vi.unstubAllGlobals());

describe('the walks through the districts', () => {
  const walks = [
    [0, 0, 400, 0, 400, 300],
    [9000, 0, 9500, 0],
  ];
  const walked = (x: number, z: number, scale: number, ...more: number[]) => {
    const ctx = new FakeContext({} as HTMLCanvasElement);
    new CityMap([], walks).drawRoutes(ctx as unknown as CanvasRenderingContext2D, x, z, scale, ...more);
    return { from: ctx.of('moveTo').map(({ args }) => args), to: ctx.of('lineTo').map(({ args }) => args), wide: ctx.lineWidth };
  };

  it('are lines round the middle of the view, those in reach of it', () => {
    expect(walked(100, 50, 0.5, 200)).toEqual({
      from: [[-50, -25]],
      to: [
        [150, -25],
        [150, 125],
      ],
      wide: 3,
    });
    expect(walked(0, 0, 1).from).toHaveLength(2);
    expect(walked(4500, 0, 1, 200).from).toEqual([]);
  });

  it('are as wide as a street, but from afar no thinner than asked', () => {
    expect(walked(0, 0, 2, 100, 2).wide).toBe(12);
    expect(walked(0, 0, 0.1, 100, 2).wide).toBe(2);
  });
});

describe('the map of a section', () => {
  it('keeps the matching part of the overview under Places until the detailed streets arrive', async () => {
    const ctx = new FakeContext({} as HTMLCanvasElement);
    const wide = image();
    const streets = image();
    const overview = sheet(0, async () => wide);
    const detail = { ...sheet(0, async () => streets), overview };
    detail.bounds = { ...detail.bounds, minX: 500 };
    detail.tiles = [detail.bounds];
    const map = new CityMap([detail]);
    const draw = (scale: number) => map.draw(ctx as unknown as CanvasRenderingContext2D, 750, 500, scale, 200, 'places');
    draw(0.125);
    await Promise.resolve();
    draw(0.125);
    draw(1);
    expect(ctx.of('drawImage').map(({ args, from }) => [args[0], from])).toEqual([
      [wide, [0, 0, 250, 250]],
      [wide, [125, 0, 125, 250]],
    ]);
    await Promise.resolve();
    draw(1);
    expect(ctx.of('drawImage').at(-1)?.args[0]).toBe(streets);
    expect(wide.close).not.toHaveBeenCalled();
    map.hide('places');
    expect(wide.close).toHaveBeenCalledOnce();
    expect(streets.close).toHaveBeenCalledOnce();
  });

  it('discards a late picture after the last viewer leaves without scheduling another draw', async () => {
    const ctx = new FakeContext({} as HTMLCanvasElement) as unknown as CanvasRenderingContext2D;
    const late = image();
    const map = new CityMap([sheet(0, async () => late)]);
    const draw = vi.fn();
    map.onLoad(draw);
    map.draw(ctx, 500, 500, 1, 200, 'bikes');
    map.draw(ctx, 500, 500, 1, 200, 'places');
    map.hide('bikes');
    map.hide('places');
    await Promise.resolve();
    expect(late.close).toHaveBeenCalledOnce();
    expect(draw).not.toHaveBeenCalled();
  });

  it('drops the places scrolled past and keeps the street under the player', async () => {
    const ctx = new FakeContext({} as HTMLCanvasElement) as unknown as CanvasRenderingContext2D;
    const home = image();
    const first = { width: 100, height: 100 };
    const next = image();
    const load = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(image());
    const map = new CityMap([sheet(0, async () => home), sheet(5000, load), sheet(9000, async () => next)]);
    const draw = (x: number) => map.draw(ctx, x, 500, 1, 300, 'places');
    map.draw(ctx, 500, 500, 1, 300, 'minimap');
    draw(5500);
    await Promise.resolve();
    draw(9500);
    expect(first.width).toBe(0);
    await Promise.resolve();
    map.hide('places');
    expect(next.close).toHaveBeenCalledOnce();
    expect(home.close).not.toHaveBeenCalled();
    draw(5500);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('is fetched once, when its ground first comes into view, and those who drew without it are told', async () => {
    const [near, far] = [vi.fn(async () => image() as unknown as Picture), vi.fn(async () => image() as unknown as Picture)];
    const map = new CityMap([sheet(0, near), sheet(9000, far)]);
    const told = vi.fn();
    map.onLoad(told);
    expect(drawn(map, -300, 500, 200)).toEqual([]);
    expect(near).not.toHaveBeenCalled();
    expect(drawn(map, -300, 500, 400)).toEqual([]);
    drawn(map, 100, 500, 400);
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
    expect(near).toHaveBeenCalledTimes(1);
    expect(drawn(map, 100, 500, 400)).toEqual([await near.mock.results[0].value]);
    expect(far).not.toHaveBeenCalled();
  });

  it('comes in by itself some time after it could not be fetched, for who only draws when told to', async () => {
    vi.useFakeTimers();
    try {
      const fetched = vi.fn<() => Promise<Picture>>().mockRejectedValueOnce(new Error('offline'));
      const picture = image() as unknown as Picture;
      fetched.mockResolvedValue(picture);
      const map = new CityMap([sheet(0, fetched)]);
      const shown: unknown[][] = [];
      map.onLoad(() => shown.push(drawn(map, 0, 0)));
      drawn(map, 0, 0);
      await vi.advanceTimersByTimeAsync(1000);
      // asking again at once is of no use
      expect(drawn(map, 0, 0)).toEqual([]);
      expect(fetched).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetched).toHaveBeenCalledTimes(2);
      expect(shown).toEqual([[], [picture]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is let go of once one is far from it, but for one that was there from the start', async () => {
    const [first, second, own] = [image(), image(), image()];
    const fetched = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const map = new CityMap([sheet(0, own), sheet(1000, fetched)]);
    const told = vi.fn();
    map.onLoad(told);
    drawn(map, 0, 0);
    // nothing to let go of while it is on its way
    map.release(9000, 0, 1000);
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
    map.release(1000, 0, 1000);
    expect(first.close).not.toHaveBeenCalled();
    map.release(9000, 0, 1000);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(own.close).not.toHaveBeenCalled();
    expect(drawn(map, 0, 0)).toEqual([own]);
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(2));
    expect(drawn(map, 0, 0)).toEqual([own, second]);
  });
});

describe('the light map round the player', () => {
  let ctx: FakeContext;
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext() {
          return (ctx = new FakeContext(this as unknown as HTMLCanvasElement));
        },
      }),
    });
  });

  it('is painted anew only once they are far off', () => {
    const glow = new GlowWindow(new CityMap([sheet(0), sheet(9000)]), 4);
    const rect = new Vector4();
    glow.follow(500, 500, rect);
    expect(ctx.of('drawImage')).toHaveLength(1);
    // the west edge of the map lies where the shaders look for it
    const [left] = ctx.of('drawImage')[0].at;
    const seen = (left + 0.5) / 1024;
    expect((0 - rect.x) * rect.z).toBeCloseTo(seen, 5);
    expect(ctx.of('drawImage')[0].args[3]).toBe(1000 / 4 + 1);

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

  it('is painted anew when the lights of a section come in, and lets go of those far behind', async () => {
    const [west, east] = [image(), image()];
    const glow = new GlowWindow(new CityMap([sheet(0, async () => west), sheet(9000, async () => east)]), 4);
    const rect = new Vector4();
    const { version } = glow.texture;
    glow.follow(500, 500, rect);
    expect(ctx.of('drawImage')).toHaveLength(0);
    await Promise.resolve();
    glow.follow(501, 500, rect);
    expect(ctx.of('drawImage')).toHaveLength(1);
    expect(glow.texture.version).toBeGreaterThan(version + 1);
    glow.follow(4000, 500, rect);
    expect(west.close).not.toHaveBeenCalled();
    glow.follow(9500, 500, rect);
    expect(west.close).toHaveBeenCalledTimes(1);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { tileAt, tileDistance, tileGrid, Tiles, tilesWithin, type TileGrid } from '../src/tiles';

/** A row of eight 100 m squares from x = 0, named 0_0 to 7_0. */
const grid: TileGrid = { minX: 0, minZ: 0, size: 100, columns: 8, rows: 1, names: Array.from({ length: 8 }, (_, i) => `${i}_0`) };
const RANGE = { near: 150, far: 250 };
const PARTS = 3;

/** Lets resolved downloads be seen. */
const soon = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** A host whose downloads end when the test says so, and on whose clock putting up a part takes `partMs`. */
function setup(partMs = 0) {
  const waiting = new Map<string, { done(): void; fail(): void }>();
  const asked: string[] = [];
  const up = new Map<string, number>();
  const hidden: string[] = [];
  let time = 0;
  const tiles = new Tiles<number>(
    grid,
    RANGE,
    {
      load(name) {
        asked.push(name);
        return new Promise((resolve, reject) => {
          waiting.set(name, { done: () => resolve(PARTS), fail: () => reject(new Error('gone')) });
        });
      },
      *show(name, parts) {
        for (let i = 1; i <= parts; i++) {
          if (i > 1) yield;
          up.set(name, i);
          time += partMs;
        }
      },
      hide(name) {
        hidden.push(name);
        up.delete(name);
      },
    },
    () => time,
  );
  return {
    tiles,
    asked,
    up,
    hidden,
    wait: (ms: number) => (time += ms),
    async finish(...names: string[]) {
      for (const name of names.length ? names : [...waiting.keys()]) {
        waiting.get(name)?.done();
        waiting.delete(name);
      }
      await soon();
    },
    async fail(name: string) {
      waiting.get(name)?.fail();
      waiting.delete(name);
      await soon();
    },
  };
}

/** Parts put up since the last look. */
const parts = (up: Map<string, number>): number => [...up.values()].reduce((s, n) => s + n, 0);

afterEach(() => vi.restoreAllMocks());

describe('the grid', () => {
  it('measures to the square of a tile, not to its middle', () => {
    expect(tileDistance(grid, '2_0', 250, 50)).toBe(0);
    expect(tileDistance(grid, '2_0', 190, 50)).toBe(10);
    expect(tileDistance(grid, '2_0', 330, 140)).toBeCloseTo(50);
  });

  it('lists the tiles within a distance, nearest first', () => {
    expect(tilesWithin(grid, 260, 50, 150)).toEqual(['2_0', '3_0', '1_0', '4_0']);
  });

  it('names the square a point is in, counting from the corner of the bounds', () => {
    const at = tileGrid({ bounds: { minX: -1000, maxX: 0, minZ: -500, maxZ: 500 }, tiles: { size: 500, names: [] } });
    expect(tileAt(at, -999, -499)).toBe('0_0');
    expect(tileAt(at, -1, 1)).toBe('1_1');
  });

  it('gives a point on the far edge or outside the bounds the nearest square', () => {
    const at = tileGrid({ bounds: { minX: -1000, maxX: 0, minZ: -500, maxZ: 400 }, tiles: { size: 500, names: [] } });
    expect(tileAt(at, 0, 400)).toBe('1_1');
    expect(tileAt(at, 3, 520)).toBe('1_1');
    expect(tileAt(at, -1001, -700)).toBe('0_0');
  });

  it('names the strip a point is in, wherever it lies across the squares, and on a shared edge the first', () => {
    const strips = {
      long: { minX: 130, maxX: 870, minZ: -40, maxZ: 60 },
      beside: { minX: 870, maxX: 1000, minZ: -40, maxZ: 60 },
    };
    const at = tileGrid({ bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100 }, tiles: { size: 100, names: [], strips } });
    for (const x of [130, 200, 550, 869]) for (const z of [-40, 0, 60]) expect(tileAt(at, x, z)).toBe('long');
    expect(tileAt(at, 870, 0)).toBe('long');
    expect(tileAt(at, 1000, 60)).toBe('beside');
    expect(tileAt(at, 129, 0)).toBe('0_0');
    expect(tileAt(at, 500, 61)).toBe('0_0');
  });
});

describe('which tiles are there', () => {
  it('asks for those in range, nearest first and three at a time', async () => {
    const { tiles, asked, finish } = setup();
    tiles.update(260, 50);
    expect(asked).toEqual(['2_0', '3_0', '1_0']);
    await finish('3_0');
    expect(asked).toEqual(['2_0', '3_0', '1_0', '4_0']);
  });

  it('puts a tile up one part at each update', async () => {
    const { tiles, up, finish } = setup();
    tiles.update(260, 50);
    await finish();
    for (let step = 1; step <= 7; step++) {
      tiles.update(260, 50);
      expect(parts(up)).toBe(step);
    }
    expect(tiles.names).toEqual(['2_0', '3_0']);
    expect(tiles.busy).toBe(true);
  });

  it('with time to spare puts up part after part until it is spent', async () => {
    const { tiles, up, finish } = setup(4);
    tiles.update(260, 50);
    await finish();
    // the third part begins 8 ms in and ends after the 10 are up
    expect(tiles.update(260, 50, 10)).toBe(true);
    expect(parts(up)).toBe(3);
    tiles.update(260, 50, 10);
    expect(parts(up)).toBe(6);
  });

  it('with time to spare puts up all that has arrived, and does not wait for what has not', async () => {
    const { tiles, up, finish } = setup();
    expect(tiles.update(260, 50)).toBe(false);
    await finish('2_0', '3_0');
    tiles.update(260, 50, 1000);
    expect(parts(up)).toBe(2 * PARTS);
    expect(tiles.names).toEqual(['2_0', '3_0']);
    // two more are still being downloaded
    expect(tiles.busy).toBe(true);
    expect(tiles.update(260, 50, 1000)).toBe(false);
  });

  it('says when everything within a distance is in', async () => {
    const { tiles, finish } = setup();
    tiles.update(260, 50);
    expect(tiles.isIn(260, 50, 30)).toBe(false);
    await finish();
    for (let i = 0; i < PARTS; i++) tiles.update(260, 50);
    expect(tiles.isIn(260, 50, 30)).toBe(true);
    expect(tiles.isIn(260, 50, 150)).toBe(false);
    for (let i = 0; i < 4 * PARTS; i++) {
      await finish();
      tiles.update(260, 50);
    }
    expect(tiles.isIn(260, 50, 150)).toBe(true);
    expect(tiles.busy).toBe(false);
  });

  it('keeps a tile until it is further than the far range', async () => {
    const { tiles, hidden, finish } = setup();
    tiles.update(40, 50);
    await finish();
    for (let i = 0; i < 2 * PARTS; i++) tiles.update(40, 50);
    expect(tiles.names).toEqual(['0_0', '1_0']);
    // beyond the near range of 0_0, short of the far one
    tiles.update(300, 50);
    expect(hidden).toEqual([]);
    tiles.update(360, 50);
    expect(hidden).toEqual(['0_0']);
    expect(tiles.names).toEqual(['1_0']);
  });

  it('takes down a tile that is only partly up', async () => {
    const { tiles, up, hidden, finish } = setup();
    tiles.update(50, 50);
    await finish('0_0');
    tiles.update(50, 50);
    expect(up.get('0_0')).toBe(1);
    tiles.update(700, 50);
    expect(hidden).toEqual(['0_0']);
    expect(up.has('0_0')).toBe(false);
  });

  it('throws away a download that is no longer wanted when it ends, without waiting for it first', async () => {
    const { tiles, asked, up, finish } = setup();
    tiles.update(40, 50);
    tiles.update(750, 50);
    // the two under way are not in the way of those now wanted
    expect(asked).toEqual(['0_0', '1_0', '7_0', '6_0', '5_0']);
    await finish('0_0');
    tiles.update(750, 50);
    expect(up.size).toBe(0);
    await finish();
    tiles.update(750, 50);
    expect([...up.keys()]).toEqual(['7_0']);
  });

  it('tries a failed download again after a growing pause, and does not wait for it meanwhile', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { tiles, asked, wait, fail } = setup();
    const times = (): number => asked.filter((name) => name === '0_0').length;
    tiles.update(0, 50);
    await fail('0_0');
    expect(tiles.isIn(0, 50, 0)).toBe(true);
    for (const [pause, tries] of [
      [2000, 2],
      [4000, 3],
    ]) {
      wait(pause - 1);
      tiles.update(0, 50);
      expect(times()).toBe(tries - 1);
      wait(1);
      tiles.update(0, 50);
      expect(times()).toBe(tries);
      await fail('0_0');
    }
  });
});

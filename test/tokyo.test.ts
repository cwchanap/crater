import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import tile from '../data/tokyo/tile.json';
import avenue from '../data/yotsuya/avenue.json';
import { CollisionWorld } from '../src/collision';
import { RoadSurface } from '../src/roadSurface';
import { tileAt, tileGrid, tilesWithin } from '../src/tiles';
import { addTokyo, loadTokyo, models, skyline, stitchMaps, type TokyoTile } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { FakeContext } from './canvas.fixture';
import { fixtureWorld } from './world.fixture';

const world = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : world.data;
const polygons = isBuilt ? readPolygons() : world.polygons;
const bounds = addTokyo(data, polygons, [avenue as unknown as TokyoTile, tile as TokyoTile]);
const city = new CollisionWorld(polygons, bounds);
const { strips } = bounds;
const grid = tileGrid(data);
const readAsset = async (url: string) => new Response(new Uint8Array(readFileSync(url.slice(url.indexOf('data/')).split('?')[0])));

describe('Tokyo Station', () => {
  it('aligns all three maps and keeps the line sharp on phones without drawing it on the light map', async () => {
    const close = vi.fn();
    const image = { close } as unknown as ImageBitmap;
    const contexts: FakeContext[] = [];
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext() {
          const context = new FakeContext(this as unknown as HTMLCanvasElement);
          contexts.push(context);
          return context;
        },
      }),
    });
    vi.stubGlobal('createImageBitmap', async ({ width, height }: HTMLCanvasElement) => ({ width, height }));
    try {
      const west = { ...world, data, minimap: image, glow: world.glow.clone() };
      west.glow.image = image;
      const preview = (tile: TokyoTile) => {
        const [minX, minZ, maxX, maxZ] = tile.district.box;
        return { tile, bounds: { minX, minZ, maxX, maxZ }, glow: image, minimap: image };
      };
      // A district without a route may be loaded first.
      await stitchMaps(west, [preview(tile as TokyoTile), preview(avenue as unknown as TokyoTile)], bounds, true);
      const [glow, map] = contexts;
      expect(west.glow.image).toMatchObject({ width: Math.ceil(west.minimap.width / 2) });
      expect(glow.of('lineTo')).toHaveLength(0);
      expect(map.of('drawImage').map((call) => call.at[0])).toEqual([0, (5520 - bounds.minX) / 2, (860 - bounds.minX) / 2]);
      expect(map.of('lineTo').flatMap((call) => call.args)).toEqual(avenue.district.route.points);
      expect(close).toHaveBeenCalledTimes(6);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has a distant building mesh for every eastern section before its streets stream in', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const distant = await world.loadTile('east-skyline', skyline);
      for (const name of Object.keys(models)) {
        const mesh = distant.getObjectByName('skyline_' + name);
        expect(mesh).toBeDefined();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('loads the packaged GLB only on arrival, with both the station and the ground', async () => {
    const fetch = vi.fn(readAsset);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 500, height: 500 }));
    try {
      const [route, { tile: guide }] = await loadTokyo();
      expect(route.tile.district).toEqual(avenue.district);
      const model = models.tokyo;
      expect(guide.district).toEqual(tile.district);
      expect(fetch).not.toHaveBeenCalledWith(model);
      const scene = await world.loadTile('tokyo', model);
      expect(scene.getObjectByName('buildings_marunouchi')).toBeDefined();
      expect(scene.getObjectByName('concourse')).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the eastern crowd on pavement and out of the buildings, using the actual meshes', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const roads = new Map<string, RoadSurface>();
      for (const [name, url] of Object.entries(models)) roads.set(name, RoadSurface.of(await world.loadTile(name, url)));
      expect(roads.get('tokyo')!.covers(5805, 921)).toBe(true); // the road in front of the station
      for (const line of [...avenue.walks, ...tile.walks]) {
        for (let i = 2; i < line.length; i += 2) {
          const dx = line[i] - line[i - 2],
            dz = line[i + 1] - line[i - 1];
          const steps = Math.ceil(Math.hypot(dx, dz));
          for (let j = 0; j <= steps; j++) {
            const x = line[i - 2] + (dx * j) / steps,
              z = line[i - 1] + (dz * j) / steps;
            const name = tileAt(grid, x, z);
            if (roads.get(name)!.covers(x, z) || city.isInside(x, z)) throw new Error(`Obstructed walk in ${name} at ${x}, ${z}`);
          }
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('includes the station building at its projected location and keeps all five arrivals in the clear', () => {
    const arrivals = data.landmarks.filter((l) => l.district === 'tokyo');
    expect(arrivals).toHaveLength(5);
    expect(city.isInside(5925, 955)).toBe(true);
    for (const {
      spawn: [x, z],
    } of arrivals) {
      expect(city.isClear(x, z, 1)).toBe(true);
      expect(locate(data, x, z).district.id).toBe('tokyo');
      expect(tilesWithin(grid, x, z, 700)).toContain('tokyo');
    }
    for (const { x, z } of tile.signs) expect(tileAt(grid, x, z)).toBe('tokyo');
    expect(tilesWithin(grid, 0, 0, 900)).not.toContain('tokyo');
    expect(data.busy.length).toBe(data.walks.length);
  });

  it('walks from Shinjuku to Marunouchi and back across every seam, with no travel action', () => {
    const { points, stops } = avenue.district.route;
    expect(points.slice(0, 2)).toEqual(data.landmarks.find((l) => l.id === 'east_exit')!.spawn.slice(0, 2));
    expect(points.slice(-2)).toEqual(data.landmarks.find((l) => l.id === 'tokyo_station')!.spawn.slice(0, 2));
    const path = Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[i * 2], z: points[i * 2 + 1] }));
    const metres = path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0);
    expect(stops.map((s) => s.id)).toEqual(['east_exit', ...avenue.landmarks.map((l) => l.id), 'tokyo_station']);
    expect(stops.at(-1)!.metres).toBe(Math.round(metres));
    expect(stops.every((s, i) => i === 0 || s.metres > stops[i - 1].metres)).toBe(true);
    let at = path[0];
    for (const next of [...path, ...path.slice().reverse()]) {
      at = city.move(at, next.x - at.x, next.z - at.z, 0.35);
      expect(at.x).toBeCloseTo(next.x);
      expect(at.z).toBeCloseTo(next.z);
    }
  });

  it('keeps the Sakuradamon gate open up to the stone bank and closes the north end of the moat', () => {
    const gate = city.move({ x: 4490, z: 1384 }, 0, -70, 0.35);
    expect(gate.z).toBeCloseTo(1314);
    expect(city.move(gate, 0, -50, 0.35).z).toBeGreaterThan(1290);
    expect(city.isInside(5230, 480)).toBe(true);
  });

  it('stops at exposed edges, including the non-overlapping portion of a seam', () => {
    const empty = new CollisionWorld([], city.bounds);
    expect(empty.move({ x: 859, z: 800 }, 3, 0, 0.35).x).toBeCloseTo(859.65);
    expect(empty.move({ x: 5521, z: 800 }, -3, 0, 0.35).x).toBeCloseTo(5518);
    expect(empty.move({ x: 6519, z: 900 }, 3, 0, 0.35).x).toBeCloseTo(6519.65);
  });

  it('streams the next section before reaching it and gives each stop a clear arrival', () => {
    for (const {
      spawn: [x, z],
    } of avenue.landmarks) {
      expect(city.isClear(x, z, 1)).toBe(true);
      expect(locate(data, x, z).district.id).toBe('avenue');
      expect(models[tileAt(grid, x, z)]).toBeDefined();
    }
    for (let i = 0; i < strips.length - 1; i++) {
      const left = strips[i],
        right = strips[i + 1];
      const z = Math.max(left.minZ, right.minZ) + 20;
      const near = tilesWithin(grid, left.maxX - 100, z, 450);
      expect(near).toContain(tileAt(grid, left.maxX - 1, z));
      expect(near).toContain(tileAt(grid, left.maxX + 1, z));
    }
  });

  it('allows the entire north passage between Marunouchi and Yaesu to be walked', () => {
    const passage = data.walks.find(([x, z, a, b]) => x < 5900 && a > 6200 && z < 850 && b < 950)!;
    const [x, z, a, b] = passage;
    const end = city.move({ x, z }, a - x, b - z, 0.35);
    expect(end.x).toBeCloseTo(a);
    expect(end.z).toBeCloseTo(b);
  });
});

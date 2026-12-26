/** The city under public/world/, for the tests that run on it: they are skipped where it has not been built. */
import { existsSync, readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { readWorld } from '../e2e/world';
import { RoadSurface } from '../src/roadSurface';
import { tileAt, tileGrid } from '../src/tiles';
import type { WorldData } from '../src/world';

const DIR = 'public/world';

export const isBuilt = existsSync(`${DIR}/world.json`);

export const read = <T>(file: string): T => readWorld<T>(file, DIR);

export const readPolygons = (): number[][] => read<{ polygons: number[][] }>('collision.json').polygons;

/** Where the road runs in all of the city, which the game knows only of the tiles that are in. */
export async function wholeRoad(data: WorldData): Promise<Pick<RoadSurface, 'covers'>> {
  const grid = tileGrid(data);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const roads = new Map<string, RoadSurface>();
  for (const name of grid.names) {
    const file = new Uint8Array(readFileSync(`${DIR}/tiles/${name}.glb`)).buffer;
    roads.set(name, RoadSurface.of((await loader.parseAsync(file, '')).scene));
  }
  return { covers: (x, z) => roads.get(tileAt(grid, x, z))?.covers(x, z) ?? false };
}

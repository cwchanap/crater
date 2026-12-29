import { existsSync, readFileSync } from 'node:fs';
import footprints from '../data/west/footprints.json';
import { applyWestGuide } from '../src/west';
import type { WorldData } from '../src/world';

/** True when the tests run on the generated fixture: forced with FIXTURE=1, or because the real world was not fetched. */
export const FIXTURE = process.env.FIXTURE === '1' || !existsSync('public/world/world.json');

/** What the server's publicDir is: the directory holding the world/ under test. */
export const PUBLIC_DIR = FIXTURE ? 'e2e/.world' : 'public';

/** Read the same guide the player sees, including when the city assets predate a correction. */
export function readWorld<T>(name: string, dir = `${PUBLIC_DIR}/world`): T {
  const data = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as T;
  if (name === 'world.json') applyWestGuide(data as WorldData);
  if (name === 'collision.json' && dir === 'public/world') (data as { polygons: number[][] }).polygons.push(...footprints);
  return data;
}

/** The guides of the eastern sections and of the lines through them, as the game loads them, and the city with all of them. */
import { readFileSync } from 'node:fs';
import { applyCentralGuide } from '../src/central';
import { LINES, SECTIONS } from '../src/sections';
import { addLine, addTokyo, type Line, type TokyoTile } from '../src/tokyo';
import type { RailwayData, WorldData } from '../src/world';

const read = <T>(names: string[]): Record<string, T> =>
  Object.fromEntries(names.map((name) => [name, JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as T]));

/** By their names in src/sections.ts, as 'ueno/ueno'. */
export const guides = read<TokyoTile>(SECTIONS);
export const lines = read<Line>(LINES);

/** Adds everything to the west in place, as main.ts does, and returns the bounds of the whole. */
export function addEast(data: WorldData, polygons: number[][], railway: RailwayData) {
  const bounds = addTokyo(data, polygons, Object.values(guides), railway);
  for (const line of Object.values(lines)) addLine(data, railway, line);
  applyCentralGuide(data, polygons);
  return bounds;
}

/** The points of a flat list of x and z. */
export const pairs = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i) => ({ x: flat[2 * i], z: flat[2 * i + 1] }));

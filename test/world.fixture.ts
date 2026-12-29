/** The generated world of e2e/fixtureWorld.ts, loaded by the real loader with the network and image decoding stubbed. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { writeFixtureWorld } from '../e2e/fixtureWorld';
import { Consist } from '../src/consist';
import { trackOf, type Line } from '../src/railway';
import { Timetable } from '../src/timetable';
import { loadWorld, type RailwayData, type World } from '../src/world';

export const BASE = 'world/';

export type Files = Map<string, Uint8Array<ArrayBuffer>>;

/** Every file of the fixture world by the path the game asks for it, those in folders (tiles/) included. */
export function fixtureFiles(): Files {
  const dir = mkdtempSync(join(tmpdir(), 'crater-world-'));
  try {
    writeFixtureWorld(dir);
    const names = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => statSync(join(dir, name)).isFile());
    return new Map(names.map((name) => [name.replaceAll('\\', '/'), new Uint8Array(readFileSync(join(dir, name)))]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Stands in for the web server and the image decoder; vi.unstubAllGlobals() takes both away. */
export function serve(files: Files, respond: (name: string, data: Uint8Array<ArrayBuffer>) => Response = (_, d) => new Response(d)): void {
  vi.stubGlobal('fetch', async (url: string) => {
    const name = url.startsWith(BASE) ? url.slice(BASE.length) : url;
    const data = files.get(name);
    return data ? respond(name, data) : new Response(null, { status: 404 });
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64 }));
}

/** The loaded fixture world, without its tiles: the network is gone again, so loadTile has none to give. */
export async function fixtureWorld(): Promise<World> {
  serve(fixtureFiles());
  try {
    return await loadWorld(
      BASE,
      () => {},
      () => [],
    );
  } finally {
    vi.unstubAllGlobals();
  }
}

/** The lines of a railway without any trains on them yet, all of one kind. */
export function linesOf(railway: RailwayData): Line[] {
  const consist = new Consist(railway.train);
  return railway.tracks.map((data) => {
    const track = trackOf(railway, data);
    const stops = data.stops.map((stop) => stop.s);
    return { data, track, timetable: new Timetable(track.length, stops), consist, turns: false };
  });
}

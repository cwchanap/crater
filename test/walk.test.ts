/**
 * Walks the built station with the game's own movement: every way out can be climbed and gone down again, every floor
 * can be reached and every landmark stands clear. Needs the world under public/world/ (tools/build.sh, or DVC).
 */
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { clamp } from '../src/math';
import { Places, type Spot } from '../src/places';
import { PLAYER_RADIUS } from '../src/player';
import type { SheetData, StationData, WorldData } from '../src/world';

/** m walked at a time. */
const STRIDE = 0.4;
/** A floor this far below the street is well down a stair, not just at its head. */
const DOWN = -2.5;
/** m2: smaller sheets need not be reached. */
const SMALL = 5;
/** The share of a sheet's floor that may go untrodden: the odd nook. */
const UNREACHED = 0.002;

const file = (name: string): string => `public/world/${name}`;
const read = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8')) as T;

/** The cell of the walk that a spot is in. */
const key = (at: Spot): string => `${at.sheet} ${Math.round(at.x / STRIDE)} ${Math.round(at.z / STRIDE)}`;

/** Walks from `start` every way it can; `step` sees each move and says whether to go on from where it ends. */
function flood(places: Places, start: Spot, step: (from: Spot, to: Spot) => boolean): void {
  const seen = new Set([key(start)]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const to = places.move(queue[i], Math.cos(a) * STRIDE, Math.sin(a) * STRIDE, PLAYER_RADIUS);
      if (step(queue[i], to) && !seen.has(key(to))) {
        seen.add(key(to));
        queue.push(to);
      }
    }
  }
}

/** m from (x, z) to the outline of a hole in the street. */
function gap(ring: number[], { x, z }: Spot): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[(i + 2) % ring.length], ring[(i + 3) % ring.length]];
    const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
  }
  return best;
}

/** The triangles of a sheet: m2 of each in plan, and its middle. */
function middles({ points, triangles }: SheetData): { m2: number; x: number; y: number; z: number }[] {
  return Array.from({ length: triangles.length / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => triangles[i * 3 + k] * 3);
    const [x, y, z] = [0, 1, 2].map((k) => (points[a + k] + points[b + k] + points[c + k]) / 3);
    const cross = (points[b] - points[a]) * (points[c + 2] - points[a + 2]) - (points[c] - points[a]) * (points[b + 2] - points[a + 2]);
    return { m2: Math.abs(cross) / 2, x, y, z };
  });
}

describe.runIf(existsSync(file('station.json')))('the built station, on foot', () => {
  let world: WorldData;
  let station: StationData;
  let places: Places;
  /** For each hole climbed out of, a spot in the street there. */
  const exits = new Map<number, Spot>();
  /** The cells stood in underground. */
  const trodden = new Set<string>();

  beforeAll(() => {
    world = read<WorldData>('world.json');
    station = read<StationData>('station.json');
    places = new Places(new CollisionWorld(read<{ polygons: number[][] }>('collision.json').polygons, world.bounds), station);
    const { spawn, sheet } = world.landmarks.find((l) => l.id === 'free_passage')!;
    flood(places, places.findFree(spawn[0], spawn[1], sheet!, PLAYER_RADIUS), (_from, to) => {
      if (to.sheet !== null) {
        trodden.add(key(to));
        return true;
      }
      const hole = station.holes.findIndex((ring) => gap(ring, to) < 1.5);
      if (hole >= 0) exits.set(hole, to);
      return false; // the city is not walked
    });
  }, 120_000);

  it('can be left by every way out', () => {
    expect(station.holes.map((_, i) => i).filter((i) => !exits.has(i))).toEqual([]);
  });

  it('can be entered again by every way out', () => {
    const shut = [...exits].filter(([hole, top]) => {
      let down = false;
      flood(places, top, (_from, to) => {
        down ||= to.sheet !== null && places.floor(to.sheet, to.x, to.z) < DOWN;
        // in the street, keep to this hole
        return !down && (to.sheet !== null || gap(station.holes[hole], to) < 3);
      });
      return !down;
    });
    expect(shut.map(([hole]) => hole)).toEqual([]);
  }, 60_000);

  it('has no floor cut off', () => {
    const near = [-STRIDE, 0, STRIDE];
    const sheets = station.sheets.map((data, sheet) => {
      // a triangle counts where there is room to stand at its middle, and is lost if nobody got next to that
      const stand = middles(data).filter(({ x, y, z }) => places.sheets[sheet].collision.isClear(x, z, PLAYER_RADIUS, y));
      const lost = stand.filter(({ x, z }) => !near.some((dx) => near.some((dz) => trodden.has(key({ x: x + dx, z: z + dz, sheet })))));
      const sum = (found: typeof stand): number => found.reduce((m2, t) => m2 + t.m2, 0);
      return { sheet, m2: sum(stand), share: sum(lost) / sum(stand) };
    });
    expect(sheets.filter(({ m2, share }) => m2 > SMALL && share > UNREACHED)).toEqual([]);
  });

  it('puts whoever travels to a landmark on a clear spot', () => {
    const stuck = world.landmarks.filter(({ spawn: [x, z], sheet = null }) => {
      const floor = sheet === null ? (places.inHole(x, z) ? null : 0) : places.sheets[sheet].floorAt(x, z);
      return floor === null || !places.collisionOf(sheet).isClear(x, z, PLAYER_RADIUS, floor);
    });
    expect(stuck.map((l) => l.id)).toEqual([]);
  });
});

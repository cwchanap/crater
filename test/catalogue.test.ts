import { beforeAll, describe, expect, it } from 'vitest';
import { catalogue, type Catalogue } from '../src/catalogue';
import { CollisionWorld } from '../src/collision';
import { Sightseeing } from '../src/sightseeing';
import { withRailway } from '../src/railway';
import { arrivalPitch } from '../src/travel';
import type { District, Landmark, RailwayData, StationData, StoreSite, WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { addEast } from './eastern';
import { railway } from './rail.fixture';

const district = (id: string, north: number, south: number): District => ({
  ...{ id, code: 'XX', name: `The ${id}`, nameJa: id },
  box: [-1000, north, 1000, south],
});
const landmark = (id: string, districtId: string, x: number, z: number): Landmark => ({
  ...{ id, district: districtId, name: id, nameJa: id, x, z, height: 10 },
  spawn: [x, z + 20, 0],
});
const store = (kind: string, name: string, x: number, z: number): StoreSite => ({ kind, name, x, z, yaw: 0 });
const data = {
  districts: [district('north', -1000, 0), district('middle', 0, 500), district('south', 500, 1000)],
  landmarks: [
    landmark('tower', 'north', 0, -500),
    landmark('b2', 'middle', 0, 100),
    landmark('jy05', 'north', 9, -9),
    landmark('r2', 'middle', 50, 100),
  ],
  areas: [{ name: 'Lane', nameJa: '小路', x: 0, z: 700, r: 50 }],
  stores: { sites: [store('ramen', '麺', 10, 700), store('konbini', 'Corner', 0, 0), store('gyudon', '牛', -5, -600)] },
} as unknown as WorldData;
const gates = [0, 1, 2, 3, 4].map((station) => ({ station, line: [station * 100, 0, station * 100 + 10, 0] }));
const red = railway.tracks[2].line;
const stations = railway.stations.map((station) => (station.code.startsWith('R') ? { ...station, line: red } : station));
const built = catalogue(data, { ...railway, gates, stations } as unknown as RailwayData);

describe('what there is to collect', () => {
  it('is the sights, without the entrances of stations', () => {
    expect(built.sights.map(({ id }) => id)).toEqual(['tower', 'b2', 'r2']);
  });

  it('is a ticket for the stations of one name, with the gates and lines of each', () => {
    expect(built.stations.map(({ name, parts }) => [name, ...parts.map(({ id, code }) => `${id} ${code}`)])).toEqual([
      ['West', 'west B1'],
      ['Middle', 'middle B2', 'under R2'],
      ['East', 'east B3'],
      ['South', 'south R3'],
    ]);
    expect(built.stations[1].parts[1].line.name).toBe('Red Line');
    // the red line stops at West too, which has gates with the blue line's number only
    const stops = built.stations.map((station) => station.stops.map(({ line, code }) => `${line.code} ${code}`));
    expect(stops).toEqual([['B B1', 'R R1'], ['B B2', 'R R2'], ['B B3'], ['R R3']]);
    expect(built.lines.map(({ code }) => code)).toEqual(['B', 'R']);
  });

  it('takes one to the entrance with the number of the station on each line', () => {
    expect(built.stations[1].stops.map(({ entrance }) => entrance.id)).toEqual(['b2', 'r2']);
  });

  it('is the restaurants, with where they are and what they serve', () => {
    const [noodles, beef] = built.restaurants;
    expect(built.restaurants).toHaveLength(2);
    expect(noodles).toMatchObject({ address: '10,700', district: 'south', area: { name: 'Lane' } });
    expect(noodles.meals.map(({ id }) => id)).toContain('miso');
    expect(beef).toMatchObject({ address: '-5,-600', district: 'north', area: { name: 'The north' } });
    expect(beef.meals.map(({ id }) => id)).toContain('gyudon');
  });
});

describe.runIf(isBuilt)('in the real city', () => {
  let all: Catalogue;
  let collision: CollisionWorld;
  beforeAll(() => {
    const data = read<WorldData>('world.json');
    const railway = read<RailwayData>('railway.json');
    const polygons = readPolygons();
    collision = new CollisionWorld(polygons, addEast(data, polygons, railway));
    withRailway(read<StationData>('station.json'), railway);
    all = catalogue(data, railway);
  });

  it('has every station with its own entrance', () => {
    expect(all.stations.length).toBeGreaterThanOrEqual(44);
    for (const { nameJa, stops } of all.stations) {
      for (const { code, entrance } of stops) {
        const own = entrance.nameJa.includes(nameJa) || entrance.id === code.toLowerCase();
        expect(own || ['metro_promenade', 'hachiko_gate', 'east_exit', 'south_gate'].includes(entrance.id), code).toBe(true);
      }
    }
    const kanda = all.stations.find(({ name }) => name === 'Kanda')!;
    expect(kanda.stops.map(({ line, entrance }) => [line.name, entrance.id])).toContainEqual(['Ginza Line', 'g13']);
  });

  it('has sights that are all seen by whoever arrives there', () => {
    expect(all.sights.length).toBeGreaterThanOrEqual(186);
    for (const sight of all.sights) {
      const [x, z, yaw] = sight.spawn;
      const sightseeing = new Sightseeing(
        [sight],
        () => false,
        () => 0,
      );
      const pitch = arrivalPitch(sight);
      let seen = null;
      // one is moved up to 4.5 m forward from there, for the camera's sake
      const at = collision.withRoomBehind(x, z, yaw, 4.5, 0.3);
      for (let t = 0; t < 1 && !seen; t += 0.1) seen = sightseeing.update(0.1, { ...at, yaw, pitch, sheet: sight.sheet ?? null });
      expect(seen?.id).toBe(sight.id);
    }
  });
});

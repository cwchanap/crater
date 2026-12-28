import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import osm from '../data/shinagawa/osm.json';
import south from '../data/shinagawa/south.json';
import { Consist, Track, fromCar, toCar } from '../src/consist';
import { goesOut, Ticket } from '../src/fare';
import { Places, type Spot } from '../src/places';
import { neighbours } from '../src/railSigns';
import { withRailway } from '../src/railway';
import tile from '../data/tokyo/tile.json';
import avenue from '../data/yotsuya/avenue.json';
import north from '../data/ueno/ueno.json';
import tokaido from '../data/keikyu/tokaido.json';
import kamata from '../data/keikyu/kamata.json';
import haneda from '../data/keikyu/haneda.json';
import gaien from '../data/chuo/gaien.json';
import iidabashi from '../data/chuo/iidabashi.json';
import ochanomizu from '../data/chuo/ochanomizu.json';
import akasaka from '../data/marunouchi/akasaka.json';
import kasumigaseki from '../data/marunouchi/kasumigaseki.json';
import ginza from '../data/marunouchi/ginza.json';
import { CollisionWorld } from '../src/collision';
import { RoadSurface } from '../src/roadSurface';
import { tileAt, tileGrid, tilesWithin } from '../src/tiles';
import { addTokyo, joinMaps, loadTokyo, models, skyline, type TokyoTile } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { FakeContext } from './canvas.fixture';
import { fixtureWorld } from './world.fixture';

const world = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : world.data;
const polygons = isBuilt ? readPolygons() : world.polygons;
const extension = south as unknown as TokyoTile;
const ueno = north as unknown as TokyoTile;
const keikyu = [tokaido, kamata, haneda] as unknown as TokyoTile[];
const chuo = [gaien, iidabashi, ochanomizu] as unknown as TokyoTile[];
const marunouchi = [akasaka, kasumigaseki, ginza] as unknown as TokyoTile[];
const rail = world.railway;
const first = rail.stations.length;
const westernSheets = rail.sheets.length;
const bounds = addTokyo(
  data,
  polygons,
  [avenue as unknown as TokyoTile, tile as TokyoTile, extension, ueno, ...keikyu, ...chuo, ...marunouchi],
  rail,
);
const city = new CollisionWorld(polygons, bounds);
const { strips } = bounds;
const grid = tileGrid(data);
const readAsset = async (url: string) => new Response(new Uint8Array(readFileSync(url.slice(url.indexOf('data/')).split('?')[0])));

describe('a platform of the west that gets its trains from a section', () => {
  it.each([
    ['8', '中央線 東京方面', 'for Tokyo'],
    ['12', '中央線 降車専用', 'Arrivals only'],
  ])('tells on all its signs what platform %s of the section does', async (number, ja, en) => {
    const { data, railway, polygons } = await fixtureWorld();
    const sign = railway.signs.find((s) => s.kind === 'platform' && s.platform === '5')!;
    railway.signs.push({ ...sign, h: 0.55 }, { ...sign, kind: 'way', ja: '別線 海方面', en: 'for the Sea' });
    const [hall] = data.signs;
    data.signs.push({ ...hall, t: '別線 海方面' }, { ...hall, t: 'for the Sea' });
    // the section's trains, at the platform of another line that the small city has
    const section = structuredClone(ochanomizu) as unknown as TokyoTile;
    const stops = section.railway!.tracks.flatMap((track) => track.stops);
    for (const stop of stops) if ('at' in stop && stop.platform === number) Object.assign(stop, { at: 'south', platform: '5' });
    const halls = data.signs.slice(-2);
    addTokyo(data, polygons, [section], railway);
    const signs = railway.signs.filter((s) => s.station === 1 && s.platform === '5' && s.en);
    expect(signs.map((s) => [s.kind, s.ja, s.en])).toEqual([
      ['platform', `5番線 ${ja}`, `5  ${en}`],
      ['departures', `5番線 ${ja}`, `5  ${en}`],
      ['way', ja, en],
    ]);
    expect(halls.map((s) => s.t)).toEqual([ja, en]);
    expect(railway.others.filter((o) => o.station === 1)).toEqual([]);
  });
});

describe('Tokyo Station', () => {
  it('keeps a map for every section, with the walking routes on the street maps and not on the light maps', () => {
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
    try {
      const close = vi.fn();
      const picture = (guide: TokyoTile) => {
        const [minX, minZ, maxX, maxZ] = guide.district.box;
        const image = { close, width: (maxX - minX) / 2, height: (maxZ - minZ) / 2 } as unknown as ImageBitmap;
        return { tile: guide, bounds: { minX, minZ, maxX, maxZ }, glow: image, minimap: image };
      };
      const lights = { width: 64, height: 64 } as ImageBitmap;
      const west = { ...world, data, minimap: { close, width: 64, height: 64 } as unknown as ImageBitmap, glow: lights };
      // A district without a route may be loaded first.
      const sections = [tile as TokyoTile, avenue as unknown as TokyoTile, extension, ueno, ...keikyu, ...chuo, ...marunouchi];
      const maps = joinMaps(west, sections.map(picture));
      expect(contexts).toHaveLength(14);
      expect(close).toHaveBeenCalledTimes(14);
      const routes = sections.flatMap((guide) => guide.district.route?.points ?? []);
      for (const context of contexts) expect(context.of('lineTo').flatMap((call) => call.args)).toEqual(routes);

      // every tile from its own section's picture, two metres to the pixel, and half a pixel over its edges
      const ctx = new FakeContext({} as HTMLCanvasElement);
      maps.minimap.draw(ctx as unknown as CanvasRenderingContext2D, 0, 0, 0.5);
      const drawn = ctx.of('drawImage').map(({ args, from }) => ({ image: args[0], numbers: [...from!, ...(args.slice(1) as number[])] }));
      expect(drawn).toHaveLength(strips.length);
      drawn.slice(1).forEach(({ image, numbers: [left, top, width, height, x, z, across, down] }, i) => {
        const strip = strips.slice(1).find((b) => Math.abs(b.minX / 2 - 0.5 - x) + Math.abs(b.minZ / 2 - 0.5 - z) < 0.01)!;
        expect([across, down], String(i)).toEqual([width + 1, height + 1]);
        expect([width, height], String(i)).toEqual([(strip.maxX - strip.minX) / 2, (strip.maxZ - strip.minZ) / 2]);
        const [minX, minZ] = sections[contexts.findIndex((c) => c.canvas === image) - 1].district.box;
        expect([minX + left * 2, minZ + top * 2], String(i)).toEqual([strip.minX, strip.minZ]);
      });
      const near = new FakeContext({} as HTMLCanvasElement);
      maps.glow.draw(near as unknown as CanvasRenderingContext2D, 0, 0, 1, 200);
      expect(near.of('drawImage').map(({ args }) => args[0])).toEqual([lights]);
      // Old Tokaido, before Keikyu's Shinagawa Station, lies in the blank corner of the picture of the section before
      const entrance = new FakeContext({} as HTMLCanvasElement);
      maps.glow.draw(entrance as unknown as CanvasRenderingContext2D, 3407, 6809, 1, 1);
      expect(entrance.of('drawImage').map(({ args }) => (args[0] as ImageBitmap).height)).toEqual([2500]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has a distant building mesh for every eastern section before its streets stream in', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const distant = await world.loadTile('east-skyline', skyline);
      // low towns and parks have hardly anything tall enough
      const low = Object.keys(models).filter((name) => !/^m\d\d$/.test(name) && !distant.getObjectByName('skyline_' + name));
      expect(low.filter((name) => ![...keikyu, ...chuo, ...marunouchi].some(({ tiles }) => name in tiles!))).toEqual([]);
      expect(distant.getObjectByName('skyline_tokaido_3_9')).toBeDefined();
      expect(distant.getObjectByName('skyline_ochanomizu_0_1')).toBeDefined();
      expect(distant.getObjectByName('skyline_ginza_0_0')).toBeDefined();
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
      for (const line of [...avenue.walks, ...tile.walks, ...south.walks, ...north.walks]) {
        for (let i = 2; i < line.length; i += 2) {
          const dx = line[i] - line[i - 2],
            dz = line[i + 1] - line[i - 1];
          const steps = Math.ceil(Math.hypot(dx, dz));
          for (let j = 0; j <= steps; j++) {
            const x = line[i - 2] + (dx * j) / steps,
              z = line[i - 1] + (dz * j) / steps;
            const name = tileAt(grid, x, z);
            // the mapped streets up to Ueno have crosswalks, and lanes without a pavement
            const onRoad = !(name in north.tiles) && roads.get(name)!.covers(x, z);
            if (onRoad || city.isInside(x, z)) throw new Error(`Obstructed walk in ${name} at ${x}, ${z}`);
          }
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('includes the station building at its projected location and keeps all seven arrivals in the clear', () => {
    const arrivals = data.landmarks.filter((l) => l.district === 'tokyo');
    expect(arrivals).toHaveLength(7);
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
    expect(empty.move({ x: 859, z: -500 }, 3, 0, 0.35).x).toBeCloseTo(859.65);
    expect(empty.move({ x: 5521, z: 800 }, -3, 0, 0.35).x).toBeCloseTo(5518);
    expect(empty.move({ x: 6519, z: 900 }, 3, 0, 0.35).x).toBeCloseTo(6519.65);
  });

  it('streams the next section before reaching it and gives each stop a clear arrival', () => {
    for (const {
      id,
      spawn: [x, z],
    } of avenue.landmarks) {
      expect(city.isClear(x, z, 1)).toBe(true);
      // between two of the avenue's tiles are the mapped streets round Yotsuya Station
      expect(locate(data, x, z).district.id).toBe(id === 'yotsuya' ? 'gaien' : 'avenue');
      expect(models[tileAt(grid, x, z)]).toBeDefined();
    }
    for (const { district } of [avenue, south, north, ...chuo, ...marunouchi]) {
      const track = new Track(district.route!.points);
      for (let s = 0; s < track.length; s += 10) {
        const [x, z] = track.at(s);
        const [ahead, down] = track.at(Math.min(s + 100, track.length));
        expect(tilesWithin(grid, x, z, 450)).toContain(tileAt(grid, ahead, down));
      }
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

describe('Ueno to Shinagawa', () => {
  /** The stations' landmarks in the order of the line: those north of Tokyo Station are in the guide of their own streets. */
  const stations = [
    ...rail.stations.slice(first, first + 4).map(({ code }) => north.landmarks.find((l) => l.id === 'jy' + code.slice(2))!),
    ...south.landmarks,
  ];
  const TOKYO = 4;
  const [outer, inner] = rail.tracks.filter((track) => !track.line).slice(-2);
  const line = withRailway(world.station, rail);
  const places = new Places(city, line.station, undefined, undefined, data.boards, line.raised);
  const base = world.station.sheets.length;
  const project = ([lng, lat]: number[]): [number, number] => [
    (lng - 139.7005) * 111320 * Math.cos((35.69 * Math.PI) / 180),
    (35.69 - lat) * 110950,
  ];
  it('follows the eleven open-data stations in both directions, without a phantom link to the western service', () => {
    // The paired platforms can be staggered by more than 50 m within one station.
    const expected = [
      ['JY05', 'Ueno', '3', '2'],
      ['JY04', 'Okachimachi', '2', '3'],
      ['JY03', 'Akihabara', '3', '2'],
      ['JY02', 'Kanda', '2', '3'],
      ['JY01', 'Tokyo', '5', '4'],
      ['JY30', 'Yurakucho', '3', '2'],
      ['JY29', 'Shimbashi', '4', '5'],
      ['JY28', 'Hamamatsucho', '3', '2'],
      ['JY27', 'Tamachi', '3', '2'],
      ['JY26', 'Takanawa Gateway', '2', '1'],
      ['JY25', 'Shinagawa', '2', '1'],
    ] as const;
    for (const section of [outer, inner]) {
      const track = new Track(section.points);
      const order = section === outer ? [...expected] : [...expected].reverse();
      expect(section.stops).toHaveLength(11);
      section.stops.forEach(({ station, s, platform, doors }, i) => {
        const [code, name, southbound, northbound] = order[i];
        expect(rail.stations[station]).toMatchObject({ code, name });
        expect(platform).toBe(section === outer ? southbound : northbound);
        const { platforms } = osm.stations[rail.stations[station].id as keyof typeof osm.stations];
        const face = platforms.find((p) => p.ref.split(/[;:]/).includes(platform))!;
        const along = face.ring.map((p) => track.nearest(...project(p)));
        expect(Math.abs(s - (Math.min(...along) + Math.max(...along)) / 2), name).toBeLessThan(0.1);
        expect(doors).toBe(platforms.length === 1 ? 1 : -1);
        if (i) expect(s).toBeGreaterThan(section.stops[i - 1].s);
      });
    }
    expect(neighbours(rail, first, 0, 1).map((s) => s?.name)).toEqual([undefined, 'Okachimachi']);
    expect(neighbours(rail, first - 1, 0, 1)[1]).toBeNull();
  });

  it('charges the JR East IC fare on exit for trips to and from Tokyo', () => {
    const tokyo = first + TOKYO;
    expect(rail.fares[tokyo][tokyo]).toBe(0);
    const ticket = new Ticket(rail.fares);
    for (const [i, yen] of [199, 155, 155, 155, 0, 155, 155, 199, 199, 199, 209].entries()) {
      const station = first + i;
      if (station === tokyo) continue;
      ticket.board(tokyo);
      expect(ticket.leave(station)).toEqual({ from: tokyo, yen });
      ticket.board(station);
      expect(ticket.leave(tokyo)).toEqual({ from: station, yen });
    }
    // from end to end
    expect(rail.fares[first][first + 10]).toBe(242);
  });

  it('places the ticket rows at mapped gates and connects both terminal entrances to their approaches', () => {
    for (const [i, { access }] of Object.values(osm.stations).entries()) {
      const [x, z] = project(access.point);
      expect(city.isClear(x, z, 0.35), access.osm).toBe(true);
      const gate = rail.gates.find((g) => g.station === first + i)!;
      const row = new Track(gate.line);
      if ('amenity' in access.tags || 'barrier' in access.tags) {
        const [gx, gz] = row.at(row.nearest(x, z));
        expect(Math.hypot(gx - x, gz - z), access.osm).toBeLessThan(0.02);
        // A row can pass through the mapped point while a ticket machine blocks it.
        const [dx, dz] = gate.out;
        const outside = { x: x + dx * 9, z: z + dz * 9 };
        const inside = city.move(outside, -13 * dx, -13 * dz, 0.35);
        expect(Math.hypot(inside.x - x + 4 * dx, inside.z - z + 4 * dz), access.osm).toBeLessThan(0.01);
        const back = city.move(inside, 13 * dx, 13 * dz, 0.35);
        expect(Math.hypot(back.x - outside.x, back.z - outside.z), access.osm).toBeLessThan(0.01);
        expect(goesOut(gate, inside, back)).toBe(true);
      } else {
        const [a, b] = stations[i].spawn;
        const end = city.move({ x, z }, a - x, b - z, 0.35);
        expect(Math.hypot(end.x - a, end.z - b), access.osm).toBeLessThan(0.01);
      }
    }
    // Walk from the plaza through the north dome of the Marunouchi building.
    const [x, z] = project(osm.stations.Tokyo.access.point);
    const dx = 52 * Math.cos(0.295),
      dz = 52 * Math.sin(0.295);
    const end = city.move({ x: x - dx, z: z - dz }, dx, dz, 0.35);
    expect(Math.hypot(end.x - x, end.z - z)).toBeLessThan(0.01);
  });

  it('walks from Tokyo through every gate approach to Shinagawa and back', () => {
    const { points, stops } = south.district.route;
    expect(stops.map((s) => s.id)).toEqual(south.landmarks.map((l) => l.id));
    const path = Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[2 * i], z: points[2 * i + 1] }));
    for (const [
      i,
      {
        spawn: [x, z, yaw],
        district,
      },
    ] of south.landmarks.entries()) {
      // Places uses the first route segment for the initial heading at Tokyo.
      const heading = i === 0 ? Math.atan2(x - path[1].x, z - path[1].z) : yaw;
      const top = places.move({ x, z, sheet: null }, -Math.sin(heading) * 49, -Math.cos(heading) * 49, 0.35);
      const name = south.landmarks[i].name;
      expect(top.sheet, name).toBe(base + outer.stops[TOKYO + i].sheet);
      const exit = places.move(top, Math.sin(heading) * 49, Math.cos(heading) * 49, 0.35);
      expect(exit.sheet, name).toBeNull();
      expect(Math.hypot(exit.x - x, exit.z - z), name).toBeLessThan(0.1);
      const gate = rail.gates.find((g) => g.station === first + TOKYO + i)!;
      expect(goesOut(gate, top, exit), name).toBe(true);
      expect(goesOut(gate, exit, top), name).toBe(false);
      expect(city.isClear(x, z, 1)).toBe(true);
      expect(locate(data, x, z).district.id).toBe(district);
      expect(path).toContainEqual({ x, z });
    }
    let at: Spot = { ...path[0], sheet: null };
    for (const p of [...path, ...path.reverse()]) {
      at = places.move(at, p.x - at.x, p.z - at.z, 0.35);
      expect(at.sheet).toBeNull();
      expect(Math.hypot(at.x - p.x, at.z - p.z), JSON.stringify(p)).toBeLessThan(0.01);
      expect(models[tileAt(grid, p.x, p.z)]).toBeDefined();
    }
  });

  it('supports both trains all the way into and out of the playable area', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const decks: RoadSurface[] = [];
      for (const name of ['tokyo', ...Object.keys(south.tiles), ...Object.keys(north.tiles), ...Object.keys(ginza.tiles)]) {
        const model = await world.loadTile(name, models[name]);
        decks.push(RoadSurface.of(model, 'rail_deck'));
      }
      for (const section of [outer, inner]) {
        const track = new Track(section.points);
        // Timetables start and end 300 m off the track. The outer car centre is another 100 m away.
        for (let s = -400; s <= track.length + 400; s += 5) {
          const [x, z] = track.at(s);
          if (!decks.some((deck) => deck.covers(x, z))) throw new Error('Unsupported track at ' + [x, z]);
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has a reachable stair and room alongside all 44 doors on each platform face', () => {
    const consist = new Consist(rail.train);
    for (const section of [outer, inner]) {
      const track = new Track(section.points);
      for (const stop of section.stops) {
        const sheet = base + stop.sheet;
        const name = rail.stations[stop.station].name + ' ' + stop.platform;
        const gate = rail.gates.find((g) => g.station === stop.station)!;
        const [ax, az, bx, bz] = gate.line;
        const stair = extension.railway!.feet[stop.sheet - westernSheets];
        const x = (stair[0] + stair[6]) / 2,
          z = (stair[1] + stair[7]) / 2;
        const [dx, dz] = gate.out;
        // Enter from the street, then cross the hall to either direction's stair.
        const [sx, sz, yaw] = stations[stop.station - first].spawn;
        const hall = places.move({ x: sx, z: sz, sheet: null }, -Math.sin(yaw) * 13, -Math.cos(yaw) * 13, 0.35);
        const start = places.move(hall, x + dx - hall.x, z + dz - hall.z, 0.35);
        expect(Math.hypot(start.x - x - dx, start.z - z - dz), name).toBeLessThan(0.01);
        expect(Math.hypot(x - (ax + bx) / 2, z - (az + bz) / 2)).toBeLessThan(28);
        const top = places.move(start, -dx * 17, -dz * 17, 0.35);
        expect(top.sheet, name).toBe(sheet);
        expect(places.floor(sheet, top.x, top.z), name).toBeCloseTo(7.29);
        expect(Math.hypot(top.x - start.x, top.z - start.z), name).toBeCloseTo(17, 1);
        const back = places.move(top, dx * 18, dz * 18, 0.35);
        expect(back.sheet, name).toBeNull();
        expect(Math.hypot(back.x - x, back.z - z), name).toBeCloseTo(2, 1);
        for (const door of consist.doors) {
          const middle = consist.middle(door.car);
          const pose = track.car(stop.s + middle);
          const [x, z] = fromCar(pose, middle, stop.doors * (rail.train.width / 2 + 0.65), door.z);
          expect(places.sheets[sheet].floorAt(x, z), name).toBeCloseTo(7.29);
          expect(places.sheets[sheet].collision.isClear(x, z, 0.35, 7.29), name).toBe(true);
          const approach = places.move({ x, z, sheet }, pose.fz * stop.doors * 0.3, -pose.fx * stop.doors * 0.3, 0.35);
          // Boarding requires crossing the 65 cm threshold, not merely touching it.
          const [side] = toCar(pose, middle, approach.x, approach.z);
          expect(side * stop.doors - rail.train.width / 2, name).toBeLessThan(0.65);
        }
      }
    }
  });
});

describe('Tokyo to Ueno', () => {
  const { points, stops } = north.district.route;

  it('walks from Tokyo Station past every sight to Ueno Park and back, on foot all the way', () => {
    const start = south.landmarks[0].spawn;
    expect(points.slice(0, 2)).toEqual([Math.round(start[0] * 10) / 10, Math.round(start[1] * 10) / 10]);
    expect(stops.every((s, i) => i === 0 || s.metres > stops[i - 1].metres)).toBe(true);
    const path = Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[2 * i], z: points[2 * i + 1] }));
    let at = path[0];
    for (const p of [...path, ...path.slice().reverse()]) {
      at = city.move(at, p.x - at.x, p.z - at.z, 0.35);
      expect(Math.hypot(at.x - p.x, at.z - p.z), JSON.stringify(p)).toBeLessThan(0.01);
      expect(models[tileAt(grid, p.x, p.z)]).toBeDefined();
    }
  });

  it('has room at every sight, all of them on the walk', () => {
    // but the Chuo Line's gates at Kanda, round the corner from the Yamanote Line's
    const passed = north.landmarks.filter((l) => l.id !== 'jc02');
    expect(new Set(stops.slice(1).map((s) => s.id))).toEqual(new Set(passed.map((l) => l.id)));
    for (const {
      spawn: [x, z],
      name,
    } of north.landmarks) {
      expect(city.isClear(x, z, 0.8), name).toBe(true);
      expect(locate(data, x, z).district.id, name).toBe('ueno');
    }
  });

  it('puts every shop sign and tree on a tile of its own', () => {
    for (const { t, x, z } of north.signs) expect(tileAt(grid, x, z), t).toMatch(/^ueno_/);
    for (let i = 0; i < north.tree.length; i += 3) expect(tileAt(grid, north.tree[i], north.tree[i + 1])).toMatch(/^ueno_/);
  });
});

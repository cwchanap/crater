import { readFileSync } from 'node:fs';
import { Raycaster, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import osm from '../data/shinagawa/osm.json';
import { CollisionWorld } from '../src/collision';
import { Consist, Track, fromCar, toCar } from '../src/consist';
import { goesOut, Ticket } from '../src/fare';
import { Places } from '../src/places';
import { neighbours } from '../src/railSigns';
import { withRailway } from '../src/railway';
import footprints from '../data/west/footprints.json';
import lots from '../data/central/footprints.json';
import { RoadSurface } from '../src/roadSurface';
import { SECTIONS } from '../src/sections';
import { tileAt, tileGrid, tilesWithin } from '../src/tiles';
import { addTokyo, joinMaps, loadGuides, loadLines, models, sea, skyline } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { FakeContext } from './canvas.fixture';
import { addEast, guides, lines, pairs } from './eastern';
import { fixtureWorld } from './world.fixture';

const world = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : world.data;
const polygons = isBuilt ? readPolygons() : world.polygons;
const rail = world.railway;
const western = rail.stations.length;
const bounds = addEast(data, polygons, rail);
const city = new CollisionWorld(polygons, bounds);
const { strips } = bounds;
const grid = tileGrid(data);
const [avenue, tile, north] = ['yotsuya/avenue', 'tokyo/tile', 'ueno/ueno'].map((name) => guides[name]);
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
    const section = structuredClone(guides['chuo/ochanomizu']);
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
  it('has a map of every section, fetched as it comes into view, with the buildings, and the walking routes over the street map alone', async () => {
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
    const pictures = new Map<unknown, string>();
    const close = vi.fn();
    const fetch = vi.fn(async (url: string) => ({
      ok: true,
      blob: async () => ({ url, bytes: await (await readAsset(url)).arrayBuffer() }),
    }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', async ({ url, bytes }: { url: string; bytes: ArrayBuffer }) => {
      // a PNG says how large it is at its start
      const image = { close, width: new DataView(bytes).getUint32(16), height: new DataView(bytes).getUint32(20) };
      pictures.set(image, url);
      return image;
    });
    try {
      const [minimap, glow] = [0, 0].map(() => ({ close, width: 64, height: 64 }) as unknown as ImageBitmap);
      const maps = joinMaps({ ...world, data, minimap, glow }, guides);
      /** Which picture each piece of ground is painted from, and the numbers of that. */
      const painted = (map: typeof maps.glow, ...view: [x: number, z: number, scale: number, reach?: number]) => {
        const ctx = new FakeContext({} as HTMLCanvasElement);
        map.draw(ctx as unknown as CanvasRenderingContext2D, ...view);
        return ctx.of('drawImage').map(({ args, from }) => ({ image: args[0], numbers: [...from!, ...(args.slice(1) as number[])] }));
      };
      expect(painted(maps.glow, 0, 0, 1, 200).map(({ image }) => image)).toEqual([glow]);
      expect(fetch).not.toHaveBeenCalled();

      const came = vi.fn();
      maps.minimap.onLoad(came);
      // Whole city loads one overview and the bay, and Osaka's own sheets. Zooming in brings in the detailed sheets.
      const osaka = SECTIONS.filter((name) => name.startsWith('osaka/'));
      expect(painted(maps.minimap, 0, 0, 0.04)).toHaveLength(1);
      await vi.waitFor(() => expect(came).toHaveBeenCalledTimes(2 + osaka.length));
      const pieces = (...view: [x: number, z: number, scale: number]) => [
        ...new Set(painted(maps.minimap, ...view).map(({ image }) => image)),
      ];
      const whole = pieces(0, 0, 0.04);
      expect(whole).toHaveLength(3 + osaka.length);
      expect(pictures.get(whole[0])).toContain('minato/sea-map.png');
      expect(pictures.get(whole[2])).toContain('central/overview.png');
      fetch.mockClear();
      expect(pieces(0, 0, 0.5)).toHaveLength(2 + osaka.length);
      await vi.waitFor(() => expect(came).toHaveBeenCalledTimes(SECTIONS.length + 2));
      expect(new Set(fetch.mock.calls.map(([url]) => url.replace(/.*data\/|-map\.png.*/g, '')))).toEqual(
        new Set(SECTIONS.filter((name) => !osaka.includes(name))),
      );
      expect(contexts).toHaveLength(1 + SECTIONS.length);
      expect(close).toHaveBeenCalledTimes(contexts.length);
      for (const context of contexts) {
        const image = context.of('drawImage')[0].args[0];
        const url = pictures.get(image);
        const plans = url
          ? lots
              .filter(({ shape }) => {
                const [west, north, east, south] = guides[SECTIONS.find((name) => url.includes(name + '-map'))!].district.box;
                return shape.some((x, i) => i % 2 === 1 && x >= west && x <= east && shape[i + 1] >= north && shape[i + 1] <= south);
              })
              .map(({ shape }) => shape)
          : isBuilt
            ? footprints
            : [];
        expect(context.of('lineTo').flatMap((call) => call.args)).toEqual(plans.flatMap((p) => p.slice(1)));
      }

      const walked = (map: typeof maps.glow): unknown[][] => {
        const ctx = new FakeContext({} as HTMLCanvasElement);
        map.drawRoutes(ctx as unknown as CanvasRenderingContext2D, 0, 0, 1);
        return ctx.of('moveTo').map(({ args }) => args);
      };
      expect(walked(maps.minimap)).toEqual(data.districts.flatMap(({ route }) => (route ? [route.points.slice(0, 2)] : [])));
      expect(walked(maps.glow)).toEqual([]);

      // every tile from its own section's picture, two metres to the pixel, and half a pixel over its edges
      const sections = new Map(contexts.map((c) => [c.canvas, pictures.get(c.of('drawImage')[0].args[0])]));
      const [bay, ...drawn] = painted(maps.minimap, 0, 0, 0.5);
      expect(pictures.get(bay.image)).toContain('minato/sea-map.png');
      for (const [x, z] of [
        [6200, 5200],
        [10000, 6800],
      ]) {
        expect(painted(maps.minimap, x, z, 0.5, 1).map((p) => p.image)).toEqual([bay.image]);
      }
      expect(drawn).toHaveLength(strips.length);
      for (const { image, numbers } of drawn.slice(1)) {
        const [left, top, width, height, x, z, across, down] = numbers;
        const strip = strips.slice(1).find((b) => Math.abs(b.minX / 2 - 0.5 - x) + Math.abs(b.minZ / 2 - 0.5 - z) < 0.01)!;
        expect([across, down]).toEqual([width + 1, height + 1]);
        expect([width, height]).toEqual([(strip.maxX - strip.minX) / 2, (strip.maxZ - strip.minZ) / 2]);
        const url = sections.get(image as HTMLCanvasElement)!;
        const [minX, minZ] = guides[SECTIONS.find((name) => url.includes(`${name}-map`))!].district.box;
        expect([minX + left * 2, minZ + top * 2]).toEqual([strip.minX, strip.minZ]);
      }

      // Old Tokaido, before Keikyu's Shinagawa Station, lies in the blank corner of the picture of the section before
      const lit = vi.fn();
      maps.glow.onLoad(lit);
      painted(maps.glow, 3407, 6809, 1, 1);
      await vi.waitFor(() => expect(lit).toHaveBeenCalledTimes(1));
      const [corner] = painted(maps.glow, 3407, 6809, 1, 1);
      expect(pictures.get(corner.image)).toContain('keikyu/tokaido-glow.png');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has every district and sight within the edges that the map is held to', () => {
    const { minX, minZ, maxX, maxZ } = bounds;
    const inside = (x: number, z: number): boolean => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
    expect(data.landmarks.filter(({ x, z }) => !inside(x, z)).map(({ name }) => name)).toEqual([]);
    expect(data.districts.filter(({ box: [x0, z0, x1, z1] }) => !inside(x0, z0) || !inside(x1, z1)).map(({ id }) => id)).toEqual([]);
  });

  it('has distant buildings for every eastern section before its streets stream in', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const distant = await world.loadTile('east-skyline', skyline);
      const seen = ({ tiles, district }: (typeof guides)[string]) =>
        Object.keys(tiles ?? { [district.id]: 0 }).some((name) => distant.getObjectByName('skyline_' + name));
      expect(Object.entries(guides).filter(([, guide]) => !seen(guide))).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the bay visible beside the bridges without drawing water through their decks', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const bay = (await world.loadTile('sea', sea)).getObjectByName('sea')!;
      const wet = (x: number, z: number) => new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0)).intersectObject(bay).length > 0;
      for (const [x, z] of [
        [11648, 8605], // Tokyo Gate Bridge
        [11401, 8824],
        [8880, 10350], // Chubo
        [6701, 3045], // Kachidoki
      ]) {
        expect(wet(x, z), `deck at ${x}, ${z}`).toBe(false);
        expect(wet(x + 50, z), `water beside ${x}, ${z}`).toBe(true);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the truss of Tokyo Gate Bridge outside both sidewalks, with uprights at both ends', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const spans = await Promise.all(['wakasu_16', 'uminomori_10'].map((name) => world.loadTile(name, models[name])));
      for (const span of spans) span.updateMatrixWorld();
      const along = new Vector3(0.74957, 0, -0.66192).normalize();
      for (const side of [-1, 1]) {
        const across = new Vector3(-along.z, 0, along.x).multiplyScalar(side);
        for (const metres of [-384, -300, 0, 140, 150, 300, 384]) {
          const height = Math.abs(metres) === 384 ? 3 : 0.75;
          const centre = new Vector3(11401.26, height, 8824.3).addScaledVector(along, metres);
          const [edge] = new Raycaster(centre, across, 0, 13).intersectObjects(spans);
          expect(edge?.distance, `side ${side} at ${metres} m`).toBeGreaterThan(11);
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('loads all the guides at the start, and a GLB only on arrival, with both the station and the ground', async () => {
    const fetch = vi.fn(readAsset);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 500, height: 500 }));
    try {
      expect(await loadGuides()).toEqual(guides);
      expect(await loadLines()).toEqual(Object.values(lines));
      expect(fetch.mock.calls.filter(([url]) => !url.includes('.json'))).toEqual([]);
      const scene = await world.loadTile('tokyo', models.tokyo);
      expect(scene.getObjectByName('buildings_marunouchi')).toBeDefined();
      expect(scene.getObjectByName('concourse')).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the crowd of the avenue and the station on the pavement, using the actual meshes', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const roads = new Map<string, RoadSurface>();
      for (const name of ['tokyo', ...Object.keys(avenue.tiles!)])
        roads.set(name, RoadSurface.of(await world.loadTile(name, models[name])));
      const onRoad = ([x, z]: [number, number]): boolean => roads.get(tileAt(grid, x, z))?.covers(x, z) ?? false;
      expect(onRoad([5805, 921])).toBe(true); // in front of the station
      for (const points of [...avenue.walks, ...tile.walks]) {
        const track = new Track(points);
        for (let s = 0; s <= track.length; s++) if (onRoad(track.at(s))) throw new Error(`On the road at ${track.at(s)}`);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('includes the station building at its projected location and keeps all its arrivals in the clear', () => {
    const arrivals = data.landmarks.filter((l) => l.district === 'tokyo');
    expect(arrivals.map((l) => l.id)).toEqual(expect.arrayContaining(['tokyo_station', 'jy01', 'jc01', 'm17']));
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

  it('is reached on foot from Shinjuku past every sight of the avenue, each as far as it says', () => {
    const { points, stops } = avenue.district.route!;
    expect(stops.map((s) => s.id)).toEqual(['east_exit', ...avenue.landmarks.map((l) => l.id), 'tokyo_station']);
    expect(stops.at(-1)!.metres).toBe(Math.round(new Track(points).length));
  });

  it('keeps the Sakuradamon gate open up to the stone bank and closes the north end of the moat', () => {
    const gate = city.move({ x: 4490, z: 1384 }, 0, -70, 0.35);
    expect(gate.z).toBeCloseTo(1314);
    expect(city.move(gate, 0, -50, 0.35).z).toBeGreaterThan(1290);
    expect(city.isInside(5230, 480)).toBe(true);
  });

  it('follows Yaesu-dori from the station into the Tsukiji section under the same street name', () => {
    const streets = data.streets.filter((s) => s.name === '八重洲通り' && s.nameEn === 'Yaesu-dori').map((s) => new Track(s.points));
    const walk = new Track([6302, 1132, 6519, 1236, 6605, 1283]);
    for (let s = 0; s < walk.length; s += 5) {
      const [x, z] = walk.at(s);
      expect(city.isClear(x, z, 0.35)).toBe(true);
      expect(streets.some((street) => street.passing(x, z, 12) !== null)).toBe(true);
    }
  });

  it('stops walkers at the four stone posts and the railings of Hachiman Bridge', () => {
    for (const along of [-8, -5, 5, 8]) {
      const start = { x: 9052 + along * 0.982, z: 2010.25 + along * 0.19 };
      for (const side of [-1, 1]) {
        const end = city.move(start, -0.19 * side * 3, 0.982 * side * 3, 0.35);
        expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(1);
      }
    }
  });

  it('keeps the shrine approaches, castle gates and bridges open in both directions, including the join at sea', () => {
    for (const [x, z, endX, endZ] of [
      [3901, -466, 4003, -494], // Yasukuni approach through Shinmon
      [3912, -407, 3917, -389], // Yasukuni south gate
      [6053, -1270, 6069, -1295], // Zuishinmon, across the Kanda Myojin join
      [4417, -453, 4406, -449], // Tayasu
      [4712, -300, 4702, -308], // Shimizu
      [4666, 131, 4662, 120], // Inui
      [5183, 46, 5184, 34], // Hirakawa
      [4829, 101, 4852, 154], // Kitahanebashi
      [5447, 464.4, 5393, 452], // Otemon outer gate
      [5393, 452, 5400.2, 423.8], // Turn north through the inner gate
      [9574, -3062, 9622, -3026], // Between the two paths on the X of Sakura Bridge
      [8696, -2065, 8833, -1982], // Komagata Bridge to the far bank
      [8691, -2057, 8828, -1974], // Both sidewalks across the Asakusa / Kuramae join
      [8701, -2074, 8838, -1991],
      [9041, 2008.3, 9066, 2013], // Hachiman Bridge
      [9053.8, 2002.3, 9050.7, 2018], // Hachimanbori Promenade through the middle of the bridge
      [7200, 2385, 7354, 2557], // Tsukuda Bridge, past the last bend in the riverbank
      [6656, 2988, 6794, 3170], // Kachidoki Bridge
      [6636, 2975.75, 6798, 3191.75], // Through the towers on both sidewalks
      [6654, 2962.25, 6816, 3178.25],
      [7149, 3583, 7160, 3573], // Triton Bridge, both turns and the covered footway
      [7160, 3573, 7220, 3646],
      [7220, 3646, 7212.7, 3652.2],
      [7341, 6408, 7293, 6487], // Nozomi Bridge towards Odaiba
      [11648, 8605, 11401, 8824], // Tokyo Gate Bridge, Wakasu to Umi-no-Mori
    ]) {
      const end = city.move({ x, z }, endX - x, endZ - z, 0.35);
      expect(Math.hypot(end.x - endX, end.z - endZ), `from ${x}, ${z}`).toBeLessThan(0.01);
      const back = city.move(end, x - endX, z - endZ, 0.35);
      expect(Math.hypot(back.x - x, back.z - z), `from ${endX}, ${endZ}`).toBeLessThan(0.01);
    }
    for (const [x, z, id, name, nameJa] of [
      [8710, -2057, 'asakusa', 'Komagata Bridge', '駒形橋'],
      [8828, -1985, 'kuramae', 'Komagata Bridge', '駒形橋'],
      [7190, 3609.5, 'tsukishima', 'Triton Bridge', 'トリトンブリッジ'],
      [11648, 8605, 'wakasu', 'Tokyo Gate Bridge', '東京ゲートブリッジ'],
      [11401, 8824, 'uminomori', 'Tokyo Gate Bridge', '東京ゲートブリッジ'],
    ] as const) {
      expect(locate(data, x, z)).toMatchObject({
        district: { id },
        area: { name, nameJa },
      });
    }
  });

  it('stops at exposed edges, including the non-overlapping portion of a seam', () => {
    const empty = new CollisionWorld([], city.bounds);
    expect(empty.move({ x: -3629, z: 1700 }, -3, 0, 0.35).x).toBeCloseTo(-3629.65);
    expect(empty.move({ x: 5521, z: 800 }, -3, 0, 0.35).x).toBeCloseTo(5518);
    expect(empty.move({ x: 6519, z: 900 }, 3, 0, 0.35).x).toBeCloseTo(6522);
    expect(empty.move({ x: 7269, z: 900 }, 3, 0, 0.35).x).toBeCloseTo(7272);
    expect(empty.move({ x: 13559, z: 900 }, 3, 0, 0.35).x).toBeCloseTo(13559.65);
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
    for (const { district } of Object.values(guides)) {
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
  /** The line in its own guide, and where its stations and floors begin among all. */
  const yamanote = lines['shinagawa/line'].railway;
  const first = rail.stations.findIndex(({ code }) => code === 'JY05');
  const sheets = rail.sheets.indexOf(yamanote.sheets[0]);
  /** The stations' landmarks in the order of the line: most are in the guides of the streets round them. */
  const stations = yamanote.stations.map(({ code }) => data.landmarks.find((l) => l.id === 'jy' + code.slice(2))!);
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
    expect(neighbours(rail, western - 1, 0, 1)[1]).toBeNull();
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

  it('leads from the sight of every station up through its gates and back down', () => {
    // Places uses the first route segment for the initial heading at Tokyo.
    const [, ahead] = pairs(tile.district.route!.points);
    for (const [i, { spawn, name }] of stations.entries()) {
      const [x, z, yaw] = spawn;
      const heading = i === TOKYO ? Math.atan2(x - ahead.x, z - ahead.z) : yaw;
      const top = places.move({ x, z, sheet: null }, -Math.sin(heading) * 49, -Math.cos(heading) * 49, 0.35);
      expect(top.sheet, name).toBe(base + outer.stops[i].sheet);
      const exit = places.move(top, Math.sin(heading) * 49, Math.cos(heading) * 49, 0.35);
      expect(exit.sheet, name).toBeNull();
      expect(Math.hypot(exit.x - x, exit.z - z), name).toBeLessThan(0.1);
      const gate = rail.gates.find((g) => g.station === first + i)!;
      expect(goesOut(gate, top, exit), name).toBe(true);
      expect(goesOut(gate, exit, top), name).toBe(false);
    }
  });

  it('supports both trains all the way into and out of the playable area', async () => {
    vi.stubGlobal('fetch', readAsset);
    try {
      const beside = ['ueno/ueno', 'marunouchi/ginza', 'minato/shimbashi', 'minato/mita', 'minato/shinagawa'];
      const decks: RoadSurface[] = [];
      for (const name of ['tokyo', ...beside.flatMap((section) => Object.keys(guides[section].tiles!))]) {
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
        const stair = yamanote.feet[stop.sheet - sheets];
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
  it('is one walk past every sight', () => {
    // but the Chuo Line's gates at Kanda, round the corner from the Yamanote Line's
    const passed = north.landmarks.filter((l) => l.id !== 'jc02');
    expect(new Set(north.district.route!.stops.map((s) => s.id))).toEqual(new Set(['jy01', ...passed.map((l) => l.id)]));
  });
});

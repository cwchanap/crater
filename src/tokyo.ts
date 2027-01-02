/**
 * Join the western grid, Shinjuku-dori, Tokyo Station, the streets up to Ueno, those along the Keikyu Line to Haneda Airport,
 * those along the Chuo, Marunouchi and Ginza lines, and the walks through the nine wards in the same metre coordinates. Osaka
 * comes the same way, and lies apart from them (cities.ts).
 */
import footprints from '../data/west/footprints.json';
import { centralFootprints, streetNames } from './central';
import { cityAt, cityOf } from './cities';
import { CityMap } from './cityMap';
import { boxAround, type Bounds } from './collision';
import { ARRIVALS_ONLY } from './railSigns';
import { LINES, SECTIONS } from './sections';
import type { District, OtherPlatform, RailLine, RailStop, RailTrack, RailwayData, Sign, World, WorldData } from './world';

/** What the game takes from data/, by its path there. */
const files = import.meta.glob<string>(['../data/*/*.{json,png,glb}', '!../data/work/*', '!../data/*/{osm,street}.json'], {
  query: '?url',
  import: 'default',
  eager: true,
});
const file = (path: string) => files[`../data/${path}`];

export const skyline = file('yotsuya/skyline.glb');
/** The bay, for where its tiles are not loaded (tools/sea.py). */
export const sea = file('minato/sea.glb');
/** The trains of the lines that are not the west's, by the letters of their stations' numbers. */
export const trains: Record<string, string> = {
  KK: file('keikyu/train.glb'),
  JC: file('chuo/rapid.glb'),
  JB: file('chuo/local.glb'),
  M: file('marunouchi/metro.glb'),
  G: file('ginza/ginza.glb'),
};
/** The tiles' models by their names: tokyo, ueno_0_0, gaien_3_4 and so on, and those of the lines under the streets, m08 to m17 and g01 to g19. */
export const models: Record<string, string> = Object.fromEntries(
  Object.entries(files)
    .filter(([path, url]) => path.endsWith('.glb') && ![skyline, sea, ...Object.values(trains)].includes(url))
    .map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]),
);

/** A stop of a section's track: at a station of its own, or `at` one of the west's, on a platform that had no trains yet. */
type SectionStop = RailStop | (Omit<RailStop, 'station' | 'sheet'> & { at: string });

/** A section's stations and tracks, with the line and the train where they are not the west's. */
export interface SectionRailway
  extends Omit<RailwayData, 'train' | 'line' | 'rail' | 'tracks'>, Partial<Pick<RailwayData, 'train' | 'line'>> {
  tracks: (Omit<RailTrack, 'stops'> & { stops: SectionStop[] })[];
  /** Yen from the west's stations, by their ids, to each of its own. */
  through?: Record<string, number[]>;
}

export interface TokyoTile extends Pick<WorldData, 'landmarks' | 'areas' | 'streets' | 'signs' | 'walks'> {
  district: District;
  attribution: string;
  railway?: SectionRailway;
  boards?: number[][];
  roofs?: number[][];
  tiles?: Record<string, District['box']>;
  polygons: number[][];
  tree: number[];
  ginkgo?: number[];
  lamp: number[];
}

/** A line through several sections: its stations as places to go to, and its models under the streets by the boxes they lie in. */
export interface Line extends Pick<TokyoTile, 'attribution' | 'landmarks' | 'boards'> {
  tiles?: Record<string, District['box']>;
  railway: SectionRailway;
}

/** The boxes of a section's tiles by their names. */
const boxesOf = ({ tiles, district }: TokyoTile): Record<string, District['box']> => tiles ?? { [district.id]: district.box };

const boundsOf = ([minX, minZ, maxX, maxZ]: District['box']): Bounds => ({ minX, minZ, maxX, maxZ });

async function asset(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Tokyo: HTTP ${response.status}`);
  return response;
}

export const loadLines = (): Promise<Line[]> => Promise.all(LINES.map(async (name) => (await asset(file(`${name}.json`))).json()));

/** The guides of all sections by their names. Their maps are fetched as they come into view, and each model as the player comes near. */
export const loadGuides = async (): Promise<Record<string, TokyoTile>> =>
  Object.fromEntries(await Promise.all(SECTIONS.map(async (name) => [name, await (await asset(file(`${name}.json`))).json()])));

/** m: a platform's number that is lower than this hangs along the platform. */
const BOARD = 0.5;

/** Rebase the independent section's station and floor indices onto the shared railway. */
function addRailway(west: RailwayData, halls: Sign[], east: SectionRailway) {
  const stations = west.stations.length;
  const sheets = west.sheets.length;
  const tracks = west.tracks.length;
  const { line, train, through = {} } = east;
  for (const track of east.tracks) {
    const stop = (s: SectionStop, i: number): RailStop[] => {
      if (!('at' in s)) return [{ ...s, station: s.station + stations, sheet: s.sheet + sheets }];
      const { at, ...rest } = s;
      const station = west.stations.findIndex(({ id }) => id === at);
      const found = west.others.find((o) => o.station === station && o.platform === s.platform);
      if (!found) return [];
      const goes = i === track.stops.length - 1 ? ARRIVALS_ONLY : ([track.nameJa, track.name] as const);
      join(west, halls, found, track.line ?? line ?? west.line, goes);
      return [{ ...rest, station, sheet: found.sheet }];
    };
    west.tracks.push({
      ...track,
      line: track.line ?? line,
      train,
      stops: track.stops.flatMap(stop),
      ...(track.after !== undefined && { after: track.after + tracks }),
    });
  }
  west.stations.push(...east.stations.map((station) => ({ ...station, line: station.line ?? line })));
  west.others.push(...east.others.map((o) => ({ ...o, station: o.station + stations, sheet: o.sheet + sheets })));
  west.sheets.push(...east.sheets);
  west.feet.push(...east.feet);
  west.doors = [...(west.doors ?? []), ...(east.doors ?? [])];
  west.walks.push(...east.walks.map((w) => ({ ...w, sheet: w.sheet + sheets })));
  west.gates.push(
    ...east.gates.map((g) => ({ ...g, station: g.station + stations, ...(g.sheet !== undefined && { sheet: g.sheet + sheets }) })),
  );
  west.signs.push(...east.signs.map((s) => ({ ...s, station: s.station + stations })));
  // Nothing between disconnected services: fast travel clears a ticket before entering the other section.
  const fares = west.stations.slice(0, stations).map(({ id }) => through[id] ?? east.stations.map(() => 0));
  west.fares.forEach((row, i) => row.push(...fares[i]));
  west.fares.push(...east.fares.map((row, k) => [...fares.map((to) => to[k]), ...row]));
}

/**
 * Gives a platform of the west its trains: it is no longer one of the others, its boards say when they come, and its signs,
 * on it and down in the `halls`, where they go.
 */
function join(west: RailwayData, halls: Sign[], other: OtherPlatform, line: RailLine, [ja, en]: readonly [string, string]): void {
  const { station, platform } = other;
  west.others = west.others.filter((o) => o !== other);
  for (const sign of west.signs) {
    if ((sign.kind !== 'platform' && sign.kind !== 'way') || sign.station !== station || sign.platform !== platform) continue;
    const number = sign.kind === 'platform';
    sign.ja = `${number ? `${platform}番線 ` : ''}${line.nameJa} ${ja}`;
    sign.en = `${number ? `${platform}  ` : ''}${en}`;
    // over the stairs, where the board of a platform with trains is, the number's sign is as large as that
    if (number && sign.h >= BOARD) sign.kind = 'departures';
  }
  for (const sign of halls) {
    if (sign.t === other.nameJa) sign.t = `${line.nameJa} ${ja}`;
    else if (sign.t === other.name) sign.t = en;
  }
}

/**
 * Append the districts of all sections in place. Keep data.bounds on the western grid so tileGrid counts only
 * regular columns. Use the returned bounds for movement and maps across the whole city, and Osaka.
 */
export function addTokyo(data: WorldData, polygons: number[][], tiles: TokyoTile[], railway?: RailwayData) {
  const strips: Record<string, Bounds> = {};
  for (const tile of tiles) {
    for (const [name, extent] of Object.entries(boxesOf(tile))) {
      strips[name] = boundsOf(extent);
      data.tiles.names.push(name);
    }
    if (railway && tile.railway) addRailway(railway, data.signs, tile.railway);
    if (tile.boards) data.boards.push(...tile.boards);
    if (tile.roofs) data.roofs = [...(data.roofs ?? []), ...tile.roofs];
    data.districts.push({ ...tile.district, tiles: Object.values(boxesOf(tile)) });
    if (!data.attribution.includes(tile.attribution)) data.attribution.push(tile.attribution);
    data.landmarks.push(...tile.landmarks);
    data.signs.push(...tile.signs);
    data.streets.push(...streetNames(tile.streets));
    data.areas.push(...tile.areas);
    data.walks.push(...tile.walks);
    data.busy.push(...tile.walks.map(() => 0.8));
    data.props.tree.push(...tile.tree);
    data.props.lamp.push(...tile.lamp);
    if (tile.ginkgo) data.props.ginkgo = [...(data.props.ginkgo ?? []), ...tile.ginkgo];
    polygons.push(...tile.polygons);
  }
  data.tiles.strips = strips;
  const regions = [data.bounds, ...Object.values(strips)];
  return {
    minX: Math.min(...regions.map((b) => b.minX)),
    minZ: Math.min(...regions.map((b) => b.minZ)),
    maxX: Math.max(...regions.map((b) => b.maxX)),
    maxZ: Math.max(...regions.map((b) => b.maxZ)),
    strips: regions,
  };
}

/** Adds a line: the ground at its stations is that of the sections. */
export function addLine(
  data: WorldData,
  railway: RailwayData,
  { tiles = {}, landmarks, attribution, boards = [], railway: own }: Line,
): void {
  data.tiles.under = { ...data.tiles.under, ...Object.fromEntries(Object.entries(tiles).map(([name, box]) => [name, boundsOf(box)])) };
  data.tiles.names.push(...Object.keys(tiles));
  data.landmarks.push(...landmarks);
  data.boards.push(...boards);
  if (!data.attribution.includes(attribution)) data.attribution.push(attribution);
  addRailway(railway, data.signs, own);
}

/** The maps of all sections for the game to draw from; the street map knows the walking routes. */
export function joinMaps(world: World, guides: Record<string, TokyoTile>): { minimap: CityMap; glow: CityMap } {
  const { bounds } = world.data;
  const west = { bounds, tiles: [bounds] };
  const bay = boundsOf(guides['minato/odaiba'].district.bay!);
  const east = Object.entries(guides).map(([name, guide]) => ({
    name,
    bounds: boundsOf(guide.district.box),
    tiles: Object.values(boxesOf(guide)).map(boundsOf),
  }));
  const fetched = async (url: string) => createImageBitmap(await (await asset(url)).blob());
  const routes = world.data.districts.flatMap(({ route }) => (route ? [route.points] : []));
  const withBuildings = (sheet: Bounds, streets: ImageBitmap): HTMLCanvasElement => {
    const { minX, maxX, minZ, maxZ } = sheet;
    const canvas = document.createElement('canvas');
    canvas.width = streets.width;
    canvas.height = streets.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(streets, 0, 0);
    streets.close();
    ctx.scale(canvas.width / (maxX - minX), canvas.height / (maxZ - minZ));
    ctx.translate(-minX, -minZ);
    const plans = sheet === bounds ? (world.data.districts.some((d) => d.id === 'shinjuku') ? footprints : []) : centralFootprints(sheet);
    // Same low and high building colours as tools/maps.py.
    for (const [height, ...ring] of plans) {
      ctx.fillStyle = height < 60 ? '#3a4460' : '#6678a4';
      ctx.beginPath();
      for (let i = 0; i < ring.length; i += 2) ctx.lineTo(ring[i], ring[i + 1]);
      ctx.fill();
    }
    return canvas;
  };
  // The bay and the western grid stay on screen at either scale. Routes are drawn separately.
  const base = [
    { bounds: bay, tiles: [bay], picture: () => fetched(file('minato/sea-map.png')) },
    { ...west, picture: withBuildings(bounds, world.minimap) },
  ];
  const tokyo = cityAt({ x: bounds.minX });
  const city = boxAround(Object.values(guides).flatMap(({ district }) => (cityOf(district) === tokyo ? district.box : [])));
  const overview = { bounds: city, tiles: [city], picture: () => fetched(file('central/overview.png')) };
  return {
    minimap: new CityMap(
      [
        ...base,
        ...east.map((sheet) => ({
          ...sheet,
          // that of Tokyo is large, while Osaka is small enough for its own pictures at any scale
          ...(cityAt({ x: sheet.bounds.minX }) === tokyo && { overview }),
          picture: async () => withBuildings(sheet.bounds, await fetched(file(`${sheet.name}-map.png`))),
        })),
      ],
      routes,
    ),
    glow: new CityMap([
      { ...west, picture: world.glow },
      ...east.map((sheet) => ({ ...sheet, picture: () => fetched(file(`${sheet.name}-glow.png`)) })),
    ]),
  };
}

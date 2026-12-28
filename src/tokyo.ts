/**
 * Join the western grid, Shinjuku-dori, the walk to Shinagawa, the streets up to Ueno, those along the Keikyu Line to
 * Haneda Airport, those along the Chuo Line and those along the Marunouchi Line in the same metre coordinates.
 */
import shimbashi from '../data/shinagawa/shimbashi.glb?url';
import hamamatsucho from '../data/shinagawa/hamamatsucho.glb?url';
import tamachi from '../data/shinagawa/tamachi.glb?url';
import takanawa from '../data/shinagawa/takanawa.glb?url';
import shinagawa from '../data/shinagawa/shinagawa.glb?url';
import konan from '../data/shinagawa/konan.glb?url';
import southGlow from '../data/shinagawa/south-glow.png';
import southMap from '../data/shinagawa/south-map.png';
import southData from '../data/shinagawa/south.json?url';
import tokyoGlow from '../data/tokyo/glow.png';
import tokyoMap from '../data/tokyo/minimap.png';
import tokyoData from '../data/tokyo/tile.json?url';
import tokyo from '../data/tokyo/tokyo.glb?url';
import uenoGlow from '../data/ueno/ueno-glow.png';
import uenoMap from '../data/ueno/ueno-map.png';
import uenoData from '../data/ueno/ueno.json?url';
import tokaidoGlow from '../data/keikyu/tokaido-glow.png';
import tokaidoMap from '../data/keikyu/tokaido-map.png';
import tokaidoData from '../data/keikyu/tokaido.json?url';
import kamataGlow from '../data/keikyu/kamata-glow.png';
import kamataMap from '../data/keikyu/kamata-map.png';
import kamataData from '../data/keikyu/kamata.json?url';
import hanedaGlow from '../data/keikyu/haneda-glow.png';
import hanedaMap from '../data/keikyu/haneda-map.png';
import hanedaData from '../data/keikyu/haneda.json?url';
import keikyuTrain from '../data/keikyu/train.glb?url';
import gaienGlow from '../data/chuo/gaien-glow.png';
import gaienMap from '../data/chuo/gaien-map.png';
import gaienData from '../data/chuo/gaien.json?url';
import iidabashiGlow from '../data/chuo/iidabashi-glow.png';
import iidabashiMap from '../data/chuo/iidabashi-map.png';
import iidabashiData from '../data/chuo/iidabashi.json?url';
import ochanomizuGlow from '../data/chuo/ochanomizu-glow.png';
import ochanomizuMap from '../data/chuo/ochanomizu-map.png';
import ochanomizuData from '../data/chuo/ochanomizu.json?url';
import localTrain from '../data/chuo/local.glb?url';
import rapidTrain from '../data/chuo/rapid.glb?url';
import akasakaGlow from '../data/marunouchi/akasaka-glow.png';
import akasakaMap from '../data/marunouchi/akasaka-map.png';
import akasakaData from '../data/marunouchi/akasaka.json?url';
import kasumigasekiGlow from '../data/marunouchi/kasumigaseki-glow.png';
import kasumigasekiMap from '../data/marunouchi/kasumigaseki-map.png';
import kasumigasekiData from '../data/marunouchi/kasumigaseki.json?url';
import ginzaGlow from '../data/marunouchi/ginza-glow.png';
import ginzaMap from '../data/marunouchi/ginza-map.png';
import ginzaData from '../data/marunouchi/ginza.json?url';
import metroData from '../data/marunouchi/line.json?url';
import metroTrain from '../data/marunouchi/metro.glb?url';
import avenueGlow from '../data/yotsuya/avenue-glow.png';
import avenueMap from '../data/yotsuya/avenue-map.png';
import avenueData from '../data/yotsuya/avenue.json?url';
import gyoen from '../data/yotsuya/gyoen.glb?url';
import hanzomon from '../data/yotsuya/hanzomon.glb?url';
import kojimachi from '../data/yotsuya/kojimachi.glb?url';
import sakurada from '../data/yotsuya/sakurada.glb?url';
import skyline from '../data/yotsuya/skyline.glb?url';
import yotsuya from '../data/yotsuya/yotsuya.glb?url';
import { CityMap, type Piece } from './cityMap';
import type { Bounds } from './collision';
import { ARRIVALS_ONLY } from './railSigns';
import type { District, OtherPlatform, RailLine, RailStop, RailTrack, RailwayData, Sign, World, WorldData } from './world';

export { skyline };
/** The trains of the lines that are not the west's, by the letters of their stations' numbers. */
export const trains: Record<string, string> = { KK: keikyuTrain, JC: rapidTrain, JB: localTrain, M: metroTrain };
/** Models that are the squares of a grid are found by their names: ueno_0_0.glb, gaien_3_4.glb and so on. */
const squares = Object.entries(
  import.meta.glob<string>(['../data/ueno/*.glb', '../data/keikyu/*_*.glb', '../data/chuo/*_*.glb', '../data/marunouchi/*_*.glb'], {
    query: '?url',
    import: 'default',
    eager: true,
  }),
);
/** Those of the line under the streets: m08.glb and so on, by the numbers of its stations. */
const stations = Object.entries(
  import.meta.glob<string>('../data/marunouchi/m[0-9]*.glb', { query: '?url', import: 'default', eager: true }),
);
export const models: Record<string, string> = {
  gyoen,
  yotsuya,
  kojimachi,
  hanzomon,
  sakurada,
  tokyo,
  shimbashi,
  hamamatsucho,
  tamachi,
  takanawa,
  shinagawa,
  konan,
  ...Object.fromEntries([...squares, ...stations].map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url])),
};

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
  lamp: number[];
}

/** A line under the streets of other sections: its models, by the boxes they lie in, and its stations as places to go to. */
export interface Metro extends Pick<TokyoTile, 'attribution' | 'landmarks'> {
  tiles: Record<string, District['box']>;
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

/** The guide of the line under the streets. */
export const loadMetro = async (): Promise<Metro> => (await asset(metroData)).json();

/** Fetch guides and maps at startup. Each model streams in as the player approaches. */
export async function loadTokyo() {
  const image = async (url: string) => createImageBitmap(await (await asset(url)).blob());
  const load = async (guide: string, map: string, lights: string) => {
    const [tile, minimap, glow] = await Promise.all([
      asset(guide).then((response): Promise<TokyoTile> => response.json()),
      image(map),
      image(lights),
    ]);
    return { tile, bounds: boundsOf(tile.district.box), minimap, glow };
  };
  return Promise.all([
    load(avenueData, avenueMap, avenueGlow),
    load(tokyoData, tokyoMap, tokyoGlow),
    load(southData, southMap, southGlow),
    load(uenoData, uenoMap, uenoGlow),
    load(tokaidoData, tokaidoMap, tokaidoGlow),
    load(kamataData, kamataMap, kamataGlow),
    load(hanedaData, hanedaMap, hanedaGlow),
    load(gaienData, gaienMap, gaienGlow),
    load(iidabashiData, iidabashiMap, iidabashiGlow),
    load(ochanomizuData, ochanomizuMap, ochanomizuGlow),
    load(akasakaData, akasakaMap, akasakaGlow),
    load(kasumigasekiData, kasumigasekiMap, kasumigasekiGlow),
    load(ginzaData, ginzaMap, ginzaGlow),
  ]);
}

/** m: a platform's number that is no higher than this hangs along the platform. */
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
  west.others.push(...east.others.map((o) => ({ ...o, station: o.station + stations, sheet: o.sheet + sheets })));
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
    if (number && sign.h > BOARD) sign.kind = 'departures';
  }
  for (const sign of halls) {
    if (sign.t === other.nameJa) sign.t = `${line.nameJa} ${ja}`;
    else if (sign.t === other.name) sign.t = en;
  }
}

/**
 * Append the eastern districts in place. Keep data.bounds on the western grid so tileGrid counts only
 * regular columns. Use the returned bounds for movement and maps across the whole city.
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
    data.streets.push(...tile.streets);
    data.areas.push(...tile.areas);
    data.walks.push(...tile.walks);
    data.busy.push(...tile.walks.map(() => 0.8));
    data.props.tree.push(...tile.tree);
    data.props.lamp.push(...tile.lamp);
    polygons.push(...tile.polygons);
  }
  data.tiles.strips = strips;
  const regions = [data.bounds, ...Object.values(strips)];
  return {
    minX: data.bounds.minX,
    minZ: Math.min(...regions.map((b) => b.minZ)),
    maxX: Math.max(...regions.map((b) => b.maxX)),
    maxZ: Math.max(...regions.map((b) => b.maxZ)),
    strips: regions,
  };
}

/** Puts a line under the streets of all of them: its stations are places to go to, but the ground above is not its own. */
export function addMetro(data: WorldData, railway: RailwayData, metro: Metro): void {
  data.tiles.under = Object.fromEntries(Object.entries(metro.tiles).map(([name, box]) => [name, boundsOf(box)]));
  data.tiles.names.push(...Object.keys(metro.tiles));
  data.landmarks.push(...metro.landmarks);
  if (!data.attribution.includes(metro.attribution)) data.attribution.push(metro.attribution);
  addRailway(railway, metro.railway);
}

/** The maps of all sections for the game to draw from, with the walking routes on the street map. */
export function joinMaps(world: World, east: Awaited<ReturnType<typeof loadTokyo>>[number][]) {
  const west = world.data.bounds;
  const sources = [
    { bounds: west, tiles: [west], minimap: world.minimap, glow: world.glow },
    ...east.map((section) => ({ ...section, tiles: Object.values(boxesOf(section.tile)).map(boundsOf) })),
  ];
  const routes = east.flatMap(({ tile }) => (tile.district.route ? [tile.district.route.points] : []));
  const withRoutes = ({ bounds, minimap }: (typeof sources)[number]) => {
    const canvas = document.createElement('canvas');
    canvas.width = minimap.width;
    canvas.height = minimap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(canvas.width / (bounds.maxX - bounds.minX), canvas.height / (bounds.maxZ - bounds.minZ));
    ctx.translate(-bounds.minX, -bounds.minZ);
    ctx.drawImage(minimap, bounds.minX, bounds.minZ, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
    minimap.close();
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 6;
    for (const points of routes) {
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.stroke();
    }
    return canvas;
  };
  /** Of a section's picture, its own tiles only: what is blank in it is another section's ground. */
  const pieces = ({ bounds, tiles }: (typeof sources)[number], image: HTMLCanvasElement | ImageBitmap): Piece[] => {
    const across = image.width / (bounds.maxX - bounds.minX);
    const down = image.height / (bounds.maxZ - bounds.minZ);
    return tiles.map((b) => ({
      bounds: b,
      image,
      at: [(b.minX - bounds.minX) * across, (b.minZ - bounds.minZ) * down, (b.maxX - b.minX) * across, (b.maxZ - b.minZ) * down],
    }));
  };
  return {
    minimap: new CityMap(sources.flatMap((source) => pieces(source, withRoutes(source)))),
    glow: new CityMap(sources.flatMap((source) => pieces(source, source.glow))),
  };
}

/** Join the western grid, Shinjuku-dori, the walk to Shinagawa and the streets up to Ueno in the same metre coordinates. */
import forum from '../data/shinagawa/forum.glb?url';
import yurakucho from '../data/shinagawa/yurakucho.glb?url';
import shimbashi from '../data/shinagawa/shimbashi.glb?url';
import hamamatsucho from '../data/shinagawa/hamamatsucho.glb?url';
import tamachi from '../data/shinagawa/tamachi.glb?url';
import takanawa from '../data/shinagawa/takanawa.glb?url';
import shinagawa from '../data/shinagawa/shinagawa.glb?url';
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
import avenueGlow from '../data/yotsuya/avenue-glow.png';
import avenueMap from '../data/yotsuya/avenue-map.png';
import avenueData from '../data/yotsuya/avenue.json?url';
import gyoen from '../data/yotsuya/gyoen.glb?url';
import hanzomon from '../data/yotsuya/hanzomon.glb?url';
import kojimachi from '../data/yotsuya/kojimachi.glb?url';
import sakurada from '../data/yotsuya/sakurada.glb?url';
import skyline from '../data/yotsuya/skyline.glb?url';
import yotsuya from '../data/yotsuya/yotsuya.glb?url';
import type { Bounds } from './collision';
import type { District, RailwayData, World, WorldData } from './world';

export { skyline };
/** Ueno's models are the squares of a grid, so they are found by their names: ueno_0_0.glb and so on. */
const ueno = Object.entries(import.meta.glob<string>('../data/ueno/*.glb', { query: '?url', import: 'default', eager: true }));
export const models: Record<string, string> = {
  gyoen,
  yotsuya,
  kojimachi,
  hanzomon,
  sakurada,
  tokyo,
  forum,
  yurakucho,
  shimbashi,
  hamamatsucho,
  tamachi,
  takanawa,
  shinagawa,
  ...Object.fromEntries(ueno.map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url])),
};

export interface TokyoTile extends Pick<WorldData, 'landmarks' | 'areas' | 'streets' | 'signs' | 'walks'> {
  district: District;
  attribution: string;
  railway?: Omit<RailwayData, 'train' | 'line' | 'rail'>;
  boards?: number[][];
  tiles?: Record<string, District['box']>;
  polygons: number[][];
  tree: number[];
  lamp: number[];
}

const boundsOf = ([minX, minZ, maxX, maxZ]: District['box']): Bounds => ({ minX, minZ, maxX, maxZ });

/** Fetch guides and maps at startup. Each model streams in as the player approaches. */
export async function loadTokyo() {
  const asset = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Tokyo: HTTP ${response.status}`);
    return response;
  };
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
  ]);
}

/** Rebase the independent section's station and floor indices onto the shared railway. */
function addRailway(west: RailwayData, east: NonNullable<TokyoTile['railway']>) {
  const stations = west.stations.length;
  const sheets = west.sheets.length;
  for (const track of east.tracks) {
    west.tracks.push({ ...track, stops: track.stops.map((s) => ({ ...s, station: s.station + stations, sheet: s.sheet + sheets })) });
  }
  west.stations.push(...east.stations);
  west.sheets.push(...east.sheets);
  west.feet.push(...east.feet);
  west.walks.push(...east.walks.map((w) => ({ ...w, sheet: w.sheet + sheets })));
  west.gates.push(...east.gates.map((g) => ({ ...g, station: g.station + stations })));
  west.signs.push(...east.signs.map((s) => ({ ...s, station: s.station + stations })));
  // Disconnected services: fast travel clears a ticket before entering the other section.
  for (const row of west.fares) row.push(...east.stations.map(() => 0));
  west.fares.push(...east.fares.map((row) => [...Array<number>(stations).fill(0), ...row]));
}

/**
 * Append the eastern districts in place. Keep data.bounds on the western grid so tileGrid counts only
 * regular columns. Use the returned bounds for movement and maps across the whole city.
 */
export function addTokyo(data: WorldData, polygons: number[][], tiles: TokyoTile[], railway?: RailwayData) {
  const strips: Record<string, Bounds> = {};
  for (const tile of tiles) {
    const { id, box } = tile.district;
    for (const [name, extent] of Object.entries(tile.tiles ?? { [id]: box })) {
      strips[name] = boundsOf(extent);
      data.tiles.names.push(name);
    }
    if (railway && tile.railway) addRailway(railway, tile.railway);
    if (tile.boards) data.boards.push(...tile.boards);
    data.districts.push(tile.district);
    data.attribution.push(tile.attribution);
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

/** Metres per pixel of the joined images. Older iPhones and iPads cannot paint more than 16.8 megapixels at once. */
const PIXEL = 2.25;

/** Join each image once at startup. Only the diffuse light map can afford coarser pixels on phones. */
export async function stitchMaps(world: World, east: Awaited<ReturnType<typeof loadTokyo>>, bounds: Bounds, phone: boolean) {
  const sources = [{ bounds: world.data.bounds, minimap: world.minimap, glow: world.glow.image as ImageBitmap }, ...east];
  // Paint the long southern image first. Its unused north-west corner lies under Sakurada.
  sources.sort((a, b) => b.bounds.maxZ - a.bounds.maxZ);
  const atlas = (key: 'minimap' | 'glow', metres: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((bounds.maxX - bounds.minX) / metres);
    canvas.height = Math.ceil((bounds.maxZ - bounds.minZ) / metres);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = key === 'glow' ? '#000' : '#10141d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / (bounds.maxX - bounds.minX), canvas.height / (bounds.maxZ - bounds.minZ));
    ctx.translate(-bounds.minX, -bounds.minZ);
    for (const {
      bounds: { minX, minZ, maxX, maxZ },
      [key]: image,
    } of sources) {
      ctx.drawImage(image, minX, minZ, maxX - minX, maxZ - minZ);
      image.close();
    }
    if (key === 'minimap') {
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 6;
      for (const { tile } of east) {
        const points = tile.district.route?.points;
        if (!points) continue;
        ctx.beginPath();
        for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
        ctx.stroke();
      }
    }
    return createImageBitmap(canvas);
  };
  world.glow.image = await atlas('glow', phone ? 4 : PIXEL);
  world.minimap = await atlas('minimap', PIXEL);
}

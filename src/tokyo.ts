/** Join the western grid, Shinjuku-dori and Tokyo Station in the same metre coordinates. */
import tokyoGlow from '../data/tokyo/glow.png';
import tokyoMap from '../data/tokyo/minimap.png';
import tokyoData from '../data/tokyo/tile.json?url';
import tokyo from '../data/tokyo/tokyo.glb?url';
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
import type { District, World, WorldData } from './world';

export { skyline };
export const models: Record<string, string> = { gyoen, yotsuya, kojimachi, hanzomon, sakurada, tokyo };

export interface TokyoTile extends Pick<WorldData, 'landmarks' | 'areas' | 'streets' | 'signs' | 'walks'> {
  district: District;
  attribution: string;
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
  return Promise.all([load(avenueData, avenueMap, avenueGlow), load(tokyoData, tokyoMap, tokyoGlow)]);
}

/**
 * Append the eastern districts in place. Keep data.bounds on the western grid so tileGrid counts only
 * regular columns. Use the returned bounds for movement and maps across the whole city.
 */
export function addTokyo(data: WorldData, polygons: number[][], tiles: TokyoTile[]) {
  const strips: Record<string, Bounds> = {};
  for (const tile of tiles) {
    const { id, box } = tile.district;
    for (const [name, extent] of Object.entries(tile.tiles ?? { [id]: box })) {
      strips[name] = boundsOf(extent);
      data.tiles.names.push(name);
    }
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
  return { ...data.bounds, maxX: regions[regions.length - 1].maxX, strips: regions };
}

/** Join each image once at startup. Only the diffuse light map can afford coarser pixels on phones. */
export async function stitchMaps(world: World, east: Awaited<ReturnType<typeof loadTokyo>>, bounds: Bounds, phone: boolean) {
  const sources = [{ bounds: world.data.bounds, minimap: world.minimap, glow: world.glow.image as ImageBitmap }, ...east];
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
  world.glow.image = await atlas('glow', phone ? 4 : 2);
  world.minimap = await atlas('minimap', 2);
}

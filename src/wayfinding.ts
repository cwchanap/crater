/** Where the player is and how the signs and maps say it: district and area, distances, and what a map shows. */
import type { Bounds } from './collision';
import { clamp, inRing } from './math';
import type { Area, District, Landmark, WorldData } from './world';

interface Point {
  x: number;
  z: number;
}

/** A map keeps this much room round what it shows, and is at least this far across (metres). */
const MAP_ROOM = 120;
const MAP_ACROSS = 900;

/** The district a point is in, or the nearest one for a point outside them all. */
export function districtAt(districts: readonly District[], x: number, z: number): District {
  let nearest = districts[0];
  let least = Infinity;
  for (const district of districts) {
    for (const [x0, z0, x1, z1] of district.tiles ?? [district.box]) {
      const away = Math.max(x0 - x, 0, x - x1) + Math.max(z0 - z, 0, z - z1);
      if (away === 0) return district;
      if (away >= least) continue;
      least = away;
      nearest = district;
    }
  }
  return nearest;
}

export interface Whereabouts {
  /** The area's district, which near a border may be the neighbouring one; with no area, the district of the point. */
  district: District;
  /** A nearby sight or entrance, then the mapped neighbourhood, or null away from them all. */
  area: Area | null;
  /** The area's number among those of its district, from 1; 0 with no area. */
  number: number;
}

// The guides are fixed once the city is joined. Number their badges once, instead of looking up
// the district of every preceding address on each frame of a walk.
const badges = new WeakMap<Area[], { districts: District[]; entries: Map<Area, Whereabouts> }>();

function badge(districts: District[], areas: Area[], area: Area): Whereabouts {
  let index = badges.get(areas);
  if (index?.districts !== districts) {
    const counts = new Map<District, number>();
    const entries = new Map<Area, Whereabouts>();
    for (const each of areas) {
      const district = districtAt(districts, each.x, each.z);
      const number = (counts.get(district) ?? 0) + 1;
      counts.set(district, number);
      entries.set(each, { district, area: each, number });
    }
    index = { districts, entries };
    badges.set(areas, index);
  }
  return index.entries.get(area)!;
}

export function locate({ districts, areas }: Pick<WorldData, 'districts' | 'areas'>, x: number, z: number): Whereabouts {
  let area: Area | null = null;
  let neighbourhood: Area | null = null;
  let depth = 1;
  for (const each of areas) {
    if (each.rings) {
      // Parks and shopping streets precede census boundaries. The label's centre need not be near the street.
      if (Math.abs(x - each.x) < each.r && Math.abs(z - each.z) < each.r && each.rings.some((ring) => inRing(ring, x, z))) {
        neighbourhood = each;
        break; // Later circles are fallbacks for areas outside the mapped neighbourhoods.
      }
      continue;
    }
    const d = Math.hypot(x - each.x, z - each.z) / each.r;
    if (d >= depth) continue;
    depth = d;
    area = each;
  }
  if (neighbourhood && (!area || districtAt(districts, area.x, area.z) !== districtAt(districts, x, z))) area = neighbourhood;
  if (!area) return { district: districtAt(districts, x, z), area, number: 0 };
  return badge(districts, areas, area);
}

/** The gates of stations whose landmarks have no number, where the nearest with the name of the station is another place or none. */
const GATES: Record<string, string> = { M08: 'metro_promenade', JY20: 'hachiko_gate' };

/**
 * Where one arrives for a line's stop at a station: the landmark that has its number, or else the nearest with the station's
 * name.
 */
export function stationEntrance(
  landmarks: readonly Landmark[],
  stationJa: string,
  { code, x, z }: { code: string; x: number; z: number },
): Landmark {
  const away = (landmark: Landmark): number => Math.hypot(landmark.x - x, landmark.z - z);
  const own = landmarks.find(({ id }) => id === (GATES[code] ?? code.toLowerCase()));
  if (own) return own;
  const named = landmarks.filter(({ nameJa }) => nameJa.startsWith(stationJa));
  return (named.length ? named : landmarks).reduce((a, b) => (away(b) < away(a) ? b : a));
}

export function distanceText(metres: number): string {
  const whole = Math.round(metres);
  return whole < 1000 ? `${whole} m` : `${(whole / 1000).toFixed(1)} km`;
}

/** The middle of a view `size` metres long, as near `middle` as keeps it within from..to; that of those where longer. */
function within(middle: number, size: number, from: number, to: number): number {
  return size < to - from ? clamp(middle, from + size / 2, to - size / 2) : (from + to) / 2;
}

/**
 * Centre and scale (pixels per metre) of a north-up map holding all the points. With city bounds, keep as much
 * of the map inside them as possible. Otherwise centre on the points. At its closest it is `across` metres wide.
 */
export function mapView(
  points: readonly Point[],
  width: number,
  height: number,
  bounds?: Bounds,
  across = MAP_ACROSS,
): Point & { scale: number } {
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const scale = Math.min(Math.min(width, height) / across, width / (east - west + 2 * MAP_ROOM), height / (south - north + 2 * MAP_ROOM));
  const x = (west + east) / 2;
  const z = (north + south) / 2;
  if (!bounds) return { x, z, scale };
  return { x: within(x, width / scale, bounds.minX, bounds.maxX), z: within(z, height / scale, bounds.minZ, bounds.maxZ), scale };
}

/** A house on a map: an apartment for rent, or in green the player's own. */
export function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rented: boolean): void {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y - size * 0.1);
  ctx.lineTo(x + size * 0.7, y - size * 0.1);
  ctx.lineTo(x + size * 0.7, y + size * 0.85);
  ctx.lineTo(x - size * 0.7, y + size * 0.85);
  ctx.lineTo(x - size * 0.7, y - size * 0.1);
  ctx.lineTo(x - size, y - size * 0.1);
  ctx.closePath();
  ctx.fillStyle = rented ? '#8fc31f' : '#d9553a';
  ctx.strokeStyle = '#f6f4ee';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
}

/** A bike station on a map: a diamond in the colour of its service. */
export function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string, outline: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.strokeStyle = '#f6f4ee';
  ctx.lineWidth = outline;
  ctx.fill();
  ctx.stroke();
}

/** A pin with its tip at (x, y), and a number in its head. Returns where down the map the middle of the head is. */
export function drawPin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colour: string,
  ink: string,
  number: string,
): number {
  const middle = y - size * 1.5;
  ctx.beginPath();
  ctx.arc(x, middle, size, Math.PI * 0.8, Math.PI * 0.2);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.strokeStyle = '#f6f4ee';
  ctx.lineWidth = size * 0.17;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = `700 ${size + 1}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(number, x, middle + 0.5);
  return middle;
}

/** The player's bike on a map, where they left it: a ring in the colour of its service. */
export function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string): void {
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fillStyle = '#f6f4ee';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = colour;
  ctx.stroke();
}

/** The player's arrow on a map, pointing up before it is turned clockwise by `angle`. */
export function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, scale: number, colour: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.strokeStyle = '#16181d';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

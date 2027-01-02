/**
 * The cities of the game. Each is a map of its own, and one gets from one to the other by fast travel alone. All share the same
 * metres, in which Osaka lies some 20 km west of Shinjuku: further off than one sees, and near enough for whole centimetres.
 */
import { boxAround, type Bounds, type Extent, type Point } from './collision';
import { t, type Words } from './language';
import { distanceText } from './wayfinding';
import type { District } from './world';

export interface City {
  id: string;
  names: Words;
}

const TOKYO: City = { id: 'tokyo', names: ['東京', 'Tokyo', '東京'] };
const OSAKA: City = { id: 'osaka', names: ['大阪', 'Osaka', '大阪'] };
/** In the order of their buttons on the map. */
export const CITIES: readonly City[] = [TOKYO, OSAKA];
/** m: all of Osaka lies west of this, and all of Tokyo east of it. */
const BETWEEN = -10_000;

export const cityAt = ({ x }: { x: number }): City => (x < BETWEEN ? OSAKA : TOKYO);

export const cityOf = ({ box: [x] }: Pick<District, 'box'>): City => cityAt({ x });

/** The bounds of one of the cities on a map that may have several. */
export function boundsOf(city: City, extent: Extent): Bounds {
  const own = (extent.strips ?? [extent]).filter(({ minX }) => cityAt({ x: minX }) === city);
  return boxAround(own.flatMap(({ minX, minZ, maxX, maxZ }) => [minX, minZ, maxX, maxZ]));
}

/** How far off a place is, or the name of its city for one in another. */
export const farOff = (from: Point, to: Point): string =>
  cityAt(from) === cityAt(to) ? distanceText(Math.hypot(to.x - from.x, to.z - from.z)) : t(cityAt(to).names);

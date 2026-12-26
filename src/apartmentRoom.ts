/**
 * The inside of an apartment as a place to walk in, up in its building: walls and furniture to go round, its floor, what
 * the camera may do there, and what is within reach. It stands in for the city's own places while one is in it.
 */
import { LAYOUTS, SET_BACK, type Apartment, type Layout } from './apartments';
import type { Surroundings } from './camera';
import { CollisionWorld, type Point } from './collision';
import { INDOORS, UNDER, type Ground, type Spot } from './places';
import { toLocal, toWorld } from './storeRooms';

/** What one can use in an apartment. */
export type Use = 'door' | 'bed';

/** m: what is used from this near. */
const REACH = 0.9;
/** m: how thick the walls are to whoever walks or looks into them. */
const WALL = 0.5;
/** m: a rug is walked on, not round. */
const FLAT = 0.05;

/** How high a piece of furniture stands in a room of `ceiling` metres. */
export const HEIGHTS: Record<Layout['furniture'][number]['kind'], (ceiling: number) => number> = {
  bath: (ceiling) => ceiling,
  bed: () => 0.55,
  chair: () => 0.86,
  counter: () => 0.9,
  desk: () => 0.74,
  dining: () => 0.74,
  fridge: () => 1.75,
  island: () => 0.92,
  lamp: () => 1.55,
  plant: () => 1.35,
  rug: () => 0.02,
  screen: (ceiling) => ceiling,
  shelf: () => 1.9,
  sofa: () => 0.8,
  table: () => 0.38,
  tv: () => 0.42,
  wardrobe: () => 2.2,
};

export class ApartmentRoom implements Ground {
  readonly layout: Layout;
  /** The room's frame in the city: `y` is its floor. */
  readonly frame: { x: number; y: number; z: number; yaw: number };
  private readonly solid: CollisionWorld;

  constructor({ x, y, z, yaw, layout }: Apartment) {
    this.layout = LAYOUTS[layout];
    const [ox, oz] = toWorld({ x, z, yaw }, 0, -SET_BACK);
    this.frame = { x: ox, y, z: oz, yaw };
    const [width, depth, ceiling] = this.layout.size;
    const half = width / 2;
    const solids: [x0: number, x1: number, z0: number, z1: number, height: number][] = [
      [-half - WALL, half + WALL, 0, WALL, ceiling],
      [-half - WALL, half + WALL, -depth - WALL, -depth, ceiling],
      [-half - WALL, -half, -depth, 0, ceiling],
      [half, half + WALL, -depth, 0, ceiling],
    ];
    for (const { kind, at } of this.layout.furniture) {
      const height = HEIGHTS[kind](ceiling);
      if (height > FLAT) solids.push([...at, height]);
    }
    const reach = width + depth;
    this.solid = new CollisionWorld(
      solids.map(([x0, x1, z0, z1, height]) => [
        y + height,
        ...[
          [x0, z0],
          [x0, z1],
          [x1, z1],
          [x1, z0],
        ].flatMap(([lx, lz]) => toWorld(this.frame, lx, lz)),
      ]),
      { minX: ox - reach, maxX: ox + reach, minZ: oz - reach, maxZ: oz + reach },
      4,
    );
  }

  floor(): number {
    return this.frame.y;
  }

  move({ x, z }: Point, dx: number, dz: number, r: number): Spot {
    return { ...this.solid.move({ x, z }, dx, dz, r), sheet: null };
  }

  findFree(x: number, z: number, _sheet: number | null, r: number): Spot {
    return { ...this.solid.findFree(x, z, r), sheet: null };
  }

  /** Where one stands on coming in, looking at the window. */
  arrival(): Point & { yaw: number } {
    const [x, z] = toWorld(this.frame, ...this.layout.arrive);
    return { x, z, yaw: this.frame.yaw + Math.PI };
  }

  /** What is within reach of (x, z): the nearer, if both are. */
  use({ x, z }: Point): Use | null {
    const [lx, lz] = toLocal(this.frame, x, z);
    const away = ([x0, x1, z0, z1]: readonly number[]): number => Math.hypot(Math.max(x0 - lx, 0, lx - x1), Math.max(z0 - lz, 0, lz - z1));
    const { door, size, furniture } = this.layout;
    const toDoor = away([door[0], door[1], -size[1], -size[1]]);
    const toBed = Math.min(...furniture.filter(({ kind }) => kind === 'bed').map(({ at }) => away(at)));
    if (Math.min(toDoor, toBed) > REACH) return null;
    return toDoor < toBed ? 'door' : 'bed';
  }

  /** What the camera has to deal with. */
  surroundings(): Surroundings {
    const top = this.frame.y + this.layout.size[2] - UNDER;
    return {
      raycast: (...ray) => this.solid.raycast(...ray),
      wallDistance: (_x, _z, reach) => reach,
      floor: () => this.frame.y,
      ceiling: () => top,
      under: () => Infinity,
      cap: top,
      ...INDOORS,
    };
  }
}

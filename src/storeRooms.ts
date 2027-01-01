/**
 * Where the stores' rooms are: each store's own frame (docs/stores.md), who is in which, what is within reach there, and
 * where its doorway is.
 */
import { CollisionWorld, type Bounds } from './collision';
import { clamp } from './math';
import type { StoreKind, StoreLabel, StoreSite, StoresData, StoreSpot } from './world';

/** m: a spot can be used from this near. */
export const REACH = 1.1;
/** m: the spot in hand is kept until it is this far out of reach, or another is this much nearer. */
const HOLD = 0.15;
/** m past the walls someone has to be to count as out again, so that standing on the threshold does not flicker. */
const LEAVE = 0.3;
/** m behind the front that is still the doorway. */
const DOORWAY = 0.15;
/** m: a board is this thick for the camera, and its frame this much wider than what is lettered. */
const THICK = 0.06;
const FRAME = 0.04;
/** m over a board that the camera does not look through either: it would see the player's head there, and the board below. */
const OVER = 0.3;

/** Names a store by where it stands: its number changes when the city is built with other stores in it. */
export const addressOf = ({ x, z }: Pick<StoreSite, 'x' | 'z'>): string => `${x},${z}`;

/** Where a store's own frame, or anything's with a front, stands in the city. */
type Frame = Pick<StoreSite, 'x' | 'z' | 'yaw'>;

/** World to a store's own frame: +x to the right of someone looking in, +z out to the street. */
export function toLocal({ x, z, yaw }: Frame, wx: number, wz: number): [x: number, z: number] {
  const [cos, sin, dx, dz] = [Math.cos(yaw), Math.sin(yaw), wx - x, wz - z];
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

export function toWorld({ x, z, yaw }: Frame, lx: number, lz: number): [x: number, z: number] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
}

/** Does it hang in the doorway, like the letters of a noren? Everyone goes under those, and so does the camera. */
const inDoorway = ({ x, z }: StoreLabel, { door }: StoreKind): boolean => z > -DOORWAY && x > door[0] && x < door[1];

/** What hangs in the doorways of the stores, as the boards of world.json: x and z of its two ends, and its lower edge. */
export function overDoors({ kinds, sites }: StoresData): number[][] {
  return sites.flatMap((site) => {
    const kind = kinds[site.kind];
    const labels = kind.labels.filter((label) => inDoorway(label, kind));
    if (!labels.length) return [];
    const [left, right] = kind.door.map((x) => toWorld(site, x, 0));
    return [[...left, ...right, Math.min(...labels.map(({ y, h }) => y - h / 2))]];
  });
}

/**
 * The other boards with words in the stores as thin walls from their lower edge to a bit over their upper. They are for the camera
 * alone, which is not to look at the player through one: nobody walks into them, for they hang or stand on something.
 */
export function boardWalls({ kinds, sites }: StoresData, bounds: Bounds): CollisionWorld {
  const walls: number[][] = [];
  const levels: [number, number][] = [];
  for (const site of sites) {
    const kind = kinds[site.kind];
    for (const label of kind.labels) {
      if (inDoorway(label, kind)) continue;
      const { x, y, z, yaw, w, h } = label;
      const board = { x, z, yaw: (yaw * Math.PI) / 180 };
      const [half, top] = [w / 2 + FRAME, y + h / 2 + FRAME];
      const corners = [
        [-half, -THICK / 2],
        [half, -THICK / 2],
        [half, THICK / 2],
        [-half, THICK / 2],
      ];
      walls.push([top + OVER, ...corners.flatMap(([u, v]) => toWorld(site, ...toWorld(board, u, v)))]);
      levels.push([y - h / 2 - FRAME, top + OVER]);
    }
  }
  return new CollisionWorld(walls, bounds, 4, levels);
}

export class StoreRooms {
  constructor(readonly data: StoresData) {}

  /** What `store` shares with the others of its kind. */
  kind(store: number): StoreKind {
    return this.data.kinds[this.data.sites[store].kind];
  }

  /** Height of the room. */
  height(store: number): number {
    return this.kind(store).size[2];
  }

  private holds(site: StoreSite, x: number, z: number, margin: number): boolean {
    const [width, depth] = this.data.kinds[site.kind].size;
    // most of the city's stores are nowhere near, and this says so without any trigonometry
    const far = width / 2 + depth + margin;
    if (Math.abs(x - site.x) > far || Math.abs(z - site.z) > far) return false;
    const [lx, lz] = toLocal(site, x, z);
    return Math.abs(lx) <= width / 2 + margin && lz <= margin && lz >= -depth - margin;
  }

  /** The store whose room (x, z) is in, or null. */
  at(x: number, z: number): number | null {
    const found = this.data.sites.findIndex((site) => this.holds(site, x, z, 0));
    return found < 0 ? null : found;
  }

  /** As `at`, for someone who was in `before` a moment ago: they are still there until clearly out. */
  occupied(x: number, z: number, before: number | null): number | null {
    return before !== null && this.holds(this.data.sites[before], x, z, LEAVE) ? before : this.at(x, z);
  }

  /** The spot for a customer within reach of (x, z) in `store`, the nearest; `before` is the one that was, which is not let go lightly. */
  spot(store: number, x: number, z: number, before: StoreSpot | null): StoreSpot | null {
    const [lx, lz] = toLocal(this.data.sites[store], x, z);
    const away = ({ x, z, w, d }: StoreSpot): number =>
      Math.hypot(Math.max(Math.abs(x - lx) - w / 2, 0), Math.max(Math.abs(z - lz) - d / 2, 0));
    let best: StoreSpot | null = null;
    for (const spot of this.kind(store).spots) {
      if (spot.kind !== 'crew' && away(spot) <= (best ? away(best) : REACH)) best = spot;
    }
    if (before && away(before) <= REACH + HOLD && (!best || away(before) - away(best) < HOLD)) return before;
    return best;
  }

  /** m (x, z) lies behind the front of `store`. */
  depth(store: number, x: number, z: number): number {
    return -toLocal(this.data.sites[store], x, z)[1];
  }

  /** m from (x, z) to the middle of the doorway of `store`. */
  doorDistance(store: number, x: number, z: number): number {
    const [lx, lz] = toLocal(this.data.sites[store], x, z);
    const [x0, x1] = this.kind(store).door;
    return Math.hypot(lx - (x0 + x1) / 2, lz);
  }

  /** The store whose way in is nearest to (x, z), and how far that is, if it is less than `reach` m. */
  doorstep(x: number, z: number, reach: number): { store: number; away: number } | null {
    let best: { store: number; away: number } | null = null;
    this.data.sites.forEach((site, store) => {
      const { size, door } = this.data.kinds[site.kind];
      const far = reach + size[0];
      if (Math.abs(x - site.x) > far || Math.abs(z - site.z) > far) return;
      const [lx, lz] = toLocal(site, x, z);
      const away = Math.hypot(lx - clamp(lx, door[0], door[1]), lz);
      if (away < (best?.away ?? reach)) best = { store, away };
    });
    return best;
  }
}

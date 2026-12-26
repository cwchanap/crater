/**
 * Where the stores' rooms are: each store's own frame (docs/stores.md), who is in which, what is within reach there, and
 * where its doorway is.
 */
import { clamp } from './math';
import type { StoreSite, StoresData, StoreSpot } from './world';

/** m: a spot can be used from this near. */
export const REACH = 1.1;
/** m: the spot in hand is kept until it is this far out of reach, or another is this much nearer. */
const HOLD = 0.15;
/** m past the walls someone has to be to count as out again, so that standing on the threshold does not flicker. */
const LEAVE = 0.3;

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

export class StoreRooms {
  constructor(readonly data: StoresData) {}

  /** Room height. */
  get height(): number {
    return this.data.size[2];
  }

  private holds(site: StoreSite, x: number, z: number, margin: number): boolean {
    const [width, depth] = this.data.size;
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

  /** The spot within reach of (x, z) in `store`, the nearest; `before` is the one that was, which is not let go lightly. */
  spot(store: number, x: number, z: number, before: StoreSpot | null): StoreSpot | null {
    const [lx, lz] = toLocal(this.data.sites[store], x, z);
    const away = ({ x, z, w, d }: StoreSpot): number =>
      Math.hypot(Math.max(Math.abs(x - lx) - w / 2, 0), Math.max(Math.abs(z - lz) - d / 2, 0));
    let best: StoreSpot | null = null;
    for (const spot of this.data.spots) if (away(spot) <= (best ? away(best) : REACH)) best = spot;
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
    return Math.hypot(lx - (this.data.door[0] + this.data.door[1]) / 2, lz);
  }

  /** m from (x, z) to the nearest way into any store, at most `reach`. */
  doorstep(x: number, z: number, reach: number): number {
    const [x0, x1] = this.data.door;
    const far = reach + this.data.size[0];
    let best = reach;
    for (const site of this.data.sites) {
      if (Math.abs(x - site.x) > far || Math.abs(z - site.z) > far) continue;
      const [lx, lz] = toLocal(site, x, z);
      best = Math.min(best, Math.hypot(lx - clamp(lx, x0, x1), lz));
    }
    return best;
  }
}

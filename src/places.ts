/**
 * Where the player can be: the street, or one sheet of the station (docs/station.md) or of the line's platforms and
 * their stairs, which stand above the street (docs/railway.md). The place gives collision, floor height and what the
 * camera may do there, and walking alone decides which place it is. A store is a room of the street (docs/stores.md):
 * nothing about walking changes there, only what the camera may do.
 */
import type { Surroundings } from './camera';
import { boxAround, CollisionWorld, CoverMask, distanceToBounds, type Bounds, type Levels, type Point } from './collision';
import { cellKey, clamp } from './math';
import { boardWalls, overDoors, type StoreRooms } from './storeRooms';
import type { Obstacles } from './walkers';
import type { SheetData, StationArea, StationData } from './world';

/** A position and the sheet it is on; null is the street, whose floor is 0. */
export interface Spot extends Point {
  sheet: number | null;
}

/**
 * Floors this far apart are a step: walking takes you from one to the other. It is more than the 0.45 m at which
 * tools/station_floor.py joins the survey's floors, to cover the slope across a seam between two sheets.
 */
const STEP = 0.6;
/** The hairline gap a sheet's triangles are forgiven, and the widest seam between two places. */
const HAIR = 0.15;
const SEAM = 0.5;
/** Walls are lines in station.json: this is half the thickness they are given. */
const HALF_WALL = 0.05;
/** A long sloping wall is cut into lengths that climb at most this, so that each is a part of one level. */
const RUN = 0.4;
/** m: no closed outline wider than this is a pillar. */
const PILLAR = 4;
/** What is solid over a wall: it goes on up through the ceiling, though never above the street. */
const SLAB = 1;
/** The camera stays this far under a ceiling: on a stair the drawn one dips a little below the sheet's headroom. */
export const UNDER = 0.4;
/** m per m: how fast the line's flights climb. */
const CLIMB = 0.6;
/** m under the platform: from there down one is on a flight. */
const LANDING = 0.3;
/** m over the street: a hollow flight or a way in the open that is higher is one to pass under. */
const OVER_STREET = 4;
/** m under its steps: from there down the camera passes under them (BODY in tools/metro_stairs.py is how thick they are). */
const BODY = 0.42 + UNDER;
/** m beside such steps: from here in the view rises to look over them, by a metre for each metre nearer. */
const ASIDE = 12;
/** Where to look for those between the player and the camera, as parts of the way. */
const BETWEEN = Array.from({ length: 17 }, (_, i) => i / 16);
/** The drawn steps of a stair stand up to this far over the floor walked on. */
const TREADS = 0.35;
/** No ceiling of the station comes nearer the street than this (CEILING_MAX in tools/station_mesh.py). */
const UNDER_STREET = -0.4;
/** The camera's height below the rail deck and overhangs outdoors. */
const LOW_CEILING = 4.45;
/** m: the view keeps this far from a board that hangs over a way. */
const BOARD_GAP = 0.3;
/** m per m: how fast it comes down to that as it nears one. */
const BOARD_SLOPE = 1;
/** What the camera does outdoors and deep below ground, with a blend between over the first DEPTH metres. */
const OUTDOORS = { reach: 18, pivot: 1.6, shoulder: 0.55 };
export const INDOORS = { reach: 3.6, pivot: 1.45, shoulder: 0.3 };
/**
 * m: from this near a store's door the view comes down and in behind the player, to be where it is inside by the time
 * they are through; further out it may be as high as OPEN_SKY, more than it ever is.
 */
const DOORSTEP = 2.6;
/** m: in a store the camera trails no further than to FRONT_GAP behind its front, though always SHOP_REACH. */
const FRONT_GAP = 0.45;
const SHOP_REACH = 2;
const OPEN_SKY = 24;
/** m: a camera around a store stays under the rail over the door and the boards hung over the aisles, however high the room. */
const SHOP_CAP = 2.2;
const DEPTH = 2.5;
/** m: the cells of a sheet's triangle index. */
const CELL = 4;

export function inRing(ring: readonly number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const zi = ring[i + 1];
    const zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) inside = !inside;
  }
  return inside;
}

/**
 * The wall outlines of a sheet, standing on the heights of `floors` and as high as its `headroom`: each segment as a
 * thin footprint, long enough to close the corners. A small closed outline is a pillar, and solid all through: nobody
 * may be put down inside one.
 */
export function wallWorld(
  { walls, wallFloors: floors, headroom }: Pick<SheetData, 'walls' | 'wallFloors' | 'headroom'>,
  bounds: Bounds,
  /** Above the street, as the line's platforms are: nothing caps how high they stand. */
  raised = false,
): CollisionWorld {
  const polygons: number[][] = [];
  const levels: Levels[] = [];
  const add = (polygon: number[], heights: readonly number[]): void => {
    const [from, to] = [Math.min(...heights), Math.max(...heights)];
    polygons.push([raised ? to + headroom + SLAB : Math.min(to + headroom + SLAB, 0), ...polygon]);
    levels.push([from, to]);
  };
  walls.forEach((wall, n) => {
    const xs = wall.filter((_, i) => i % 2 === 0);
    const zs = wall.filter((_, i) => i % 2 === 1);
    const closed = xs.length > 3 && xs[0] === xs[xs.length - 1] && zs[0] === zs[zs.length - 1];
    if (closed && Math.max(...xs) - Math.min(...xs) < PILLAR && Math.max(...zs) - Math.min(...zs) < PILLAR)
      add(wall.slice(0, -2), floors[n]);
    for (let k = 0; k + 1 < xs.length; k++) {
      const [dx, dz, dy] = [xs[k + 1] - xs[k], zs[k + 1] - zs[k], floors[n][k + 1] - floors[n][k]];
      const length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const tx = (dx / length) * HALF_WALL;
      const tz = (dz / length) * HALF_WALL;
      const runs = Math.max(1, Math.ceil(Math.abs(dy) / RUN));
      for (let i = 0; i < runs; i++) {
        const [ax, az, ay] = [xs[k] + (dx * i) / runs, zs[k] + (dz * i) / runs, floors[n][k] + (dy * i) / runs];
        const [bx, bz] = [ax + dx / runs, az + dz / runs];
        add(
          [ax - tx - tz, az - tz + tx, bx + tx - tz, bz + tz + tx, bx + tx + tz, bz + tz - tx, ax - tx + tz, az - tz - tx],
          [ay, ay + dy / runs],
        );
      }
    }
  });
  return new CollisionWorld(polygons, bounds, 8, levels);
}

export class Sheet {
  readonly id: string;
  readonly collision: CollisionWorld;
  readonly headroom: number;
  /** The highest of its floor, and the box round it. */
  readonly top: number;
  readonly box: Bounds;
  /** A platform of the line over the street, or a stair up to one. */
  readonly raised: boolean;
  /** Whether one sees over its walls, up its stairs too. */
  readonly open: boolean;
  /** Whether one passes under it where it is OVER_STREET. */
  readonly hollow: boolean;
  /** Nine numbers, three corners of x, y, z, per triangle. */
  private readonly corners: Float64Array;
  private readonly cells = new Map<number, number[]>();

  constructor(
    data: SheetData,
    bounds: Bounds,
    /** One of the line's floors, which are over the street unless they are the platforms of a tunnel. */
    ofLine = false,
  ) {
    this.id = data.id;
    this.headroom = data.headroom;
    this.open = data.open ?? false;
    this.hollow = data.hollow ?? this.open;
    this.top = data.points.reduce((top, v, i) => (i % 3 === 1 && v > top ? v : top), -Infinity);
    this.box = boxAround(data.points, 3);
    this.raised = ofLine && this.top > STEP;
    this.collision = wallWorld(data, bounds, this.raised);
    this.corners = Float64Array.from(
      { length: data.triangles.length * 3 },
      (_, i) => data.points[data.triangles[(i / 3) | 0] * 3 + (i % 3)],
    );
    const c = this.corners;
    const margin = this.hollow ? ASIDE : SEAM * 2;
    for (let t = 0; t < c.length; t += 9) {
      const span = (axis: number): [number, number] => [
        Math.floor((Math.min(c[t + axis], c[t + axis + 3], c[t + axis + 6]) - margin) / CELL),
        Math.floor((Math.max(c[t + axis], c[t + axis + 3], c[t + axis + 6]) + margin) / CELL),
      ];
      const [i0, i1] = span(0);
      const [j0, j1] = span(2);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const key = cellKey(i, j);
          const list = this.cells.get(key);
          if (list) list.push(t);
          else this.cells.set(key, [t]);
        }
      }
    }
  }

  /**
   * Floor height at (x, z): of the triangle there, or of the nearest within `reach` (at most 1 m, or ASIDE of one that is
   * hollow), less `fall` for each metre to it further than a seam, else null.
   */
  floorAt(x: number, z: number, reach = HAIR, fall = 0): number | null {
    const c = this.corners;
    let nearest = reach * reach;
    let height: number | null = null;
    for (const t of this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const ax = c[t];
      const az = c[t + 2];
      const bx = c[t + 3] - ax;
      const bz = c[t + 5] - az;
      const cx = c[t + 6] - ax;
      const cz = c[t + 8] - az;
      const area = bx * cz - cx * bz;
      if (Math.abs(area) > 1e-9) {
        const u = ((x - ax) * cz - (z - az) * cx) / area;
        const v = ((z - az) * bx - (x - ax) * bz) / area;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return c[t + 1] + u * (c[t + 4] - c[t + 1]) + v * (c[t + 7] - c[t + 1]);
      }
      for (let e = 0; e < 3; e++) {
        const from = t + e * 3;
        const to = t + ((e + 1) % 3) * 3;
        const dx = c[to] - c[from];
        const dz = c[to + 2] - c[from + 2];
        const along = clamp(((x - c[from]) * dx + (z - c[from + 2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = (x - c[from] - dx * along) ** 2 + (z - c[from + 2] - dz * along) ** 2;
        if (d < nearest) {
          nearest = d;
          height = c[from + 1] + (c[to + 1] - c[from + 1]) * along;
        }
      }
    }
    return height === null ? null : height - fall * Math.max(0, Math.sqrt(nearest) - SEAM);
  }
}

/** What the line adds to the station's places. */
export interface Raised {
  /** Index of the first of the station data's sheets that is the line's: all from there on are. */
  from: number;
  /** Where the foot of a flight takes the street's place. */
  feet: readonly number[][];
  /** x and z of the doors between the station's halls and the line's. */
  doors?: readonly number[][];
  /** Of each of the line's sheets, the walls that are there to be seen, which the camera keeps to. */
  seen: readonly Pick<SheetData, 'walls' | 'wallFloors' | 'headroom'>[];
}

interface Ring extends Bounds {
  ring: number[];
}

const boxed = (ring: number[]): Ring => ({ ring, ...boxAround(ring) });

const within = (h: Ring, x: number, z: number): boolean => x >= h.minX && x <= h.maxX && z >= h.minZ && z <= h.maxZ && inRing(h.ring, x, z);

/** The steps of a flight on the way from a to b: which part of that they are at, and how high. */
const steps = (flight: Sheet, ax: number, az: number, bx: number, bz: number): { part: number; y: number }[] =>
  BETWEEN.flatMap((part) => {
    const y = flight.floorAt(ax + (bx - ax) * part, az + (bz - az) * part);
    return y === null ? [] : [{ part, y }];
  });

/** The highest a camera may be over (bx, bz) to see a point at height ay under one that is hollow, unless it goes over that. */
function underSteps(flight: Sheet, ax: number, ay: number, az: number, bx: number, bz: number): number {
  const over = steps(flight, ax, az, bx, bz);
  if (!over.length || over[0].y < OVER_STREET) return Infinity;
  // what is right over the point is not between it and the camera
  return Math.min(...over.filter(({ part }) => part > 0).map(({ part, y }) => ay + (y - BODY - ay) / part));
}

/** A sheet as walkers see it, who keep to theirs: inside its walls and on its floor, which they measure heights from. */
export function sheetObstacles(sheet: Sheet): Obstacles {
  return {
    raycast: (ax, ay, az, bx, by, bz) => {
      const floor = sheet.floorAt(ax, az, 1) ?? 0;
      return sheet.collision.raycast(ax, floor + ay, az, bx, floor + by, bz);
    },
    isInside: (x, z) => {
      const floor = sheet.floorAt(x, z);
      return floor === null || sheet.collision.isInside(x, z, floor);
    },
  };
}

/** Whatever one walks about in: all that a walker asks of it. */
export type Ground = Pick<Places, 'move' | 'floor' | 'findFree'>;

export class Places implements Ground {
  readonly sheets: Sheet[];
  /** Stairwells down from the street, and where a flight up from it stands. */
  private readonly holes: Ring[];
  private readonly doors: readonly number[][];
  private readonly feet: Ring[];
  private readonly areas: StationArea[];
  private readonly roofs: (Ring & { y: number })[];
  /** The line's walls that the camera keeps to. */
  private readonly seen: CollisionWorld[];
  /** The same of every sheet: the station's own walls are all there to be seen. */
  private readonly shown: CollisionWorld[];
  /** The boards in the stores, which the camera keeps to. */
  private readonly lettered?: CollisionWorld;
  /** What hangs low over a way, and in the doorways of the stores. */
  private readonly boards: readonly (readonly number[])[];

  constructor(
    readonly street: CollisionWorld,
    station: StationData,
    /** Where something hangs low over the street. */
    private readonly cover = new CoverMask(),
    private readonly rooms?: StoreRooms,
    /** What hangs low over a way, as in world.json. */
    boards: readonly (readonly number[])[] = [],
    private readonly line: Raised = { from: Infinity, feet: [], seen: [] },
    /** The high halls that the street goes on into: how high their roof is over it, then their outline. */
    roofs: readonly (readonly number[])[] = [],
  ) {
    this.roofs = roofs.map(([y, ...ring]) => ({ y, ...boxed(ring) }));
    this.sheets = station.sheets.map((sheet, i) => new Sheet(sheet, street.bounds, i >= line.from));
    this.areas = station.areas;
    this.holes = station.holes.map(boxed);
    this.feet = line.feet.map(boxed);
    this.doors = line.doors ?? [];
    this.seen = line.seen.map((sheet, i) => wallWorld(sheet, street.bounds, this.sheets[line.from + i].raised));
    this.shown = [...this.sheets.slice(0, line.from).map((sheet) => sheet.collision), ...this.seen];
    this.boards = rooms ? [...boards, ...overDoors(rooms.data)] : boards;
    this.lettered = rooms && boardWalls(rooms.data, street.bounds);
  }

  /** Whether that sheet is one of the line's floors, over the street or under it. */
  onLine(sheet: number | null): boolean {
    return sheet !== null && sheet >= this.line.from;
  }

  collisionOf(sheet: number | null): CollisionWorld {
    return sheet === null ? this.street : this.sheets[sheet].collision;
  }

  floor(sheet: number | null, x: number, z: number): number {
    return sheet === null ? 0 : (this.sheets[sheet].floorAt(x, z, 1) ?? 0);
  }

  /** Is the street not there at (x, z), for a stairwell or the foot of a flight? */
  inHole(x: number, z: number): boolean {
    return this.holes.some((h) => within(h, x, z)) || this.feet.some((h) => within(h, x, z));
  }

  /** True within `within` metres of a door between the station's halls and a line as deep as they are. */
  doorNear(x: number, z: number, within: number): boolean {
    return this.doors.some((door) => Math.hypot(door[0] - x, door[1] - z) < within);
  }

  /** True within `within` metres of the box round an open stairwell. */
  holeNear(x: number, z: number, within: number): boolean {
    return this.holes.some((h) => Math.hypot(Math.max(h.minX - x, 0, x - h.maxX), Math.max(h.minZ - z, 0, z - h.maxZ)) < within);
  }

  areaAt(x: number, z: number): StationArea | undefined {
    return this.areas.find((area) => inRing(area.ring, x, z));
  }

  /** The place someone walking from `from` to `to` is in there, or null if there is no floor to step onto. */
  private arrive(from: Spot, to: Point): Spot | null {
    const at = (sheet: number | null): Spot => ({ x: to.x, z: to.z, sheet });
    if (from.sheet === null) {
      if (!this.inHole(to.x, to.z)) return at(null);
      // down a stairwell: onto the sheet under it whose floor is a step from the street
      let found: number | null = null;
      let gap = STEP;
      let deeper = false;
      for (let i = 0; i < this.sheets.length; i++) {
        const y = this.sheets[i].floorAt(to.x, to.z);
        if (y === null) continue;
        if (Math.abs(y) <= gap) {
          gap = Math.abs(y);
          found = i;
        } else deeper = true;
      }
      return found !== null ? at(found) : deeper ? null : at(null);
    }
    const own = this.sheets[from.sheet];
    const height = own.floorAt(from.x, from.z, 1) ?? 0;
    // a sheet may come back beside itself at another depth: that is a drop, not its floor carrying on
    const ahead = own.floorAt(to.x, to.z);
    if (ahead !== null && Math.abs(ahead - height) <= STEP) return at(from.sheet);
    for (const reach of [HAIR, SEAM]) {
      let found: Spot | null = null;
      let gap = STEP;
      for (let i = 0; i < this.sheets.length; i++) {
        const y = this.sheets[i].floorAt(to.x, to.z, reach);
        if (y !== null && Math.abs(y - height) <= gap) {
          gap = Math.abs(y - height);
          found = at(i);
        }
      }
      // the street, when it is a better fit than any sheet and really is there
      if (Math.abs(height) < gap && !this.inHole(to.x, to.z)) return at(null);
      if (found) return found;
    }
    return null;
  }

  /**
   * As `arrive`, but only where the walls of another place leave room: from inside one, the walker would be thrown
   * clear of it, however far that is. A few centimetres of difference between two outlines are pushed out as usual.
   */
  private onto(from: Spot, to: Point, r: number): Spot | null {
    const next = this.arrive(from, to);
    if (!next || next.sheet === from.sheet) return next;
    return this.collisionOf(next.sheet).isClear(next.x, next.z, r - HAIR, this.floor(next.sheet, next.x, next.z)) ? next : null;
  }

  /** Walks a circle by (dx, dz), sliding along walls, from place to place. */
  move(from: Spot, dx: number, dz: number, r: number): Spot {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    let at = from;
    for (let i = 0; i < steps; i++) {
      const to = this.collisionOf(at.sheet).move(at, dx / steps, dz / steps, r, this.floor(at.sheet, at.x, at.z));
      // where there is nowhere to be, the edge of the floor is a wall to slide along
      const next = this.onto(at, to, r) ?? this.onto(at, { x: to.x, z: at.z }, r) ?? this.onto(at, { x: at.x, z: to.z }, r);
      if (!next) break;
      at = next;
    }
    return at;
  }

  /** The nearest usable spot to (x, z) in that place. */
  findFree(x: number, z: number, sheet: number | null, r: number): Spot {
    if (sheet === null) {
      const at = this.street.findFree(x, z, r);
      if (!this.inHole(at.x, at.z)) return { ...at, sheet };
    }
    // look around for a spot that is on the floor and clear of the walls there
    const usable = (px: number, pz: number): boolean => {
      if (sheet === null) return !this.inHole(px, pz) && this.street.isClear(px, pz, r);
      const own = this.sheets[sheet];
      const floor = own.floorAt(px, pz);
      return floor !== null && own.collision.isClear(px, pz, r, floor);
    };
    for (let radius = 0; radius < 60; radius += 0.25) {
      const n = Math.max(1, Math.ceil(radius * 8));
      for (let k = 0; k < n; k++) {
        const px = x + Math.cos((k / n) * Math.PI * 2) * radius;
        const pz = z + Math.sin((k / n) * Math.PI * 2) * radius;
        if (usable(px, pz)) return { x: px, z: pz, sheet };
      }
    }
    return { x, z, sheet };
  }

  /** `spot`, or a short walk forward from it if a camera `room` metres behind needs that and there is floor there. */
  withRoomBehind({ x, z, sheet }: Spot, yaw: number, room: number, r: number): Spot {
    const at = this.collisionOf(sheet).withRoomBehind(x, z, yaw, room, r, this.floor(sheet, x, z));
    const stands = sheet === null ? !this.inHole(at.x, at.z) : this.sheets[sheet].floorAt(at.x, at.z) !== null;
    return stands ? { ...at, sheet } : { x, z, sheet };
  }

  /**
   * The camera's view from over (bx, bz) of a point at height ay over (ax, az) passes under every board in between if it
   * is no higher than this. It comes down bit by bit as the player walks away from one or the camera nears one, and is
   * lowest where the camera is right under it.
   */
  private underBoards(boards: readonly (readonly number[])[], ax: number, ay: number, az: number, bx: number, bz: number): number {
    const [dx, dz] = [bx - ax, bz - az];
    let highest = Infinity;
    for (const [x0, z0, x1, z1, low] of boards) {
      /** How high something may be that is `away` metres to the side of the board. */
      const height = (away: number): number => low - BOARD_GAP + BOARD_SLOPE * Math.max(0, away - BOARD_GAP);
      const width = Math.hypot(x1 - x0, z1 - z0);
      const [ex, ez] = [(x1 - x0) / width, (z1 - z0) / width];
      const s = (bx - x0) * ex + (bz - z0) * ez;
      const beside = Math.max(0, -s, s - width);
      highest = Math.min(highest, height(Math.hypot(beside, (bx - x0) * ez - (bz - z0) * ex)));
      // how much of the way to the camera it is to the line of the board, and how far past an end of it the view crosses that
      const det = dx * ez - dz * ex;
      const part = ((x0 - ax) * ez - (z0 - az) * ex) / det;
      if (!(part > 0 && part <= 1)) continue;
      const across = ((x0 - ax) * dz - (z0 - az) * dx) / det;
      highest = Math.min(highest, ay + (height(Math.max(0, -across, across - width)) - ay) / part);
    }
    return highest;
  }

  /** The camera's limits around someone in the street, which includes the inside of a store. */
  private outdoors(at: Point): Surroundings {
    const { street, cover, rooms, lettered } = this;
    const low = (x: number, z: number): number => {
      if (cover.covers(x, z)) return LOW_CEILING;
      return (this.roofs.find((roof) => within(roof, x, z))?.y ?? Infinity) - UNDER;
    };
    const hollow = this.sheets.filter((sheet) => sheet.hollow && distanceToBounds(sheet.box, at.x, at.z) <= OUTDOORS.reach);
    const open: Surroundings = {
      raycast: (...ray) => street.raycast(...ray),
      wallDistance: (x, z, reach) => street.wallDistance(x, z, reach),
      // someone who has just come down a flight has its steps behind them; a hall under the street is out of sight
      floor: (x, z) => {
        for (const way of hollow) {
          const first = steps(way, at.x, at.z, x, z).find(({ y }) => y >= 0);
          if (first && first.y < OVER_STREET) return Math.max(0, way.floorAt(x, z, ASIDE, 1) ?? 0) + TREADS;
        }
        for (let i = this.line.from; i < this.sheets.length; i++) {
          const sheet = this.sheets[i];
          const y = sheet.hollow ? null : sheet.floorAt(x, z);
          if (y !== null && y >= 0 && y < sheet.top - LANDING) return y + TREADS;
        }
        return 0;
      },
      ceiling: low,
      under: (...view) => Math.min(this.underBoards(this.boards, ...view), ...hollow.map((way) => underSteps(way, ...view))),
      cap: low(at.x, at.z),
      ...OUTDOORS,
    };
    if (!rooms || !lettered) return open;

    // collision.json has no roof over a store's room, so the camera has to be kept under its ceiling
    const highest = (store: number): number => Math.min(rooms.height(store) - UNDER, SHOP_CAP);
    const ceiling = (x: number, z: number): number => {
      const store = rooms.at(x, z);
      return store === null ? low(x, z) : highest(store);
    };
    const raycast: Surroundings['raycast'] = (...ray) => Math.min(street.raycast(...ray), lettered.raycast(...ray));
    const room = rooms.at(at.x, at.z);
    if (room === null) {
      const door = rooms.doorstep(at.x, at.z, DOORSTEP);
      // the camera can still be in the shop behind someone who is well out of it
      if (!door) return { ...open, raycast, ceiling };
      const step = door.away / DOORSTEP;
      const top = highest(door.store);
      return { ...open, raycast, ceiling, cap: Math.min(open.cap, top + (OPEN_SKY - top) * step * step), shoulder: open.shoulder * step };
    }
    return {
      ...open,
      ...INDOORS,
      raycast,
      // from beside the player, the front would cut off the view of someone coming in close to a side of the door
      shoulder: 0,
      // trailing further than the front of the shop, the view would jump in at the first step to the side of the door
      reach: clamp(rooms.depth(room, at.x, at.z) - FRONT_GAP, SHOP_REACH, INDOORS.reach),
      ceiling,
      // wherever it stands, also out in the street looking in: from any higher it would see over the shopfront
      cap: highest(room),
      // no eaves in here
      wallDistance: (_x, _z, reach) => reach,
    };
  }

  /** The camera's limits around someone on a platform of the line or on a stair up to one. */
  private platform(sheet: number, at: Point, ground: number): Surroundings {
    const own = this.sheets[sheet];
    const floorOf = (s: Sheet, x: number, z: number): { sheet: Sheet; floor: number } | null => {
      const floor = s.floorAt(x, z, s === own ? SEAM : HAIR);
      return floor !== null && Math.abs(floor - ground) < 2.5 ? { sheet: s, floor } : null;
    };
    const floorAt = (x: number, z: number): { sheet: Sheet; floor: number } | null => {
      let found = floorOf(own, x, z);
      for (let i = this.line.from; !found && i < this.sheets.length; i++) found = floorOf(this.sheets[i], x, z);
      return found;
    };
    /** Where there is no floor the view stays up at the height it is from, or that of a flight in the open beside it. */
    const level = (x: number, z: number): number => (own.open ? Math.max(ground, own.floorAt(x, z, ASIDE, 1) ?? ground) : ground);
    // the platform is the highest of the line's floors: below it one is on a stair, between walls unless that is in the open
    const onFlight = ground < own.top - LANDING && !own.open;
    // further up a flight, what hangs over its lower steps is behind the player, but still ahead of the camera
    const boards = this.boards.filter(([x0, z0, x1, z1, low]) => {
      const down = onFlight ? CLIMB * Math.hypot((x0 + x1) / 2 - at.x, (z0 + z1) / 2 - at.z) : 0;
      const over = low - Math.max(ground - down, 0);
      return over > 1.7 && over < 6;
    });
    return {
      raycast: (...ray) => {
        let free = this.street.raycast(...ray);
        for (const walls of this.seen) free = Math.min(free, walls.raycast(...ray));
        return free;
      },
      wallDistance: (_x, _z, reach) => reach,
      // behind the foot of a flight is the street
      floor: (x, z) => {
        const y = floorAt(x, z)?.floor ?? (onFlight ? 0 : level(x, z));
        return y > ground + 0.2 ? y + TREADS : y;
      },
      ceiling: (x, z) => {
        const seen = floorAt(x, z);
        if (seen) return seen.floor + seen.sheet.headroom - UNDER;
        // beside a way in the open, what hangs over it still stands in the view from higher up
        return own.open ? level(x, z) + own.headroom - UNDER : Infinity;
      },
      under: (...view) => this.underBoards(boards, ...view),
      cap: Infinity,
      ...(onFlight ? INDOORS : OUTDOORS),
    };
  }

  /** What the camera has to deal with around someone at `at` whose floor there is at `ground`. */
  surroundings(sheet: number | null, at: Point, ground: number): Surroundings {
    if (sheet === null) return this.outdoors(at);
    if (this.sheets[sheet].raised) return this.platform(sheet, at, ground);
    const { street } = this;

    const own = this.sheets[sheet];
    /**
     * The sheet seen at (x, z) from here: this one, unless it only passes far below, or one that carries on from it.
     * Another's floor counts within 2.5 m: as high as a stair climbs behind a camera trailing 3.6 m, and still less
     * than one level lies over another.
     */
    const under = (x: number, z: number, beside = SEAM): { sheet: Sheet; floor: number } | null => {
      const mine = own.floorAt(x, z, beside);
      if (mine !== null && Math.abs(mine - ground) < 3) return { sheet: own, floor: mine };
      for (const other of this.sheets) {
        const floor = other === own ? null : other.floorAt(x, z, Math.min(beside, HAIR));
        if (floor !== null && Math.abs(floor - ground) < 2.5) return { sheet: other, floor };
      }
      return null;
    };
    // off every floor near the head of a stair is the street; deeper down it is what lies behind a wall
    const outside = (x: number, z: number): boolean => ground > -1.5 || (ground > -4 && this.holeNear(x, z, 2));
    const depth = clamp(-ground / DEPTH, 0, 1);
    const blend = (key: keyof typeof OUTDOORS): number => OUTDOORS[key] + (INDOORS[key] - OUTDOORS[key]) * depth;
    return {
      raycast: (ax, ay, az, bx, by, bz) => {
        // the station's walls end under the street: a line wholly above it meets the city's walls only
        if (ay > 0 && by > 0) return street.raycast(ax, ay, az, bx, by, bz);
        // of every sheet: at the foot of a stair the walls of the sheet beside this one stand along the line too
        let free = 1;
        // the part of it above the street, out of the mouth of a stair, meets the city's walls too
        if (ay > 0 !== by > 0) {
          const t = ay / (ay - by);
          const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
          const hit = ay > 0 ? street.raycast(ax, ay, az, x, 0, z) : street.raycast(x, 0, z, bx, by, bz);
          if (hit < 1) free = ay > 0 ? t * hit : t + (1 - t) * hit;
        }
        for (const walls of this.shown) free = Math.min(free, walls.raycast(ax, ay, az, bx, by, bz));
        return free;
      },
      wallDistance: (_x, _z, reach) => reach,
      floor: (x, z) => {
        const y = under(x, z)?.floor ?? (outside(x, z) ? 0 : ground);
        // higher than the player is up a stair, and the view from there has to clear its steps
        return y > ground + 0.2 ? y + TREADS : y;
      },
      ceiling: (x, z) => {
        if (this.inHole(x, z)) return Infinity;
        // right beside a stairwell is the open street already, not the slab over the floor's edge
        const seen = under(x, z, outside(x, z) ? 0 : SEAM);
        if (!seen) return outside(x, z) ? Infinity : ground + own.headroom - UNDER;
        // never up into the slab under the street, though the player's head may be above it on a stair
        return Math.min(seen.floor + seen.sheet.headroom, UNDER_STREET) - UNDER;
      },
      under: () => Infinity,
      cap: Infinity,
      reach: blend('reach'),
      pivot: blend('pivot'),
      shoulder: blend('shoulder'),
    };
  }
}

/**
 * The inside of a mall as a place to walk in: its floors with their walls and furniture, the escalators between them,
 * what the camera may do there and what is within reach. It stands in for the city's own places while one is in it.
 */
import type { Surroundings } from './camera';
import { CollisionWorld, type Bounds, type Point } from './collision';
import type { Obstacles } from './walkers';
import {
  alongFlight,
  climbed,
  clearance,
  CORE,
  doorFrame,
  FACING,
  DOOR_HIGH,
  flightsFrom,
  frameOf,
  fromUnit,
  heightOn,
  inRect,
  LANDING,
  lanes,
  LIFTED,
  opening,
  outline,
  PACE,
  RAIL,
  streetFloor,
  toUnit,
  unitsOf,
  without,
  type Flight,
  type Frame,
  type Mall,
  type MallDoor,
  type Rect,
  type Unit,
  type Wall,
} from './mallPlan';
import { fitOut, type Fitting, type Obstacle } from './mallShops';
import { INDOORS, UNDER, type Ground, type Spot } from './places';
import { toLocal, toWorld } from './storeRooms';

/** m: how thick the outer walls are to whoever walks or looks into them. */
const THICK = 0.4;
/** m: the handrail over the steps or the floor. */
export const HANDRAIL = 1;
/** m: how far a doorway reaches into the building at most. */
const DEEP = 2;
/** m in front of the wall from where one is in the mall, and out again. */
const IN = 0.5;
const OUT = 0.65;
/** m: what is used from this near, and how far into a shop one is in it. */
const REACH = 1.5;
const LIFT_REACH = 1.6;
/** m: the size of a lift's doors, and how far what is round them sticks out of its shaft. */
export const LIFT = { wide: 2.4, deep: 2, high: 2.5 } as const;

/** A floor with all that stands on it. */
export interface Level {
  units: Unit[];
  fittings: Fitting[];
  walls: Wall[];
  solid: CollisionWorld;
}

/** A lift's shaft, behind its doors. */
export function shaft([x, z, facing]: Mall['lifts'][number]): Rect {
  const [half, deep] = [LIFT.wide / 2, LIFT.deep];
  if (facing === 's') return [x - half, z - deep, x + half, z];
  if (facing === 'n') return [x - half, z, x + half, z + deep];
  return facing === 'e' ? [x - deep, z - half, x, z + half] : [x, z - half, x + deep, z + half];
}

/** The outer walls of a floor: at the height of the street with its doorways left out. */
export function wallsOf(mall: Mall, level: number): { walls: Wall[]; depths: number[] } {
  const walls = outline(mall.plans[mall.floors[level].plan].halls);
  if (level !== streetFloor(mall)) return { walls, depths: [] };
  const depths = mall.doors.map(() => 0);
  const left = walls.flatMap((wall) => {
    const gaps = mall.doors.flatMap((door, i): [number, number][] => {
      const gap = gapIn(wall, door);
      if (!gap) return [];
      depths[i] = Math.max(depths[i], gap.depth);
      return [[gap.from, gap.to]];
    });
    return without(wall, gaps);
  });
  return { walls: left, depths };
}

/** Where a doorway goes through a wall behind it, and how far behind it that is. */
function gapIn(wall: Wall, door: MallDoor): { from: number; to: number; depth: number } | null {
  const frame = doorFrame(door);
  const half = door[3] / 2;
  const across = wall.side === 'n' || wall.side === 's';
  const [[ax, az], [bx, bz]] = [toLocal(frame, wall.x0, wall.z0), toLocal(frame, wall.x1, wall.z1)];
  // along the wall, where it passes the jambs
  if (Math.abs(bx - ax) < 0.5 * Math.hypot(bx - ax, bz - az)) return null;
  const at = (x: number): number => (x - ax) / (bx - ax);
  const [t0, t1] = [Math.max(0, Math.min(at(-half), at(half))), Math.min(1, Math.max(at(-half), at(half)))];
  if (t1 <= t0) return null;
  const behind = [t0, t1].map((t) => -(az + (bz - az) * t));
  if (Math.min(...behind) < -0.01 || Math.max(...behind) > DEEP) return null;
  const [from, to] = across ? [wall.x0, wall.x1] : [wall.z0, wall.z1];
  return { from: from + (to - from) * t0, to: from + (to - from) * t1, depth: Math.max(...behind) };
}

/** What one cannot walk through on a flight, as seen from its lower or its upper floor. */
function flightObstacles(flight: Flight, upper: boolean): Obstacle[] {
  const [x0, , x1] = flight.rect;
  const z = (s: number): number => (flight.way === 1 ? flight.rect[1] + s : flight.rect[3] - s);
  const piece = (a0: number, a1: number, s0: number, s1: number, height: number): Obstacle => [
    a0,
    Math.min(z(s0), z(s1)),
    a1,
    Math.max(z(s0), z(s1)),
    height,
  ];
  const rise = flight.high - flight.low;
  const sides = [x0, x0 + RAIL + 1, x1 - RAIL];
  if (upper) {
    return [...sides.map((x) => piece(x, x + RAIL, 0, CORE.long - 0.2, HANDRAIL)), piece(x0, x1, -0.1, 0.05, HANDRAIL)];
  }
  const parts = [0.2, 3.4, 6.6, 9.8, CORE.long];
  return [
    ...sides.flatMap((x) => parts.slice(1).map((to, i) => piece(x, x + RAIL, parts[i], to, climbed(to) * rise + HANDRAIL))),
    piece(x0, x1, CORE.long - 0.1, CORE.long, rise),
  ];
}

/** Works a floor out: what stands where, and what of it is solid. */
export function buildLevel(mall: Mall, level: number): Level {
  const floor = mall.floors[level];
  const high = clearance(mall, level);
  const units = unitsOf(mall.plans[floor.plan], floor.shops.length);
  const fittings = units.map((unit) => fitOut(unit, floor.shops[unit.shop], high, mall.open));
  const { walls, depths } = wallsOf(mall, level);
  const solids: Obstacle[] = fittings.flatMap(({ obstacles, people }) => [
    ...obstacles,
    // the camera looks over them
    ...people.map(({ x, z }): Obstacle => [x - 0.2, z - 0.2, x + 0.2, z + 0.2, 1.2]),
  ]);
  for (const { x0, z0, x1, z1, side } of walls) {
    if (side === 's') solids.push([x0, z0 - THICK, x1, z1, high]);
    else if (side === 'n') solids.push([x0, z0, x1, z1 + THICK, high]);
    else if (side === 'e') solids.push([x0 - THICK, z0, x1, z1, high]);
    else solids.push([x0, z0, x1 + THICK, z1, high]);
  }
  for (const flight of flightsFrom(mall, level)) solids.push(...flightObstacles(flight, false));
  for (const flight of flightsFrom(mall, level - 1)) solids.push(...flightObstacles(flight, true));
  for (const lift of mall.lifts) solids.push([...shaft(lift), high]);

  const frame = frameOf(mall);
  const ring = (corners: readonly (readonly [number, number])[]): number[] => corners.flatMap(([x, z]) => toWorld(frame, x, z));
  const polygons = solids.map(([x0, z0, x1, z1, height]) => [
    floor.y + height,
    ...ring([
      [x0, z0],
      [x0, z1],
      [x1, z1],
      [x1, z0],
    ]),
  ]);
  for (const [i, depth] of depths.entries()) {
    const door = mall.doors[i];
    const at = doorFrame(door);
    for (const side of [-1, 1]) {
      const [a, b] = [(side * door[3]) / 2, side * (door[3] / 2 + THICK)];
      polygons.push([
        floor.y + high,
        ...ring([toWorld(at, a, 0), toWorld(at, a, -depth - 0.1), toWorld(at, b, -depth - 0.1), toWorld(at, b, 0)]),
      ]);
    }
  }
  return { units, fittings, walls, solid: new CollisionWorld(polygons, boundsOf(mall), 4) };
}

/** The box round a mall in the city, with room round it. */
export function boundsOf(mall: Mall, margin = 20): Bounds {
  const frame = frameOf(mall);
  const halls = Object.values(mall.plans).flatMap((plan) => plan.halls);
  const corners = halls.flatMap(([x0, z0, x1, z1]) => [
    toWorld(frame, x0, z0),
    toWorld(frame, x0, z1),
    toWorld(frame, x1, z0),
    toWorld(frame, x1, z1),
  ]);
  const [xs, zs] = [corners.map(([x]) => x), corners.map(([, z]) => z)];
  return { minX: Math.min(...xs) - margin, maxX: Math.max(...xs) + margin, minZ: Math.min(...zs) - margin, maxZ: Math.max(...zs) + margin };
}

/** Which doorway someone at (x, z) in the street is in, or null. */
export function doorwayAt(mall: Mall, x: number, z: number): number | null {
  const [lx, lz] = toLocal(frameOf(mall), x, z);
  const found = mall.doors.findIndex((door) => {
    const [across, out] = toLocal(doorFrame(door), lx, lz);
    return Math.abs(across) < door[3] / 2 - 0.3 && out < IN && out > -DEEP;
  });
  return found < 0 ? null : found;
}

/** What is within reach: a lift, or a shop with its number on the floor, at its till or not. */
export type Within = { lift: number } | { unit: number; shop: number; till: boolean };

export class MallGround implements Ground {
  /** The floor they are on, or nearer to on an escalator. */
  level: number;
  private readonly levels = new Map<number, Level>();
  private readonly frame: Frame;
  private readonly street: number;

  constructor(readonly mall: Mall) {
    this.frame = frameOf(mall);
    this.street = this.level = streetFloor(mall);
  }

  /** A floor as it is built, which takes some ms the first time. */
  at(level: number): Level {
    let built = this.levels.get(level);
    if (!built) this.levels.set(level, (built = buildLevel(this.mall, level)));
    return built;
  }

  /** The flight of this floor that (x, z), in the mall's frame, is on. */
  private flight(x: number, z: number): { flight: Flight; rising: boolean } | null {
    const on = (flight: Flight): boolean => inRect(flight.rect, x, z);
    const up = flightsFrom(this.mall, this.level).find(on);
    if (up) return { flight: up, rising: true };
    const down = flightsFrom(this.mall, this.level - 1).find(on);
    return down ? { flight: down, rising: false } : null;
  }

  /** The height one stands at on a floor, off its escalators. */
  floorAt(level: number): number {
    return this.mall.floors[level].y + (level === this.street ? LIFTED : 0);
  }

  floor(_sheet: number | null, x: number, z: number): number {
    const [lx, lz] = toLocal(this.frame, x, z);
    const on = this.flight(lx, lz);
    return on ? heightOn(on.flight, lz) + LIFTED : this.floorAt(this.level);
  }

  /** Whoever passes the middle of an escalator is on the next floor. */
  private follow(x: number, z: number): void {
    const [lx, lz] = toLocal(this.frame, x, z);
    const on = this.flight(lx, lz);
    if (!on) return;
    const up = climbed(alongFlight(on.flight, lz));
    if (on.rising && up > 0.52) this.level++;
    else if (!on.rising && up < 0.48) this.level--;
  }

  move({ x, z }: Point, dx: number, dz: number, r: number): Spot {
    const to = this.at(this.level).solid.move({ x, z }, dx, dz, r);
    this.follow(to.x, to.z);
    return { ...to, sheet: null };
  }

  findFree(x: number, z: number, _sheet: number | null, r: number): Spot {
    return { ...this.at(this.level).solid.findFree(x, z, r), sheet: null };
  }

  /** How far the steps under someone at (x, z) take them in `dt` seconds. */
  carried(x: number, z: number, dt: number): Point {
    const [lx, lz] = toLocal(this.frame, x, z);
    const on = this.flight(lx, lz);
    const s = on ? alongFlight(on.flight, lz) : 0;
    const lane = on && lanes(on.flight).find(({ x0, x1 }) => lx > x0 && lx < x1);
    if (!on || !lane || s < LANDING / 2 || s > CORE.long - LANDING / 2) return { x: 0, z: 0 };
    const along = on.flight.way * lane.up * PACE * dt;
    return { x: Math.sin(this.frame.yaw) * along, z: Math.cos(this.frame.yaw) * along };
  }

  /** Whether someone who was in is out in the street again. */
  isOut(x: number, z: number): boolean {
    if (this.level !== this.street) return false;
    const [lx, lz] = toLocal(this.frame, x, z);
    return this.mall.doors.some((door) => {
      const [across, out] = toLocal(doorFrame(door), lx, lz);
      const beside = Math.abs(across) - door[3] / 2;
      return out < 2 && beside < 2 && (out > OUT || (out > 0.05 && beside > 0));
    });
  }

  /** The doorway nearest to someone, as to go on from there in the street. */
  nearestDoor(x: number, z: number): number {
    const [lx, lz] = toLocal(this.frame, x, z);
    const away = this.mall.doors.map((door) => Math.hypot(door[0] - lx, door[1] - lz));
    return away.indexOf(Math.min(...away));
  }

  /** Before the doors of a lift on this floor, looking away from it. */
  atLift(lift: number): Point & { yaw: number } {
    const [x, z, facing] = this.mall.lifts[lift];
    const turn = (FACING[facing] * Math.PI) / 180;
    const [wx, wz] = toWorld(this.frame, x + Math.sin(turn) * 0.9, z + Math.cos(turn) * 0.9);
    return { x: wx, z: wz, yaw: this.frame.yaw + turn + Math.PI };
  }

  within({ x, z }: Point): Within | null {
    const [lx, lz] = toLocal(this.frame, x, z);
    const lift = this.mall.lifts.findIndex((at) => {
      const [across, out] = toLocal({ x: at[0], z: at[1], yaw: (FACING[at[2]] * Math.PI) / 180 }, lx, lz);
      return Math.abs(across) < LIFT.wide / 2 && out > 0 && out < LIFT_REACH;
    });
    if (lift >= 0) return { lift };
    const { units, fittings } = this.at(this.level);
    const unit = units.findIndex(({ rect }) => inRect(rect, lx, lz));
    if (unit < 0 || toUnit(units[unit], lx, lz)[1] < 0.3) return null;
    const { till } = fittings[unit];
    return till && { unit, shop: units[unit].shop, till: Math.hypot(till[0] - lx, till[1] - lz) < REACH };
  }

  /** The lines shoppers walk along on a floor, in the city. */
  walks(level: number): number[][] {
    const { aisles } = this.mall.plans[this.mall.floors[level].plan];
    return aisles.map((aisle) => aisle.flatMap((_, i) => (i % 2 ? [] : toWorld(this.frame, aisle[i], aisle[i + 1]))));
  }

  /** What shoppers keep clear of there, who measure heights from their floor. */
  obstacles(level: number): Obstacles {
    const { y } = this.mall.floors[level];
    const { solid } = this.at(level);
    return {
      raycast: (ax, ay, az, bx, by, bz) => solid.raycast(ax, y + ay, az, bx, y + by, bz),
      isInside: (x, z) => solid.isInside(x, z),
    };
  }

  private ceiling(x: number, z: number): number {
    const { mall, level } = this;
    const [lx, lz] = toLocal(this.frame, x, z);
    const open = flightsFrom(mall, level).some((flight) => inRect(opening(flight), lx, lz));
    const over = open ? level + 1 : level;
    return mall.floors[over].y + clearance(mall, over) - UNDER;
  }

  /** What the camera has to deal with. */
  surroundings(): Surroundings {
    const { solid } = this.at(this.level);
    return {
      raycast: (...ray) => solid.raycast(...ray),
      wallDistance: (_x, _z, reach) => reach,
      floor: (x, z) => this.floor(null, x, z),
      ceiling: (x, z) => this.ceiling(x, z),
      under: () => Infinity,
      cap: Infinity,
      ...INDOORS,
    };
  }

  /**
   * How much of the way from a to b, in the street at first, is free if it goes in at a doorway: what is behind the
   * doorway then says. Null if it does not go in at one.
   */
  through(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number | null {
    const [a, b] = [toLocal(this.frame, ax, az), toLocal(this.frame, bx, bz)];
    for (const door of this.mall.doors) {
      const at = doorFrame(door);
      const [[fromX, fromZ], [toX, toZ]] = [toLocal(at, ...a), toLocal(at, ...b)];
      if (fromZ < 0 || toZ >= 0) continue;
      const t = fromZ / (fromZ - toZ);
      if (Math.abs(fromX + (toX - fromX) * t) > door[3] / 2 || ay + (by - ay) * t > DOOR_HIGH) continue;
      return this.at(this.street).solid.raycast(ax, ay, az, bx, by, bz);
    }
    return null;
  }

  /** Where one stands on coming into a shop: for the tests and the mall's own guide. */
  front(unit: Unit): Point {
    const [x, z] = toWorld(this.frame, ...fromUnit(unit, unit.width / 2, 0.8));
    return { x, z };
  }
}

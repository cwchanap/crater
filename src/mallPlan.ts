/**
 * Shopping malls as plain data (docs/malls.md): what data/malls/ says of each, where every shop stands among it, and what
 * is worked out from it, which is where the walls are and where the escalators go through. All of it is in the mall's
 * own frame: +x and +z as the building lies, metres, with y = 0 at the street.
 */
import type { Words } from './language';
import { clamp } from './math';
import { toWorld } from './storeRooms';

export type Side = 'n' | 's' | 'e' | 'w';
export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];

/** What a shop is fitted out as, and what it sells. */
export type ShopKind =
  | 'fashion'
  | 'shoes'
  | 'accessories'
  | 'jewelry'
  | 'cosmetics'
  | 'goods'
  | 'books'
  | 'sports'
  | 'gadgets'
  | 'sweets'
  | 'cafe'
  | 'restaurant'
  | 'gallery';

/** Where it stands comes with it, and the side that is open to an aisle. A large shop may have two in a row of the same name. */
export type MallShop = readonly [name: string, kind: ShopKind, ...Rect, front: Side];

export interface MallFloor {
  label: string;
  y: number;
  theme: Words;
  /** Together the floor one can see, shops and all; they may overlap. */
  halls: readonly Rect[];
  /** Lines the shoppers walk along. */
  aisles: readonly (readonly number[])[];
  shops: readonly MallShop[];
}

/** The middle of a doorway in the building's wall, which way it faces (degrees, 0 towards +z) and its width. */
export type MallDoor = readonly [x: number, z: number, yaw: number, width: number];

export interface Mall {
  id: string;
  name: string;
  nameJa: string;
  colour: string;
  /** The frame in the city. */
  at: readonly [x: number, z: number, yaw: number];
  /** A department store: low partitions between its counters in place of walls. */
  open: boolean;
  /** The building, which has rooms of its own beyond the halls: there are windows only where it ends. */
  shell: readonly Rect[];
  /** The corner of each pair of escalators (CORE), which go through all floors. */
  cores: readonly (readonly [x: number, z: number])[];
  /** Where the doors of each lift are, and which way they face. */
  lifts: readonly (readonly [x: number, z: number, facing: Side])[];
  doors: readonly MallDoor[];
  floors: readonly MallFloor[];
  /** y of the topmost ceiling. */
  top: number;
}

export type Frame = { x: number; z: number; yaw: number };
export const frameOf = ({ at: [x, z, yaw] }: Pick<Mall, 'at'>): Frame => ({ x, z, yaw });

/** The frame of a doorway within the mall: +z out to the street. */
export const doorFrame = ([x, z, yaw]: MallDoor): Frame => ({ x, z, yaw: (yaw * Math.PI) / 180 });

/** The same in the city. */
export function doorInCity(mall: Pick<Mall, 'at'>, door: MallDoor): Frame {
  const frame = frameOf(mall);
  const [x, z] = toWorld(frame, door[0], door[1]);
  return { x, z, yaw: frame.yaw + (door[2] * Math.PI) / 180 };
}

/** m: how high the doorways are, and between a ceiling and the floor over it. */
export const DOOR_HIGH = 2.9;
const SLAB = 0.5;

/** m: how far the floor at the street is over the pavement, which runs on under the building. */
export const LIFTED = 0.035;

/** The number of the floor at the height of the street. */
export const streetFloor = ({ floors }: Pick<Mall, 'floors'>): number => floors.findIndex(({ y }) => y === 0);

/** m from a floor to its ceiling. */
export function clearance({ floors, top }: Pick<Mall, 'floors' | 'top'>, level: number): number {
  return (floors[level + 1]?.y ?? top + SLAB) - floors[level].y - SLAB;
}

/** The room of a shop. */
export interface Unit {
  rect: Rect;
  front: Side;
  /** Along its front, and back from it. */
  width: number;
  depth: number;
}

const alongX = (side: Side): boolean => side === 'n' || side === 's';

export function unitOf([, , x0, z0, x1, z1, front]: MallShop): Unit {
  const [width, depth] = alongX(front) ? [x1 - x0, z1 - z0] : [z1 - z0, x1 - x0];
  return { rect: [x0, z0, x1, z1], front, width, depth };
}

/** From a unit's own frame, u along its front from the left of someone looking in and v back from it, to the mall's. */
export function fromUnit({ rect: [x0, z0, x1, z1], front }: Pick<Unit, 'rect' | 'front'>, u: number, v: number): [x: number, z: number] {
  if (front === 's') return [x0 + u, z1 - v];
  if (front === 'n') return [x1 - u, z0 + v];
  return front === 'e' ? [x1 - v, z1 - u] : [x0 + v, z0 + u];
}

export function toUnit({ rect: [x0, z0, x1, z1], front }: Pick<Unit, 'rect' | 'front'>, x: number, z: number): [u: number, v: number] {
  if (front === 's') return [x - x0, z1 - z];
  if (front === 'n') return [x1 - x, z - z0];
  return front === 'e' ? [z1 - z, x1 - x] : [z - z0, x - x0];
}

/** Which way a thing faces that faces out of a unit: degrees about Y, 0 towards +z. */
export const FACING: Readonly<Record<Side, number>> = { s: 0, e: 90, n: 180, w: -90 };

export const inRect = ([x0, z0, x1, z1]: Rect, x: number, z: number, margin = 0): boolean =>
  x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin;

/** The cells of the grid that all sides of `halls` and `holes` make, which are in a hall and in no hole: row by row. */
function grid(halls: readonly Rect[], holes: readonly Rect[] = []): Rect[][] {
  const all = [...halls, ...holes];
  const sorted = (at: readonly number[]): number[] => [...new Set(all.flatMap((rect) => at.map((i) => rect[i])))].sort((a, b) => a - b);
  const [xs, zs] = [sorted([0, 2]), sorted([1, 3])];
  return zs.slice(1).map((z1, j) => {
    const z0 = zs[j];
    const [inRow, holesInRow] = [halls, holes].map((rects) => rects.filter((rect) => rect[1] < z1 && rect[3] > z0));
    return xs.slice(1).flatMap((x1, i): Rect[] => {
      const [x, z] = [(xs[i] + x1) / 2, (z0 + z1) / 2];
      const open = inRow.some((hall) => inRect(hall, x, z)) && !holesInRow.some((hole) => inRect(hole, x, z));
      return open ? [[xs[i], z0, x1, z1]] : [];
    });
  });
}

/** `halls` without `holes`, as a few rectangles that do not overlap. */
export function cells(halls: readonly Rect[], holes: readonly Rect[] = []): Rect[] {
  const found: Rect[] = [];
  let over: Rect[] = [];
  for (const row of grid(halls, holes)) {
    const runs: Rect[] = [];
    for (const [x0, z0, x1, z1] of row) {
      const last = runs.at(-1);
      if (last?.[2] === x0) runs[runs.length - 1] = [last[0], z0, x1, z1];
      else runs.push([x0, z0, x1, z1]);
    }
    // on from the row before, where it is as wide
    const next = runs.map((run): Rect => {
      const before = over.find((rect) => rect[0] === run[0] && rect[2] === run[2] && rect[3] === run[1]);
      return before ? [run[0], before[1], run[2], run[3]] : run;
    });
    found.push(...over.filter((rect) => !next.some((run) => run[0] === rect[0] && run[2] === rect[2] && run[1] === rect[1])));
    over = next;
  }
  return [...found, ...over];
}

/** A stretch of wall, seen from `side` of it. */
export interface Wall {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  side: Side;
}

/** The walls round all of `halls`, each facing in. */
export function outline(halls: readonly Rect[]): Wall[] {
  const parts = grid(halls).flat();
  const inside = (x: number, z: number): boolean => halls.some((hall) => inRect(hall, x, z));
  const walls: Wall[] = [];
  const add = (wall: Wall): void => {
    // in one piece with the one before it, where it goes on
    const last = walls.find(
      (w) => w.side === wall.side && (alongX(wall.side) ? w.z0 === wall.z0 && w.x1 === wall.x0 : w.x0 === wall.x0 && w.z1 === wall.z0),
    );
    if (last) [last.x1, last.z1] = [wall.x1, wall.z1];
    else walls.push(wall);
  };
  const near = 1e-3;
  for (const [x0, z0, x1, z1] of parts) {
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    if (!inside(x, z0 - near)) add({ x0, z0, x1, z1: z0, side: 's' });
    if (!inside(x, z1 + near)) add({ x0, z0: z1, x1, z1, side: 'n' });
    if (!inside(x0 - near, z)) add({ x0, z0, x1: x0, z1, side: 'e' });
    if (!inside(x1 + near, z)) add({ x0: x1, z0, x1, z1, side: 'w' });
  }
  return walls;
}

/** What is left of a wall beside gaps, each from one place along it to another. */
export function without(wall: Wall, gaps: readonly (readonly [from: number, to: number])[]): Wall[] {
  const along = alongX(wall.side);
  const to = along ? wall.x1 : wall.z1;
  let from = along ? wall.x0 : wall.z0;
  const left: Wall[] = [];
  const piece = (a: number, b: number): void => {
    if (b - a > 0.01) left.push(along ? { ...wall, x0: a, x1: b } : { ...wall, z0: a, z1: b });
  };
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    piece(from, Math.min(a, to));
    from = Math.max(from, b);
  }
  piece(from, Math.max(from, to));
  return left;
}

/**
 * A core has two slots side by side, each with an escalator up and one down. The flights from one floor to the next take
 * them in turn and climb the other way each time, so that whoever steps off one is at the foot of the next.
 */
export const CORE = { slot: 2.6, pitch: 3, long: 12 } as const;
/** m at either end that is level, the thickness of a side and the width of the steps. */
export const LANDING = 1.2;
export const RAIL = 0.2;
export const STEP_WIDE = 1;
/** m/s: how fast the steps go. */
export const PACE = 0.65;

export interface Flight {
  /** The floor it starts from; it goes up to the one after that. */
  from: number;
  rect: Rect;
  /** 1 if it climbs towards +z, else -1. */
  way: 1 | -1;
  low: number;
  high: number;
}

/** The flights that leave a floor upwards. */
export function flightsFrom({ cores, floors }: Pick<Mall, 'cores' | 'floors'>, level: number): Flight[] {
  if (level < 0 || level + 1 >= floors.length) return [];
  const odd = level % 2;
  return cores.map(([x, z]) => ({
    from: level,
    rect: [x + odd * CORE.pitch, z, x + odd * CORE.pitch + CORE.slot, z + CORE.long],
    way: odd ? -1 : 1,
    low: floors[level].y,
    high: floors[level + 1].y,
  }));
}

/** m along a flight from its foot. */
export const alongFlight = ({ rect, way }: Flight, z: number): number => (way === 1 ? z - rect[1] : rect[3] - z);

/** How far up a flight is `s` metres along it, from 0 to 1. */
export const climbed = (s: number): number => clamp((s - LANDING) / (CORE.long - 2 * LANDING), 0, 1);

export const heightOn = (flight: Flight, z: number): number => flight.low + climbed(alongFlight(flight, z)) * (flight.high - flight.low);

/** What is open over a flight, in the floor it goes up to. */
export function opening({ rect: [x0, z0, x1, z1], way }: Flight): Rect {
  return way === 1 ? [x0, z0, x1, z1 - LANDING] : [x0, z0 + LANDING, x1, z1];
}

/** The two lanes of a flight: x from and to, and 1 for the one that goes up. Everyone keeps left, as in Tokyo. */
export function lanes({ rect: [x0], way }: Flight): { x0: number; x1: number; up: 1 | -1 }[] {
  const first = x0 + RAIL;
  const second = first + STEP_WIDE + RAIL;
  return [
    { x0: first, x1: first + STEP_WIDE, up: way === 1 ? -1 : 1 },
    { x0: second, x1: second + STEP_WIDE, up: way },
  ];
}

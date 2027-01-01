/** What a floor of a mall looks like: shell, shops, escalators and lifts, in the mall's own frame (mallPlan.ts). */
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { outfit, VARIANTS } from './crowd';
import { beforeToneMapping } from './filmic';
import { shaft, LIFT, HANDRAIL, wallsOf, type Level } from './mallGround';
import { Painter, type Vec } from './mallPainter';
import {
  alongFlight,
  cells,
  clearance,
  climbed,
  CORE,
  DOOR_HIGH,
  doorFrame,
  FACING,
  flightsFrom,
  fromUnit,
  heightOn,
  inRect,
  LANDING,
  lanes,
  LIFTED,
  opening,
  PACE,
  RAIL,
  streetFloor,
  without,
  type Flight,
  type Mall,
  type Wall,
} from './mallPlan';
import { mulberry32 } from './math';
import { flattenModel } from './props';
import { storeLabels } from './storeLabels';
import { toWorld } from './storeRooms';
import type { StoreLabel } from './world';

const TILES = [0xe6e2d8, 0xdfdacf] as const;
const CEILING = 0xf3f1ec;
const SHELL = 0xe9e5db;
const STEEL = 0xb9bdc0;
const INK = 0x23252a;
const LAMP = 0xfff6e4;
const SIGN = { bg: '#23252a', fg: '#ffffff' };
/** m: tiles on the floor. */
const TILE = 2.4;
/** Windows, from the floor, where no shop stands before an outer wall. */
const SILL = 0.6;
const PANE = 1.9;

export interface Materials {
  paint: MeshBasicMaterial;
  glass: MeshBasicMaterial;
}

export function mallMaterials(): Materials {
  return {
    paint: new MeshBasicMaterial({ vertexColors: true, fog: false }),
    glass: new MeshBasicMaterial({ color: 0xcfe6ea, transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide, fog: false }),
  };
}

const along = (wall: Wall): boolean => wall.side === 'n' || wall.side === 's';

/** The parts of a wall with no shop before them. */
function free(wall: Wall, level: Level): Wall[] {
  const gaps = level.units.flatMap(({ rect: [x0, z0, x1, z1] }): [number, number][] => {
    const touches = along(wall)
      ? Math.min(Math.abs(z0 - wall.z0), Math.abs(z1 - wall.z0))
      : Math.min(Math.abs(x0 - wall.x0), Math.abs(x1 - wall.x0));
    return touches > 0.3 ? [] : [along(wall) ? [x0, x1] : [z0, z1]];
  });
  return without(wall, gaps);
}

/** The parts of a wall that are windows: no shop before them, and the city behind them. */
function windows(mall: Mall, index: number, level: Level, wall: Wall): Wall[] {
  if (mall.floors[index].y < 0 || index === streetFloor(mall)) return [];
  const beyond = { n: wall.z0 + 1, s: wall.z0 - 1, w: wall.x0 + 1, e: wall.x0 - 1 }[wall.side];
  const rooms = mall.shell.flatMap(([x0, z0, x1, z1]): [number, number][] => {
    const [from, to] = along(wall) ? [z0, z1] : [x0, x1];
    return beyond > from && beyond < to ? [along(wall) ? [x0, x1] : [z0, z1]] : [];
  });
  return free(wall, level)
    .flatMap((part) => without(part, rooms))
    .filter((w) => w.x1 - w.x0 + w.z1 - w.z0 > 1.6);
}

/** An upright face along a wall, from y0 to y1. */
function face(paint: Painter, { x0, z0, x1, z1, side }: Wall, y0: number, y1: number, colour: number): void {
  // from left to right, as seen from its side
  const [from, to]: [Vec, Vec] =
    side === 's' || side === 'w'
      ? [
          [x0, y0, z0],
          [x1, y0, z1],
        ]
      : [
          [x1, y0, z1],
          [x0, y0, z0],
        ];
  paint.quad([from, to, [to[0], y1, to[2]], [from[0], y1, from[2]]], colour, along({ side } as Wall) ? 0.86 : 0.76);
}

function shell(mall: Mall, index: number, level: Level, paint: Painter, glass: Painter): void {
  const floor = mall.floors[index];
  const y = floor.y + (index === streetFloor(mall) ? LIFTED : 0);
  const top = floor.y + clearance(mall, index);
  const { halls, aisles } = floor;
  const [below, above] = [flightsFrom(mall, index - 1), flightsFrom(mall, index)];
  for (const [x0, z0, x1, z1] of cells(halls, below.map(opening))) {
    const [nx, nz] = [Math.ceil((x1 - x0) / TILE), Math.ceil((z1 - z0) / TILE)];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const at = (k: number, n: number, from: number, to: number): number => from + ((to - from) * k) / n;
        const shade = TILES[(Math.floor(at(i, nx, x0, x1) / TILE) + Math.floor(at(j, nz, z0, z1) / TILE)) & 1];
        paint.flat(at(i, nx, x0, x1), at(j, nz, z0, z1), at(i + 1, nx, x0, x1), at(j + 1, nz, z0, z1), y, shade);
      }
    }
  }
  for (const [x0, z0, x1, z1] of cells(halls, above.map(opening))) paint.flat(x0, z0, x1, z1, top, CEILING, { down: true, light: 0.93 });
  // strips of light over the aisles, but for where an escalator goes up
  const holes = above.map(opening);
  for (const aisle of aisles) {
    for (let k = 0; k + 3 < aisle.length; k += 2) {
      const [ax, az, bx, bz] = aisle.slice(k, k + 4);
      const long = Math.hypot(bx - ax, bz - az);
      for (let s = 1; s < long; s += 3.2) {
        const [x, z] = [ax + ((bx - ax) * s) / long, az + ((bz - az) * s) / long];
        if (holes.some((hole) => inRect(hole, x, z, 1.2))) continue;
        const [w, d] = Math.abs(bx - ax) > Math.abs(bz - az) ? [0.8, 0.14] : [0.14, 0.8];
        paint.flat(x - w, z - d, x + w, z + d, top - 0.01, LAMP, { down: true, glow: true });
      }
    }
  }
  for (const wall of level.walls) {
    const panes = windows(mall, index, level, wall);
    const gaps = panes.map((w): [number, number] => (along(w) ? [w.x0, w.x1] : [w.z0, w.z1]));
    for (const rest of without(wall, gaps)) face(paint, rest, y, top, SHELL);
    const head = Math.min(top, y + 3);
    for (const pane of panes) {
      face(paint, pane, y, y + SILL, SHELL);
      face(paint, pane, head, top, SHELL);
      const [dx, dz] = along(pane) ? [0, 0.05] : [0.05, 0];
      const long = pane.x1 - pane.x0 + pane.z1 - pane.z0;
      const bars = Math.ceil(long / PANE);
      for (let i = 0; i <= bars; i++) {
        const t = i / bars;
        const [x, z] = [pane.x0 + (pane.x1 - pane.x0) * t, pane.z0 + (pane.z1 - pane.z0) * t];
        paint.box(x - 0.04, y + SILL, z - 0.04, x + 0.04, head, z + 0.04, INK);
      }
      paint.box(pane.x0 - dx, y + SILL - 0.03, pane.z0 - dz, pane.x1 + dx, y + SILL, pane.z1 + dz, INK);
      glass.quad(
        [
          [pane.x0, y + SILL, pane.z0],
          [pane.x1, y + SILL, pane.z1],
          [pane.x1, head, pane.z1],
          [pane.x0, head, pane.z0],
        ],
        0xffffff,
      );
    }
  }
}

/** From the doorways in the building's wall to the hall behind them. */
function passages(mall: Mall, paint: Painter): void {
  const { depths } = wallsOf(mall, streetFloor(mall));
  mall.doors.forEach((door, i) => {
    const frame = doorFrame(door);
    const half = door[3] / 2;
    const deep = depths[i] + 0.3;
    const at = (x: number, y: number, z: number): Vec => {
      const [wx, wz] = toWorld(frame, x, z);
      return [wx, y, wz];
    };
    const high = DOOR_HIGH;
    paint.quad(
      [at(-half, LIFTED + 0.005, -deep), at(-half, LIFTED + 0.005, 0.3), at(half, LIFTED + 0.005, 0.3), at(half, LIFTED + 0.005, -deep)],
      0x6f6a62,
    );
    paint.quad([at(-half, high, 0), at(-half, high, -deep), at(half, high, -deep), at(half, high, 0)], CEILING, 0.93);
    paint.quad([at(-half, 0, 0), at(-half, 0, -deep), at(-half, high, -deep), at(-half, high, 0)], SHELL, 0.8);
    paint.quad([at(half, 0, -deep), at(half, 0, 0), at(half, high, 0), at(half, high, -deep)], SHELL, 0.8);
    // over the doorway, seen from within
    const top = clearance(mall, streetFloor(mall));
    paint.quad(
      [
        at(half, high, -depths[i] + 0.01),
        at(-half, high, -depths[i] + 0.01),
        at(-half, top, -depths[i] + 0.01),
        at(half, top, -depths[i] + 0.01),
      ],
      SHELL,
      0.86,
    );
  });
}

/** All of a flight that does not move, and the edge of the floor round the opening over it. */
function escalator(flight: Flight, ceiling: number, paint: Painter, glass: Painter): void {
  const { low, high, rect, way } = flight;
  const [x0, , x1] = rect;
  const z = (s: number): number => (way === 1 ? rect[1] + s : rect[3] - s);
  const top = (s: number): number => low + climbed(s) * (high - low);
  const marks = [0, LANDING, CORE.long - LANDING, CORE.long];
  /** An upright strip along the flight at x, seen from +x or from -x. */
  const strip = (
    into: Painter,
    x: number,
    seen: 1 | -1,
    lower: (s: number) => number,
    upper: (s: number) => number,
    colour: number,
    glow = false,
  ): void => {
    for (let i = 0; i + 1 < marks.length; i++) {
      // from left to right as seen
      const [a, b] = seen * way === 1 ? [marks[i + 1], marks[i]] : [marks[i], marks[i + 1]];
      into.quad(
        [
          [x, lower(a), z(a)],
          [x, lower(b), z(b)],
          [x, upper(b), z(b)],
          [x, upper(a), z(a)],
        ],
        colour,
        0.8,
        glow,
      );
    }
  };
  /** A strip along the flight that looks up. */
  const rail = (from: number, to: number, over: number, colour: number): void => {
    for (let i = 0; i + 1 < marks.length; i++) {
      const [a, b] = way === 1 ? [marks[i], marks[i + 1]] : [marks[i + 1], marks[i]];
      paint.quad(
        [
          [from, top(a) + over, z(a)],
          [from, top(b) + over, z(b)],
          [to, top(b) + over, z(b)],
          [to, top(a) + over, z(a)],
        ],
        colour,
      );
    }
  };
  strip(
    paint,
    x0,
    -1,
    () => low,
    (s) => top(s) + 0.18,
    0xdfe2e3,
  );
  strip(
    paint,
    x1,
    1,
    () => low,
    (s) => top(s) + 0.18,
    0xdfe2e3,
  );
  const ends = [x0, x0 + RAIL + 1, x1 - RAIL];
  for (const x of ends) {
    const middle = x + RAIL / 2;
    strip(
      paint,
      x,
      -1,
      (s) => top(s) - 0.1,
      (s) => top(s) + 0.18,
      STEEL,
    );
    strip(
      paint,
      x + RAIL,
      1,
      (s) => top(s) - 0.1,
      (s) => top(s) + 0.18,
      STEEL,
    );
    strip(
      paint,
      x,
      -1,
      (s) => top(s) + 0.1,
      (s) => top(s) + 0.13,
      LAMP,
      true,
    );
    strip(
      paint,
      x + RAIL,
      1,
      (s) => top(s) + 0.1,
      (s) => top(s) + 0.13,
      LAMP,
      true,
    );
    rail(x, x + RAIL, 0.18, STEEL);
    strip(
      glass,
      middle,
      1,
      (s) => top(s) + 0.18,
      (s) => top(s) + HANDRAIL - 0.08,
      0xffffff,
    );
    strip(
      paint,
      middle - 0.05,
      -1,
      (s) => top(s) + HANDRAIL - 0.08,
      (s) => top(s) + HANDRAIL,
      INK,
    );
    strip(
      paint,
      middle + 0.05,
      1,
      (s) => top(s) + HANDRAIL - 0.08,
      (s) => top(s) + HANDRAIL,
      INK,
    );
    rail(middle - 0.05, middle + 0.05, HANDRAIL, INK);
  }
  // behind the top, under the floor above
  const [back, front] = [z(CORE.long), z(CORE.long - 0.1)];
  paint.box(x0, low, Math.min(back, front), x1, high - 0.02, Math.max(back, front), 0xdfe2e3);
  for (const s of [LANDING / 2, CORE.long - LANDING / 2]) {
    const [a, b] = [z(s - LANDING / 2), z(s + LANDING / 2)];
    paint.flat(x0 + RAIL, Math.min(a, b), x1 - RAIL, Math.max(a, b), top(s) + 0.045, 0x8d9194);
  }

  // the slab's edge round the opening, and a rail of glass on the floor above
  const [hx0, hz0, hx1, hz1] = opening(flight);
  const edge = (ax: number, az: number, bx: number, bz: number): void =>
    paint.quad(
      [
        [ax, ceiling, az],
        [bx, ceiling, bz],
        [bx, high, bz],
        [ax, high, az],
      ],
      0xdfe2e3,
      0.8,
    );
  edge(hx0, hz0, hx1, hz0);
  edge(hx1, hz1, hx0, hz1);
  edge(hx0, hz1, hx0, hz0);
  edge(hx1, hz0, hx1, hz1);
  const foot = way === 1 ? hz0 : hz1;
  for (const [ax, az, bx, bz] of [
    [hx0, hz0, hx0, hz1],
    [hx1, hz0, hx1, hz1],
    [hx0, foot, hx1, foot],
  ]) {
    glass.quad(
      [
        [ax, high, az],
        [bx, high, bz],
        [bx, high + HANDRAIL, bz],
        [ax, high + HANDRAIL, az],
      ],
      0xffffff,
    );
    paint.box(
      Math.min(ax, bx) - 0.03,
      high + HANDRAIL - 0.02,
      Math.min(az, bz) - 0.03,
      Math.max(ax, bx) + 0.03,
      high + HANDRAIL + 0.03,
      Math.max(az, bz) + 0.03,
      STEEL,
    );
  }
}

const guideOf = ({ name, floors }: Mall): string =>
  [name.toUpperCase(), ...floors.map(({ label, theme }) => `${label}  ${theme[0]}`).reverse()].join('\n');

function lifts(mall: Mall, index: number, paint: Painter, labels: StoreLabel[]): void {
  const { label, y } = mall.floors[index];
  const top = y + clearance(mall, index);
  const guide = guideOf(mall);
  for (const lift of mall.lifts) {
    const [x, z, facing] = lift;
    const [x0, z0, x1, z1] = shaft(lift);
    paint.box(x0, y, z0, x1, top, z1, 0xd7d2c6);
    const turn = (FACING[facing] * Math.PI) / 180;
    const box = (a0: number, a1: number, y0: number, y1: number, out: number, colour: number, glow = false): void => {
      const [[ax, az], [bx, bz]] = [toWorld({ x, z, yaw: turn }, a0, 0), toWorld({ x, z, yaw: turn }, a1, out)];
      paint.box(Math.min(ax, bx), y + y0, Math.min(az, bz), Math.max(ax, bx), y + y1, Math.max(az, bz), colour, glow);
    };
    box(-0.72, 0.72, 0, 2.25, 0.04, 0x77797b);
    box(-0.64, -0.01, 0, 2.17, 0.05, 0xc8cccd);
    box(0.01, 0.64, 0, 2.17, 0.05, 0xc8cccd);
    box(0.86, 0.98, 1, 1.25, 0.04, INK);
    box(0.9, 0.94, 1.14, 1.18, 0.05, 0xffb35c, true);
    const [lx, lz] = toWorld({ x, z, yaw: turn }, 0, 0.06);
    labels.push({ t: label, x: lx, y: y + LIFT.high + 0.1, z: lz, yaw: FACING[facing], w: 1.1, h: 0.42, bg: mall.colour, fg: '#ffffff' });
    // the floor guide on its other sides
    for (const [bx, bz, way] of [
      [-LIFT.wide / 2 - 0.02, -LIFT.deep / 2, -90],
      [LIFT.wide / 2 + 0.02, -LIFT.deep / 2, 90],
      [0, -LIFT.deep - 0.02, 180],
    ]) {
      const [wx, wz] = toWorld({ x, z, yaw: turn }, bx, bz);
      labels.push({ t: guide, x: wx, y: y + 1.65, z: wz, yaw: FACING[facing] + way, w: 1.6, h: 2.1, bg: mall.colour, fg: '#ffffff' });
    }
  }
}

/** m: the posters on walls that one passes, and how far apart they are on a shop and on the building. */
const POSTER = { wide: 1.5, high: 2, apart: 5, beside: 9 } as const;

/** Posters on whatever outer side of a shop faces a way through, and on the walls that have neither shops nor windows. */
function posters(mall: Mall, index: number, level: Level, paint: Painter, labels: StoreLabel[]): void {
  const { y, halls, shops } = mall.floors[index];
  const { units, fittings, walls } = level;
  // the walls behind the counters of a department store are lower
  const tall = mall.open ? 1.5 : POSTER.high;
  const clear = (x: number, z: number): boolean =>
    halls.some((hall) => inRect(hall, x, z)) && !units.some(({ rect }) => inRect(rect, x, z));
  /** Those of a shop, along `long` metres of a wall: `at` is a place on it and out from it. */
  const hang = (shop: number, long: number, apart: number, at: (s: number, out: number) => [number, number], yaw: number): void => {
    const count = Math.floor(long / apart);
    for (let k = 0; k < count; k++) {
      const s = (long * (k + 0.5)) / count;
      if (![-1, 0, 1].every((way) => clear(...at(s + way, 0.5)))) continue;
      const [[x0, z0], [x1, z1]] = [at(s - POSTER.wide / 2 - 0.06, 0), at(s + POSTER.wide / 2 + 0.06, 0.04)];
      paint.box(Math.min(x0, x1), y + 0.6, Math.min(z0, z1), Math.max(x0, x1), y + 0.72 + tall, Math.max(z0, z1), 0xf4f2ec, true);
      const [x, z] = at(s, 0.05);
      const { bg } = fittings[shop].labels[0];
      labels.push({ t: shops[shop][0], x, y: y + 0.66 + tall / 2, z, yaw, w: POSTER.wide, h: tall, bg, fg: '#ffffff' });
    }
  };
  walls
    .filter((wall) => !windows(mall, index, level, wall).length)
    .flatMap((wall) => free(wall, level))
    .forEach((wall, i) => {
      const [dx, dz] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[wall.side];
      const at = (s: number, out: number): [number, number] =>
        along(wall) ? [wall.x0 + s, wall.z0 + dz * out] : [wall.x0 + dx * out, wall.z0 + s];
      hang((i * 7) % shops.length, wall.x1 - wall.x0 + wall.z1 - wall.z0, POSTER.beside, at, FACING[wall.side]);
    });
  units.forEach((unit, i) => {
    const { width, depth, front } = unit;
    hang(i, width, POSTER.apart, (s, out) => fromUnit(unit, s, depth + out), FACING[front] + 180);
    // one looks over the sides of a counter
    if (mall.open) return;
    hang(i, depth, POSTER.apart, (s, out) => fromUnit(unit, -out, s), FACING[front] - 90);
    hang(i, depth, POSTER.apart, (s, out) => fromUnit(unit, width + out, s), FACING[front] + 90);
  });
}

/** Which floors an escalator leads to, hung before its foot and its top. */
function directions(mall: Mall, index: number, labels: StoreLabel[], paint: Painter): void {
  const { y } = mall.floors[index];
  const top = y + clearance(mall, index);
  const hang = (flight: Flight, s: number, t: string, facing: number): void => {
    const x = (flight.rect[0] + flight.rect[2]) / 2;
    const z = flight.way === 1 ? flight.rect[1] + s : flight.rect[3] - s;
    labels.push({ t, x, y: y + 2.72, z, yaw: facing, w: 2, h: 0.38, ...SIGN });
    for (const side of [-0.8, 0.8]) paint.box(x + side - 0.01, y + 2.9, z - 0.01, x + side + 0.01, top, z + 0.01, STEEL);
  };
  for (const flight of flightsFrom(mall, index)) {
    // on the back of it, which is what one sees from the other end
    const [x0, z0, x1, z1] = flight.rect;
    const back = flight.way === 1 ? z1 + 0.02 : z0 - 0.02;
    const board = { t: guideOf(mall), x: (x0 + x1) / 2, y: y + 1.65, z: back, yaw: flight.way === 1 ? 0 : 180 };
    labels.push({ ...board, w: 1.8, h: 2.3, bg: mall.colour, fg: '#ffffff' });
    hang(flight, -0.3, `↑ ${mall.floors[index + 1].label} ${mall.floors[index + 1].theme[0]}`, flight.way === 1 ? 180 : 0);
  }
  for (const flight of flightsFrom(mall, index - 1))
    hang(flight, CORE.long + 0.3, `↓ ${mall.floors[index - 1].label} ${mall.floors[index - 1].theme[0]}`, flight.way === 1 ? 0 : 180);
}

/** One of the crowd's people standing still, lit as the shop is. `staff` wears black. */
export class Mannequins {
  private readonly looks: { staff: boolean; geometry: BufferGeometry }[];

  constructor(models: Object3D) {
    const random = mulberry32(77);
    this.looks = VARIANTS.flatMap((name) => {
      const node = models.getObjectByName(name);
      const lit = node && flattenModel(node).lit;
      if (!lit) return [];
      return [true, false, false].map((staff) => ({ staff, geometry: dressed(lit, staff ? [0x1b1c20, 0x24262c] : outfit(name, random)) }));
    });
  }

  /** As many meshes as there are looks, for those on a floor at height `y`. */
  place(people: readonly { x: number; z: number; yaw: number; staff: boolean }[], y: number, material: MeshBasicMaterial): InstancedMesh[] {
    const of = (wanted: boolean) => this.looks.filter(({ staff }) => staff === wanted);
    const seats = new Map<BufferGeometry, Matrix4[]>();
    const counts = { true: 0, false: 0 };
    for (const { x, z, yaw, staff } of people) {
      const looks = of(staff);
      if (!looks.length) continue;
      const { geometry } = looks[counts[`${staff}`]++ % looks.length];
      const size = 0.94 + ((counts.false * 7) % 5) * 0.02;
      const matrix = new Matrix4().compose(
        new Vector3(x, y, z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
        new Vector3(size, size, size),
      );
      seats.set(geometry, [...(seats.get(geometry) ?? []), matrix]);
    }
    return [...seats].map(([geometry, matrices]) => {
      const mesh = new InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.computeBoundingSphere();
      return mesh;
    });
  }
}

const LIGHT = new Vector3(0.25, 0.8, 0.55).normalize();

/** props.glb's people have their clothing's number in v: 1 the top, 2 the trousers. */
function dressed(model: BufferGeometry, [top, trousers]: readonly [number, number]): BufferGeometry {
  const geometry = model.clone();
  const [normal, colour, rig] = ['normal', 'color', 'uv'].map((name) => geometry.getAttribute(name));
  const cloth = [null, new Color(top), new Color(trousers)];
  const c = new Color();
  const out = new Float32Array(colour.count * 3);
  for (let i = 0; i < colour.count; i++) {
    c.copy(cloth[Math.round(rig?.getY(i) ?? 0)] ?? c.fromBufferAttribute(colour, i));
    const facing = normal.getX(i) * LIGHT.x + normal.getY(i) * LIGHT.y + normal.getZ(i) * LIGHT.z;
    beforeToneMapping(c.multiplyScalar(0.62 + 0.28 * Math.max(facing, 0)).addScalar(0.01)).toArray(out, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(out, 3));
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  return geometry;
}

/** A floor as it is drawn. */
export class LevelModel {
  readonly group = new Group();
  private readonly own: BufferGeometry[] = [];
  private readonly textures: MeshBasicMaterial[] = [];

  /** Builds it, a shop or so at each step. */
  static *build(
    mall: Mall,
    index: number,
    level: Level,
    materials: Materials,
    people: Mannequins,
    anisotropy: number,
  ): Generator<void, LevelModel> {
    const model = new LevelModel();
    const { y } = mall.floors[index];
    const paint = new Painter(y);
    const glass = new Painter(y);
    const labels: StoreLabel[] = [];
    shell(mall, index, level, paint, glass);
    yield;
    if (index === streetFloor(mall)) passages(mall, paint);
    for (const flight of flightsFrom(mall, index)) escalator(flight, y + clearance(mall, index), paint, glass);
    lifts(mall, index, paint, labels);
    directions(mall, index, labels, paint);
    posters(mall, index, level, paint, labels);
    const lifted = index === streetFloor(mall) ? LIFTED : 0;
    for (const fitting of level.fittings) {
      for (const [x0, y0, z0, x1, y1, z1, colour, glow] of fitting.pieces)
        paint.box(x0, y + y0, z0, x1, y + y1 + (y1 < 0.02 ? lifted : 0), z1, colour, glow);
      for (const label of fitting.labels) labels.push({ ...label, y: y + label.y });
      yield;
    }
    model.add(new Mesh(paint.geometry(), materials.paint));
    if (!glass.empty) {
      const panes = model.add(new Mesh(glass.geometry(), materials.glass));
      panes.renderOrder = 1;
    }
    yield;
    const boards = storeLabels(labels, anisotropy, 96);
    if (boards) {
      model.textures.push(boards.material);
      model.add(new Mesh(boards.geometry, boards.material));
    }
    model.group.add(
      ...people.place(
        level.fittings.flatMap((fitting) => fitting.people),
        y,
        materials.paint,
      ),
    );
    return model;
  }

  private add(mesh: Mesh): Mesh {
    this.own.push(mesh.geometry);
    this.group.add(mesh);
    return mesh;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.own) geometry.dispose();
    for (const material of this.textures) {
      material.map?.dispose();
      material.dispose();
    }
    for (const child of this.group.children) if (child instanceof InstancedMesh) child.dispose();
  }
}

/** m: from one step of an escalator to the next. */
const TREAD = 0.4;
const STEPS = Math.ceil((CORE.long - LANDING) / TREAD);

/** The steps of all the flights that are in sight, which are the same everywhere and move. */
export class Steps {
  readonly mesh: InstancedMesh;
  private readonly matrix = new Matrix4();
  private moved = 0;

  constructor(most: number, material: MeshBasicMaterial) {
    const paint = new Painter(-1);
    paint.box(-0.49, -0.34, -TREAD / 2, 0.49, 0, TREAD / 2, 0x6d7173);
    paint.box(-0.49, -0.02, -TREAD / 2, 0.49, 0.002, -TREAD / 2 + 0.03, 0xd9b23a);
    this.mesh = new InstancedMesh(paint.geometry(), material, most * 2 * STEPS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  update(dt: number, flights: readonly Flight[]): void {
    this.moved = (this.moved + dt * PACE) % TREAD;
    let n = 0;
    for (const flight of flights) {
      for (const { x0, x1, up } of lanes(flight)) {
        for (let i = 0; i < STEPS; i++) {
          const s = LANDING / 2 + i * TREAD + (up === 1 ? this.moved : TREAD - this.moved);
          const z = flight.way === 1 ? flight.rect[1] + s : flight.rect[3] - s;
          if (alongFlight(flight, z) > CORE.long - LANDING / 2) continue;
          this.matrix.makeTranslation((x0 + x1) / 2, heightOn(flight, z) + 0.04, z);
          this.mesh.setMatrixAt(n++, this.matrix);
        }
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

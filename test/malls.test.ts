import { describe, expect, it } from 'vitest';
import { TRADES } from '../src/goods';
import { boundsOf, doorwayAt, MallGround, shaft } from '../src/mallGround';
import {
  alongFlight,
  cells,
  CORE,
  doorInCity,
  flightsFrom,
  frameOf,
  fromUnit,
  inRect,
  lanes,
  LIFTED,
  outline,
  streetFloor,
  toUnit,
  unitOf,
  without,
  type Mall,
  type Rect,
} from '../src/mallPlan';
import { cutsFor, inDoorway, mallLandmarks, MALLS } from '../src/malls';
import { PLAYER_RADIUS } from '../src/player';
import { toLocal, toWorld } from '../src/storeRooms';

const named = (id: string): Mall => MALLS.find((mall) => mall.id === id)!;
const levelOf = (mall: Mall, label: string): number => mall.floors.findIndex((floor) => floor.label === label);
const floors = MALLS.flatMap((mall) => mall.floors.map(({ label }, level) => ({ mall, level, name: `${mall.name} ${label}` })));

describe('the data of the malls', () => {
  it('has every floor of the three, one over the other', () => {
    expect(MALLS.map(({ id, floors }) => [id, floors[0].label, floors.at(-1)!.label, floors.length])).toEqual([
      ['lumine-est', 'B2', '8F', 10],
      ['flags', 'B1', '10F', 11],
      ['takashimaya', 'B1', '14F', 15],
    ]);
    for (const mall of MALLS) {
      const heights = [...mall.floors.map(({ y }) => y), mall.top];
      for (let i = 1; i < heights.length; i++) expect(heights[i] - heights[i - 1], `${mall.id} ${i}`).toBeGreaterThan(3.5);
      expect(mall.floors[streetFloor(mall)].label).toBe('1F');
    }
  });

  it('has a place for every shop, and goods for every kind but the eating ones and all', () => {
    for (const { mall, level, name } of floors) {
      const { shops } = mall.floors[level];
      shops.forEach((shop, i) => {
        const { rect, width, depth } = unitOf(shop);
        expect(width, `${name} ${shop[0]}`).toBeGreaterThan(1.9);
        // a counter takes this much with someone behind it and someone before it
        expect(depth, `${name} ${shop[0]}`).toBeGreaterThan(2.3);
        for (const other of shops.slice(i + 1)) {
          const [x0, z0, x1, z1] = unitOf(other).rect;
          const shared = Math.min(x1, rect[2]) - Math.max(x0, rect[0]) > 0.01 && Math.min(z1, rect[3]) - Math.max(z0, rect[1]) > 0.01;
          expect(shared, `${name}: ${shop[0]} in ${other[0]}`).toBe(false);
        }
        // what the till itself sells: some are too small to stand anywhere but at it
        const counter = TRADES[`mall-${shop[1]}`]?.shelves.find(({ id }) => id === 'counter');
        expect(counter?.goods.length, shop[0]).toBeGreaterThan(0);
      });
    }
  });

  it('keeps shops and lifts within the halls and clear of the escalators', () => {
    for (const { mall, level, name } of floors) {
      const { halls, shops } = mall.floors[level];
      const inHalls = (x: number, z: number): boolean => halls.some((hall) => inRect(hall, x, z, 0.01));
      const flights = [...flightsFrom(mall, level), ...flightsFrom(mall, level - 1)];
      for (const [x0, z0, x1, z1] of [...shops.map((shop) => unitOf(shop).rect), ...mall.lifts.map(shaft)]) {
        for (const [x, z] of [
          [x0, z0],
          [x1, z1],
          [x0, z1],
          [x1, z0],
        ])
          expect(inHalls(x, z), `${name} ${x} ${z}`).toBe(true);
        for (const { rect } of flights) {
          // with room to step off at either end
          const apart = x1 <= rect[0] || x0 >= rect[2] || z1 <= rect[1] - 2.2 || z0 >= rect[3] + 2.2;
          expect(apart, `${name}: ${[x0, z0, x1, z1]} at an escalator`).toBe(true);
        }
      }
      // nor in the shaft of a lift, which has the floor guide on its outer sides
      const guide = 0.03;
      for (const shop of shops) {
        const [x0, z0, x1, z1] = unitOf(shop).rect;
        for (const [sx0, sz0, sx1, sz1] of mall.lifts.map(shaft)) {
          const apart = x1 <= sx0 - guide || x0 >= sx1 + guide || z1 <= sz0 - guide || z0 >= sz1 + guide;
          expect(apart, `${name}: ${shop[0]} in a lift`).toBe(true);
        }
      }
    }
  });
});

describe('a plan', () => {
  it('has walls round its halls only, in as few pieces as there are', () => {
    const walls = outline([
      [0, 0, 10, 10],
      [10, 0, 20, 5],
    ]);
    expect(walls).toHaveLength(6);
    expect(walls.find(({ side }) => side === 's')).toEqual({ x0: 0, z0: 0, x1: 20, z1: 0, side: 's' });
    const [wall] = walls.filter(({ side }) => side === 'e');
    expect(
      without(wall, [
        [4, 5],
        [-1, 1],
      ]).map(({ z0, z1 }) => [z0, z1]),
    ).toEqual([
      [1, 4],
      [5, 10],
    ]);
  });

  it('is laid out in few pieces that do not overlap, with holes left out', () => {
    const halls: Rect[] = [
      [0, 0, 10, 10],
      [5, 0, 20, 5],
    ];
    expect(cells(halls)).toEqual([
      [0, 0, 20, 5],
      [0, 5, 10, 10],
    ]);
    const area = (rects: readonly Rect[]): number => rects.reduce((sum, [x0, z0, x1, z1]) => sum + (x1 - x0) * (z1 - z0), 0);
    const holed = cells(halls, [[2, 2, 4, 7]]);
    expect(area(holed)).toBe(150 - 10);
    expect(holed.some((rect) => inRect(rect, 3, 3))).toBe(false);
  });

  it('goes from a unit to the mall and back, whichever way it faces', () => {
    for (const front of ['n', 'e', 's', 'w'] as const) {
      const unit = { rect: [2, 3, 8, 13] as const, front };
      const [x, z] = fromUnit(unit, 1, 2);
      expect(inRect(unit.rect, x, z)).toBe(true);
      expect(toUnit(unit, x, z)).toEqual([1, 2]);
    }
  });
});

/** Everywhere one can walk to on a floor from a place on it, in steps of `STEP`. */
const STEP = 0.25;
function reached(ground: MallGround, from: readonly [number, number]): (readonly [number, number])[] {
  const frame = frameOf(ground.mall);
  const { solid } = ground.at(ground.level);
  const key = (i: number, j: number): string => `${i},${j}`;
  const seen = new Map<string, readonly [number, number]>([[key(0, 0), from]]);
  const queue: [number, number][] = [[0, 0]];
  for (const [i, j] of queue) {
    const [x, z] = seen.get(key(i, j))!;
    const [wx, wz] = toWorld(frame, x, z);
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = key(i + di, j + dj);
      if (seen.has(next)) continue;
      const to: [number, number] = [from[0] + (i + di) * STEP, from[1] + (j + dj) * STEP];
      // off the floor through a doorway
      if (!ground.mall.floors[ground.level].halls.some((hall) => inRect(hall, ...to))) continue;
      const [tx, tz] = toWorld(frame, ...to);
      const moved = solid.move({ x: wx, z: wz }, tx - wx, tz - wz, PLAYER_RADIUS);
      if (Math.hypot(moved.x - tx, moved.z - tz) > 0.05) continue;
      seen.set(next, to);
      queue.push([i + di, j + dj]);
    }
  }
  return [...seen.values()];
}

describe('every floor on foot', () => {
  it.each(floors)('$name: its shops with their tills, its lifts and escalators can be reached', ({ mall, level }) => {
    const ground = new MallGround(mall);
    ground.level = level;
    const frame = frameOf(mall);
    // some floors are in two parts, each with a lift of its own
    const places = mall.lifts.flatMap((_, lift) => {
      const at = ground.atLift(lift);
      return reached(ground, toLocal(frame, at.x, at.z));
    });
    const can = (x: number, z: number, near: number): boolean => places.some(([ax, az]) => Math.hypot(ax - x, az - z) < near);
    // the shops at whose tills one can pay, from anywhere one gets to and from right before the till
    const paying = (at: readonly (readonly [number, number])[]): Set<number> =>
      new Set(
        at.flatMap(([x, z]) => {
          const [wx, wz] = toWorld(frame, x, z);
          const near = ground.within({ x: wx, z: wz });
          return near && 'shop' in near && near.till ? [near.shop] : [];
        }),
      );
    const { units, fittings } = ground.at(level);
    const [served, atTill] = [paying(places), paying(fittings.map(({ till }) => till))];
    const missed: string[] = [];
    units.forEach((unit, i) => {
      const [name] = mall.floors[level].shops[i];
      const inside = [0.25, 0.5, 0.75].some((part) => can(...fromUnit(unit, unit.width * part, 0.9), 0.6));
      if (!inside) missed.push(`into ${name}`);
      if (!can(...fittings[i].till, 0.6) || !served.has(i) || !atTill.has(i)) missed.push(`the till of ${name}`);
    });
    expect(missed).toEqual([]);
    for (const flight of flightsFrom(mall, level)) {
      const foot = flight.way === 1 ? flight.rect[1] : flight.rect[3];
      for (const { x0, x1 } of lanes(flight)) expect(can((x0 + x1) / 2, foot - flight.way * 0.5, 0.5), 'an escalator up').toBe(true);
    }
    for (const flight of flightsFrom(mall, level - 1)) {
      const head = flight.way === 1 ? flight.rect[3] : flight.rect[1];
      for (const { x0, x1 } of lanes(flight)) expect(can((x0 + x1) / 2, head + flight.way * 0.5, 0.5), 'an escalator down').toBe(true);
    }
    if (level === streetFloor(mall))
      for (const [x, z, yaw] of mall.doors) {
        const turn = (yaw * Math.PI) / 180;
        expect(can(x - Math.sin(turn) * 1.6, z - Math.cos(turn) * 1.6, 1), 'a doorway').toBe(true);
      }
  });
});

describe('the ground of a mall', () => {
  const mall = named('flags');
  const frame = frameOf(mall);
  const ride = (ground: MallGround, level: number, up: 1 | -1): { level: number; y: number; highest: number } => {
    const from = up === 1 ? level : level - 1;
    ground.level = level;
    const [flight] = flightsFrom(mall, from);
    const lane = lanes(flight).find((one) => one.up === up)!;
    const start = up * flight.way === 1 ? flight.rect[1] : flight.rect[3];
    let [x, z] = toWorld(frame, (lane.x0 + lane.x1) / 2, start + up * flight.way * 0.9);
    let highest = ground.floor(null, x, z);
    for (let i = 0; i < 60 * 30; i++) {
      const along = ground.carried(x, z, 1 / 60);
      ({ x, z } = ground.move({ x, z }, along.x, along.z, PLAYER_RADIUS));
      highest = Math.max(highest, ground.floor(null, x, z));
    }
    return { level: ground.level, y: ground.floor(null, x, z), highest };
  };

  it('carries whoever stands on an escalator to the next floor, up and down', () => {
    const ground = new MallGround(mall);
    const [b1, street, second] = ['B1', '1F', '2F'].map((label) => levelOf(mall, label));
    const up = ride(ground, street, 1);
    expect(up.level).toBe(second);
    expect(up.y).toBeCloseTo(mall.floors[second].y + LIFTED);
    expect(up.highest).toBeCloseTo(up.y);
    const down = ride(ground, street, -1);
    expect(down.level).toBe(b1);
    expect(down.y).toBeCloseTo(mall.floors[b1].y + LIFTED);
    expect(ground.carried(0, 0, 1)).toEqual({ x: 0, z: 0 });
  });

  it('lets people in and out at its doorways', () => {
    for (const each of MALLS)
      each.doors.forEach((door, i) => {
        const at = doorInCity(each, door);
        const ground = new MallGround(each);
        const [ix, iz] = toWorld(at, 0, 0.3);
        expect(doorwayAt(each, ix, iz), `${each.id} ${i}`).toBe(i);
        expect(ground.isOut(ix, iz)).toBe(false);
        const [ox, oz] = toWorld(at, 0, 0.9);
        expect(doorwayAt(each, ox, oz)).toBeNull();
        expect(ground.isOut(ox, oz)).toBe(true);
        expect(ground.nearestDoor(ix, iz)).toBe(i);
        // beside the doorway there is a wall
        const [wx, wz] = toWorld(at, door[3] / 2 + 1, 0.3);
        expect(doorwayAt(each, wx, wz)).toBeNull();
        // no way in through a wall, but one at the door
        const walk = (across: number): number => {
          const [fx, fz] = toWorld(at, across, 0.4);
          const [tx, tz] = toWorld(at, across, -2);
          const to = ground.move({ x: fx, z: fz }, tx - fx, tz - fz, PLAYER_RADIUS);
          return toLocal(at, to.x, to.z)[1];
        };
        expect(walk(0), `${each.id} ${i}`).toBeLessThan(-1.5);
        ground.level = 0;
        expect(ground.isOut(ox, oz)).toBe(false);
      });
  });

  it('knows what is within reach', () => {
    const ground = new MallGround(mall);
    const level = levelOf(mall, '2F');
    ground.level = level;
    expect(ground.within(ground.atLift(0))).toEqual({ lift: 0 });
    const { units, fittings } = ground.at(level);
    const city = (x: number, z: number) => {
      const [wx, wz] = toWorld(frame, x, z);
      return { x: wx, z: wz };
    };
    expect(ground.within(ground.front(units[0]))).toEqual({ shop: 0, till: false });
    expect(ground.within(city(...fittings[0].till))).toMatchObject({ shop: 0, till: true });
    // behind the lift, and in an aisle
    expect(ground.within(city(mall.lifts[0][0], mall.lifts[0][1] - 3.4))).toBeNull();
  });

  it('tells the camera how high it may be, and where the walls are', () => {
    const ground = new MallGround(mall);
    const view = ground.surroundings();
    const [flight] = flightsFrom(mall, ground.level);
    const middle = toWorld(frame, (flight.rect[0] + flight.rect[2]) / 2, (flight.rect[1] + flight.rect[3]) / 2);
    const aisle = toWorld(frame, -11.6, 30);
    expect(view.ceiling(...middle)).toBeGreaterThan(view.ceiling(...aisle) + 3);
    expect(view.floor(...aisle)).toBe(LIFTED);
    expect(view.wallDistance(...aisle, 3)).toBe(3);
    expect(view.under(0, 0, 0, 0, 0)).toBe(Infinity);
    const [wx, wz] = toWorld(frame, 10, 15);
    expect(view.raycast(aisle[0], 1.5, aisle[1], wx, 1.5, wz)).toBeLessThan(1);
  });

  it('lets the view from the street in at a doorway only', () => {
    const ground = new MallGround(mall);
    const at = doorInCity(mall, mall.doors[0]);
    const ray = (x: number, out: number, y = 1.5): number | null => {
      const [[ax, az], [bx, bz]] = [toWorld(at, x, 2), toWorld(at, x, out)];
      return ground.through(ax, y, az, bx, y, bz);
    };
    expect(ray(0, -3)).toBe(1);
    expect(ray(0, 1)).toBeNull();
    expect(ray(6, -3)).toBeNull();
    expect(ray(0, -3, 4)).toBeNull();
  });

  it('has lines for shoppers that no wall is in the way of', () => {
    for (const { mall, level, name } of floors) {
      const ground = new MallGround(mall);
      const { raycast, isInside } = ground.obstacles(level);
      for (const line of ground.walks(level))
        for (let i = 0; i + 3 < line.length; i += 2) {
          const free = raycast(line[i], 1.6, line[i + 1], line[i + 2], 1.6, line[i + 3]);
          expect(free, `${name}: ${toLocal(frameOf(mall), line[i], line[i + 1])}`).toBe(1);
          expect(isInside(line[i], line[i + 1])).toBe(false);
        }
    }
  });
});

describe('the malls in the city', () => {
  it('are places to go to, before their doors', () => {
    const marks = mallLandmarks(MALLS);
    expect(marks.map(({ id }) => id)).toEqual(['lumine-est', 'flags', 'takashimaya']);
    marks.forEach(({ x, z, spawn: [sx, sz, yaw] }) => {
      // looking at the door
      expect(Math.sin(yaw + Math.PI)).toBeCloseTo((x - sx) / 7);
      expect(Math.cos(yaw + Math.PI)).toBeCloseTo((z - sz) / 7);
    });
  });

  it('have openings cut for their doors, pavement and halls', () => {
    const mall = named('flags');
    const cuts = cutsFor([mall]);
    const halls = cuts.filter(({ keep }) => keep);
    expect(cuts.filter(({ y0, y1 }) => y0 === -1 && y1 > 1)).toHaveLength(2);
    expect(Math.max(...halls.map(({ y1 }) => y1))).toBeCloseTo(mall.top);
    // none below the street, where the station is
    expect(Math.min(...halls.map(({ y0 }) => y0))).toBeCloseTo(0.3);
  });

  it('have no boards of the city before their doorways', () => {
    const mall = named('flags');
    const { x, z } = doorInCity(mall, mall.doors[0]);
    expect(inDoorway(MALLS, { x, y: 3.4, z, h: 0.8 })).toBe(true);
    expect(inDoorway(MALLS, { x, y: 9, z, h: 0.8 })).toBe(false);
    expect(inDoorway(MALLS, { x: x + 30, y: 3.4, z, h: 0.8 })).toBe(false);
  });

  it('have a box round them that holds all their halls', () => {
    for (const mall of MALLS) {
      const box = boundsOf(mall, 0);
      for (const door of mall.doors) {
        const { x, z } = doorInCity(mall, door);
        expect(x > box.minX - 2 && x < box.maxX + 2 && z > box.minZ - 2 && z < box.maxZ + 2).toBe(true);
      }
    }
    expect(alongFlight(flightsFrom(MALLS[0], 0)[0], flightsFrom(MALLS[0], 0)[0].rect[3])).toBeCloseTo(CORE.long);
  });
});

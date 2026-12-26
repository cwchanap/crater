import { describe, expect, it } from 'vitest';
import { ApartmentRoom, HEIGHTS } from '../src/apartmentRoom';
import { APARTMENTS, COLOURS, LAYOUTS, SET_BACK, type Apartment, type Layout } from '../src/apartments';
import { furnish } from '../src/furniture';
import { toLocal, toWorld } from '../src/storeRooms';

const R = 0.35;
const names = Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[];
const home = (layout: keyof typeof LAYOUTS): Apartment => ({ ...APARTMENTS[0], layout, yaw: 0.7 });

/** Every spot, in the room's own frame and in steps of 0.2 m, that someone can walk to from where they come in. */
function walkable(room: ApartmentRoom): [x: number, z: number][] {
  const STEP = 0.2;
  const seen = new Map<string, [number, number]>();
  const start = toLocal(room.frame, room.arrival().x, room.arrival().z);
  const todo = [start];
  while (todo.length) {
    const [x, z] = todo.pop()!;
    const key = `${Math.round((x - start[0]) / STEP)},${Math.round((z - start[1]) / STEP)}`;
    if (seen.has(key)) continue;
    seen.set(key, [x, z]);
    const [wx, wz] = toWorld(room.frame, x, z);
    for (const [dx, dz] of [
      [STEP, 0],
      [-STEP, 0],
      [0, STEP],
      [0, -STEP],
    ]) {
      const [tx, tz] = toWorld(room.frame, x + dx, z + dz);
      const at = room.move({ x: wx, z: wz }, tx - wx, tz - wz, R);
      if (Math.hypot(at.x - tx, at.z - tz) < 0.01) todo.push([x + dx, z + dz]);
    }
  }
  return [...seen.values()];
}

describe.each(names)('the %s', (name) => {
  const layout: Layout = LAYOUTS[name];
  const [width, depth, height] = layout.size;
  const room = new ApartmentRoom(home(name));
  const spots = walkable(room);

  it('has its furniture inside its walls, and nothing in the way of anything else', () => {
    const solid = layout.furniture.filter(({ kind }) => kind !== 'rug');
    for (const [i, { at, kind }] of solid.entries()) {
      const [x0, x1, z0, z1] = at;
      expect(x0 < x1 && z0 < z1, kind).toBe(true);
      expect(x0 >= -width / 2 - 1e-9 && x1 <= width / 2 + 1e-9 && z0 >= -depth - 1e-9 && z1 <= 0, kind).toBe(true);
      expect(HEIGHTS[kind](height)).toBeLessThanOrEqual(height);
      for (const other of solid.slice(i + 1)) {
        const [a0, a1, b0, b1] = other.at;
        const apart = x1 <= a0 + 1e-9 || a1 <= x0 + 1e-9 || z1 <= b0 + 1e-9 || b1 <= z0 + 1e-9;
        expect(apart, `${kind} and ${other.kind}`).toBe(true);
      }
    }
  });

  it('can be walked: to the door, the bed and the window', () => {
    const uses = new Set(spots.map(([x, z]) => room.use(point(room, x, z))));
    expect(uses).toEqual(new Set([null, 'door', 'bed']));
    expect(Math.max(...spots.map(([, z]) => z))).toBeGreaterThan(-0.6);
    // straight on from where one comes in
    let at: { x: number; z: number } = room.arrival();
    const [fx, fz] = [Math.sin(room.frame.yaw), Math.cos(room.frame.yaw)];
    for (let i = 0; i < 80; i++) at = room.move(at, fx * 0.1, fz * 0.1, R);
    const [x, z] = toLocal(room.frame, at.x, at.z);
    expect([x, z]).toEqual([expect.closeTo(layout.arrive[0]), expect.closeTo(-R)]);
  });

  it('holds whoever walks in it, and keeps them on its floor', () => {
    for (const [x, z] of spots) {
      expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 - R + 0.01);
      expect(z <= -R + 0.01 && z >= -depth + R - 0.01).toBe(true);
    }
    // at a run, against every wall
    const { x, z } = room.arrival();
    for (let i = 0; i < 8; i++) {
      let at = { x, z };
      for (let k = 0; k < 60; k++) at = room.move(at, Math.cos(i) * 0.15, Math.sin(i) * 0.15, R);
      const [lx, lz] = toLocal(room.frame, at.x, at.z);
      expect(Math.abs(lx) < width / 2 && lz < 0 && lz > -depth).toBe(true);
    }
    expect(room.floor()).toBe(APARTMENTS[0].y);
  });

  it('is what one stands in on arrival, clear of everything, with the window ahead', () => {
    const at = room.arrival();
    const free = room.findFree(at.x, at.z, null, R);
    expect(Math.hypot(free.x - at.x, free.z - at.z)).toBeLessThan(0.01);
    const [ax, az] = toLocal(room.frame, at.x, at.z);
    const [bx, bz] = toLocal(room.frame, at.x - Math.sin(at.yaw), at.z - Math.cos(at.yaw));
    expect([bx - ax, bz - az]).toEqual([expect.closeTo(0), expect.closeTo(1)]);
  });

  it('is furnished within the footprints and heights that one bumps into', () => {
    for (const piece of layout.furniture) {
      const [x0, x1, z0, z1] = piece.at;
      const solids = furnish(piece, COLOURS.oak, height);
      expect(solids.length).toBeGreaterThan(0);
      for (const { min, max } of solids) {
        // handles and the like stick out a little
        expect(min[0] > x0 - 0.08 && max[0] < x1 + 0.08 && min[2] > z0 - 0.08 && max[2] < z1 + 0.08, piece.kind).toBe(true);
        expect(min[1] >= 0 && max[1] <= height + 1e-9, piece.kind).toBe(true);
        for (const k of [0, 1, 2]) expect(min[k]).toBeLessThan(max[k]);
      }
    }
  });
});

const point = (room: ApartmentRoom, lx: number, lz: number) => {
  const [x, z] = toWorld(room.frame, lx, lz);
  return { x, z };
};

describe('the camera in an apartment', () => {
  const room = new ApartmentRoom(home('studio'));
  const about = room.surroundings();
  const { y } = room.frame;
  const [, depth, height] = room.layout.size;
  const ray = (a: [number, number, number], b: [number, number, number]): number => {
    const [from, to] = [point(room, a[0], a[2]), point(room, b[0], b[2])];
    return about.raycast(from.x, y + a[1], from.z, to.x, y + b[1], to.z);
  };

  it('stays between the walls, under the ceiling and over the floor', () => {
    expect(ray([0.55, 1.4, -3], [0.55, 1.4, -depth - 3])).toBeCloseTo((depth - 3) / depth, 2);
    expect(ray([0.55, 1.4, -3], [0.55, 1.4, 3])).toBeCloseTo(0.5, 2);
    expect(about.ceiling(0, 0)).toBeCloseTo(y + height - 0.4);
    expect(about.cap).toBe(about.ceiling(0, 0));
    expect(about.floor(0, 0)).toBe(y);
    expect([about.wallDistance(0, 0, 1.5), about.under(0, 0, 0, 0, 0)]).toEqual([1.5, Infinity]);
  });

  it('sees over low furniture, but not through what is tall', () => {
    expect(ray([0, 1.4, -1.4], [1.9, 1.4, -1.4])).toBe(1);
    expect(ray([0, 0.3, -1.4], [1.9, 0.3, -1.4])).toBeLessThan(1);
    expect(ray([0, 1.4, -5], [-2, 1.4, -5])).toBeLessThan(1);
  });
});

it('stands a little inside the wall of its building', () => {
  const { frame } = new ApartmentRoom(home('studio'));
  const [x, z] = toLocal(home('studio'), frame.x, frame.z);
  expect([x, z]).toEqual([expect.closeTo(0), expect.closeTo(-SET_BACK)]);
});

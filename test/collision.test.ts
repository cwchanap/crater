import { describe, expect, it } from 'vitest';
import { CollisionWorld, CoverMask } from '../src/collision';

const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
const R = 0.35;
/** height, then the corners of an axis-aligned box */
const box = (height: number, x0: number, z0: number, x1: number, z1: number): number[] => [height, x0, z0, x1, z0, x1, z1, x0, z1];

describe('circle movement', () => {
  const world = new CollisionWorld([box(10, -10, -12, 10, -5)], bounds);

  it('stops one radius short of a wall it walks into', () => {
    let at = { x: 0, z: 0 };
    for (let i = 0; i < 300; i++) at = world.move(at, 0, -3.5 / 60, R);
    expect(at.x).toBeCloseTo(0, 5);
    expect(at.z).toBeCloseTo(-5 + R, 3);
  });

  it('slides along a wall when pushing into it at an angle', () => {
    let at = { x: 0, z: -4 };
    for (let i = 0; i < 120; i++) at = world.move(at, 3 / 60, -3 / 60, R);
    expect(at.z).toBeCloseTo(-5 + R, 3);
    expect(at.x).toBeGreaterThan(5);
  });

  it('never tunnels through a thin wall, however long the frame', () => {
    const thin = new CollisionWorld([box(3, -20, -5.05, 20, -5)], bounds);
    for (const dz of [-1, -8, -60]) {
      const at = thin.move({ x: 0, z: 0 }, 0, dz, R);
      expect(at.z).toBeGreaterThanOrEqual(-5 + R - 1e-3);
    }
  });

  it('pushes a circle that starts inside out to the nearest edge', () => {
    const at = world.move({ x: 3, z: -5.5 }, 0, 0, R);
    expect(at.z).toBeCloseTo(-5 + R, 3);
    expect(world.isInside(at.x, at.z)).toBe(false);
  });

  it('comes to rest in a concave corner without entering either wall', () => {
    const corner = new CollisionWorld([box(5, -10, -10, 10, -5), box(5, 5, -5, 10, 10)], bounds);
    let at = { x: 0, z: 0 };
    for (let i = 0; i < 400; i++) at = corner.move(at, 4 / 60, -4 / 60, R);
    expect(at.x).toBeCloseTo(5 - R, 2);
    expect(at.z).toBeCloseTo(-5 + R, 2);
    expect(corner.isClear(at.x, at.z, R - 1e-3)).toBe(true);
  });

  it('rounds an outside corner instead of sticking to it', () => {
    let at = { x: -10.2, z: -4 };
    for (let i = 0; i < 240; i++) at = world.move(at, 0, -3 / 60, R);
    expect(at.z).toBeLessThan(-13);
  });

  it('walks over the corner where four tiles meet, but not where one of them is missing', () => {
    const tiles = [-50, 0].flatMap((minX) => [-50, 0].map((minZ) => ({ minX, maxX: minX + 50, minZ, maxZ: minZ + 50 })));
    const across = (strips: typeof tiles) => {
      const city = new CollisionWorld([], { minX: -50, maxX: 50, minZ: -50, maxZ: 50, strips });
      let at = { x: -2, z: -2 };
      for (let i = 0; i < 100; i++) at = city.move(at, 0.04, 0.04, R);
      return at;
    };
    // all the way, with no step lost at the corner
    expect(across(tiles)).toEqual({ x: expect.closeTo(2), z: expect.closeTo(2) });
    // without the tile ahead the player ends beside it
    const { x, z } = across(tiles.slice(0, 3));
    expect(Math.min(x, z)).toBeLessThanOrEqual(-R + 1e-6);
  });

  it('stays inside the world bounds', () => {
    const at = world.move({ x: 99, z: 0 }, 50, 0, R);
    expect(at.x).toBeCloseTo(100 - R, 5);
  });

  it('finds free ground for a point deep inside overlapping footprints', () => {
    const block = new CollisionWorld([box(5, -8, -8, 2, 8), box(5, -2, -8, 8, 8)], bounds);
    const at = block.findFree(0, 0, R);
    expect(block.isClear(at.x, at.z, R - 1e-3)).toBe(true);
  });
});

describe('landmark arrival', () => {
  const world = new CollisionWorld([box(10, -10, 1, 10, 8)], bounds);

  it('steps forward until the camera has room behind', () => {
    const at = world.withRoomBehind(0, 0.5, 0, 4.5, R);
    expect(at.x).toBeCloseTo(0, 5);
    expect(at.z).toBeCloseTo(1 - 4.5, 3);
  });

  it('stays put when there is room already', () => {
    expect(world.withRoomBehind(0, -10, 0, 4.5, R)).toEqual({ x: 0, z: -10 });
  });
});

describe('camera ray', () => {
  const world = new CollisionWorld([box(4, -10, -12, 10, -5)], bounds);

  it('reports where a wall blocks the view', () => {
    expect(world.raycast(0, 1.6, 0, 0, 1.6, -10)).toBeCloseTo(0.5, 5);
  });

  it('is unobstructed when nothing is in the way', () => {
    expect(world.raycast(0, 1.6, 0, 0, 1.6, 10)).toBe(1);
  });

  it('passes over a building lower than the ray', () => {
    expect(world.raycast(0, 6, 0, 0, 6, -20)).toBe(1);
  });

  it('is stopped by a roof when descending into the footprint from above', () => {
    // enters the footprint at y 4.5, sinks through the 4 m roof inside it
    const t = world.raycast(0, 6, 0, 0, 2, -13.333);
    expect(t).toBeCloseTo(0.5, 3);
  });
});

describe('cover mask', () => {
  it('keeps a low ceiling in Minowa from lowering the camera in Aomi across the city', () => {
    const mask = new CoverMask();
    mask.addTriangle(7320, -4746, 7324, -4746, 7320, -4742);
    expect(mask.covers(7320.75, -4745.25)).toBe(true);
    expect(mask.covers(7319.25, 7542.75)).toBe(false);
  });

  it('marks only ground under the rasterised triangles', () => {
    const mask = new CoverMask(1);
    mask.addTriangle(0, 0, 10, 0, 0, 10);
    expect(mask.covers(2, 2)).toBe(true);
    expect(mask.covers(9, 9)).toBe(false);
    expect(mask.covers(-2, 2)).toBe(false);
  });
});

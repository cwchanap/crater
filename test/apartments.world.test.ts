/** The apartments in the city that is built: that each fits its building, with a way to its door and a view. */
import { describe, expect, it } from 'vitest';
import { ApartmentRoom } from '../src/apartmentRoom';
import { APARTMENTS, LAYOUTS } from '../src/apartments';
import { CollisionWorld } from '../src/collision';
import { doorstep } from '../src/homes';
import { toWorld } from '../src/storeRooms';
import type { WorldData } from '../src/world';
import { isBuilt, read, readPolygons, wholeRoad } from './builtCity';

/** Whether (x, z) is inside a ring of x, z pairs. */
function inside(ring: readonly number[], x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if (ring[i + 1] > z !== ring[j + 1] > z && x < ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i])
      odd = !odd;
  }
  return odd;
}

describe.skipIf(!isBuilt)('in the city as built', async () => {
  const polygons = isBuilt ? readPolygons() : [];
  const data = isBuilt ? read<WorldData>('world.json') : ({ bounds: { minX: 0, maxX: 1, minZ: 0, maxZ: 1 } } as WorldData);
  const city = new CollisionWorld(polygons, data.bounds);
  const road = isBuilt ? await wholeRoad(data) : { covers: () => false };

  it.each(APARTMENTS.map((home) => [home.id, home] as const))('%s fits its building', (_, home) => {
    const [width, depth, height] = LAYOUTS[home.layout].size;
    const { frame } = new ApartmentRoom(home);
    const [mx, mz] = toWorld(frame, 0, -depth / 2);
    const holding = polygons.filter(([, ...ring]) => inside(ring, mx, mz));
    const building = holding.reduce((a, b) => (b[0] > a[0] ? b : a));
    expect(home.y + height).toBeLessThan(building[0]);
    for (const x of [-width / 2, 0, width / 2]) {
      for (const z of [0, -depth / 2, -depth]) expect(inside(building.slice(1), ...toWorld(frame, x, z)), `${x}, ${z}`).toBe(true);
    }
    // 60 m of open view from the window, though not needed at the very edges
    for (const x of [-1, 0, 1]) {
      const [ax, az] = toWorld(home, x, 0.3);
      const [bx, bz] = toWorld(home, x, 60);
      expect(city.raycast(ax, home.y + 1.5, az, bx, home.y + 1.5, bz)).toBe(1);
    }
  });

  it.each(APARTMENTS.map((home) => [home.id, home] as const))('%s has a door to walk up to', (_, home) => {
    for (const out of [1.1, 1.4, 1.8, 3]) {
      const at = doorstep(home, out);
      const free = city.findFree(at.x, at.z, 0.35);
      expect(Math.hypot(free.x - at.x, free.z - at.z)).toBeLessThan(0.05);
    }
    // whoever comes down is not in the way of cars
    const out = doorstep(home, 1.4);
    expect(road.covers(out.x, out.z)).toBe(false);
  });
});

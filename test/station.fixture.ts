/**
 * A small hand-made station: a stair down eastward from a hole in the street at x 0, a hall on B1, and behind it a
 * stair down to a deeper passage that comes back underneath the hall.
 */
import { CollisionWorld } from '../src/collision';
import type { SheetData, StationData } from '../src/world';

export const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

/** A sheet of quads, each [x0, z0, x1, z1, y at x0, y at x1]. */
function sheet(id: string, quads: number[][], walls: number[][], headroom = 2.6): SheetData {
  const points: number[] = [];
  const triangles: number[] = [];
  for (const [x0, z0, x1, z1, y0, y1 = y0] of quads) {
    const base = points.length / 3;
    points.push(x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z1);
    triangles.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** The floor under a point of a wall. */
  const under = (x: number, z: number): number => {
    const [x0, , x1, , y0, y1 = y0] = quads.find(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1)!;
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  const wallFloors = walls.map((wall) => Array.from({ length: wall.length / 2 }, (_, i) => under(wall[2 * i], wall[2 * i + 1])));
  return { id, points, triangles, walls, wallFloors, headroom };
}

export const HALL_FLOOR = -4;
export const DEEP_FLOOR = -8;

export const station: StationData = {
  sheets: [
    sheet(
      'stair',
      [
        [0, 0, 8, 2, 0, -4],
        [8, 0, 10, 2, -4],
      ],
      [
        [0, 0, 8, 0, 10, 0],
        [0, 2, 8, 2, 10, 2],
      ],
    ),
    // the hall: open to the stair on its west side and to the deep stair on its east side
    sheet(
      'hall',
      [[10, -5, 30, 5, -4]],
      [
        [10, 0, 10, -5, 30, -5, 30, -2],
        [30, 2, 30, 5, 10, 5, 10, 2],
      ],
    ),
    // east and down, then round by the south and back north underneath the hall
    sheet(
      'deep',
      [
        [30, -2, 38, 2, -4, -8],
        [38, -2, 42, 12, -8],
        [20, 8, 38, 12, -8],
        [20, -9, 24, 8, -8],
      ],
      [[30, -2, 38, -2, 42, -2, 42, 12, 20, 12, 20, -9, 24, -9, 24, 8, 38, 8, 38, 2, 30, 2]],
    ),
  ],
  // the stairwell, open at its west end
  holes: [[0, 0, 7, 0, 7, 2, 0, 2]],
  walks: [],
  signs: [],
  areas: [{ name: 'Test Hall', nameJa: '試験', level: 'B1', ring: [10, -5, 30, -5, 30, 5, 10, 5] }],
};

/** The parapet round three sides of the stairwell, as collision.json has it. */
export const parapet = [
  [1.05, 0, -0.2, 7.2, -0.2, 7.2, 0, 0, 0],
  [1.05, 0, 2, 7.2, 2, 7.2, 2.2, 0, 2.2],
  [1.05, 7, 0, 7.2, 0, 7.2, 2, 7, 2],
];

export const street = (): CollisionWorld => new CollisionWorld(parapet, bounds);

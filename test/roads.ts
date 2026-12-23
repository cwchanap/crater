/** Small road networks for the tests of traffic.ts, and a check that cars do not run into each other. */
import type { Car } from '../src/traffic';
import type { LaneData, TrafficData } from '../src/world';

export const lane = (p: number[], next: number[] = [], more: Partial<LaneData> = {}): LaneData => ({ p, v: 12, next, ...more });

/** A road running east: an approach of `before` m to a stop line at x = 0, 16 m across and `after` m beyond. */
export function street(before = 200, after = 200, group = 0): TrafficData {
  return {
    lanes: [lane([-before, 0, 0, 0], [1], group < 0 ? {} : { group }), lane([0, 0, 16, 0], [2], { turn: 0 }), lane([16, 0, 16 + after, 0])],
    groups: [[0, 0]],
    signals: [],
    pedSignals: [],
    crossings: [],
  };
}

type Way = -1 | 0 | 1;
/** Per arm (south, west, north, east): its approach lane, then left, straight on and right, then the way out. */
export const LANES_PER_ARM = 5;
export const approach = (arm: number): number => arm * LANES_PER_ARM;
export const turning = (arm: number, way: Way): number => arm * LANES_PER_ARM + 2 + way;
export const exit = (arm: number): number => arm * LANES_PER_ARM + 4;

const HALF = 8;
const SIDE = 2;

/** (x, z) of the south arm turned to the arm `arm`, clockwise. */
function turn(arm: number, x: number, z: number): [number, number] {
  for (let i = 0; i < arm; i++) [x, z] = [-z, x];
  return [x, z];
}

/** A quarter of a circle or a straight line across the junction, from the south arm's stop line. */
function across(way: Way): [number, number][] {
  if (way === 0)
    return [
      [-SIDE, HALF],
      [-SIDE, -HALF],
    ];
  const centre = way * HALF;
  const radius = HALF + way * SIDE;
  return Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 8) * (Math.PI / 2);
    return [centre - way * radius * Math.cos(angle), HALF - radius * Math.sin(angle)];
  });
}

/**
 * A crossroads of two-way streets, traffic on the left. Turn lanes that come close are in each other's `cross`, and
 * right turns yield to everyone else. With lights, north and south are green together, then east and west.
 */
export function crossroads(length = 150, lit = true): TrafficData {
  const lanes: LaneData[] = [];
  const flat = (arm: number, points: [number, number][]): number[] => points.flatMap(([x, z]) => turn(arm, x, z));
  const ways: Way[] = [-1, 0, 1];
  for (let arm = 0; arm < 4; arm++) {
    lanes[approach(arm)] = lane(
      flat(arm, [
        [-SIDE, length],
        [-SIDE, HALF],
      ]),
      ways.map((w) => turning(arm, w)),
      lit ? { group: arm % 2 } : {},
    );
    lanes[exit(arm)] = lane(
      flat(arm, [
        [SIDE, HALF],
        [SIDE, length],
      ]),
    );
    // left goes to the arm clockwise from here, straight on to the one across, right to the other
    for (const w of ways) lanes[turning(arm, w)] = lane(flat(arm, across(w)), [exit((arm + 2 + w) % 4)], { turn: w });
  }
  const turns = lanes.filter((l) => l.turn !== undefined);
  const samples = (l: LaneData): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i + 3 < l.p.length; i += 2) {
      for (let t = 0; t <= 1; t += 0.02) out.push([l.p[i] + (l.p[i + 2] - l.p[i]) * t, l.p[i + 1] + (l.p[i + 3] - l.p[i + 1]) * t]);
    }
    return out;
  };
  const armOf = (i: number): number => Math.floor(i / LANES_PER_ARM);
  for (const a of turns) {
    const i = lanes.indexOf(a);
    const points = samples(a);
    a.cross = lanes.flatMap((b, j) =>
      b.turn !== undefined && armOf(i) !== armOf(j) && samples(b).some(([x, z]) => points.some(([u, v]) => Math.hypot(x - u, z - v) < 3.5))
        ? [j]
        : [],
    );
  }
  for (const a of turns) if (a.turn === 1) a.yield = a.cross!.filter((j) => lanes[j].turn !== 1);
  return {
    lanes,
    groups: [
      [0, 0],
      [0, 1],
    ],
    signals: [],
    pedSignals: [],
    crossings: [],
  };
}

/** How far into each other two cars are (m), or 0: the least overlap along the four sides' directions. */
export function overlap(a: Car, b: Car): number {
  const x = b.x - a.x;
  const z = b.z - a.z;
  if (Math.hypot(x, z) > (a.length + b.length) / 2 + 3) return 0;
  let least = Infinity;
  for (const [ux, uz] of [
    [a.dx, a.dz],
    [-a.dz, a.dx],
    [b.dx, b.dz],
    [-b.dz, b.dx],
  ]) {
    const half = (car: Car): number =>
      (Math.abs(car.dx * ux + car.dz * uz) * car.length) / 2 + (Math.abs(car.dx * uz - car.dz * ux) * car.width) / 2;
    least = Math.min(least, half(a) + half(b) - Math.abs(x * ux + z * uz));
    if (least <= 0) return 0;
  }
  return least;
}

/** The deepest overlap of any two cars that are on the road and faded in. */
export function deepest(cars: readonly Car[]): { depth: number; a?: Car; b?: Car } {
  const found: { depth: number; a?: Car; b?: Car } = { depth: 0 };
  const sorted = cars.filter((c) => c.on && c.shown > 0.5).sort((a, b) => a.x - b.x);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < 14; j++) {
      const depth = overlap(sorted[i], sorted[j]);
      if (depth > found.depth) Object.assign(found, { depth, a: sorted[i], b: sorted[j] });
    }
  }
  return found;
}

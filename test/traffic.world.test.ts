/**
 * The cars and pedestrians on the built city: a quarter of an hour where the player stands, for jams take that long to
 * build up, and a run across town with the lanes in use following.
 */
import { describe, expect, it } from 'vitest';
import { angleDelta } from '../src/math';
import { CAPACITY, DENSITY, Traffic, type Car } from '../src/traffic';
import type { WorldData } from '../src/world';
import { isBuilt, read } from './builtCity';
import { overlap } from './roads';

/** The longest step update() takes in one. */
const DT = 0.05;

/** Which way the lane under `car` runs, `s` metres along it. */
const heading = (car: Car, s: number): number => {
  const a = car.lane.point(s - 1, { x: 0, z: 0 });
  const b = car.lane.point(s, { x: 0, z: 0 });
  return Math.atan2(b.z - a.z, b.x - a.x);
};

/** On the way across a junction, with its tail still swinging through the turn, or in a bend of the road. */
const turning = (car: Car): boolean =>
  car.lane.isTurn ||
  (car.s < car.length && !!car.behind[0]?.isTurn) ||
  Math.abs(angleDelta(heading(car, car.s), heading(car, Math.max(car.s - car.length, 1)))) > 0.2;

/** Deepens `worst` by how far any two cars are into each other: those driving straight, and those turning. */
function overlaps(cars: readonly Car[], worst: { straight: number; turning: number }): void {
  const seen = cars.filter((c) => c.shown >= 0.5).sort((a, b) => a.x - b.x);
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length && seen[j].x - seen[i].x < 14; j++) {
      const depth = overlap(seen[i], seen[j]);
      if (!depth) continue;
      const kind = turning(seen[i]) || turning(seen[j]) ? 'turning' : 'straight';
      worst[kind] = Math.max(worst[kind], depth);
    }
  }
}

/** As many cars as the density asks for on the lanes in use. */
const asked = (traffic: Traffic): number =>
  Math.min(CAPACITY, DENSITY * traffic.lanes.reduce((sum, l) => sum + (l.active && !l.isTurn ? l.length * (l.v > 12 ? 3 : 1) : 0), 0));

/** Whether some part of `car` is on a lane in use. */
function inUse(car: Car): boolean {
  if (car.lane.active) return true;
  let left = car.length - car.s;
  for (const lane of car.behind) {
    if (!lane || left <= 0) return false;
    if (lane.active) return true;
    left -= lane.length;
  }
  return false;
}

/** Everything on the lanes that is there for a car long gone, or for nobody. */
function leaks(traffic: Traffic): string[] {
  const about = new Set(traffic.cars);
  const found = traffic.cars.filter((c) => !inUse(c)).map((c) => `a car out of use on lane ${c.lane.index}`);
  for (const lane of traffic.lanes) {
    const theirs = [
      ...lane.cars,
      ...lane.gone.filter((c) => c !== null),
      ...lane.holders,
      ...lane.queue,
      ...(lane.claim ? [lane.claim] : []),
    ];
    if (theirs.some((c) => !about.has(c))) found.push(`lane ${lane.index} keeps a car that is gone`);
    if (lane.reserved > 0 && !lane.queue.length) found.push(`lane ${lane.index} keeps room for nobody`);
  }
  return found;
}

describe.skipIf(!isBuilt)('the built city', () => {
  // A 25-car queue at a junction north of the gate gets one car a round through, which is more than three rounds of the
  // 52 s lights.
  it('keeps the traffic around the Kabukicho gate flowing without cars in each other', () => {
    const data = read<WorldData>('world.json');
    const [x, z] = data.landmarks[0].spawn;
    const player = { x, z };
    const traffic = new Traffic(data.traffic, data.walks);
    const moved = new Map<Car, number>();
    const worst = { straight: 0, turning: 0 };
    let waited = 0;
    let total = 0;
    let standing = 0;
    let samples = 0;
    for (let step = 1; step <= (15 * 60) / DT; step++) {
      const time = step * DT;
      traffic.update(DT, time, player);
      if (step % 4) continue;
      for (const car of traffic.cars) {
        if (car.speed > 1 || !moved.has(car)) moved.set(car, time);
        waited = Math.max(waited, time - moved.get(car)!);
        total += car.speed;
        standing += car.speed < 0.5 ? 1 : 0;
        samples++;
      }
      overlaps(traffic.cars, worst);
    }
    // cars driving straight keep clear of each other; the swept corners of two turning side by side may brush
    expect(worst.straight).toBeLessThan(0.1);
    expect(worst.turning).toBeLessThan(1);
    expect(waited).toBeLessThan(4 * 52);
    expect(traffic.rescued).toBe(0);
    expect(total / samples).toBeGreaterThan(4);
    expect(standing / samples).toBeLessThan(0.55);
    expect(traffic.cars.length).toBeGreaterThan(asked(traffic) * 0.98);
  }, 60_000);

  it('keeps the cars around a player who runs across town, and leaves nothing behind', () => {
    const data = read<WorldData>('world.json');
    const [x, z] = data.landmarks[0].spawn;
    const route = [
      { x, z },
      { x: 0, z: 0 },
      { x: 372, z: 600 },
      { x: -970, z: 87 },
    ];
    const traffic = new Traffic(data.traffic, data.walks);
    const worst = { straight: 0, turning: 0 };
    let fewest = Infinity;
    let most = 0;
    let time = 0;
    for (let leg = 1; leg < route.length; leg++) {
      const from = route[leg - 1];
      const to = route[leg];
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      for (let run = 0; run < length; run += 0.7) {
        const player = { x: from.x + ((to.x - from.x) * run) / length, z: from.z + ((to.z - from.z) * run) / length };
        time += 0.1;
        traffic.update(0.1, time, player);
        if (Math.round(time * 10) % 10) continue;
        const share = traffic.cars.length / asked(traffic);
        fewest = Math.min(fewest, share);
        most = Math.max(most, share);
        overlaps(traffic.cars, worst);
      }
    }
    expect(fewest).toBeGreaterThan(0.9);
    expect(most).toBeLessThan(1.1);
    expect(worst.straight).toBeLessThan(0.1);
    expect(worst.turning).toBeLessThan(1);
    expect(leaks(traffic)).toEqual([]);
    // fast travel leaves nothing of the old place
    traffic.reset(route[0]);
    expect(leaks(traffic)).toEqual([]);
    expect(traffic.lanes.filter((l) => !l.active && (l.cars.length || l.holders.length || l.queue.length || l.reserved))).toEqual([]);
    expect(traffic.cars.length).toBeGreaterThan(asked(traffic) * 0.9);
  }, 60_000);
});

/**
 * The cars and pedestrians on the built city: a quarter of an hour where the player stands, for jams take that long to
 * build up, a run across town with the lanes in use following, and the Scramble with its people.
 */
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { redFor } from '../src/lights';
import { angleDelta } from '../src/math';
import { CAPACITY, DENSITY, Traffic, type Car } from '../src/traffic';
import { Walkers, type Walker } from '../src/walkers';
import type { WorldData } from '../src/world';
import { isBuilt, read, readPolygons, wholeRoad } from './builtCity';
import { overlap, type Box } from './roads';

/** The longest step update() takes in one. */
const DT = 0.05;
const SCRAMBLE = { x: 24, z: 3406 };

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
  // ordinary 52 s lights. At the Scramble the road from the south-west narrows from three lanes to one before 104 s
  // lights, and near it a bus turns across the lane beside its own.
  it.each([
    { place: 'the Kabukicho gate', scramble: false, longest: 4 * 52, rescued: 0, speed: 4, swing: 1 },
    { place: 'the Scramble', scramble: true, longest: 3 * 104, rescued: 2, speed: 3.5, swing: 1.2 },
  ])(
    'keeps the traffic around $place flowing without cars in each other',
    ({ scramble, longest, rescued, speed, swing }) => {
      const data = read<WorldData>('world.json');
      const [x, z] = data.landmarks[0].spawn;
      const player = scramble ? SCRAMBLE : { x, z };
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
      expect(worst.turning).toBeLessThan(swing);
      expect(waited).toBeLessThan(longest);
      expect(traffic.rescued).toBeLessThanOrEqual(rescued);
      expect(total / samples).toBeGreaterThan(speed);
      expect(standing / samples).toBeLessThan(0.55);
      expect(traffic.cars.length).toBeGreaterThan(asked(traffic) * 0.98);
    },
    60_000,
  );

  it('keeps the cars around a player who runs from Shinjuku to Shibuya, and leaves nothing behind', () => {
    const data = read<WorldData>('world.json');
    const [x, z] = data.landmarks[0].spawn;
    const route = [{ x, z }, { x: 0, z: 0 }, { x: 440, z: 2383 }, SCRAMBLE];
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

  it('gives the Scramble to the people and then to the cars', async () => {
    const data = read<WorldData>('world.json');
    const collision = new CollisionWorld(readPolygons(), data.bounds);
    const traffic = new Traffic(data.traffic, data.walks);
    const walkers = new Walkers(data.walks, collision, 420, undefined, traffic, await wholeRoad(data), data.busy);
    const view = { ...SCRAMBLE, fx: -0.5, fz: -0.87, cosHalf: 0.4 };

    // the walks of a scramble obey lights that no lane has
    const c = data.traffic.crossings;
    const lanes = new Set(data.traffic.lanes.map((l) => l.group));
    const strips: (Box & { crossing: number })[] = [];
    let lights = data.traffic.groups[0];
    for (let k = 0; k < c.length; k += 4) {
      const group = c[k + 3];
      if (group < 0 || lanes.has(group)) continue;
      // where the walk is halfway over, and which way it runs there
      const walk = data.walks[c[k]];
      let left = (c[k + 1] + c[k + 2]) / 2;
      let i = 0;
      while (i + 4 < walk.length && left > Math.hypot(walk[i + 2] - walk[i], walk[i + 3] - walk[i + 1])) {
        left -= Math.hypot(walk[i + 2] - walk[i], walk[i + 3] - walk[i + 1]);
        i += 2;
      }
      const [dx, dz] = [walk[i + 2] - walk[i], walk[i + 3] - walk[i + 1]];
      const all = Math.hypot(dx, dz);
      const at = { x: walk[i] + (dx * left) / all, z: walk[i + 1] + (dz * left) / all };
      // the other scrambles have lights of their own
      if (Math.hypot(at.x - SCRAMBLE.x, at.z - SCRAMBLE.z) > 80) continue;
      lights = data.traffic.groups[group];
      strips.push({ ...at, dx: dx / all, dz: dz / all, length: c[k + 2] - c[k + 1], width: 0.6, crossing: k / 4 });
    }
    const ids = new Set(strips.map((s) => s.crossing));
    const since = new Map<Walker, number>();
    let peak = 0;
    let slowest = 0;
    let leftOver = 0;
    let carsAmongPeople = 0;
    let [crossers, bumping] = [0, 0];
    let [walking, rounds] = [false, 0];
    for (let step = 1; rounds < 3; step++) {
      const time = step * 0.1;
      for (const w of walkers.list) if (w.walk) traffic.person(w.x, w.z);
      traffic.update(0.1, time, SCRAMBLE);
      walkers.update(0.1, view, SCRAMBLE);
      const on = walkers.list.filter((w) => w.walk && w.road && ids.has(w.crossing));
      for (const w of walkers.list) {
        if (!on.includes(w)) since.delete(w);
        else if (!since.has(w)) since.set(w, time);
        else slowest = Math.max(slowest, time - since.get(w)!);
      }
      peak = Math.max(peak, on.length);
      crossers += on.length;
      bumping += on.filter((a) => on.some((b) => a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 0.3)).length;
      if (on.length) carsAmongPeople += traffic.cars.filter((car) => strips.some((s) => overlap(car, s))).length;
      const red = redFor(time, lights) >= 0;
      // the moment the cars are let go again
      if (walking && !red) {
        leftOver += on.length;
        rounds++;
      }
      walking = red;
    }
    expect(peak).toBeGreaterThan(60);
    // hardly anyone walks into anyone, even where the diagonals cross
    expect(bumping / crossers).toBeLessThan(0.01);
    expect(carsAmongPeople).toBe(0);
    expect(leftOver).toBe(0);
    expect(slowest).toBeLessThan(lights[1]);
  }, 60_000);
});

/** The whole fleet on the built city's lanes for a quarter of an hour: jams take that long to build up. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CYCLE } from '../src/lights';
import { angleDelta } from '../src/math';
import { FLEET, Traffic, type Car } from '../src/traffic';
import type { WorldData } from '../src/world';
import { overlap } from './roads';

const WORLD = 'public/world/world.json';
/** The longest step update() takes in one. */
const DT = 0.05;
const MINUTES = 15;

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

describe.skipIf(!existsSync(WORLD))('traffic in the built city', () => {
  it('keeps flowing without cars in each other', () => {
    const data = JSON.parse(readFileSync(WORLD, 'utf8')) as WorldData;
    const traffic = new Traffic(data.traffic, FLEET, data.walks);
    const moved = new Map<Car, number>();
    let longest = 0;
    let straight = 0;
    let swinging = 0;
    let speed = 0;
    let samples = 0;
    for (let step = 1; step <= (MINUTES * 60) / DT; step++) {
      const time = step * DT;
      traffic.update(DT, time, { x: 0, z: 0 });
      if (step % 4) continue;
      const cars = traffic.cars.filter((c) => c.on).sort((a, b) => a.x - b.x);
      for (let i = 0; i < cars.length; i++) {
        const a = cars[i];
        if (a.speed > 1 || !moved.has(a)) moved.set(a, time);
        longest = Math.max(longest, time - moved.get(a)!);
        speed += a.speed;
        samples++;
        for (let j = i + 1; j < cars.length && cars[j].x - a.x < 14; j++) {
          const b = cars[j];
          if (a.shown < 0.5 || b.shown < 0.5) continue;
          const depth = overlap(a, b);
          if (turning(a) || turning(b)) swinging = Math.max(swinging, depth);
          else straight = Math.max(straight, depth);
        }
      }
    }
    // cars driving straight keep clear of each other; the swept corners of two turning side by side may brush
    expect(straight).toBeLessThan(0.1);
    expect(swinging).toBeLessThan(1);
    // nobody waits for more than three rounds of the lights, and none had to be taken away to clear a jam
    expect(longest).toBeLessThan(3 * CYCLE);
    expect(traffic.rescued).toBe(0);
    expect(speed / samples).toBeGreaterThan(4);
    const on = traffic.cars.filter((c) => c.on);
    expect(on.length).toBeGreaterThan(FLEET * 0.98);
    expect(on.filter((c) => c.speed < 0.5).length).toBeLessThan(FLEET * 0.55);
  }, 60_000);
});

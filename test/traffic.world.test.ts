/** The whole fleet on the built city's lanes for a few minutes. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CYCLE } from '../src/lights';
import { Traffic, type Car } from '../src/traffic';
import type { WorldData } from '../src/world';
import { overlap } from './roads';

const WORLD = 'public/world/world.json';
const CARS = 700;
const DT = 1 / 30;
const MINUTES = 5;

/** On the way across a junction, or with its tail still swinging through the turn. */
const turning = (car: Car): boolean => car.lane.isTurn || (car.s < car.length && !!car.behind[0]?.isTurn);

describe.skipIf(!existsSync(WORLD))('traffic in the built city', () => {
  it('keeps flowing without cars in each other', () => {
    const data = JSON.parse(readFileSync(WORLD, 'utf8')) as WorldData;
    const traffic = new Traffic(data.traffic, CARS, data.walks);
    const moved = new Map<Car, number>();
    let longest = 0;
    let straight = 0;
    let swinging = 0;
    let speed = 0;
    let samples = 0;
    for (let step = 1; step <= MINUTES * 60 * 30; step++) {
      const time = step * DT;
      traffic.update(DT, time, { x: 0, z: 0 });
      if (step % 6) continue;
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
    expect(on.length).toBeGreaterThan(CARS * 0.98);
    expect(on.filter((c) => c.speed < 0.5).length).toBeLessThan(CARS * 0.55);
  }, 60_000);
});

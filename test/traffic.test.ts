import { describe, expect, it } from 'vitest';
import { angleDelta } from '../src/math';
import { Traffic, type Car } from '../src/traffic';
import { approach, crossroads, deepest, exit, lane, street, turning } from './roads';

const DT = 1 / 30;
/** Far from everyone, so that nobody looks out for people unless a test wants them to. */
const AWAY = { x: 5000, z: 5000 };

/** Runs the traffic from time `from` for `seconds`, calling `each` after every step. */
function run(traffic: Traffic, seconds: number, from = 0, each?: (time: number) => void, focus = AWAY): void {
  const steps = Math.round(seconds / DT);
  for (let i = 1; i <= steps; i++) {
    traffic.update(DT, from + i * DT, focus);
    each?.(from + i * DT);
  }
}

describe('at the lights', () => {
  it('queues at red without running into each other and goes at green', () => {
    // the light over this street is red until t = 26
    const data = street(200, 200);
    data.groups = [[0, 1]];
    const traffic = new Traffic(data, 0);
    const cars = [160, 130, 100, 70].map((s) => traffic.add(0, s, 10));
    run(traffic, 25, 0);
    expect(cars.every((c) => c.lane.index === 0 && c.speed < 0.05 && c.braking)).toBe(true);
    expect(cars[0].s).toBeGreaterThan(198.5);
    expect(cars[0].s).toBeLessThanOrEqual(200);
    for (let i = 1; i < cars.length; i++) {
      const gap = cars[i - 1].s - cars[i - 1].length - cars[i].s;
      expect(gap).toBeGreaterThan(1);
      expect(gap).toBeLessThan(2.6);
    }
    run(traffic, 15, 25);
    expect(cars.every((c) => c.lane.index === 2 && c.speed > 6)).toBe(true);
  });

  it('goes on at amber only when it could no longer stop comfortably', () => {
    // amber from t = 20
    const near = new Traffic(street(), 0);
    const runner = near.add(0, 195, 11);
    run(near, 3, 20);
    expect(runner.lane.index).not.toBe(0);
    const far = new Traffic(street(), 0);
    const stopper = far.add(0, 150, 11);
    let hardest = 0;
    run(far, 20, 20, () => (hardest = Math.min(hardest, stopper.accel)));
    expect(stopper.lane.index).toBe(0);
    expect(stopper.speed).toBeLessThan(0.05);
    expect(hardest).toBeGreaterThan(-4);
  });

  it('waits to turn right while oncoming traffic has the same green', () => {
    const traffic = new Traffic(crossroads(), 0);
    // from the south turning right, and a string of cars coming the other way
    const right = traffic.add(approach(0), 130, 8, 1, turning(0, 1));
    const oncoming = [138, 118, 98, 78].map((s) => traffic.add(approach(2), s, 10, 1, turning(2, 0)));
    let through = 0;
    run(traffic, 25, 0, () => {
      if (!through && right.lane.index !== approach(0)) through = oncoming.filter((c) => c.lane.index !== approach(2)).length;
      expect(deepest(traffic.cars).depth).toBe(0);
    });
    expect(through).toBe(4);
    expect(right.lane.index).toBe(exit(3));
  });

  it('lets only the car at the line clear the junction after the lights change, not those behind it', () => {
    const traffic = new Traffic(crossroads(200), 0);
    const [first, second] = [180, 168].map((s) => traffic.add(approach(0), s, 8, 1, turning(0, 1)));
    // far enough apart that the junction is empty when the next one is about to arrive
    for (const s of [180, 124, 68]) traffic.add(approach(2), s, 10, 1, turning(2, 0));
    let waited = 0;
    run(traffic, 25, 0, () => {
      if (first.lane.index !== approach(0)) return;
      if (first.yielding) waited++;
      expect(second.yielding).toBe(false);
    });
    expect(waited).toBeGreaterThan(0);
  });
});

describe('a car let into the junction, then held up by someone on foot', () => {
  /**
   * When a car going north, `s` m along at `speed`, and one going east enter the crossroads. Until t = `until` someone
   * is at `z(t)` in front of the first; `lane` is where that one is at the end of it.
   */
  function entries(
    from: number,
    until: number,
    s: number,
    speed: number,
    z: (time: number) => number,
  ): Record<'north' | 'east' | 'lane', number> {
    const traffic = new Traffic(crossroads(), 0);
    const cars = [traffic.add(approach(0), s, speed, 1, turning(0, 0)), traffic.add(approach(1), 141.5, 0, 1, turning(1, 0))];
    const entered = [0, 0];
    let on = -1;
    for (let time = from; time < 60; time += 0.05) {
      if (time < until) {
        traffic.person(-2, z(time));
        on = cars[0].lane.index;
      }
      traffic.update(0.05, time, { x: 0, z: 0 });
      cars.forEach((car, arm) => {
        if (!entered[arm] && car.lane.index !== approach(arm)) entered[arm] = time;
      });
    }
    return { north: entered[0], east: entered[1], lane: on };
  }

  // north has green until t = 20 and red from t = 23, east green from t = 26, north again from t = 52
  it.each([
    ['standing', entries(18, 32, 140, 0, () => 8)],
    ['walking ahead of it', entries(19.5, 26, 107, 12, (time) => 15 - 1.5 * (time - 19.5))],
  ])('gives up its way when its green ends: someone %s', (_, { north, east, lane: on }) => {
    expect(on).toBe(approach(0));
    expect(east).toBeGreaterThan(26);
    expect(east).toBeLessThan(29);
    expect(north).toBeGreaterThan(52);
    expect(north).toBeLessThan(55);
  });

  it('keeps its way once inside, and clears it before the others go', () => {
    const { north, east, lane: on } = entries(18, 32, 140, 0, () => 4);
    expect(on).toBe(turning(0, 0));
    expect(north).toBeLessThan(23);
    expect(east).toBeGreaterThan(32);
  });
});

describe('at a crossroads', () => {
  it('lets only one of two crossing cars in at a time where there are no lights', () => {
    const traffic = new Traffic(crossroads(150, false), 0);
    const a = traffic.add(approach(0), 110, 10, 1, turning(0, 0));
    const b = traffic.add(approach(1), 110, 10, 1, turning(1, 0));
    run(traffic, 15, 0, () => expect(deepest(traffic.cars).depth).toBe(0));
    expect(a.lane.index).toBe(exit(2));
    expect(b.lane.index).toBe(exit(3));
  });

  it('does not enter until there is room beyond for the whole car', () => {
    // the way out ends at a light that stays red to t = 26
    const data = crossroads(150, false);
    data.lanes[exit(2)] = lane([-2, -8, -2, -16], [20], { group: 0 });
    data.lanes.push(lane([-2, -16, -2, -32], [21], { turn: 0 }), lane([-2, -32, -2, -150]));
    // straight on is the only way it has, so that it cannot go another
    data.lanes[approach(0)].next = [turning(0, 0)];
    data.groups = [[0, 1]];
    const traffic = new Traffic(data, 0);
    const stuck = traffic.add(exit(2), 7.5, 0);
    const car = traffic.add(approach(0), 120, 8, 1, turning(0, 0));
    run(traffic, 20, 0);
    expect(car.lane.index).toBe(approach(0));
    expect(car.speed).toBeLessThan(0.05);
    expect(car.held).toHaveLength(0);
    run(traffic, 15, 20);
    expect(stuck.lane.index).toBe(21);
    expect(car.lane.index).toBeGreaterThanOrEqual(exit(2));
  });

  it('takes two roads into one in turns, the next setting off before the last has arrived', () => {
    const traffic = new Traffic(
      {
        lanes: [
          lane([-100, -12, 0, -3], [2]),
          lane([-100, 12, 0, 3], [3]),
          lane([0, -3, 40, 0], [4], { turn: 0 }),
          lane([0, 3, 40, 0], [4], { turn: 0 }),
          lane([40, 0, 400, 0]),
        ],
        groups: [],
        signals: [],
        pedSignals: [],
        crossings: [],
      },
      0,
    );
    const cars = [0, 1].flatMap((side) => [80, 60, 40].map((s) => traffic.add(side, s, 8)));
    let together = false;
    run(traffic, 20, 0, () => {
      expect(deepest(traffic.cars).depth).toBeLessThan(0.3);
      together ||= traffic.lanes[2].cars.length > 0 && traffic.lanes[3].cars.length > 0;
    });
    expect(cars.every((c) => c.lane.index === 4)).toBe(true);
    expect(together).toBe(true);
  });

  it('does not stop in a link shorter than a car, where its tail would be in the way behind', () => {
    const traffic = new Traffic(
      {
        lanes: [
          lane([-100, 0, 0, 0], [1]),
          lane([0, 0, 10, 0], [2], { turn: 0 }),
          lane([10, 0, 13, 0], [3]),
          lane([13, 0, 23, 0], [4], { turn: 0, cross: [6] }),
          lane([23, 0, 200, 0]),
          lane([18, -100, 18, -5], [6]),
          lane([18, -5, 18, 5], [7], { turn: 0, cross: [3] }),
          lane([18, 5, 18, 100]),
        ],
        groups: [],
        signals: [],
        pedSignals: [],
        crossings: [],
      },
      0,
    );
    // someone stands in the second junction, so that the car from the side is caught in it
    const person = { x: 18, z: 3.5 };
    const side = traffic.add(5, 80, 8);
    run(traffic, 8, 0, () => traffic.person(person.x, person.z), person);
    expect(side.lane.index).toBe(6);
    const car = traffic.add(0, 60, 8);
    run(traffic, 15, 8, () => traffic.person(person.x, person.z), person);
    expect(car.lane.index).toBe(0);
    expect(car.speed).toBeLessThan(0.05);
    run(traffic, 15, 23, undefined, person);
    expect(car.lane.index).toBe(4);
  });

  it('stops at the first lights it comes to, where a link too short to stop in has them', () => {
    const data = {
      lanes: [
        lane([-100, 0, 0, 0], [1]),
        lane([0, 0, 10, 0], [2], { turn: 0 }),
        lane([10, 0, 13, 0], [3], { group: 0 }),
        lane([13, 0, 23, 0], [4], { turn: 0 }),
        lane([23, 0, 200, 0]),
      ],
      // red to t = 26
      groups: [[0, 1] as [number, number]],
      signals: [],
      pedSignals: [],
      crossings: [],
    };
    const traffic = new Traffic(data, 0);
    const car = traffic.add(0, 50, 10);
    run(traffic, 20);
    expect(car.lane.index).toBe(0);
    expect(car.speed).toBeLessThan(0.05);
    run(traffic, 15, 20);
    expect(car.lane.index).toBe(4);
  });

  it('goes another way after a while when the road it meant to take stays full', () => {
    // straight on is a short road to a light that stays red to t = 26, the other way is open
    const data = {
      lanes: [
        lane([-100, 0, 0, 0], [1, 2]),
        lane([0, 0, 10, 0], [3], { turn: 0 }),
        lane([0, 0, 10, 10], [4], { turn: 1 }),
        lane([10, 0, 18, 0], [5], { group: 0 }),
        lane([10, 10, 200, 10]),
        lane([18, 0, 28, 0], [6], { turn: 0 }),
        lane([28, 0, 200, 0]),
      ],
      groups: [[0, 1] as [number, number]],
      signals: [],
      pedSignals: [],
      crossings: [],
    };
    const traffic = new Traffic(data, 0);
    traffic.add(3, 7.5);
    const car = traffic.add(0, 80, 8, 1, 1);
    run(traffic, 8);
    expect(car.lane.index).toBe(0);
    // the lights held at red: it has to find the other way for itself, which it chooses at random
    let there = false;
    for (let i = 0; i < 600 / DT; i++) {
      traffic.update(DT, 1, AWAY);
      there ||= car.lane.index === 4;
    }
    expect(there).toBe(true);
  });

  it('keeps moving for a quarter of an hour without two cars meeting, with and without lights', () => {
    for (const lit of [true, false]) {
      const traffic = new Traffic(crossroads(120, lit), 30);
      const still = new Map<Car, number>();
      let longest = 0;
      let worst = 0;
      let frame = 0;
      let speed = 0;
      run(traffic, 900, 0, (time) => {
        for (const car of traffic.cars) {
          if (!car.on || car.speed > 1) still.set(car, time);
          longest = Math.max(longest, time - (still.get(car) ?? 0));
          speed += car.on ? car.speed : 0;
        }
        if (++frame % 3 === 0) worst = Math.max(worst, deepest(traffic.cars).depth);
      });
      expect(worst).toBeLessThan(0.05);
      expect(longest).toBeLessThan(3 * 52);
      expect(speed / frame / traffic.cars.length).toBeGreaterThan(2);
      expect(traffic.cars.filter((c) => c.on).length).toBeGreaterThan(traffic.cars.length * 0.8);
      expect(traffic.rescued).toBe(0);
    }
  });
});

describe('people', () => {
  it('stops for someone in the road and drives on when they have gone', () => {
    const traffic = new Traffic(street(200, 200, -1), 0);
    const car = traffic.add(0, 60, 11);
    const person = { x: -80, z: 0.8 };
    run(traffic, 15, 0, () => traffic.person(person.x, person.z), person);
    traffic.person(person.x, person.z);
    expect(car.speed).toBeLessThan(0.05);
    expect(car.s - 200).toBeLessThan(person.x - 0.5);
    expect(car.s - 200).toBeGreaterThan(person.x - 2.5);
    run(traffic, 3, 15, undefined, person);
    expect(car.speed).toBeGreaterThan(3);
  });

  it('passes someone who stands on the pavement', () => {
    const traffic = new Traffic(street(200, 200, -1), 0);
    const car = traffic.add(0, 60, 11);
    const person = { x: -80, z: 2.2 };
    run(traffic, 8, 0, () => traffic.person(person.x, person.z), person);
    expect(car.s).toBeGreaterThan(130);
    expect(car.speed).toBeGreaterThan(9);
  });

  it('is pushed out of a car, and left alone beside it', () => {
    const traffic = new Traffic(street(), 0);
    const car = traffic.add(0, 100);
    expect(traffic.pushOut(car.x, car.z + 3, 0.35)).toBeNull();
    for (const [dx, dz] of [
      [0, 0.3],
      [0, -1],
      [2.4, 0],
      [-2.5, 0.5],
      [0.2, 0.1],
    ]) {
      const push = traffic.pushOut(car.x + dx, car.z + dz, 0.35);
      expect(push).not.toBeNull();
      const x = dx + push!.x;
      const z = dz + push!.z;
      expect(Math.max(Math.abs(x) - car.length / 2, Math.abs(z) - car.width / 2)).toBeGreaterThanOrEqual(0.35 - 1e-6);
      expect(Math.hypot(push!.x, push!.z)).toBeLessThan(3);
    }
  });
});

describe('crossings', () => {
  // a walk running north to south over the approach, 10 m short of the stop line
  const walks = [[-10, -8, -10, 8]];
  const make = (group: number): Traffic => {
    const data = street(200, 200, group);
    data.crossings = [0, 6, 10, group];
    return new Traffic(data, 0, walks);
  };

  it('with lights is for setting off on the walking figure, with time to get across', () => {
    const traffic = make(0);
    const at = (time: number, duration = 5): boolean => {
      traffic.update(DT, time, AWAY);
      return traffic.mayCross(0, duration);
    };
    expect(at(10)).toBe(false);
    expect(at(23.5)).toBe(false);
    expect(at(25)).toBe(true);
    expect(at(41.5)).toBe(true);
    // blinking from t = 42, though there would still be time
    expect(at(42.5)).toBe(false);
    expect(at(48)).toBe(false);
    // the cars have green again at t = 52 + 0, so 20 s of walking must start by t = 31.5
    expect(at(52 + 31, 20)).toBe(true);
    expect(at(52 + 32, 20)).toBe(false);
    // the longest that could ever be started still can, as soon as the figure shows
    expect(at(104 + 24.02, 27.4)).toBe(true);
  });

  it('without lights waits for a car that would arrive in time, not for one that stands or is far off', () => {
    const traffic = make(-1);
    const car = traffic.add(0, 150, 10);
    expect(traffic.mayCross(0, 5)).toBe(false);
    car.speed = 0;
    expect(traffic.mayCross(0, 5)).toBe(true);
    car.speed = 10;
    car.s = 40;
    expect(traffic.mayCross(0, 5)).toBe(true);
    car.speed = 0;
    car.s = 191;
    expect(traffic.mayCross(0, 5)).toBe(false);
  });
});

describe('the edge of the map', () => {
  it('sends no bus or truck down a road that only ends in a tight turn', () => {
    // two roads from the west: one runs straight on, the other ends in a turn of 4 m radius
    const bend = Array.from({ length: 7 }, (_, i) => (i / 6) * (Math.PI / 2)).flatMap((a) => [4 * Math.sin(a), 104 - 4 * Math.cos(a)]);
    const data = street(600, 100, -1);
    data.lanes.push(lane([-600, 100, 0, 100], [4]), lane(bend, [5], { turn: 1 }), lane([4, 104, 4, 204]));
    const traffic = new Traffic(data, 60);
    const long = new Set<number>();
    const all = new Set<number>();
    run(traffic, 300, 0, () => {
      for (const car of traffic.cars) {
        if (!car.on) continue;
        all.add(car.lane.index);
        if (car.length > 5.5) long.add(car.lane.index);
      }
    });
    expect(all).toContain(3);
    expect(long).toContain(0);
    expect(long).not.toContain(3);
  });

  it('fades a car out, and in again where another road comes in', () => {
    const traffic = new Traffic(street(100, 60, -1), 0);
    const car = traffic.add(0, 80, 10);
    const shown: number[] = [];
    let furthest = 0;
    let back = false;
    run(traffic, 14, 0, () => {
      shown.push(car.on ? car.shown : 0);
      furthest = Math.max(furthest, car.lane.index);
      if (furthest === 2 && car.lane.index === 0) back = true;
    });
    expect(Math.min(...shown)).toBeLessThan(0.1);
    expect(back).toBe(true);
    expect(car.on).toBe(true);
    for (let i = 1; i < shown.length; i++) expect(Math.abs(shown[i] - shown[i - 1])).toBeLessThan(0.12);
  });

  it('moves and turns without a jump, through bends tight and wide', () => {
    const traffic = new Traffic(crossroads(60, false), 0);
    const cars = [-1, 0, 1].map((way, i) => traffic.add(approach(i), 30, 8, i === 2 ? 5 : 1, turning(i, way as -1 | 0 | 1)));
    const before = cars.map(({ x, z, yaw, travelled }) => ({ x, z, yaw, travelled }));
    run(traffic, 12, 0, () => {
      cars.forEach((car, i) => {
        const was = before[i];
        // one that has left the map and come back in elsewhere starts afresh
        if (car.on && car.travelled >= was.travelled) {
          expect(Math.hypot(car.x - was.x, car.z - was.z)).toBeLessThan(car.speed * DT + 0.05);
          expect(Math.abs(angleDelta(was.yaw, car.yaw))).toBeLessThan(0.12);
        }
        before[i] = { x: car.x, z: car.z, yaw: car.yaw, travelled: car.travelled };
      });
    });
  });

  it('signals the turn it is about to take', () => {
    const traffic = new Traffic(crossroads(100, false), 0);
    const car = traffic.add(approach(0), 40, 8, 1, turning(0, -1));
    traffic.update(DT, DT, AWAY);
    expect(car.indicator).toBe(0);
    car.s = 80;
    traffic.update(DT, 2 * DT, AWAY);
    expect(car.indicator).toBe(-1);
  });
});

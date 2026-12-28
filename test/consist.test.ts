import { describe, expect, it } from 'vitest';
import { CAB, railway } from '../e2e/fixtureRailway';
import { carYaw, Consist, fromCar, toCar, Track } from '../src/consist';
import { angleDelta } from '../src/math';

const spec = railway.train;
const consist = new Consist(spec);
const half = spec.width / 2;
const straight = new Track([0, 0, 0, -2000]);
/** A left-hand curve of 200 m radius from the origin, going -z to start with, as tight as the line has any. */
const curve = new Track(
  Array.from({ length: 400 }, (_, i) => {
    const a = (i * 2) / 200;
    return [-200 + 200 * Math.cos(a), -200 * Math.sin(a)];
  }).flat(),
);

describe('the track', () => {
  it('runs straight on past its ends, and knows the nearest way along', () => {
    expect(straight.length).toBe(2000);
    expect(straight.at(500)).toEqual([0, -500]);
    expect(straight.at(-10)).toEqual([0, 10]);
    expect(straight.at(2010)).toEqual([0, expect.closeTo(-2010)]);
    expect(straight.nearest(30, -700)).toBeCloseTo(700);
    expect(straight.nearest(1, 50)).toBe(0);
  });

  it('passes near a place or does not, whichever stretch of it is the nearest', () => {
    for (const s of [0, 60, 200, 330, 390]) {
      const [x, z] = curve.at(s);
      // 3 m towards the middle of the curve
      const [inX, inZ] = [x + ((-200 - x) / 200) * 3, z - (z / 200) * 3];
      expect(curve.nearest(inX, inZ)).toBeCloseTo(s, 1);
      expect(curve.passing(inX, inZ, 3.1)).toBe(curve.nearest(inX, inZ));
      expect(curve.passing(inX, inZ, 2.9)).toBeNull();
    }
    expect(straight.passing(30, -700, 29)).toBeNull();
    expect(straight.passing(30, -700, 31)).toBeCloseTo(700);
  });

  it('lays a car on the chord between its bogies', () => {
    const pose = curve.car(100);
    const [x, z] = curve.at(100);
    const offset = Math.hypot(pose.x - x, pose.z - z);
    // a 14 m chord of a 200 m circle is about 12 cm inside it
    expect(offset).toBeGreaterThan(0.08);
    expect(offset).toBeLessThan(0.16);
    expect(Math.hypot(pose.fx, pose.fz)).toBeCloseTo(1);
    expect(angleDelta(0, carYaw(pose))).toBeCloseTo(0.5, 2);
  });
});

describe('the frames', () => {
  it('turn into each other both ways', () => {
    for (const s of [50, 300]) {
      const middle = consist.middle(3);
      const pose = curve.car(s + middle);
      const [x, z] = fromCar(pose, middle, 1.1, -middle + 4);
      const [a, b] = toCar(pose, middle, x, z);
      expect(a).toBeCloseTo(1.1);
      expect(b).toBeCloseTo(-middle + 4);
    }
  });

  it('have x to the right of the way the train goes, and z back', () => {
    const pose = straight.car(500);
    expect(fromCar(pose, 0, 1, 0)).toEqual([expect.closeTo(1), expect.closeTo(-500)]);
    expect(fromCar(pose, 0, 0, -10)).toEqual([expect.closeTo(0), expect.closeTo(-510)]);
    expect(carYaw(pose)).toBeCloseTo(0);
  });
});

describe('the consist', () => {
  it('numbers its cars from the leading one', () => {
    expect(consist.cars).toBe(11);
    expect(consist.half).toBe(110);
    expect(consist.middle(0)).toBe(100);
    expect(consist.middle(10)).toBe(-100);
    expect(consist.carAt(-200)).toBe(0);
    expect(consist.carAt(0)).toBe(5);
    expect(consist.carAt(200)).toBe(10);
    expect(consist.doors).toHaveLength(44);
  });

  it('keeps the seats behind a cab for the crew, at both ends', () => {
    const inCar = (car: number): number => consist.seats.filter((seat) => seat.car === car).length;
    const behind = spec.seats.filter(([, z]) => z > CAB).length;
    expect(inCar(5)).toBe(spec.seats.length);
    expect(inCar(0)).toBe(spec.seats.length - behind);
    expect(inCar(10)).toBe(spec.seats.length - behind);
  });

  it('turns the seats to face the aisle', () => {
    for (const seat of consist.seats) {
      // yaw 0 looks along -z and +90 degrees along -x
      expect(-Math.sin(seat.yaw) * seat.x).toBeLessThan(0);
      expect(Math.cos(seat.yaw)).toBeCloseTo(0);
    }
  });

  it('is shut unless the doors of a side are open, and then only that side lets one out', () => {
    const door = consist.doors.find((d) => d.car === 5)!;
    const walkOut = (open: -1 | 0 | 1, side: -1 | 1): number => {
      let at = { x: 0, z: door.z };
      for (let i = 0; i < 100; i++) at = consist.collision(open).move(at, side * 0.05, 0, 0.25);
      return at.x * side;
    };
    expect(walkOut(0, 1)).toBeLessThan(half);
    expect(walkOut(0, -1)).toBeLessThan(half);
    expect(walkOut(1, 1)).toBeGreaterThan(half + 0.5);
    expect(walkOut(1, -1)).toBeLessThan(half);
    expect(walkOut(-1, -1)).toBeGreaterThan(half + 0.5);
    expect(walkOut(-1, 1)).toBeLessThan(half);
  });

  it('lets one walk the gangways from car to car but not into a cab', () => {
    let at = { x: 0, z: 0 };
    for (let i = 0; i < 3000; i++) at = consist.collision(0).move(at, 0, 0.05, 0.25);
    expect(at.z).toBeGreaterThan(consist.middle(0) + CAB - 0.5);
    expect(at.z).toBeLessThan(consist.middle(0) + CAB);
    for (let i = 0; i < 5000; i++) at = consist.collision(0).move(at, 0, -0.05, 0.25);
    expect(at.z).toBeCloseTo(-(consist.middle(0) + CAB - 0.25), 1);
  });

  it('passes from one car’s line to the next without a jump on a curve', () => {
    for (const x of [-1.2, 0, 1.2]) {
      let last: { x: number; z: number; yaw: number } | null = null;
      for (let z = -consist.half + 1; z < consist.half - 1; z += 0.05) {
        const here = consist.place(curve, 300, x, z);
        if (last) {
          expect(Math.hypot(here.x - last.x, here.z - last.z)).toBeLessThan(0.09);
          expect(Math.abs(angleDelta(last.yaw, here.yaw))).toBeLessThan(0.02);
        }
        last = here;
      }
    }
  });

  it('is where its car is, away from the ends of one', () => {
    const at = consist.place(straight, 500, 1, 3);
    expect([at.x, at.z, at.yaw]).toEqual([expect.closeTo(1), expect.closeTo(-497), expect.closeTo(0)]);
  });
});

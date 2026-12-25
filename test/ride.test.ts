import { describe, expect, it } from 'vitest';
import { CRUISE, FAST, Ride, type RideIntent } from '../src/ride';

const DT = 1 / 60;

/** Rides with the view held at `view`, and returns the metres covered. */
function go(ride: Ride, seconds: number, intent: Partial<RideIntent> = {}, view = ride.yaw): number {
  let metres = 0;
  for (let t = 0; t < seconds; t += DT) metres += ride.update(DT, { x: 0, y: 0, run: false, ...intent }, view);
  return metres;
}

describe('a bike', () => {
  it('gathers speed up to a cruise, goes faster with Shift, and rolls on when nobody pedals', () => {
    const ride = new Ride(0);
    go(ride, 1, { y: 1 });
    expect(ride.speed).toBeGreaterThan(3);
    expect(ride.speed).toBeLessThan(CRUISE);
    go(ride, 3, { y: 1 });
    expect(ride.speed).toBeCloseTo(CRUISE);
    go(ride, 3, { y: 1, run: true });
    expect(ride.speed).toBeCloseTo(FAST);
    go(ride, 1);
    expect(ride.speed).toBeGreaterThan(CRUISE);
    go(ride, 12);
    expect(ride.speed).toBe(0);
  });

  it('brakes with S, then is walked back slowly', () => {
    const ride = new Ride(0);
    go(ride, 3, { y: 1 });
    expect(go(ride, 1, { y: -1 })).toBeGreaterThan(2);
    expect(ride.speed).toBeLessThan(0.1);
    go(ride, 1, { y: -1 });
    expect(ride.speed).toBeLessThan(-1);
    expect(ride.speed).toBeGreaterThan(-2);
  });

  it('turns its wheels as far as it rolls, and its cranks only when pedalled', () => {
    const ride = new Ride(0);
    const metres = go(ride, 2, { y: 1 });
    expect(ride.wheel).toBeCloseTo(metres / 0.26);
    expect(ride.crank).toBeGreaterThan(0);
    const { crank, wheel } = ride;
    go(ride, 1);
    expect(ride.crank).toBe(crank);
    expect(ride.wheel).toBeGreaterThan(wheel);
  });

  it('comes round to the view the short way, leaning into the turn', () => {
    const ride = new Ride(3);
    go(ride, 1, { y: 1 });
    go(ride, 0.3, { y: 1 }, -3);
    // over the half circle, to the left
    expect(ride.yaw).toBeGreaterThan(3);
    expect(ride.lean).toBeLessThan(-0.05);
    go(ride, 2, { y: 1 }, -3);
    expect(ride.yaw).toBeCloseTo(2 * Math.PI - 3, 2);
    expect(ride.lean).toBeCloseTo(0, 1);
  });

  it('turns less quickly at speed, and is never steered faster than it can follow', () => {
    const slow = new Ride(0);
    const fast = new Ride(0);
    go(fast, 6, { y: 1, run: true });
    expect(Math.abs(fast.steer(1, 1))).toBeLessThan(Math.abs(slow.steer(1, 1)));
    // D turns to the right, which is down in yaw
    expect(fast.steer(1, 1)).toBeLessThan(0);
    let view = fast.yaw;
    for (let t = 0; t < 2; t += DT) fast.update(DT, { x: 1, y: 1, run: true }, (view += fast.steer(1, DT)));
    expect(fast.yaw - view).toBeLessThan(0.3);
  });

  it('goes straight on without a view to follow, until it is steered', () => {
    const ride = new Ride(1);
    for (let t = 0; t < 1; t += DT) ride.update(DT, { x: 0, y: 1, run: false }, null);
    expect(ride.yaw).toBeCloseTo(1);
    ride.update(0.1, { x: -1, y: 1, run: false }, null);
    expect(ride.yaw).toBeGreaterThan(1.05);
  });

  it('loses the speed that a wall takes, but nothing for a touch', () => {
    const ride = new Ride(0);
    ride.speed = 8;
    ride.held(0.97);
    expect(ride.speed).toBe(8);
    ride.held(0.5);
    expect(ride.speed).toBe(4);
    ride.held(0);
    expect(ride.speed).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { railway } from '../e2e/fixtureRailway';
import { Consist } from '../src/consist';
import { riders } from '../src/riders';

const consist = new Consist(railway.train);

describe('the riders', () => {
  const every = Array.from({ length: 30 }, (_, run) => riders(consist, 0, run, 1 + (run % 9)));

  it('are the same for as long as the run lasts, and differ by line, run and car', () => {
    expect(riders(consist, 0, 4, 3)).toEqual(riders(consist, 0, 4, 3));
    for (const other of [riders(consist, 1, 4, 3), riders(consist, 0, 5, 3), riders(consist, 0, 4, 4)]) {
      expect(other).not.toEqual(riders(consist, 0, 4, 3));
    }
  });

  it('sit on seats of their own car, one to a seat, facing as it does', () => {
    every.forEach((found, run) => {
      const sat = found.filter((r) => r.seat !== null);
      expect(new Set(sat.map((r) => r.seat)).size).toBe(sat.length);
      for (const rider of sat) {
        const seat = consist.seats[rider.seat!];
        expect([rider.x, rider.z, rider.yaw, seat.car]).toEqual([seat.x, seat.z, seat.yaw, 1 + (run % 9)]);
      }
    });
  });

  it('stand a few to a car, clear of the doorways and of each other', () => {
    let standing = 0;
    every.forEach((found) => {
      const stood = found.filter((r) => r.seat === null);
      expect(stood.length).toBeLessThanOrEqual(5);
      standing += stood.length;
      for (const [i, rider] of stood.entries()) {
        for (const door of consist.doors) expect(Math.abs(door.z - rider.z)).toBeGreaterThan(0.89);
        for (const other of stood.slice(i + 1)) expect(Math.hypot(other.x - rider.x, other.z - rider.z)).toBeGreaterThan(0.69);
      }
    });
    expect(standing).toBeGreaterThan(30);
  });
});

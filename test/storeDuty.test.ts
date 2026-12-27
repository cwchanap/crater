import { describe, expect, it, vi } from 'vitest';
import type { Shelf } from '../src/goods';
import { withStaffDoor, WORKPLACE } from '../src/jobs';
import { mulberry32 } from '../src/math';
import { StoreDuty, PATIENCE } from '../src/storeDuty';
import type { StoreKind } from '../src/world';

const shelf = (id: string, x: number, z: number) => ({ id, kind: 'shelf' as const, x, z, w: 0, d: 0 });
/** The shop as it is in the city. */
const konbini: StoreKind = {
  size: [9, 7.5, 2.9],
  door: [0.3, 2.1],
  spots: [
    { id: 'till', kind: 'till', x: 2.45, z: -3, w: 0, d: 1.6 },
    shelf('drinks', -0.8, -6.2),
    shelf('rice', -3.2, -4.9),
    shelf('snacks', -1.15, -3.6),
    shelf('magazines', -2.2, -1),
  ],
  labels: [],
};
const room = withStaffDoor({ kinds: { [WORKPLACE]: konbini }, sites: [] }).kinds[WORKPLACE];
const DT = 0.05;

function shop(seed = 1) {
  const lost = vi.fn<(shelf: Shelf) => void>();
  const duty = new StoreDuty(room, lost, mulberry32(seed));
  const run = (seconds: number, progress = 0): void => {
    for (let t = 0; t < seconds; t += DT) duty.update(DT, progress);
  };
  const until = (there: () => unknown, most = 120): void => {
    for (let t = 0; t < most && !there(); t += DT) duty.update(DT, 0);
    expect(there()).toBeTruthy();
  };
  return { duty, lost, run, until };
}

describe('the customers', () => {
  it('come in off the street, take goods and queue at the counter', () => {
    const { duty, run, until } = shop();
    run(1);
    expect(duty.customers).toHaveLength(0);
    until(() => duty.customers.length);
    const [first] = duty.customers;
    // from behind the wall beside the shopfront
    expect(Math.abs(first.x)).toBeGreaterThan(room.size[0] / 2);
    expect(first.z).toBeGreaterThan(0);
    until(() => duty.atDoor);
    until(() => duty.atTill);
    expect(duty.atTill).toBe(first);
    expect(first.goods.length).toBeGreaterThan(0);
    expect(new Set(first.goods).size).toBe(first.goods.length);
    run(1);
    // facing the counter, at the player's right hand
    expect(first.yaw).toBeCloseTo(Math.PI / 2, 1);
    expect(first.walking).toBe(false);
    expect(duty.waiting).toBe(1);
  });

  it('never walk through a wall of the shop or into the counter', () => {
    const { duty, until } = shop(5);
    let seen = 0;
    until(() => {
      for (const { x, z } of duty.customers) {
        seen++;
        if (z > 0) continue;
        expect(x).toBeGreaterThan(-room.size[0] / 2);
        expect(x).toBeLessThan(2.45 + 0.1);
        // through the front only by the door
        if (z > -0.3) expect(x > room.door[0] && x < room.door[1]).toBe(true);
      }
      return seen > 2000;
    });
  });

  it('are served one after the other, and leave', () => {
    const { duty, run, until } = shop();
    expect(duty.serve()).toBeNull();
    until(() => duty.atTill && duty.waiting > 1);
    const [first, second] = duty.customers;
    const sale = duty.serve()!;
    expect(sale.goods).toEqual(first.goods);
    // whoever turns away from the till finds it as it was
    expect(duty.serve()).toBe(sale);
    expect(duty.sale).toBe(sale);
    duty.done();
    expect([duty.serving, first.goods]).toEqual([false, []]);
    until(() => duty.atTill);
    expect(duty.atTill).toBe(second);
    run(12, 1);
    expect(duty.customers).not.toContain(first);
  });

  it('keep count of a long wait, but not while they are served', () => {
    const { duty, run, until } = shop();
    until(() => duty.atTill);
    duty.serve();
    const { waited } = duty.atTill!;
    run(PATIENCE + 5, 1);
    expect(duty.atTill!.waited).toBe(waited);
    expect(duty.done()).toBe(true);

    const slow = shop();
    slow.until(() => slow.duty.atTill);
    slow.run(PATIENCE + 1, 1);
    slow.duty.serve();
    expect(slow.duty.done()).toBe(false);
  });

  it('say when the next is close, and stop coming near the end of the shift', () => {
    const { duty, run, until } = shop();
    expect(duty.nextIsClose).toBe(false);
    until(() => duty.nextIsClose);
    until(() => duty.atTill);
    duty.serve();
    duty.done();
    run(60, 0.95);
    expect(duty.customers).toHaveLength(0);
  });

  it('are never more than four at a time', () => {
    const { duty, run } = shop();
    run(200);
    expect(duty.customers).toHaveLength(4);
  });
});

describe('the shelves', () => {
  it('are walked round, by those who leave with nothing too', () => {
    // the two that stand in the middle of the floor, from tools/room.py
    const aisles = [
      [-2.525, -1.675],
      [-0.325, 0.525],
    ];
    let left = 0;
    for (let seed = 1; seed < 12; seed++) {
      const { duty, lost } = shop(seed);
      for (let t = 0; t < 150; t += DT) {
        duty.update(DT, 0);
        for (const { x, z } of duty.customers) if (z > -5.3 && z < -1.9) expect(aisles.some(([x0, x1]) => x > x0 && x < x1)).toBe(false);
      }
      left += lost.mock.calls.length;
    }
    expect(left).toBeGreaterThan(5);
  });

  it('run out now and then, one at a time, until they are filled', () => {
    const { duty, run } = shop();
    run(13);
    expect(duty.short).toBeNull();
    run(2);
    const { short } = duty;
    expect(room.spots.map(({ id }) => id)).toContain(short!.id);
    run(60);
    expect(duty.short).toBe(short);
    duty.crate = true;
    duty.fill();
    expect([duty.short, duty.crate]).toEqual([null, false]);
    run(29);
    expect(duty.short).toBeNull();
    run(2);
    expect(duty.short).not.toBeNull();
  });

  it('lose a customer who finds nothing on them, once they have been empty for long', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { duty, lost, run } = shop(seed);
      run(120);
      if (!lost.mock.calls.length) continue;
      expect(lost).toHaveBeenCalledWith(duty.short);
      return;
    }
    throw new Error('nobody ever left');
  });
});

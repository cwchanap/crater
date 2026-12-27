import { describe, expect, it } from 'vitest';
import { oclock, STORE_JOB, withStaffDoor, WORKPLACE, WorkRecord } from '../src/jobs';
import { Sale, tender } from '../src/sale';
import { HOUR, Shift } from '../src/shift';
import type { Kept } from '../src/shop';
import type { StoreKind, StoresData } from '../src/world';

const [day, night] = STORE_JOB.hours;

describe('a shift', () => {
  it('takes three minutes of play, by its own clock', () => {
    const shift = new Shift(STORE_JOB, day);
    expect([shift.clock, shift.progress, shift.pay]).toEqual(['9:00', 0, 0]);
    shift.update(HOUR * 3.6);
    expect([shift.clock, shift.worked, shift.wages]).toEqual(['12:35', 3.6, 4680]);
    shift.update(180);
    expect([shift.clock, shift.over, shift.worked, shift.wages]).toEqual(['17:00', true, 8, 10_400]);
  });

  it('goes on past midnight, at a quarter more', () => {
    const shift = new Shift(STORE_JOB, night);
    shift.update(HOUR * 2.5);
    expect(shift.clock).toBe('0:30');
    expect(night.wage).toBe(day.wage * 1.25);
    expect(oclock(night.from + night.length)).toBe('6:00');
  });

  it('pays an allowance for the customers who did not wait long, and only those', () => {
    const shift = new Shift(STORE_JOB, day);
    shift.serve(true);
    shift.serve(false);
    shift.serve(true);
    expect([shift.served, shift.prompt, shift.allowance, shift.pay]).toEqual([3, 2, 300, 300]);
  });
});

describe('the staff door', () => {
  const room: StoreKind = {
    size: [9, 7.5, 2.9],
    door: [0.3, 2.1],
    spots: [{ id: 'till', kind: 'till', x: 2.45, z: -3, w: 0, d: 1.6 }],
    labels: [],
  };
  const stores: StoresData = { kinds: { [WORKPLACE]: room, donki: room }, sites: [] };

  it('is one more spot of the stores that take on staff, in the back corner in line with the till', () => {
    const { kinds } = withStaffDoor(stores);
    const { spots } = kinds[WORKPLACE];
    expect(spots).toHaveLength(2);
    expect(spots[1]).toMatchObject({ id: 'staff', kind: 'staff', x: expect.closeTo(2.15) as number, z: -6.6 });
    expect(room.spots).toHaveLength(1);
    expect(kinds.donki).toBe(room);
  });

  it('is only there where there is a till to work at', () => {
    const bare = { ...stores, kinds: { [WORKPLACE]: { ...room, spots: [] }, donki: room } };
    expect(withStaffDoor(bare)).toBe(bare);
    const without = { ...stores, kinds: { donki: room } };
    expect(withStaffDoor(without)).toBe(without);
  });
});

describe('what the player has worked', () => {
  const kept = (text: string | null) => {
    const store = { text };
    const storage = (): Kept => ({ getItem: () => store.text, setItem: (_, value) => void (store.text = value) });
    return { store, storage };
  };

  it('is kept for the next time', () => {
    const { storage } = kept(null);
    const record = new WorkRecord(storage);
    record.add(11_750);
    record.add(4030);
    expect(new WorkRecord(storage)).toMatchObject({ shifts: 2, earned: 15_780 });
  });

  it('starts afresh from anything that is not a record, and goes on without storage', () => {
    for (const text of ['nonsense', '{"shifts":1}', '{"shifts":"1","earned":2}'])
      expect(new WorkRecord(kept(text).storage)).toMatchObject({ shifts: 0, earned: 0 });
    const record = new WorkRecord(() => {
      throw new Error('sandboxed');
    });
    record.add(100);
    expect(record).toMatchObject({ shifts: 1, earned: 100 });
  });
});

describe('a sale', () => {
  /** Random numbers in turn, the first of which decides between card and cash. */
  const rolls =
    (...values: number[]) =>
    () =>
      values.shift() ?? 0;
  const [CARD, CASH_IN_HAND] = [0, 0.9];

  it('is ready when all that is wanted is scanned, and nothing else', () => {
    const sale = new Sale(['green-tea', 'milk'], 'fried-chicken', rolls(CASH_IN_HAND));
    expect(sale.missing).toBe(3);
    for (const id of sale.wanted) sale.toggle(id);
    expect([sale.ready, sale.missing, sale.extra]).toEqual([true, 0, false]);
    sale.toggle('hot-coffee');
    expect([sale.ready, sale.extra]).toEqual([false, true]);
    sale.toggle('hot-coffee');
    expect(sale.ready).toBe(true);
  });

  it('by card is settled at once', () => {
    const sale = new Sale(['green-tea'], null, rolls(CARD));
    sale.toggle('green-tea');
    expect([sale.charge(), sale.paid, sale.settled]).toEqual([true, sale.total, true]);
  });

  it('in cash is settled by the exact change', () => {
    const sale = new Sale(['green-tea', 'milk'], null, rolls(CASH_IN_HAND, 0));
    sale.toggle('green-tea');
    sale.toggle('milk');
    expect(sale.settled).toBe(false);
    expect([sale.charge(), sale.paid, sale.total, sale.due]).toEqual([false, 1000, 311, 689]);
    sale.tray.push(500, 100, 50, 10, 10, 10, 5, 1, 1, 1);
    expect([sale.given, sale.settled]).toEqual([688, false]);
    sale.tray.push(1);
    expect(sale.settled).toBe(true);
    sale.tray.push(1);
    expect(sale.settled).toBe(false);
  });

  it('is paid with what people have in their purses, never too little', () => {
    const given = (total: number): number[] => [0, 0.3, 0.5, 0.7, 0.9].map((roll) => tender(total, () => roll));
    expect(given(1311)).toEqual([2000, 2000, 1500, 2011, 5000]);
    for (const total of [138, 1000, 5000, 6120]) for (const paid of given(total)) expect(paid).toBeGreaterThanOrEqual(total);
  });
});

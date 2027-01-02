import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Words } from '../src/language';
import { dockAt, Rental } from '../src/rental';
import { Shop } from '../src/shop';
import type { BikeStation } from '../src/world';

/** Two of one service and one of the other, all with their front towards +z. */
const stations: BikeStation[] = [
  { service: 'docomo', name: '区役所', x: 0, z: 0, yaw: 0, docks: 4, bikes: 2 },
  { service: 'hello', name: '公園', x: 100, z: 0, yaw: 0, docks: 3, bikes: 1 },
  { service: 'docomo', name: '駅前', x: 200, z: 0, yaw: 0, docks: 3, bikes: 2 },
];
const count = (rental: Rental): number[] => rental.docks.map((docks) => docks.filter(Boolean).length);

let shop: Shop;
let tell: ReturnType<typeof vi.fn<(words: Words) => void>>;
let rental: Rental;
/** Brings the player to (x, z), and says what E does there. */
const at = (x: number, z: number, speed = 0): string | null => {
  rental.update({ x, z, yaw: 0, speed });
  return rental.prompt?.[1] ?? null;
};

beforeEach(() => {
  shop = new Shop(() => ({ getItem: () => null, setItem: () => {} }));
  tell = vi.fn<(words: Words) => void>();
  rental = new Rental(stations, shop, tell);
});

describe('a station', () => {
  it('starts with its bikes in some of its places, the same ones every time', () => {
    expect(count(rental)).toEqual([2, 1, 2]);
    expect(new Rental(stations, shop, tell).docks).toEqual(rental.docks);
  });

  it('has its places side by side after the sign', () => {
    expect([0, 1, 3].map((dock) => dockAt(stations[0], dock))).toEqual([
      expect.closeTo(-0.63),
      expect.closeTo(-0.01),
      expect.closeTo(1.23),
    ]);
  });

  it('offers a bike to whoever stands at it', () => {
    expect(at(0, 1)).toBe('Rent a bike for ¥165');
    expect(rental.station).toBe(0);
    expect(at(100, 1)).toBe('Rent a bike for ¥160');
    expect([at(0, 4), at(5, 1), at(50, 0)]).toEqual([null, null, null]);
    expect(rental.use()).toBe(false);
  });
});

describe('two stations side by side', () => {
  beforeEach(() => {
    // the big one first, as in the world, and 1.3 m from the other
    const beside = { ...stations[1], x: 4.72 };
    rental = new Rental([stations[0], beside, stations[2]], shop, tell);
  });

  it('are told apart by which is nearer', () => {
    // in reach of both
    expect([at(2.1, 1), at(2.6, 1)]).toEqual(['Rent a bike for ¥165', 'Rent a bike for ¥160']);
  });

  it('take a bike back at the one of its service, even if the other is nearer', () => {
    at(200, 1);
    rental.use();
    expect([at(2.1, 1), rental.station]).toEqual(['Return the bike', 0]);
    expect([at(2.35, 1), rental.station]).toEqual(['Return the bike', 0]);
    expect(at(4.7, 1)).toBe('Get off the bike');
  });
});

describe('renting', () => {
  it('takes the fare and the nearest bike, and puts the player on it', () => {
    at(0, 1);
    const { changes } = rental;
    expect(rental.use()).toBe(true);
    expect([shop.purse, rental.riding, rental.changes > changes]).toEqual([5000 - 165, true, true]);
    expect(count(rental)).toEqual([1, 1, 2]);
    expect(rental.bike).toMatchObject({ service: 'docomo', home: 0, x: 0, z: 1 });
    expect(tell.mock.lastCall?.[0][1]).toContain('Paid ¥165, ¥4,835 left.');
  });

  it('does not hand the bike straight back at a second press', () => {
    at(0, 1);
    rental.use();
    // it only gets them off
    expect([at(0, 1.5), rental.use(), rental.riding]).toEqual(['Get off the bike', true, false]);
    expect([rental.bike?.home, shop.purse]).toEqual([0, 5000 - 165]);
    expect([at(0, 1.5), rental.use(), rental.riding]).toEqual(['Ride your bike', true, true]);
    expect([0, 1, 2].map((id) => rental.takesBack(id))).toEqual([false, false, true]);
    at(0, 6);
    expect([0, 1, 2].map((id) => rental.takesBack(id))).toEqual([true, false, true]);
    expect(at(0, 1.5)).toBe('Return the bike');
  });

  it('needs the money', () => {
    shop.spend(4900);
    at(0, 1);
    rental.use();
    expect([shop.purse, rental.bike, count(rental)]).toEqual([100, null, [2, 1, 2]]);
    expect(tell.mock.lastCall?.[0][1]).toContain('cash machine');
  });

  it('sends the bike that is still out home', () => {
    at(0, 1);
    rental.use();
    at(50, 0);
    rental.use();
    at(100, 1);
    rental.use();
    expect(count(rental)).toEqual([2, 0, 2]);
    expect(rental.bike).toMatchObject({ service: 'hello', home: 1 });
    // it was the only one here, and it can be taken again
    rental.leave();
    at(97.6, 1.5);
    expect(at(101.7, 1.5)).toBe('Rent a bike for ¥160');
    rental.use();
    expect(count(rental)).toEqual([2, 0, 2]);
  });
});

describe('on the bike', () => {
  beforeEach(() => {
    at(0, 1);
    rental.use();
  });

  it('goes where the player goes, and stays where it is left', () => {
    expect(at(50, 20, 6)).toBeNull();
    expect(at(50, 20)).toBe('Get off the bike');
    rental.use();
    expect([rental.riding, at(51, 20)]).toEqual([false, 'Ride your bike']);
    expect(at(60, 20)).toBeNull();
    expect(rental.bike).toMatchObject({ x: 50, z: 20 });
    at(50, 21);
    rental.use();
    expect(rental.riding).toBe(true);
    expect(shop.purse).toBe(5000 - 165);
  });

  it('is as far away as it stands, for as long as one can get on it', () => {
    expect([at(50, 20), rental.toBike]).toEqual(['Get off the bike', Infinity]);
    rental.use();
    expect([at(51, 20), rental.toBike]).toEqual(['Ride your bike', 1]);
    expect([at(52, 20), rental.toBike]).toEqual([null, Infinity]);
  });

  it('is handed in at any station of its service, from the saddle', () => {
    expect(at(200, 2.8, 9)).toBeNull();
    expect(at(200, 2.8, 3)).toBe('Return the bike');
    rental.use();
    expect([rental.bike, count(rental)]).toEqual([null, [1, 1, 3]]);
    expect(tell.mock.lastCall?.[0][1]).toBe('Returned at 駅前.');
    expect(at(200, 1)).toBe('Rent a bike for ¥165');
  });

  it('is not taken by the other service', () => {
    expect(at(100, 1)).toBe('Get off the bike');
  });

  it('is handed in even where all the places are taken', () => {
    at(200, 1);
    rental.use();
    at(0, 1);
    rental.use();
    at(200, 1);
    expect(count(rental)).toEqual([0, 1, 3]);
    rental.use();
    // and the station whose last bike it was has another one to see and to rent
    expect(count(rental)).toEqual([1, 1, 3]);
    at(0, 1);
    rental.use();
    expect([rental.riding, count(rental)]).toEqual([true, [0, 1, 3]]);
  });

  it('is left outside when the player goes in somewhere', () => {
    at(30, 0, 2);
    rental.update(null);
    expect([rental.offer, rental.prompt, rental.station]).toEqual([null, null, null]);
    rental.leave(1.5);
    // it faced north
    expect(rental.bike).toMatchObject({ x: 30, z: 1.5, ridden: false });
    const { changes } = rental;
    rental.leave();
    expect(rental.changes).toBe(changes);
  });
});

describe('on the next visit', () => {
  /** The rental as the page starts, given what was kept of this one, as JSON has it. */
  const again = (sites = stations): Rental => {
    const next = new Rental(sites, shop, tell);
    const kept = JSON.parse(JSON.stringify(rental.kept)) as Rental['kept'];
    if (kept) next.restore(kept);
    return next;
  };

  it('they have no bike out who had none', () => {
    expect(again().bike).toBeNull();
  });

  it('the bike is where it was left, and still from the station it was taken from', () => {
    at(100, 1);
    rental.use();
    at(130, 5);
    rental.leave();
    const next = again();
    expect(next.bike).toEqual(rental.bike);
    expect([count(next), shop.purse]).toEqual([[2, 0, 2], 4840]);
    next.update({ x: 130, z: 5, yaw: 0, speed: 0 });
    expect(next.prompt?.[1]).toBe('Ride your bike');
    // in a city with more stations too
    expect(again([{ ...stations[0], x: -50 }, ...stations]).bike).toEqual({ ...rental.bike, home: 2 });
  });

  it('the bike is missing from the middle of its station, wherever in the city that is', () => {
    const full = [{ ...stations[0], x: 200, bikes: 4 }];
    rental = new Rental(full, shop, tell);
    at(200, 1);
    rental.use();
    expect(again(full).docks).toEqual([[true, false, true, true]]);
  });

  it('a station they had not ridden away from yet does not take the bike back, and one they came back to does', () => {
    at(0, 1);
    rental.use();
    const here = { x: 0, z: 1, yaw: 0, speed: 0 };
    let next = again();
    next.update(here);
    expect(next.prompt?.[1]).toBe('Get off the bike');
    next.update({ ...here, x: 50 });
    next.update(here);
    expect(next.prompt?.[1]).toBe('Return the bike');
    at(50, 1);
    at(0, 1);
    next = again();
    next.update(here);
    expect(next.prompt?.[1]).toBe('Return the bike');
  });

  it('they are rid of a bike whose station is gone', () => {
    at(100, 1);
    rental.use();
    const next = again([stations[0]]);
    expect([next.bike, count(next)]).toEqual([null, [2]]);
  });
});

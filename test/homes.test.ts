import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APARTMENTS } from '../src/apartments';
import { doorstep, Homes, ordinal } from '../src/homes';
import { Shop, type Kept } from '../src/shop';
import { toLocal, toWorld } from '../src/storeRooms';

const [cheap, dear] = APARTMENTS;
let kept: Map<string, string>;
const storage = (): Kept => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) });
let shop: Shop;
let homes: Homes;
const before = (lx: number, lz: number, home = cheap) => {
  const [x, z] = toWorld(home, lx, lz);
  return { x, z };
};

beforeEach(() => {
  kept = new Map();
  shop = new Shop(storage);
  homes = new Homes(APARTMENTS, shop, storage);
});

describe('at the street door', () => {
  it('one is offered a look at an apartment for rent, from right before it only', () => {
    homes.update(doorstep(cheap, 1.1));
    expect([homes.at, homes.offer]).toEqual([cheap, 'see']);
    expect(homes.prompt(true)).toEqual(['空室を見る ¥98,000', 'See the apartment for rent, ¥98,000']);
    for (const [x, z] of [
      [2, 1],
      [0, 3],
      [0, -1],
      [40, 0],
    ]) {
      homes.update(before(x, z));
      expect([homes.at, homes.offer, homes.prompt(true)]).toEqual([null, null, null]);
    }
    homes.update(doorstep(cheap, 1.1));
    // as on a bike, or down in the station
    homes.update(null);
    expect(homes.at).toBeNull();
  });

  it('a bike of their own that is nearer than the door comes first', () => {
    const at = before(0, 1.4);
    homes.update(at, 0.8);
    expect([homes.at, homes.offer]).toEqual([cheap, null]);
    homes.update(at, 1.6);
    expect(homes.offer).toBe('see');
  });

  it('one stands facing it', () => {
    const { x, z, yaw } = doorstep(dear, 2);
    expect(toLocal(dear, x, z)).toEqual([expect.closeTo(0), expect.closeTo(2)]);
    expect(toLocal(dear, x - Math.sin(yaw), z - Math.cos(yaw))[1]).toBeCloseTo(1);
  });
});

describe('renting', () => {
  it('takes the rent from the purse, once, and is remembered', () => {
    expect(homes.rent(cheap)).toBe(false);
    expect([homes.isRented(cheap), shop.purse]).toEqual([false, 5000]);
    shop.earn(300_000);
    shop.withdraw(300_000);
    expect([homes.rent(cheap), homes.rent(cheap)]).toEqual([true, true]);
    expect(shop.purse).toBe(305_000 - cheap.rent);
    expect(homes.rent(dear)).toBe(false);
    homes.update(doorstep(cheap, 1.1));
    expect(homes.offer).toBe('enter');
    expect(homes.prompt(false)![1]).toBe('Go up to your apartment');
    const later = new Homes(APARTMENTS, shop, storage);
    expect(APARTMENTS.filter((home) => later.isRented(home))).toEqual([cheap]);
  });

  it('ends with moving out, which pays nothing back and is remembered too', () => {
    shop.earn(300_000);
    shop.withdraw(300_000);
    homes.rent(cheap);
    const { purse } = shop;
    homes.moveOut(cheap);
    expect([homes.isRented(cheap), shop.purse]).toEqual([false, purse]);
    expect(new Homes(APARTMENTS, shop, storage).isRented(cheap)).toBe(false);
  });

  it('starts afresh from what is not a list of apartments, and does without storage', () => {
    for (const junk of ['{', '{"a":1}', 'null', '["nowhere"]']) {
      kept.set('crater.homes', junk);
      const fresh = new Homes(APARTMENTS, shop, storage);
      expect(APARTMENTS.some((home) => fresh.isRented(home))).toBe(false);
    }
    const none = new Homes(APARTMENTS, { purse: 1e6, spend: () => true }, () => {
      throw new Error('no storage here');
    });
    expect([none.rent(cheap), none.isRented(cheap)]).toEqual([true, true]);
    vi.stubGlobal('localStorage', storage());
    kept.set('crater.homes', JSON.stringify([dear.id]));
    expect(new Homes(APARTMENTS, shop).isRented(dear)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('in an apartment', () => {
  it('one can leave by the door and sleep in the bed', () => {
    const room = homes.enter(cheap);
    expect([homes.room, homes.at]).toEqual([room, cheap]);
    homes.update(room.arrival());
    expect(homes.offer).toBeNull();
    const at = (lx: number, lz: number): void => {
      const [x, z] = toWorld(room.frame, lx, lz);
      homes.update({ x, z });
    };
    at(1.3, -5.6);
    expect([homes.offer, homes.prompt(true)![1]]).toEqual(['leave', 'Go down to the street']);
    at(0.7, -1.4);
    expect(homes.offer).toBe('sleep');
    expect([homes.prompt(true)![1], homes.prompt(false)![1]]).toEqual(['Sleep until morning', 'Sleep until night']);
    homes.leave();
    homes.update(doorstep(dear, 1.1));
    expect([homes.room, homes.at]).toEqual([null, dear]);
  });
});

it('counts floors in English', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 40].map(ordinal)).toEqual([
    '1st',
    '2nd',
    '3rd',
    '4th',
    '11th',
    '12th',
    '13th',
    '21st',
    '22nd',
    '40th',
  ]);
});

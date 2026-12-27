import { describe, expect, it } from 'vitest';
import { TRADES } from '../src/goods';
import { count, GOODS, Shop, START_MONEY, type Kept } from '../src/shop';

const TEA = 173;
const COLA = 184;

function memory(stored?: string): Kept & { value: string | null } {
  return {
    value: stored ?? null,
    getItem() {
      return this.value;
    },
    setItem(_key, value) {
      this.value = value;
    },
  };
}

const shop = (storage = memory()): Shop => new Shop(() => storage);

describe('the range', () => {
  it('has every product under its own id, in whichever shop it is', () => {
    const shelves = Object.values(TRADES).flatMap((trade) => trade.shelves);
    expect(GOODS.size).toBe(shelves.reduce((n, shelf) => n + shelf.goods.length, 0));
  });
});

describe('shopping', () => {
  it('takes things into the basket and puts them back one at a time', () => {
    const s = shop();
    s.take('green-tea');
    s.take('cola');
    s.take('cola');
    expect(count(s.basket)).toBe(3);
    expect(s.total()).toBe(TEA + 2 * COLA);
    s.putBack('cola');
    expect(s.basket.get('cola')).toBe(1);
    s.putBack('cola');
    expect(s.basket.has('cola')).toBe(false);
    s.putBack('cola');
    expect(count(s.basket)).toBe(1);
  });

  it('pays with the purse and moves the basket into the bag', () => {
    const s = shop();
    s.take('green-tea');
    expect(s.pay()).toBe(true);
    s.take('green-tea');
    s.take('cola');
    expect(s.pay()).toBe(true);
    expect(s.purse).toBe(START_MONEY - 2 * TEA - COLA);
    expect(s.basket.size).toBe(0);
    expect([...s.bag]).toEqual([
      ['green-tea', 2],
      ['cola', 1],
    ]);
  });

  it('spends money on other things, as far as it goes, and remembers it', () => {
    const storage = memory();
    const s = shop(storage);
    expect([s.spend(START_MONEY - 100), s.purse]).toEqual([true, 100]);
    expect([s.spend(101), s.purse]).toEqual([false, 100]);
    expect(shop(storage).purse).toBe(100);
  });

  it('does not pay for an empty basket, or with too little money until wages have come out of the cash machine', () => {
    const s = shop();
    expect(s.pay()).toBe(false);
    for (let i = 0; i < 5; i++) s.take('trains');
    expect(s.pay()).toBe(false);
    expect(s.purse).toBe(START_MONEY);
    expect(count(s.basket)).toBe(5);
    expect(s.bag.size).toBe(0);
    s.earn(10_400);
    expect([s.pay(), s.withdraw(5000)]).toEqual([false, true]);
    expect([s.purse, s.bank]).toEqual([START_MONEY + 5000, 5400]);
    expect(s.pay()).toBe(true);
  });

  it('gets no more from the cash machine than it has earned', () => {
    const s = shop();
    expect([s.withdraw(1), s.purse, s.bank]).toEqual([false, START_MONEY, 0]);
    s.earn(800);
    expect([s.withdraw(801), s.withdraw(800)]).toEqual([false, true]);
    expect([s.purse, s.bank]).toEqual([START_MONEY + 800, 0]);
  });

  it('can put the whole basket back, and says whether there was anything in it', () => {
    const s = shop();
    expect(s.putAllBack()).toBe(false);
    s.take('cola');
    expect(s.putAllBack()).toBe(true);
    expect(s.basket.size).toBe(0);
  });
});

describe('what is remembered', () => {
  it('keeps the purse, the bank and the bag for next time, but not the basket', () => {
    const storage = memory();
    const s = shop(storage);
    s.take('green-tea');
    s.pay();
    s.take('cola');
    const again = shop(storage);
    expect(again.purse).toBe(START_MONEY - TEA);
    expect([...again.bag]).toEqual([['green-tea', 1]]);
    expect(again.basket.size).toBe(0);
    again.earn(9000);
    again.withdraw(2000);
    const later = shop(storage);
    expect([later.purse, later.bank]).toEqual([START_MONEY - TEA + 2000, 7000]);
  });

  it.each([
    'not json',
    'null',
    '7',
    '{}',
    '{"purse":"100","bank":0,"bag":{}}',
    '{"purse":-1,"bank":0,"bag":{}}',
    '{"purse":1.5,"bank":0,"bag":{}}',
    '{"purse":100,"bag":{}}',
    '{"purse":100,"bank":-5,"bag":{}}',
    '{"purse":100,"bank":0,"bag":null}',
    '{"purse":100,"bank":0,"bag":{"caviar":1}}',
    '{"purse":100,"bank":0,"bag":{"cola":0}}',
    '{"purse":100,"bank":0,"bag":{"cola":"2"}}',
  ])('starts afresh on rubbish: %s', (stored) => {
    const s = shop(memory(stored));
    expect(s.purse).toBe(START_MONEY);
    expect(s.bag.size).toBe(0);
  });

  it('shops on without storage, whether it cannot be reached or refuses', () => {
    const refusing: Kept = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('full');
      },
    };
    for (const storage of [
      () => refusing,
      (): Kept => {
        throw new Error('no storage');
      },
    ]) {
      const s = new Shop(storage);
      s.take('cola');
      expect(s.pay()).toBe(true);
      expect(s.purse).toBe(START_MONEY - COLA);
    }
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { Collection } from '../src/collection';

let kept: Record<string, string>;
beforeEach(() => void (kept = {}));
const storage = { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) };
const open = (): Collection => new Collection(() => storage);

describe('the collection', () => {
  it('is empty at first', () => {
    const { sights, gates, restaurants } = open();
    expect([sights.size, gates.size, restaurants.size]).toEqual([0, 0, 0]);
  });

  it('has the first visit to a sight only, with its day and whether it was dark', () => {
    const collection = open();
    collection.see('tower', 'night', new Date(2027, 0, 5, 23, 30));
    collection.see('tower', 'day', new Date(2027, 1, 1));
    expect(collection.sights.get('tower')).toEqual({ date: '2027-01-05', time: 'night' });
  });

  it('counts the ways in and out of a station apart', () => {
    const collection = open();
    for (const way of ['in', 'out', 'out'] as const) collection.pass('shibuya', way);
    expect(collection.gates.get('shibuya')).toEqual({ in: 1, out: 2 });
  });

  it('counts visits to a restaurant and each of its dishes', () => {
    const collection = open();
    collection.enter('3,4');
    collection.enter('3,4');
    collection.eat('3,4', 'miso');
    collection.eat('3,4', 'miso');
    collection.eat('3,4', 'shio');
    expect(collection.restaurants.get('3,4')).toEqual({ visits: 2, meals: { miso: 2, shio: 1 } });
  });

  it('is there again on the next visit', () => {
    const first = open();
    first.see('tower', 'day', new Date(2027, 0, 5));
    first.pass('shibuya', 'in');
    first.enter('3,4');
    first.eat('3,4', 'miso');
    const next = open();
    expect(next.sights).toEqual(first.sights);
    expect(next.gates).toEqual(first.gates);
    expect(next.restaurants).toEqual(first.restaurants);
    expect(Object.keys(kept)).toEqual(['crater.gallery']);
  });

  it.each(['no JSON', 'null', '[]', '{"sights":5}'])('starts afresh from %s', (broken) => {
    kept['crater.gallery'] = broken;
    const collection = open();
    expect(collection.sights.size + collection.gates.size + collection.restaurants.size).toBe(0);
    collection.pass('shibuya', 'in');
    expect(open().gates.size).toBe(1);
  });

  it('leaves out what is not as it was kept, and has the rest', () => {
    kept['crater.gallery'] = JSON.stringify({
      sights: {
        ...{ tower: { date: '2027-01-05', time: 'night' }, park: null, bridge: { date: 5, time: 'day' } },
        ...{ gate: { date: '2027-01-05', time: 'noon' }, lake: { date: '<b>', time: 'day' } },
      },
      gates: { shibuya: { in: 1, out: 2 }, ueno: {}, ebisu: { in: '1', out: 2 }, meguro: { in: -1, out: 2 } },
      restaurants: {
        ...{ '1,1': { visits: 2, meals: { miso: 1 } }, '2,2': { visits: 2 }, '3,3': { visits: 2, meals: { miso: 'x' } } },
        ...{ '4,4': { visits: 0.5, meals: {} }, '5,5': { visits: 2, meals: null }, '6,6': 7 },
      },
    });
    const { sights, gates, restaurants } = open();
    expect([...sights]).toEqual([['tower', { date: '2027-01-05', time: 'night' }]]);
    expect([...gates]).toEqual([['shibuya', { in: 1, out: 2 }]]);
    expect([...restaurants]).toEqual([['1,1', { visits: 2, meals: { miso: 1 } }]]);
  });

  it('lasts as long as the page without a storage', () => {
    const collection = new Collection(() => {
      throw new Error('sandboxed');
    });
    collection.pass('shibuya', 'in');
    expect(collection.gates.get('shibuya')).toEqual({ in: 1, out: 0 });
  });
});

// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { Progress, type Walk } from '../src/progress';

const walk: Walk = {
  ...{ x: 12.5, z: -340.25, yaw: 1.5, sheet: 'east_r1', home: null, time: 'day', from: 'shibuya', wages: 0 },
  bike: { service: 'hello', home: [100, 0], x: 3, z: 4, yaw: 0, ridden: false, leaving: false },
};
const blocked = (): Storage => {
  throw new Error('no storage here');
};

beforeEach(() => localStorage.clear());

describe('the walk that was left', () => {
  it('is there on the next visit, and none on the first', () => {
    const first = new Progress();
    expect(first.left).toBeNull();
    first.save({ ...walk, x: 0 });
    first.save(walk);
    expect(new Progress().left).toEqual(walk);
  });

  it.each([
    ['not JSON', '{'],
    ['nothing', 'null'],
    ['no place', JSON.stringify({ ...walk, x: null })],
    ['no such time', JSON.stringify({ ...walk, time: 'noon' })],
    ['a floor by its number', JSON.stringify({ ...walk, sheet: 3 })],
    ['a bike of no station', JSON.stringify({ ...walk, bike: {} })],
    ['a bike that stands nowhere', JSON.stringify({ ...walk, bike: { ...walk.bike, x: null } })],
    ['wages below nothing', JSON.stringify({ ...walk, wages: -5 })],
    ['a field missing', JSON.stringify({ ...walk, home: undefined })],
  ])('is a first one if what was kept is %s', (_, kept) => {
    localStorage.setItem('crater.walk', kept);
    expect(new Progress().left).toBeNull();
  });

  it('is forgotten without storage, and nothing breaks', () => {
    const progress = new Progress(blocked);
    expect(progress.left).toBeNull();
    expect(() => progress.save(walk)).not.toThrow();
  });
});

it('starting over erases all of the game but the choice of sound, and nothing of other pages', () => {
  const progress = new Progress();
  progress.save(walk);
  for (const key of ['crater.shop', 'crater.homes', 'crater.games', 'crater.sound', 'other']) localStorage.setItem(key, '1');
  progress.erase();
  expect(Object.keys(localStorage).sort()).toEqual(['crater.sound', 'other']);
});

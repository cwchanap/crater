// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TRADES } from '../src/goods';
import { drawing, picture } from '../src/goodsList';

const trades = Object.values(TRADES);
const GOODS = trades.flatMap(({ shelves }) => shelves.flatMap((shelf) => shelf.goods.map((good) => [good.id, good] as const)));
const MEALS = trades.flatMap(({ meals = [] }) => meals.map((meal) => [meal.id, meal] as const));

function markup(node: Node): string {
  const holder = document.createElement('div');
  holder.append(node);
  expect(holder.querySelectorAll('svg path, svg ellipse').length).toBeGreaterThan(0);
  expect(holder.innerHTML).not.toMatch(/undefined|NaN/);
  return holder.innerHTML;
}

describe('the pictures of the products', () => {
  it.each(GOODS)('%s shows both its colours', (_, good) => {
    const drawn = markup(picture(good));
    for (const color of good.colors) expect(drawn).toContain(`"${color}"`);
  });
});

describe('the pictures of the meals', () => {
  it.each(MEALS)('%s has one', (_, meal) => {
    markup(drawing(meal.art));
  });

  it('are all different', () => {
    expect(new Set(MEALS.map(([, meal]) => meal.art)).size).toBe(MEALS.length);
  });
});

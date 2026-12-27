// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TRADES } from '../src/goods';
import { packSvg } from '../src/packs';

const GOODS = Object.values(TRADES).flatMap(({ shelves }) =>
  shelves.flatMap((shelf) => shelf.goods.map((good) => [good.id, good] as const)),
);

describe('the pictures of the products', () => {
  it.each(GOODS)('%s shows both its colours', (_, good) => {
    const holder = document.createElement('div');
    holder.innerHTML = packSvg(good);
    expect(holder.children).toHaveLength(1);
    expect(holder.querySelectorAll('svg path').length).toBeGreaterThan(0);
    for (const color of good.colors) expect(holder.innerHTML).toContain(`"${color}"`);
    expect(holder.innerHTML).not.toContain('undefined');
  });
});

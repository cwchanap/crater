/** Goods as the screens show them: their pictures, and lists of them. */
import { make } from './dom';
import type { Good } from './goods';
import { yen } from './notices';
import { packArt } from './packs';
import { GOODS, type Items } from './shop';

/** `art` is what is in a 48 x 48 picture, as SVG. */
export function drawing(art: string): Node {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${art}</svg>`;
  return holder.content.firstChild!;
}

export const picture = (good: Good): Node => drawing(packArt(good));

/** One row each: picture, names, how many and, where they are being paid for, what they cost. */
export function rows(items: Items, priced: boolean): HTMLLIElement[] {
  return [...items].map(([id, n]) => {
    const good = GOODS.get(id)!;
    const names = make('span', {}, make('b', { lang: 'ja' }, good.ja), make('small', {}, good.en));
    return make('li', {}, picture(good), names, make('span', {}, `× ${n}`), ...(priced ? [make('span', {}, yen(good.price * n))] : []));
  });
}

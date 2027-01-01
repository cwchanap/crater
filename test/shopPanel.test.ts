// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dining } from '../src/dining';
import { element } from '../src/dom';
import { TRADES } from '../src/goods';
import type { Notices } from '../src/notices';
import { Shop } from '../src/shop';
import { ShopPanel } from '../src/shopPanel';
import type { StoreSpot } from '../src/world';

const html = readFileSync('index.html', 'utf8');
/** The game's own markup, without the script that would start it. */
const BODY = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');

const at = (id: string, kind: StoreSpot['kind'] = 'shelf'): StoreSpot => ({ id, kind, x: 0, z: 0, w: 0, d: 0 });
const DRINKS = at('drinks');
const TILL = at('till', 'till');
const ATM = at('atm', 'atm');
const MACHINE = at('machine', 'ticket');

const text = (id: string): string => (element(id).textContent ?? '').replace(/\s+/g, ' ').trim();
const shown = (id: string): boolean => !element(id).hidden;
const dialog = (): HTMLDialogElement => element<HTMLDialogElement>('shop');
const takes = (): HTMLButtonElement[] => [...dialog().querySelectorAll<HTMLButtonElement>('.take')];
const backs = (): HTMLButtonElement[] => [...dialog().querySelectorAll<HTMLButtonElement>('.back')];
const press = (code: string, more: KeyboardEventInit = {}): void => {
  dialog().dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...more }));
};
/** A tap as the browser sends it: the press, then the click. */
const tap = (target: HTMLElement): void => {
  target.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }));
  target.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
};

let shop: Shop;
let panel: ShopPanel;
let dining: { owed: ReturnType<typeof vi.fn<Dining['owed']>>; buy: ReturnType<typeof vi.fn<Dining['buy']>> };
let tell: ReturnType<typeof vi.fn<Notices['tell']>>;
let on: {
  sound: ReturnType<typeof vi.fn<(cue: 'basket' | 'pay') => void>>;
  opening: ReturnType<typeof vi.fn<() => void>>;
  closed: ReturnType<typeof vi.fn<() => void>>;
  bag: ReturnType<typeof vi.fn<() => void>>;
};

beforeEach(() => {
  document.body.innerHTML = BODY;
  shop = new Shop(() => ({ getItem: () => null, setItem: () => {} }));
  on = { sound: vi.fn(), opening: vi.fn<() => void>(), closed: vi.fn<() => void>(), bag: vi.fn<() => void>() };
  tell = vi.fn<Notices['tell']>();
  dining = { owed: vi.fn<Dining['owed']>(() => null), buy: vi.fn<Dining['buy']>((_, meal) => shop.spend(meal.price)) };
  panel = new ShopPanel(shop, dining, { tell }, on);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the prompt and the purse', () => {
  it('show what is in front of the player, and only in a store', () => {
    panel.update(null, null, null);
    expect([panel.prompt, shown('purse')]).toEqual([null, false]);
    panel.update(0, 'konbini', null);
    expect([panel.prompt, shown('purse')]).toEqual([null, true]);
    expect(text('purse-yen')).toBe('¥5,000');
    const said = [DRINKS, TILL, ATM].map((spot) => {
      panel.update(0, 'konbini', spot);
      return panel.prompt?.[1];
    });
    expect(said).toEqual(['Look at the drinks', 'Go to the till', 'Use the cash machine']);
  });

  it('speak of the shelves and in the colour of the kind of store it is', () => {
    const colour = (): string => document.documentElement.style.getPropertyValue('--shop');
    const said = (['donki', 'yen100', 'konbini'] as const).map((kind) => {
      panel.update(1, kind, at('sweets'));
      return [panel.prompt?.[1], colour()];
    });
    expect(said).toEqual([
      ['Look at the sweets and souvenirs', TRADES.donki.colour],
      ['Look at the sweets', TRADES.yen100.colour],
      // no such shelf there
      ['Use the cash machine', TRADES.konbini.colour],
    ]);
    panel.update(null, null, null);
    expect(colour()).toBe('');
  });

  it('show the purse outside too, where something costs money', () => {
    panel.update(null, null, null, true);
    expect([panel.prompt, shown('purse')]).toEqual([null, true]);
    panel.update(null, null, null);
    expect(shown('purse')).toBe(false);
  });

  it('count the basket while there is something in it', () => {
    panel.update(0, 'konbini', null);
    expect(shown('purse-basket')).toBe(false);
    shop.take('cola');
    shop.take('green-tea');
    panel.update(0, 'konbini', null);
    expect([shown('purse-basket'), text('basket-count'), text('purse-bag')]).toEqual([true, '2', '0']);
  });

  it('give way to the dialog', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    expect([panel.prompt, shown('purse')]).toEqual([null, false]);
    dialog().close();
    expect([panel.prompt?.[1], shown('purse')]).toEqual(['Look at the drinks', true]);
  });

  it('open their screens', () => {
    panel.update(0, 'konbini', null);
    expect(panel.use()).toBe(false);
    panel.update(0, 'konbini', DRINKS);
    expect(panel.use()).toBe(true);
    expect(text('shop-title')).toContain('Drinks');
    dialog().close();
    element('purse').dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    expect([on.bag.mock.calls.length, panel.open]).toEqual([1, false]);
  });
});

describe('leaving a store', () => {
  it('puts the basket back and says so', () => {
    panel.update(0, 'konbini', null);
    shop.take('cola');
    panel.update(null, null, null);
    expect(shop.basket.size).toBe(0);
    expect(tell.mock.lastCall?.[0][1]).toBe('Your basket went back on the shelves.');
  });

  it('closes the shelf or the till that is still open', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    tap(takes()[0]!);
    panel.update(null, null, null);
    expect([panel.open, shop.basket.size, shown('purse'), panel.prompt]).toEqual([false, 0, false, null]);
  });

  it('says nothing about an empty basket', () => {
    panel.update(0, 'konbini', null);
    panel.update(null, null, null);
    expect(tell).not.toHaveBeenCalled();
  });
});

describe('the dialog', () => {
  it('needs something in front of the player', () => {
    panel.update(0, 'konbini', null);
    panel.use();
    expect(panel.open).toBe(false);
    expect(on.opening).not.toHaveBeenCalled();
  });

  it('takes the keyboard while it is open and gives it back', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    expect(panel.open).toBe(true);
    expect(on.opening).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(takes()[0]);
    expect(on.closed).not.toHaveBeenCalled();
    element('shop-close').click();
    expect(panel.open).toBe(false);
    expect(on.closed).toHaveBeenCalledTimes(1);
  });

  it('closes on E, but not on a held one or with a modifier', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    press('KeyE', { repeat: true });
    press('KeyE', { ctrlKey: true });
    press('KeyW');
    expect(panel.open).toBe(true);
    press('KeyE');
    expect(panel.open).toBe(false);
  });

  it('gives way to the bag on B', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    press('KeyB');
    expect([panel.open, on.bag.mock.calls.length]).toEqual([false, 1]);
  });

  it('is not chosen from by the tap that opened it', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    takes()[0].dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(shop.basket.size).toBe(0);
    tap(takes()[0]);
    expect(shop.basket.size).toBe(1);
  });

  it('closes on a tap beside it', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    tap(dialog());
    expect(panel.open).toBe(false);
  });
});

describe('a shelf', () => {
  it('fills the basket and takes things back out of it', () => {
    panel.update(0, 'konbini', DRINKS);
    panel.use();
    expect(backs().every((b) => b.hidden)).toBe(true);
    takes()[0].click();
    takes()[0].click();
    expect(shop.basket.get('green-tea')).toBe(2);
    expect([backs()[0].hidden, backs()[0].textContent]).toEqual([false, '− 2']);
    expect(text('shop-note')).toBe('かご Basket2 · ¥346');
    backs()[0].click();
    backs()[0].focus();
    backs()[0].click();
    expect(on.sound.mock.calls.flat()).toEqual(['basket', 'basket', 'basket', 'basket']);
    expect(shop.basket.size).toBe(0);
    expect(backs()[0].hidden).toBe(true);
    // the button that had the focus is gone
    expect(document.activeElement).toBe(takes()[0]);
    element('shop-go').click();
    expect(panel.open).toBe(false);
  });
});

describe('the till', () => {
  const pay = (): HTMLButtonElement => element<HTMLButtonElement>('shop-go');

  it('has nothing to charge for an empty basket', () => {
    panel.update(0, 'konbini', TILL);
    panel.use();
    expect([pay().disabled, text('shop-note')]).toEqual([true, 'かごは空です。 Your basket is empty.']);
  });

  it('lists the basket, sells what is on the counter, and bags it all', () => {
    shop.take('green-tea');
    shop.take('green-tea');
    panel.update(0, 'konbini', TILL);
    panel.use();
    expect(text('shop-note')).toBe('2 items');
    takes()[0].click();
    const lines = [...dialog().querySelectorAll('.lines li')].map((li) => li.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('× 2¥346');
    expect(lines[1]).toContain('Fried chicken');
    expect(text('shop-go')).toBe('支払うPay ¥586');
    pay().click();
    expect(on.sound).toHaveBeenLastCalledWith('pay');
    expect([shop.purse, shop.basket.size]).toEqual([5000 - 586, 0]);
    expect([...shop.bag.values()]).toEqual([2, 1]);
    expect(text('shop-body')).toContain('¥4,414');
    pay().click();
    expect(panel.open).toBe(false);
    expect(text('purse-bag')).toBe('3');
  });

  it('sells all that a shop of a mall has, without a step to its shelves', () => {
    for (const kind of Object.keys(TRADES).filter((name) => name.startsWith('mall-'))) {
      shop.purse = 50000;
      const before = shop.bag.size;
      panel.update(7, kind, TILL);
      panel.use();
      expect(takes(), kind).toHaveLength(TRADES[kind].shelves[0].goods.length);
      takes()[0].click();
      pay().click();
      expect([shop.basket.size, shop.bag.size], kind).toEqual([0, before + 1]);
      dialog().close();
    }
  });

  it('speaks of one item, and sends the player to the cash machine when the purse is short', () => {
    shop.take('cola');
    panel.update(0, 'konbini', TILL);
    panel.use();
    expect(text('shop-note')).toBe('1 item');
    for (let i = 0; i < 30; i++) takes()[0].click();
    expect(pay().disabled).toBe(true);
    expect(text('shop-note')).toContain('Your wages are at the cash machine');
  });

  it('sends nobody to a cash machine that the shop does not have', () => {
    shop.spend(4900);
    shop.take('mug');
    panel.update(0, 'yen100', TILL);
    panel.use();
    expect(pay().disabled).toBe(true);
    expect(text('shop-note')).toContain('no cash machine here: put something back');
  });
});

describe('the cash machine', () => {
  const amounts = (): HTMLButtonElement[] => [...dialog().querySelectorAll<HTMLButtonElement>('.amounts button')];
  const go = (): HTMLButtonElement => element<HTMLButtonElement>('shop-go');

  it('has nothing for someone who has not worked, and says where to', () => {
    panel.update(0, 'konbini', ATM);
    panel.use();
    expect([...amounts(), go()].map((button) => button.disabled)).toEqual([true, true, true]);
    expect(text('shop-body')).toContain('Every convenience store is hiring');
    expect(document.activeElement).toBe(element('shop-close'));
  });

  it('pays out wages, as far as they go, and stays open', () => {
    shop.earn(27_300);
    panel.update(0, 'konbini', ATM);
    panel.use();
    expect(document.activeElement).toBe(go());
    go().click();
    go().click();
    expect(on.sound.mock.calls.flat()).toEqual(['pay', 'pay']);
    expect([shop.purse, shop.bank]).toEqual([25_000, 7300]);
    // ten thousand is more than is left now
    expect([go().disabled, document.activeElement === amounts()[0]]).toEqual([true, true]);
    amounts()[0].click();
    expect(text('shop-note')).toBe('お財布 Purse¥30,000');
    expect(amounts().map((button) => button.textContent)).toEqual(['¥5,000', 'All of it, ¥2,300']);
    amounts()[1].click();
    expect([shop.purse, shop.bank, panel.open]).toEqual([32_300, 0, true]);
  });
});

describe('the ticket machine of a restaurant', () => {
  const buy = (): HTMLButtonElement => element<HTMLButtonElement>('shop-go');
  const meals = (): HTMLButtonElement[] => [...dialog().querySelectorAll<HTMLButtonElement>('.machine button')];
  const picked = (): string[] => meals().map((button) => button.getAttribute('aria-pressed')!);

  beforeEach(() => {
    panel.update(3, 'ramen', MACHINE);
    expect(panel.prompt?.[1]).toBe('Buy a meal ticket');
    panel.use();
  });

  it('sells a ticket for the meal that is picked, and sends the player to a seat', () => {
    expect(meals()).toHaveLength(TRADES.ramen.meals!.length);
    expect([picked()[0], text('shop-go')]).toEqual(['true', '食券を買うBuy ticket ¥980']);
    tap(meals()[1]);
    expect(picked().slice(0, 2)).toEqual(['false', 'true']);
    expect([on.sound.mock.lastCall, text('shop-go')]).toEqual([['basket'], '食券を買うBuy ticket ¥1,080']);
    buy().click();
    expect(dining.buy.mock.calls).toEqual([[3, TRADES.ramen.meals![1]]]);
    expect([panel.open, shop.purse, on.sound.mock.lastCall]).toEqual([false, 3920, ['pay']]);
    expect(tell.mock.lastCall?.[0][1]).toBe('Take any seat with your ticket.');
  });

  it('sells none that the purse is short for', () => {
    shop.spend(4900);
    tap(meals()[1]);
    expect(buy().disabled).toBe(true);
    expect(text('shop-note')).toContain('Your wages are at the cash machine of any convenience store');
  });

  it('sells no second one before the first is eaten', () => {
    dialog().close();
    dining.owed.mockReturnValue(TRADES.ramen.meals![0]);
    panel.use();
    expect(meals()).toHaveLength(0);
    expect(text('shop-body')).toContain('You have a ticket for soy sauce ramen.');
    buy().click();
    expect([panel.open, dining.buy.mock.calls.length]).toEqual([false, 0]);
  });
});

it('leaves the seats of a restaurant to the dining', () => {
  panel.update(3, 'gyudon', at('stool-1', 'seat'));
  expect([panel.prompt, panel.use()]).toEqual([null, false]);
});

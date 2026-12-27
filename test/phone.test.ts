// @vitest-environment happy-dom
import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APARTMENTS, type Apartment } from '../src/apartments';
import { BagApp } from '../src/bagApp';
import { element } from '../src/dom';
import { Homes } from '../src/homes';
import { HomesApp } from '../src/homesApp';
import type { Words } from '../src/notices';
import { Phone, type PhoneApp } from '../src/phone';
import { Shop } from '../src/shop';
import type { TimeOfDay } from '../src/sky';
import { pageBody } from './canvas.fixture';

const [first, second] = APARTMENTS;
const storage = () => ({ getItem: () => null, setItem: () => {} });
const dialog = (): HTMLDialogElement => element<HTMLDialogElement>('phone');
const screen = (): HTMLElement => element('phone-screen');
const text = (): string => (screen().textContent ?? '').replace(/\s+/g, ' ').trim();
const bar = (): HTMLElement => element('phone-bar');
const buttons = (): HTMLButtonElement[] => [...screen().querySelectorAll('button')];
const button = (words: string): HTMLButtonElement => {
  const found = buttons().filter((b) => b.textContent?.includes(words));
  if (!found.length) throw new Error(`no button "${words}" among: ${buttons().map((b) => b.textContent)}`);
  return found.at(-1)!;
};
const press = (code: string): void => void dialog().dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));

let shop: Shop;
let homes: Homes;
let phone: Phone;
let time: TimeOfDay;
let at: { x: number; z: number };
let place: Words;
let on: {
  opening: ReturnType<typeof vi.fn<() => void>>;
  closed: ReturnType<typeof vi.fn<() => void>>;
  visit: ReturnType<typeof vi.fn<(home: Apartment) => void>>;
  movedOut: ReturnType<typeof vi.fn<(home: Apartment) => void>>;
};

beforeEach(() => {
  document.body.innerHTML = pageBody();
  time = 'night';
  // 300 m from the first apartment
  at = { x: first.x + 300, z: first.z };
  place = ['新宿', 'Shinjuku'];
  shop = new Shop(storage);
  homes = new Homes(APARTMENTS, shop, storage);
  on = { opening: vi.fn(), closed: vi.fn(), visit: vi.fn(), movedOut: vi.fn() };
  const bag = new BagApp(shop);
  const housing = new HomesApp(homes, shop, {
    player: () => at,
    whereabouts: () => 'Kabukicho',
    visit: on.visit,
    movedOut: on.movedOut,
  });
  const away: PhoneApp = { names: ['地図', 'Map'], icon: 'pin', colour: '#000', open: (it) => it.close() };
  phone = new Phone([housing, bag, away], bag, shop, { ...on, time: () => time, place: () => place });
});

describe('the phone', () => {
  it('has the hour, the place, the purse and the apps on its home screen', () => {
    expect(phone.isOpen).toBe(false);
    phone.takeOut();
    expect([phone.isOpen, on.opening.mock.calls.length, dialog().dataset.time]).toEqual([true, 1, 'night']);
    expect(text()).toBe('21:00新宿Shinjukuお財布Purse¥5,000住まいHomes持ち物Bag地図Map');
    expect(document.activeElement).toBe(button('Homes'));
    phone.close();
    time = 'day';
    phone.takeOut();
    expect([element('phone-time').textContent, dialog().dataset.time]).toEqual(['14:00', 'day']);
  });

  it('keeps up with the place while a train goes on', () => {
    phone.takeOut();
    place = ['渋谷', 'Shibuya'];
    phone.update();
    expect(text()).toContain('21:00渋谷Shibuyaお財布');
    // an app without anything that changes is left alone
    button('Bag').click();
    phone.update();
    expect(text()).toContain('Nothing in it yet.');
  });

  it('has a pictogram for each app and each shortcut', () => {
    phone.takeOut();
    const used = [...document.querySelectorAll('use')].map((use) => use.getAttribute('href')!.slice(1));
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((id) => !document.getElementById(id))).toEqual([]);
  });

  it('goes back by its bar: from an app to the home screen, and from there away', () => {
    phone.takeOut();
    button('Bag').click();
    expect([dialog().getAttribute('aria-label'), bar().getAttribute('aria-label')]).toEqual(['Bag', 'Home screen']);
    // there is nothing in the bag to press
    expect(document.activeElement).toBe(bar());
    bar().click();
    expect([dialog().getAttribute('aria-label'), bar().getAttribute('aria-label')]).toEqual(['Phone', 'Put the phone away']);
    bar().click();
    expect([phone.isOpen, on.closed.mock.calls.length]).toEqual([false, 1]);
  });

  it('is put away on P and E, and on B turns to the bag first', () => {
    for (const key of ['KeyP', 'KeyE']) {
      phone.takeOut();
      press(key);
      expect(phone.isOpen).toBe(false);
    }
    phone.takeOut();
    press('KeyB');
    expect([phone.isOpen, dialog().getAttribute('aria-label')]).toEqual([true, 'Bag']);
    press('KeyB');
    expect(phone.isOpen).toBe(false);
  });

  it('can be put away by an app', () => {
    phone.takeOut();
    button('Map').click();
    expect(phone.isOpen).toBe(false);
  });
});

describe('the bag', () => {
  it('says when it is empty', () => {
    phone.takeOut('bag');
    expect(text()).toContain('Nothing in it yet.');
  });

  it('shows what was bought, without prices', () => {
    shop.take('cola');
    shop.take('cola');
    shop.pay();
    phone.takeOut('bag');
    expect(text()).toBe('持ち物Bagレジ袋Bought in the stores2コーラCola× 2');
    expect(screen().querySelector('.bag svg')).not.toBeNull();
  });
});

describe('homes', () => {
  const open = (): void => {
    phone.takeOut();
    button('Homes').click();
  };
  const rent = (home: Apartment): void => {
    shop.earn(home.rent);
    shop.withdraw(home.rent);
    homes.rent(home);
  };

  it('has a photo of every apartment', () => {
    expect(APARTMENTS.filter(({ id }) => !existsSync(`src/photos/${id}.jpg`))).toEqual([]);
    rent(first);
    open();
    const photos = [...screen().querySelectorAll<HTMLElement>('.mine button, .free i')].map((node) => node.style.backgroundImage);
    expect(photos).toHaveLength(APARTMENTS.length);
    expect(photos[0]).toContain(`${first.id}.jpg`);
  });

  it('lists what is for rent, the nearest first, when nothing is the player’s', () => {
    open();
    expect(text()).toContain('Nothing rented yet.');
    const rows = buttons().map((b) => b.textContent);
    expect(rows).toHaveLength(APARTMENTS.length);
    expect(rows[0]).toContain('¥98,000歌舞伎町ハイツ 1303Studio · Kabukicho · 300\u00a0m');
  });

  it('leads to the door of one for rent, and says what it costs', () => {
    open();
    button(first.nameJa).click();
    for (const said of ['Kabukicho Heights, apartment 1303', '¥98,000one payment', 'Studio, 26\u00a0m²', '13th', 'You have ¥5,000'])
      expect(screen().textContent).toContain(said);
    expect(screen().querySelector('.plan svg')).not.toBeNull();
    button('Go to the door').click();
    expect([phone.isOpen, on.visit.mock.calls]).toEqual([false, [[first]]]);
  });

  it('leads up into the player’s own, and goes back to the list', () => {
    rent(first);
    open();
    button(first.nameJa).click();
    expect(text()).toContain('¥98,000paid');
    screen().querySelector<HTMLElement>('.back')!.click();
    expect(text()).toContain('Your homes1');
    button(first.nameJa).click();
    button('Go in').click();
    expect(on.visit).toHaveBeenCalledWith(first);
  });

  it('asks before moving out, with the page behind out of reach', () => {
    rent(first);
    rent(second);
    open();
    button(first.nameJa).click();
    const out = button('Move out');
    out.click();
    expect(text()).toContain('The rent is not paid back. Renting it again costs ¥98,000.');
    expect(screen().querySelector<HTMLElement>('.bar')!.inert).toBe(true);
    expect(document.activeElement).toBe(button('Keep it'));
    button('Keep it').click();
    expect([homes.isRented(first), document.activeElement === out, screen().querySelector('.ask')]).toEqual([true, true, null]);
    expect(screen().querySelector<HTMLElement>('.bar')!.inert).toBe(false);
    out.click();
    const purse = shop.purse;
    button('Move out').click();
    expect([homes.isRented(first), homes.isRented(second), shop.purse]).toEqual([false, true, purse]);
    expect(on.movedOut).toHaveBeenCalledWith(first);
    expect(text()).toContain('Your homes1');
  });

  it('keeps the distances up to date, in the same order', () => {
    rent(second);
    open();
    const rows = (): string[] => buttons().map((b) => b.textContent ?? '');
    const names = (): string[] => rows().map((row) => row.replace(/[\d.]+\u00a0k?m/, ''));
    const before = names();
    at = { x: first.x + 2000, z: first.z };
    phone.update();
    expect(rows()[1]).toContain('Kabukicho · 2.0\u00a0km');
    expect(names()).toEqual(before);
    button(first.nameJa).click();
    at = { x: first.x + 40, z: first.z };
    phone.update();
    expect(text()).toContain('Kabukicho, 40 m away');
  });

  it('knows the one the player is in', () => {
    rent(first);
    homes.enter(first);
    open();
    expect(text()).toContain('You are here');
    button(first.nameJa).click();
    expect(button('Go in').disabled).toBe(true);
    expect(text()).toContain('Kabukicho, you are here');
  });
});

// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalogue, Restaurant, Station } from '../src/catalogue';
import { Collection } from '../src/collection';
import { element } from '../src/dom';
import { Gallery } from '../src/gallery';
import { BEEF_BOWLS, RAMEN } from '../src/meals';
import type { District, Landmark, RailLine } from '../src/world';
import { pageBody } from './canvas.fixture';

const district = (id: string, name: string, nameJa: string): District => ({ id, code: 'XX', name, nameJa, box: [0, 0, 1, 1] });
const sight = (id: string, districtId: string, name: string, nameJa: string): Landmark => ({
  ...{ id, district: districtId, name, nameJa, x: 0, z: 0, height: 10 },
  spawn: [0, 0, 0],
});
const GREEN: RailLine = { code: 'JY', name: 'Yamanote Line', nameJa: '山手線', color: '#9acd32' };
const RED: RailLine = { code: 'M', name: 'Marunouchi Line', nameJa: '丸ノ内線', color: '#f62e36' };
const entrance = (code: string): Landmark => sight(code.toLowerCase(), 'north', code, '駅');
const station = (name: string, nameJa: string, ...parts: Station['parts']): Station => ({
  ...{ name, nameJa, parts },
  stops: parts.map(({ code, line }) => ({ code, line, entrance: entrance(code) })),
});
const restaurant = (name: string, address: string, districtId: string, meals = RAMEN): Restaurant => ({
  ...{ address, district: districtId, area: { name: 'Lane', nameJa: '小路' }, meals },
  site: { kind: 'ramen', name, x: 0, z: 0, yaw: 0 },
});
const all: Catalogue = {
  districts: [district('north', 'Shinjuku', '新宿'), district('middle', 'Harajuku', '原宿'), district('south', 'Shibuya', '渋谷')],
  sights: [
    sight('park', 'north', 'Park', '公園'),
    sight('tower', 'north', 'Tower', '塔'),
    sight('crossing', 'south', 'Crossing', '交差点'),
  ],
  lines: [GREEN, RED],
  stations: [
    station('Yoyogi', '代々木', { id: 'yoyogi', code: 'JY18', line: GREEN }),
    station('Shinjuku', '新宿', { id: 'shinjuku', code: 'JY17', line: GREEN }, { id: 'metro', code: 'M08', line: RED }),
  ],
  restaurants: [
    restaurant('麺屋', '1,1', 'north'),
    restaurant('<b>牛</b>', '2,2', 'north', BEEF_BOWLS),
    restaurant('渋麺', '3,3', 'south'),
  ],
};

const on = {
  opening: vi.fn<() => void>(),
  closed: vi.fn<() => void>(),
  district: vi.fn<() => string>(),
  travel: vi.fn<(landmark: Landmark) => void>(),
  goToStore: vi.fn<(site: Restaurant['site']) => void>(),
};
const url = vi.fn<(id: string) => Promise<string | null>>();
let collection: Collection;
let gallery: Gallery;
beforeEach(() => {
  vi.clearAllMocks();
  on.district.mockReturnValue('north');
  url.mockImplementation(async (id) => `blob:${id}`);
  document.body.innerHTML = pageBody();
  const kept = new Map<string, string>();
  collection = new Collection(() => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) }));
  gallery = new Gallery(all, collection, { url }, on);
});

const entries = (): HTMLButtonElement[] => [...element('gallery-entries').querySelectorAll('button')];
const labels = (): (string | null)[] => entries().map((entry) => entry.getAttribute('aria-label'));
const tab = (number: number): HTMLButtonElement => element('gallery-tabs').querySelectorAll('button')[number];
const page = (): string => element('gallery-page').textContent!.replace(/\s+/g, ' ');
const entry = element.bind(null, 'gallery-entry') as () => HTMLDialogElement;

describe('the gallery', () => {
  it('takes the controls over while it is open, and gives them back', () => {
    gallery.show();
    expect(gallery.open).toBe(true);
    expect(on.opening).toHaveBeenCalledOnce();
    element('gallery-close').click();
    expect(gallery.open).toBe(false);
    expect(on.closed).toHaveBeenCalledOnce();
  });

  it('says how much there is of each kind, and of it all', () => {
    collection.see('tower', 'night');
    collection.pass('metro', 'in');
    collection.enter('1,1');
    collection.enter('1,1');
    gallery.show();
    expect([0, 1, 2].map((i) => tab(i).textContent)).toEqual(['Landmarks1/3', 'Stations1/2', 'Restaurants1/3']);
    expect(element('gallery-share').textContent).toBe('37%');
  });

  it('is not complete before the last of it, nor empty after the first', () => {
    const many = { ...all, sights: Array.from({ length: 400 }, (_, i) => sight(`s${i}`, 'north', `S${i}`, '所')) };
    gallery = new Gallery(many, collection, { url }, on);
    collection.see('s0', 'day');
    gallery.show();
    expect(element('gallery-share').textContent).toBe('1%');
    for (const { id } of many.sights) collection.see(id, 'day');
    gallery.show();
    expect(element('gallery-share').textContent).toBe('98%');
    for (const id of ['yoyogi', 'metro']) collection.pass(id, 'in');
    for (const address of ['1,1', '2,2']) collection.enter(address);
    gallery.show();
    expect(element('gallery-share').textContent).toBe('99%');
    collection.enter('3,3');
    gallery.show();
    expect(element('gallery-share').textContent).toBe('100%');
  });
});

describe('the landmarks', () => {
  it('are those of the district the player is in, those they have been to first, with their photo', async () => {
    collection.see('tower', 'night');
    gallery.show();
    expect(page()).toContain('新宿 Shinjuku 1/2');
    expect(labels()).toEqual(['Tower', 'Park, not visited yet']);
    await vi.waitFor(() => expect(entries()[0].innerHTML).toContain('blob:tower'));
    expect(url.mock.calls).toEqual([['tower']]);
  });

  it('are turned over by district, round and round, without those that have none', () => {
    on.district.mockReturnValue('middle');
    gallery.show();
    expect(page()).toContain('Shinjuku');
    element('gallery-next').click();
    expect(page()).toContain('Shibuya');
    element('gallery-next').click();
    expect(page()).toContain('Shinjuku');
    element('gallery-back').click();
    expect(page()).toContain('Shibuya');
  });

  it('open to tell of the first visit, and take one there', () => {
    collection.see('tower', 'night', new Date(2027, 0, 31));
    gallery.show();
    entries()[0].click();
    expect(entry().open).toBe(true);
    expect(entry().getAttribute('aria-label')).toBe('Tower');
    expect(entry().textContent).toContain('31 Jan 2027, at night');
    entry().querySelector<HTMLButtonElement>('.go')!.click();
    expect(on.travel).toHaveBeenCalledExactlyOnceWith(all.sights[1]);
    expect([entry().open, gallery.open]).toEqual([false, false]);
    expect(on.closed).toHaveBeenCalledBefore(on.travel);
  });

  it('are still there without a photo, where the browser kept none', async () => {
    url.mockResolvedValue(null);
    collection.see('tower', 'day');
    gallery.show();
    await vi.waitFor(() => expect(url).toHaveBeenCalled());
    expect(labels()[0]).toBe('Tower');
    expect(entries()[0].innerHTML).not.toContain('url(');
  });
});

describe('the stations', () => {
  beforeEach(() => {
    collection.pass('shinjuku', 'in');
    collection.pass('metro', 'in');
    collection.pass('metro', 'out');
    gallery.show();
    tab(1).click();
  });

  it('have all gates of a name on one ticket', () => {
    expect(tab(1).getAttribute('aria-pressed')).toBe('true');
    expect(tab(0).getAttribute('aria-pressed')).toBe('false');
    expect(page()).toContain('All lines 1/2');
    expect(element('gallery-page').querySelector('b')!.lang).toBe('');
    expect(labels()).toEqual(['Shinjuku, 2 times in, once out', 'Yoyogi, not used yet']);
  });

  it('are turned over by line', () => {
    element('gallery-next').click();
    expect(page()).toContain('Yamanote Line');
    expect(element('gallery-page').querySelector('b')!.lang).toBe('ja');
    expect(entries()).toHaveLength(2);
    element('gallery-next').click();
    expect(page()).toContain('Marunouchi Line');
    expect(labels()).toEqual(['Shinjuku, 2 times in, once out']);
  });

  it('have the ticket of the line whose page it is, and take one to its entrance', () => {
    expect(entries()[0].textContent).toContain('山手線 JY17');
    element('gallery-back').click();
    expect(page()).toContain('Marunouchi Line');
    expect(entries()[0].textContent).toContain('丸ノ内線 M08');
    entries()[0].click();
    expect(entry().textContent).toContain('丸ノ内線 M08');
    expect(entry().querySelectorAll('td')).toHaveLength(6);
    entry().querySelector<HTMLButtonElement>('.go')!.click();
    expect(on.travel).toHaveBeenCalledExactlyOnceWith(entrance('M08'));
  });

  it('open to tell the gates apart, and take one there', () => {
    entries()[0].click();
    const rows = [...entry().querySelectorAll('tr')].map((row) => [...row.cells].map((cell) => cell.textContent!.trim()));
    expect(rows.slice(1)).toEqual([
      ['JY17 Yamanote Line', '1', '0'],
      ['M08 Marunouchi Line', '1', '1'],
    ]);
    entry().querySelector<HTMLButtonElement>('.go')!.click();
    expect(on.travel).toHaveBeenCalledWith(entrance('JY17'));
  });
});

it('has names as they are written, whatever is in them', () => {
  const line: RailLine = { code: '<i>Q</i>', name: '<i>Line</i>', nameJa: '<i>線</i>', color: '#123456' };
  const [meal] = RAMEN;
  const odd: Catalogue = {
    ...all,
    lines: [line],
    stations: [station('<i>Odd</i>', '<i>駅</i>', { id: 'odd', code: '<i>1</i>', line })],
    restaurants: [restaurant('麺屋', '1,1', 'north', [{ ...meal, names: ['汁', '"<i>Soup</i>"', '湯'] }])],
  };
  gallery = new Gallery(odd, collection, { url }, on);
  gallery.show();
  tab(1).click();
  expect(element('gallery-entries').textContent).toContain('<i>線</i> <i>1</i>');
  entries()[0].click();
  expect(entry().textContent).toContain('<i>1</i> <i>Line</i>');
  expect(entry().textContent).toContain('<i>Odd</i>');
  tab(2).click();
  entries()[0].click();
  expect(entry().textContent).toContain('"<i>Soup</i>"');
});

describe('the restaurants', () => {
  beforeEach(() => {
    collection.enter('2,2');
    collection.eat('2,2', BEEF_BOWLS[0].id);
    collection.eat('2,2', BEEF_BOWLS[0].id);
    gallery.show();
    tab(2).click();
  });

  it('are those of a district that has some, by visits', () => {
    expect(labels()).toEqual(['<b>牛</b>, once', '麺屋, not visited yet']);
    expect(element('gallery-entries').querySelector('b b')).toBeNull();
    element('gallery-next').click();
    expect(page()).toContain('Shibuya');
    element('gallery-next').click();
    expect(page()).toContain('Shinjuku');
  });

  it('have a strip with each dish and how often it was eaten anywhere', () => {
    const dishes = [...element('gallery-dishes').querySelectorAll('[title]')].map((dish) => [
      dish.getAttribute('title'),
      dish.textContent!.trim(),
    ]);
    expect(dishes).toHaveLength(RAMEN.length + BEEF_BOWLS.length);
    expect(dishes).toContainEqual([BEEF_BOWLS[0].names[1], '×2']);
    expect(dishes).toContainEqual([RAMEN[0].names[1], '×0']);
    tab(0).click();
    expect(element('gallery-dishes').hidden).toBe(true);
  });

  it('open to tell of every dish they have, and take one there', () => {
    entries()[0].click();
    expect(entry().textContent).toContain('1 visit');
    expect([...entry().querySelectorAll('li')].map((dish) => dish.querySelector('b')!.textContent)).toEqual(
      BEEF_BOWLS.map((_, i) => (i ? '×0' : '×2')),
    );
    entry().querySelector<HTMLButtonElement>('.go')!.click();
    expect(on.goToStore).toHaveBeenCalledExactlyOnceWith(all.restaurants[1].site);
  });

  it('close to the page they were opened from', () => {
    entries()[1].click();
    entry().querySelector<HTMLButtonElement>('.close')!.click();
    expect([entry().open, gallery.open]).toEqual([false, true]);
    expect(labels()).toHaveLength(2);
    expect(on.closed).not.toHaveBeenCalled();
  });
});

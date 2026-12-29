// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap } from '../src/cityMap';
import { APARTMENTS, type Apartment } from '../src/apartments';
import { element } from '../src/dom';
import { PlacesPanel } from '../src/placesPanel';
import type { BikeStation, District, Landmark, StoreSite, WorldData } from '../src/world';
import { fakeCanvas, pageBody } from './canvas.fixture';

const district = (id: string, code: string, name: string, nameJa: string, north: number, south: number): District => ({
  id,
  code,
  name,
  nameJa,
  box: [-1000, north, 1000, south],
});

const place = (districtId: string, name: string, nameJa: string, x: number, z: number): Landmark => ({
  id: name,
  district: districtId,
  name,
  nameJa,
  x,
  z,
  spawn: [x, z, 0],
  height: 10,
});

const data: WorldData = {
  bounds: { minX: -1000, maxX: 1000, minZ: -2000, maxZ: 3000 },
  attribution: ['Map data one', 'Survey two'],
  tiles: { size: 500, names: [] },
  districts: [
    district('north', 'SJ', 'Shinjuku', '新宿', -2000, -500),
    district('middle', 'HR', 'Harajuku', '原宿', -500, 800),
    district('south', 'SB', 'Shibuya', '渋谷', 800, 3000),
  ],
  landmarks: [
    place('north', 'Gate', '門', 0, -900),
    place('middle', 'Shrine', '社', -200, 100),
    place('south', 'Crossing', '交差点', 0, 1500),
    place('north', 'Tower', '塔', 300, -1000),
    place('south', 'Statue', '像', 20, 1530),
  ],
  // on the northern side of the border, and reaching over it
  areas: [{ name: 'Border', nameJa: '境', x: 0, z: -520, r: 100 }],
  streets: [],
  signs: [],
  boards: [],
  props: { tree: [], lamp: [], vending: [], signal: [], signal_ped: [] },
  walks: [],
  busy: [],
  traffic: { lanes: [], groups: [], signals: [], crossings: [], pedSignals: [] },
  stores: { kinds: {}, sites: [] },
  bikes: [],
  apartments: [],
};
const picture = { width: 1000, height: 2500 } as ImageBitmap;
const map = new CityMap([{ bounds: data.bounds, tiles: [data.bounds], picture }]);

const at = (x: number, z: number, facing = 0): Parameters<PlacesPanel['show']>[0] => ({ x, z, facing, bike: null });
const canvas = (): HTMLCanvasElement => element<HTMLCanvasElement>('overview');
const tabs = (): HTMLButtonElement[] => [...element('districts').querySelectorAll('button')];
const rows = (): HTMLButtonElement[] => [...element('place-list').querySelectorAll('button')];
const listed = (): (string | null)[][] => rows().map((row) => [...row.children].map((part) => part.textContent));
const names = (): (string | null)[] => rows().map((row) => row.querySelector('.en')!.textContent);
const selected = (): string[] => tabs().map((tab) => tab.getAttribute('aria-selected')!);
const marked = (): number[] => tabs().flatMap((tab, i) => (tab.querySelector('.here') ? [i] : []));

/** A key pressed where the keyboard is. */
function press(code: string, more: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...more });
  document.activeElement!.dispatchEvent(event);
  return event;
}

let canvases: ReturnType<typeof fakeCanvas>;
let travel: ReturnType<typeof vi.fn<(landmark: Landmark) => void>>;
let visit: ReturnType<typeof vi.fn<(home: Apartment) => void>>;
let cycle: ReturnType<typeof vi.fn<(station: BikeStation) => void>>;
let shop: ReturnType<typeof vi.fn<(store: StoreSite) => void>>;
let panel: PlacesPanel;
/** The size the map's canvas has on screen, and a change of it as the browser reports one. */
let size: { width: number; height: number };
let resize: (width: number, height: number) => void;

beforeEach(() => {
  document.body.innerHTML = pageBody();
  canvases = fakeCanvas();
  size = { width: 400, height: 300 };
  Object.defineProperties(canvas(), { clientWidth: { get: () => size.width }, clientHeight: { get: () => size.height } });
  // happy-dom's never reports anything
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly report: () => void) {}
      observe(target: Element): void {
        resize = (width, height) => {
          size = { width, height };
          if (target === canvas()) this.report();
        };
      }
    },
  );
  travel = vi.fn();
  visit = vi.fn();
  cycle = vi.fn();
  shop = vi.fn();
  // the map is where it goes at once
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  panel = new PlacesPanel(data, map, { isRented: () => false }, { travel, visit, cycle, shop });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the tabs of the places panel', () => {
  it('are a stop on the line for each district', () => {
    expect(tabs().map((tab) => [...tab.children].map((part) => part.textContent))).toEqual([
      ['SJ', '新宿', 'Shinjuku'],
      ['HR', '原宿', 'Harajuku'],
      ['SB', '渋谷', 'Shibuya'],
    ]);
    expect(tabs().map((tab) => [tab.type, tab.getAttribute('role'), tab.getAttribute('aria-controls')])).toEqual(
      Array(3).fill(['button', 'tab', 'district-panel']),
    );
  });

  it('open on the district the player is in, which is marked and has the keyboard', () => {
    expect(panel.open).toBe(false);
    panel.show(at(0, 100));
    expect(panel.open).toBe(true);
    expect(selected()).toEqual(['false', 'true', 'false']);
    expect(marked()).toEqual([1]);
    expect(tabs()[1].querySelector('.here')!.textContent).toBe('現在地 Here');
    expect(document.activeElement).toBe(tabs()[1]);
    // the line is one stop of the Tab key
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    expect(element('district-panel').getAttribute('aria-labelledby')).toBe(tabs()[1].id);
    expect(names()).toEqual(['Shrine']);
  });

  it('go by the district the street plate names, which near a border is that of the area', () => {
    panel.show(at(0, -460));
    expect(marked()).toEqual([0]);
    expect(names()).toEqual(['Gate', 'Tower']);
  });

  it('show the places of the one clicked, the mark staying where the player is', () => {
    panel.show(at(0, 100));
    tabs()[2].click();
    expect(selected()).toEqual(['false', 'false', 'true']);
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([-1, -1, 0]);
    expect(element('district-panel').getAttribute('aria-labelledby')).toBe(tabs()[2].id);
    expect(names()).toEqual(['Crossing', 'Statue']);
    expect(marked()).toEqual([1]);
  });

  it('are moved along with the arrow keys, round from either end', () => {
    panel.show(at(0, -900));
    const along = (code: string): [number, string[]] => {
      expect(press(code).defaultPrevented).toBe(true);
      return [tabs().indexOf(document.activeElement as HTMLButtonElement), names() as string[]];
    };
    expect(along('ArrowLeft')).toEqual([2, ['Crossing', 'Statue']]);
    expect(along('ArrowRight')).toEqual([0, ['Gate', 'Tower']]);
    expect(along('ArrowRight')).toEqual([1, ['Shrine']]);
    expect(press('ArrowDown').defaultPrevented).toBe(false);
    expect(selected()).toEqual(['false', 'true', 'false']);
  });

  it('move the mark when the panel is opened somewhere else', () => {
    panel.show(at(0, -900));
    panel.close();
    panel.show(at(0, 1500));
    expect(marked()).toEqual([2]);
    expect(element('districts').querySelectorAll('.here')).toHaveLength(1);
  });
});

describe('the list of places', () => {
  it('shows both ends of a walk with distances along the route and takes the player to the other district', () => {
    const guide = structuredClone(data);
    guide.districts[1].route = {
      name: 'Gate → Crossing',
      caption: 'Walking distance from Gate',
      points: [0, -900, -200, 100, 0, 1500],
      stops: [
        { id: 'Gate', label: 'SJ', metres: 0 },
        { id: 'Shrine', label: '1', metres: 1020 },
        { id: 'Crossing', label: 'SB', metres: 2434 },
      ],
    };
    const walk = new PlacesPanel(guide, map, { isRented: () => false }, { travel, visit, cycle, shop });
    walk.show(at(-200, 100));
    expect(listed()).toEqual([
      ['SJ', '門', 'Gate', '0 m'],
      ['1', '社', 'Shrine', '1.02 km'],
      ['SB', '交差点', 'Crossing', '2.43 km'],
    ]);
    expect(canvas().getAttribute('aria-label')).toContain('Walking distance from Gate');
    expect(element('place-list').querySelector('.off-route')).toBeNull();
    expect([...element('place-list').querySelectorAll('.terminus')].map((mark) => mark.textContent)).toEqual(['SJ', 'SB']);
    rows()[2].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(guide.landmarks[2]);

    // Picking the start on the route looks down the street. The ordinary tab still faces the gate.
    walk.show(at(0, 1500));
    expect(element('route-note').hidden).toBe(true);
    tabs()[1].click();
    expect(element('route-note').hidden).toBe(false);
    expect(element('route-note').textContent).toBe('Gate → CrossingWalking distance from Gate');
    rows()[0].click();
    const down = [0, -900, Math.atan2(200, -1000)];
    expect(travel.mock.lastCall![0].spawn).toEqual(down);
    walk.show(at(0, -900));
    // the same from the map
    const fromMap = (): void => {
      canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
      element('spot').querySelector('button')!.click();
    };
    travel.mockClear();
    tabs()[1].click();
    element('map-me').click();
    fromMap();
    expect(travel.mock.lastCall![0].spawn).toEqual(down);
    walk.show(at(0, -900));
    fromMap();
    expect(travel.mock.lastCall![0].spawn).toEqual([0, -900, 0]);
    walk.show(at(0, -900));
    rows()[0].click();
    expect(travel.mock.lastCall![0].spawn).toEqual([0, -900, 0]);
  });

  it("faces a district's own sight where its walk starts, and not the street", () => {
    const guide = structuredClone(data);
    const points = [0, -900, 0, -1000];
    guide.districts[0].route = { name: 'Walk', caption: '', points, stops: [{ id: 'Gate', label: '1', metres: 0 }] };
    guide.landmarks[0].spawn = [0, -900, 2];
    new PlacesPanel(guide, map, { isRented: () => false }, { travel, visit, cycle, shop }).show(at(0, -800));
    rows()[0].click();
    expect(travel.mock.lastCall![0].spawn).toEqual([0, -900, 2]);
  });

  it('goes on after a walk with the places beside it, and about how far from its start one has to go to arrive there', () => {
    const guide = structuredClone(data);
    const points = [0, -900, 0, 0, 200, 0, 200, -1100];
    guide.districts[0].route = { name: 'Walk', caption: '', points, stops: [{ id: 'Gate', label: '1', metres: 0 }] };
    const beside = (name: string, x: number, z: number, spawn: Landmark['spawn']) => ({ ...place('north', name, name, x, z), spawn });
    // both are seen from further along the walk than they stand
    guide.landmarks = [guide.landmarks[0], beside('Tower', 300, -1000, [260, -400, 0]), beside('Pond', -40, -700, [-52, -538, 0])];
    new PlacesPanel(guide, map, { isRented: () => false }, { travel, visit, cycle, shop }).show(at(0, -800));
    expect(rows().map((row) => row.querySelector('.distance')!.textContent)).toEqual(['0 m', 'about 1.6 km', 'about 410 m']);
    const divider = element('place-list').querySelector('.off-route')!;
    expect(divider.textContent).toContain('Estimate from walk start');
    expect(divider.nextElementSibling?.querySelector('button')).toBe(rows()[1]);
    expect(element('place-list').querySelector('.terminus')).toBeNull();
    rows()[0].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(guide.landmarks[0]);
  });

  it('numbers them and says how far each is, in metres or kilometres', () => {
    panel.show(at(0, -800));
    expect(listed()).toEqual([
      ['1', '門', 'Gate', '100 m'],
      ['2', '塔', 'Tower', '361 m'],
    ]);
    expect(rows()[0].querySelector<HTMLElement>('.ja')!.lang).toBe('ja');
    tabs()[2].click();
    expect(rows().map((row) => row.querySelector('.distance')!.textContent)).toEqual(['2.3 km', '2.3 km']);
  });

  it('takes the player to the place they pick', () => {
    panel.show(at(0, 0));
    tabs()[2].click();
    rows()[1].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(data.landmarks[4]);
    expect(panel.open).toBe(false);
  });

  it('has its row of districts moved along by a mouse wheel, which turns only one way', () => {
    panel.show(at(0, 0));
    const line = element('districts');
    line.dispatchEvent(new WheelEvent('wheel', { deltaY: 90 }));
    expect(line.scrollLeft).toBe(90);
    // a wheel or a finger that goes sideways moves it by itself
    line.dispatchEvent(new WheelEvent('wheel', { deltaX: 40, deltaY: 5 }));
    expect(line.scrollLeft).toBe(90);
  });

  it('is back at its top when another district is chosen', () => {
    panel.show(at(0, 0));
    element('place-list').scrollTop = 40;
    tabs()[0].click();
    expect(element('place-list').scrollTop).toBe(0);
  });
});

describe('the places panel', () => {
  it('credits the data', () => {
    expect([...element('attribution').children].map((line) => line.textContent)).toEqual(['Map data one', 'Survey two']);
  });

  it('closes on its button and on the key that opened it, which the game then does not see', () => {
    const game = vi.fn();
    window.addEventListener('keydown', game);
    panel.show(at(0, 0));
    element('places-close').click();
    expect(panel.open).toBe(false);

    panel.show(at(0, 0));
    press('KeyW');
    press('KeyM', { repeat: true });
    expect(panel.open).toBe(true);
    expect(game).toHaveBeenCalledTimes(2);
    press('KeyM');
    expect(panel.open).toBe(false);
    expect(game).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', game);
  });
});

describe('the apartments', () => {
  const [free, mine]: Apartment[] = [
    { ...APARTMENTS[0], x: 0, z: 1800 },
    { ...APARTMENTS[1], x: 60, z: 1700 },
  ];
  beforeEach(() => {
    element('districts').replaceChildren();
    panel = new PlacesPanel(
      { ...data, apartments: [free, mine] },
      map,
      { isRented: (home) => home === mine },
      { travel, visit, cycle, shop },
    );
    panel.show(at(0, 1500));
  });

  it('come after the landmarks of their district, and are houses on its map', () => {
    expect(names()).toEqual(['Crossing', 'Statue', 'For rent · ¥98,000 a month', 'Your home · go in']);
    expect(rows().map((row) => row.parentElement!.className)).toEqual(['', '', 'home', 'home rented']);
    expect(listed()[2].slice(1)).toEqual([`${free.nameJa} 1303`, 'For rent · ¥98,000 a month', '300 m']);
    const fills = canvases.of(canvas()).of('fill');
    expect(fills.some((call) => call.fillStyle === '#8fc31f') && fills.some((call) => call.fillStyle === '#d9553a')).toBe(true);
    tabs()[0].click();
    expect(names()).toEqual(['Gate', 'Tower']);
  });

  it.each([1500, -900])('are kept clear of the numbers of the places by them, seen from z = %i', (z) => {
    size = { width: 322, height: 185 };
    element('districts').replaceChildren();
    // on the very spot of the first landmark
    panel = new PlacesPanel(
      { ...data, apartments: [{ ...free, x: 0, z: 1500 }] },
      map,
      { isRented: () => false },
      { travel, visit, cycle, shop },
    );
    panel.show(at(0, z));
    canvases.of(canvas()).calls.length = 0;
    tabs()[2].click();
    const { calls } = canvases.of(canvas());
    const painted = calls.findIndex((c) => c.op === 'fill' && c.fillStyle === '#d9553a');
    // a house is begun at its ridge, 8.5 px over its middle
    const [x, ridge] = calls
      .slice(0, painted)
      .filter((c) => c.op === 'moveTo')
      .at(-1)!.at;
    const numbers = canvases
      .of(canvas())
      .of('arc')
      .filter((c) => c.args[2] === 9.5);
    expect(numbers).toHaveLength(2);
    for (const { at: number } of numbers) expect(Math.hypot(number[0] - x, number[1] - (ridge + 8.5))).toBeGreaterThanOrEqual(18);
  });

  it('are visited, not travelled to as a landmark', () => {
    rows()[3].click();
    expect(panel.open).toBe(false);
    expect(visit.mock.calls).toEqual([[mine]]);
    expect(travel).not.toHaveBeenCalled();
  });
});

describe('the bike stations', () => {
  const bikes: BikeStation[] = [
    { service: 'docomo', name: '役所', x: 0, z: -1000, yaw: 0, docks: 4, bikes: 2 },
    { service: 'hello', name: '公園', x: 300, z: -900, yaw: 0, docks: 4, bikes: 2 },
    { service: 'docomo', name: '駅前', x: 0, z: 1600, yaw: 0, docks: 4, bikes: 2 },
    { service: 'docomo', name: '北口', x: 0, z: 900, yaw: 0, docks: 4, bikes: 2 },
  ];
  beforeEach(() => {
    element('districts').replaceChildren();
    panel = new PlacesPanel({ ...data, bikes }, map, { isRented: () => false }, { travel, visit, cycle, shop });
    panel.show(at(200, -900));
  });

  it('are led by the nearest, before the landmarks', () => {
    expect(listed()[0].slice(1)).toEqual(['公園', 'Rental bikes · HELLO CYCLING', '100 m']);
    expect(names().slice(1)).toEqual(['Gate', 'Tower']);
    rows()[0].click();
    expect(panel.open).toBe(false);
    expect(cycle.mock.calls).toEqual([[bikes[1]]]);
  });

  it('are led by the one nearest the first landmark in a district the player is not in', () => {
    tabs()[2].click();
    // not 北口, which is nearer to the player
    expect(listed()[0].slice(1)).toEqual(['駅前', 'Rental bikes · Docomo Bike Share', '2.5 km']);
  });

  it('are led by the nearest over a border too', () => {
    // in the area of the north, a little south of its border
    const south: BikeStation = { service: 'docomo', name: '境', x: 0, z: -480, yaw: 0, docks: 4, bikes: 2 };
    element('districts').replaceChildren();
    panel = new PlacesPanel({ ...data, bikes: [...bikes, south] }, map, { isRented: () => false }, { travel, visit, cycle, shop });
    panel.show(at(0, -490));
    expect(selected()[0]).toBe('true');
    expect(listed()[0].slice(1)).toEqual(['境', 'Rental bikes · Docomo Bike Share', '10 m']);
    // and on the map as well, with the larger diamond: its top is 8 px over the station
    const { args, at: corner } = canvases.of(canvas()).of('drawImage').at(-1)!;
    const [left, top, width, height] = [...corner, ...(args.slice(3) as number[])];
    const { minX, maxX, minZ, maxZ } = data.bounds;
    const x = left + ((south.x - minX) / (maxX - minX)) * width;
    const y = top + ((south.z - minZ) / (maxZ - minZ)) * height;
    const tops = canvases.of(canvas()).of('moveTo');
    expect(tops.map((c) => c.args)).toContainEqual([expect.closeTo(x), expect.closeTo(y - 8)]);
    expect(y).toBeLessThan(size.height);
  });

  it('are led by one over the border where none of the district takes the bike back', () => {
    element('districts').replaceChildren();
    const [, hello, docomo] = bikes;
    panel = new PlacesPanel({ ...data, bikes: [hello, docomo] }, map, { isRented: () => false }, { travel, visit, cycle, shop });
    panel.show({ ...at(200, -900), bike: { service: 'docomo', x: 200, z: -900, ridden: true } });
    expect(listed()[0][1]).toBe('駅前');
  });

  it('are led by the nearest that takes the bike back for whoever rides', () => {
    const bike = { service: 'docomo', x: 200, z: -900, ridden: true } as const;
    panel.close();
    panel.show({ ...at(200, -900), bike });
    expect(listed()[0][1]).toBe('役所');
    panel.close();
    panel.show({ ...at(200, -900), bike: { ...bike, ridden: false } });
    expect(listed()[0][1]).toBe('公園');
  });

  it('are not in the list of a district without any', () => {
    tabs()[1].click();
    expect(names()).toEqual(['Shrine']);
  });

  it('are all on the map, in the colours of their services', () => {
    canvases.of(canvas()).calls.length = 0;
    tabs()[0].click();
    const fills = canvases.of(canvas()).of('fill');
    expect(['#d3202b', '#f4c400'].map((colour) => fills.filter((c) => c.fillStyle === colour).length)).toEqual([1, 1]);
  });

  it('widen the map of a district to hold them', () => {
    tabs()[2].click();
    const { args, at: corner } = canvases.of(canvas()).of('drawImage').at(-1)!;
    const [top, height] = [corner[1], args[4] as number];
    // where 北口, far north of the landmarks, is on the canvas
    const y = top + ((900 - data.bounds.minZ) / (data.bounds.maxZ - data.bounds.minZ)) * height;
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(size.height);
  });
});

describe('the map', () => {
  const tap = (x: number, y: number): void => {
    for (const type of ['pointerdown', 'pointerup', 'click'])
      canvas().dispatchEvent(Object.assign(new PointerEvent(type, { pointerId: 1 }), { offsetX: x, offsetY: y }));
  };
  /** Metres from top to bottom. */
  const high = (): number => {
    const [, , , , height] = canvases.of(canvas()).of('drawImage').at(-1)!.args as number[];
    return (size.height * 5000) / height;
  };
  const card = (): HTMLElement => element('spot');

  it('opens round the player, and goes to the district of a tab', () => {
    panel.show(at(0, 1500));
    expect(high()).toBeCloseTo(1800);
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shibuya');
    tabs()[0].click();
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shinjuku');
    expect(high()).toBeLessThan(1800);
  });

  it('says what was tapped and leads there', () => {
    panel.show(at(0, 1300));
    expect(card().hidden).toBe(true);
    // the crossing, 200 m south of the player in the middle
    tap(200, 150 + 200 / 6);
    expect(card().hidden).toBe(false);
    expect(card().querySelector('p')!.textContent).toBe('交差点Crossing200 m');
    // beside everything
    tap(20, 20);
    expect(card().hidden).toBe(true);
    tap(200, 150 + 200 / 6);
    card().querySelector('button')!.click();
    expect(panel.open).toBe(false);
    expect(travel).toHaveBeenCalledExactlyOnceWith(data.landmarks[2]);
    // the next time it is opened nothing is chosen
    panel.show(at(0, 1300));
    expect(card().hidden).toBe(true);
  });

  it('leads to the door of a store', () => {
    const store: StoreSite = { kind: 'ramen', name: '麺屋', x: 300, z: 1500, yaw: 0 };
    element('districts').replaceChildren();
    const stores = { kinds: {}, sites: [store] };
    panel = new PlacesPanel({ ...data, stores }, map, { isRented: () => false }, { travel, visit, cycle, shop });
    panel.show(at(300, 1500));
    for (let i = 0; i < 3; i++) element('map-in').click();
    tap(200, 150);
    expect(card().textContent).toContain('麺屋Ramen shop0 m');
    card().querySelector('button')!.click();
    expect(shop).toHaveBeenCalledExactlyOnceWith(store);
  });

  it('zooms by its buttons and by + and -, but leaves the zoom of the browser alone', () => {
    panel.show(at(0, 0));
    element('map-in').click();
    expect(high()).toBeCloseTo(1800 / 1.6);
    element('map-out').click();
    expect(high()).toBeCloseTo(1800);
    const key = (init: KeyboardEventInit): boolean =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
    key({ key: '+' });
    expect(high()).toBeCloseTo(1800 / 1.6);
    key({ key: '-' });
    key({ key: '-', ctrlKey: true });
    key({ key: '-', metaKey: true });
    expect(high()).toBeCloseTo(1800);
  });

  it('shows the whole city, with the districts to choose from, and the player again', () => {
    panel.show(at(0, 0));
    element('map-city').click();
    expect(high()).toBeGreaterThan(5000);
    // Shibuya's name stands on its landmark in the middle
    const scale = size.height / high();
    tap(200 + 10 * scale, 150 + (1530 - 500) * scale);
    expect(selected()).toEqual(['false', 'false', 'true']);
    expect(high()).toBeLessThan(1800);
    element('map-me').click();
    expect(high()).toBeCloseTo(1800);
  });

  it('has the list beside it or the whole panel to itself', () => {
    panel.show(at(0, 0));
    const [toggle, body] = [element('map-list'), element('district-panel')];
    toggle.click();
    expect([toggle.getAttribute('aria-expanded'), body.classList.contains('map-only')]).toEqual(['false', true]);
    toggle.click();
    expect([toggle.getAttribute('aria-expanded'), body.classList.contains('map-only')]).toEqual(['true', false]);
  });

  it('is as sharp as the screen, and drawn again when the canvas changes its shape', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    panel.show(at(10, 1500));
    expect([canvas().width, canvas().height]).toEqual([800, 600]);
    resize(300, 400);
    expect([canvas().width, canvas().height]).toEqual([600, 800]);
  });

  it('is left alone while its canvas has no size on screen', () => {
    size = { width: 0, height: 0 };
    panel.show(at(0, 0));
    expect(canvases.of(canvas()).calls).toEqual([]);
    expect(names()).toEqual(['Shrine']);
  });

  it('is left out, and only that, where the browser gives no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    panel.show(at(0, 0));
    expect(panel.open).toBe(true);
    expect(names()).toEqual(['Shrine']);
  });
});

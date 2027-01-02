// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap } from '../src/cityMap';
import { APARTMENTS, type Apartment } from '../src/apartments';
import { element } from '../src/dom';
import type { Layer } from '../src/bigMap';
import { startLanguage } from '../src/language';
import { PlacesPanel } from '../src/placesPanel';
import type { BikeStation, District, Landmark, StoreSite, WorldData } from '../src/world';
import { fakeCanvas, pageBody } from './canvas.fixture';
import { railway } from './rail.fixture';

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
const districts = (): HTMLSelectElement => element<HTMLSelectElement>('district');
const options = (): string[] => [...districts().options].map(({ textContent }) => textContent);
/** Chooses a district as a person does. */
const turnTo = (index: number): void => {
  districts().selectedIndex = index;
  districts().dispatchEvent(new Event('change'));
};
const layers = (): HTMLInputElement[] => [...element('layers').querySelectorAll('input')];
const show = (layer: Layer): void =>
  layers()
    .find(({ value }) => value === layer)!
    .click();
const rows = (): HTMLButtonElement[] => [...element('place-list').querySelectorAll('button')];
const listed = (): (string | null)[][] => rows().map((row) => [...row.children].map((part) => part.textContent));
const names = (): (string | null)[] => rows().map((row) => row.querySelector('.about')!.textContent);
const marked = (): number[] => options().flatMap((option, i) => (option.includes('Here') ? [i] : []));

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

/** Makes the panel, in a page of its own. */
function build(world: WorldData, isRented: (home: Apartment) => boolean = () => false, rail = railway): PlacesPanel {
  document.body.innerHTML = pageBody();
  Object.defineProperties(canvas(), { clientWidth: { get: () => size.width }, clientHeight: { get: () => size.height } });
  panel = new PlacesPanel(world, map, rail, { isRented }, { travel, visit, cycle, shop });
  return panel;
}

beforeEach(() => {
  canvases = fakeCanvas();
  size = { width: 400, height: 300 };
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
  build(data);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the districts of the list', () => {
  it('are all to choose from, the one the player is in chosen and marked', () => {
    expect(panel.open).toBe(false);
    panel.show(at(0, 100));
    expect(panel.open).toBe(true);
    expect(options()).toEqual(['新宿 Shinjuku', '原宿 Harajuku · Here', '渋谷 Shibuya']);
    expect(districts().selectedIndex).toBe(1);
    expect(names()).toEqual(['Shrine']);
  });

  it('go by the district the street plate names, which near a border is that of the area', () => {
    panel.show(at(0, -460));
    expect(marked()).toEqual([0]);
    expect(names()).toEqual(['Gate', 'Tower']);
  });

  it('show the places of the one chosen, the mark staying where the player is', () => {
    panel.show(at(0, 100));
    turnTo(2);
    expect(names()).toEqual(['Crossing', 'Statue']);
    expect(marked()).toEqual([1]);
  });

  it('move the mark when the panel is opened somewhere else', () => {
    panel.show(at(0, -900));
    panel.close();
    panel.show(at(0, 1500));
    expect(marked()).toEqual([2]);
  });

  it('are not to be chosen where there is only one', () => {
    build({ ...data, districts: data.districts.slice(0, 1) }).show(at(0, 0));
    expect(element('district-row').hidden).toBe(true);
    expect(names()).toEqual(['Gate', 'Tower']);
  });
});

describe('what the map shows', () => {
  const title = (): string => element('side-title').textContent;

  it('is one of five things, the landmarks to begin with, and has the keyboard', () => {
    panel.show(at(0, 100));
    expect(layers().map(({ value, checked }) => [value, checked])).toEqual([
      ['landmark', true],
      ['station', false],
      ['bikes', false],
      ['home', false],
      ['store', false],
    ]);
    expect(document.activeElement).toBe(layers()[0]);
    expect(title()).toBe('Landmarks');
    expect(canvas().getAttribute('aria-label')).toBe('Map of Harajuku');
  });

  it('is what the list has too, with districts for the landmarks alone', () => {
    panel.show(at(0, 100));
    for (const [layer, heading] of [
      ['station', 'Trains'],
      ['bikes', 'Rental bikes'],
      ['home', 'Apartments'],
      ['store', 'Stores'],
    ] as const) {
      show(layer);
      expect(title()).toBe(heading);
      expect(names()).not.toContain('Shrine');
      expect(element('district-row').hidden).toBe(true);
      expect(element('route-note').hidden).toBe(true);
      expect(canvas().getAttribute('aria-label')).toBe(`${heading} on the map`);
    }
    show('landmark');
    expect(names()).toEqual(['Shrine']);
    expect(element('district-row').hidden).toBe(false);
  });

  it('is still the same when the panel is opened again', () => {
    panel.show(at(0, 100));
    show('station');
    panel.close();
    panel.show(at(0, 1500));
    expect(title()).toBe('Trains');
    expect(document.activeElement).toBe(layers()[1]);
    expect(element('rail-lines').hidden).toBe(false);
  });

  it('leaves the list closed until it is asked for', () => {
    expect(element('places-sheet').classList.contains('map-only')).toBe(true);
    expect(element('map-list').getAttribute('aria-expanded')).toBe('false');
  });
});

describe('the two cities', () => {
  const buttons = (): HTMLInputElement[] => [...element('cities').querySelectorAll('input')];
  const city = (): string => buttons().find(({ checked }) => checked)!.value;
  const disabled = (): string[] => layers().flatMap((input) => (input.disabled ? [input.value] : []));
  const bridge = place('minami', 'Bridge', '橋', -20_000, 0);
  const gate = place('minami', 'Theatre', '座', -20_000, 300);
  const minami = { ...district('minami', 'NM', 'Namba', '難波', -500, 500), box: [-20_500, -500, -19_500, 500] } satisfies District;
  const strips = [data.bounds, { minX: -20_500, maxX: -19_500, minZ: -500, maxZ: 500 }];

  beforeEach(() => {
    const bounds = { ...data.bounds, minX: -20_500, strips };
    build({ ...data, bounds, districts: [...data.districts, minami], landmarks: [...data.landmarks, bridge, gate] });
  });

  it('are turned to by two buttons, with the districts and the sights of one at a time', () => {
    panel.show(at(0, 100));
    expect(buttons().map((input) => input.getAttribute('aria-label'))).toEqual(['Tokyo', 'Osaka']);
    expect([city(), options().length]).toEqual(['tokyo', 3]);
    buttons()[1].click();
    expect(options()).toEqual(['難波 Namba']);
    // one district needs no choice
    expect(element('district-row').hidden).toBe(true);
    expect(listed()).toEqual([
      ['1', '橋', 'Bridge', 'Osaka'],
      ['2', '座', 'Theatre', 'Osaka'],
    ]);
    buttons()[0].click();
    // back where the player is
    expect([names(), marked()]).toEqual([['Shrine'], [1]]);
    buttons()[1].click();
    rows()[1].click();
    expect(travel.mock.lastCall![0]).toBe(gate);
  });

  it('opens on that the player is in, and comes back to it with them', () => {
    panel.show(at(-20_000, 0));
    expect([city(), listed()[1][3]]).toEqual(['osaka', '300 m']);
    buttons()[0].click();
    expect(listed()[0][3]).toBe('Tokyo');
    element('map-me').click();
    expect([city(), names()]).toEqual(['osaka', ['Bridge', 'Theatre']]);
    panel.close();
    panel.show(at(0, 1500));
    expect([city(), names()]).toEqual(['tokyo', ['Crossing', 'Statue']]);
  });

  it('cannot be asked for what only the other has', () => {
    panel.show(at(0, 100));
    expect(disabled()).toEqual([]);
    show('station');
    buttons()[1].click();
    expect(disabled()).toEqual(['station']);
    expect([element('side-title').textContent, names()]).toEqual(['Landmarks', ['Bridge', 'Theatre']]);
    expect(element('rail-lines').hidden).toBe(true);
    buttons()[0].click();
    expect(disabled()).toEqual([]);
  });

  it('has no buttons for a city alone', () => {
    expect(element('cities').hidden).toBe(false);
    build(data);
    expect(element('cities').hidden).toBe(true);
  });
});

describe('the trains', () => {
  const lines = (): HTMLButtonElement[] => [...element('rail-lines').querySelectorAll('button')];
  const pressed = (): (string | null)[] => lines().map((line) => line.getAttribute('aria-pressed'));
  const west = place('middle', 'West Exit', '西口', -900, 50);
  const middle = { ...place('middle', 'Middle Station', '中駅', 0, 60), id: 'r2' };
  const written = (): unknown[] => {
    const { calls } = canvases.of(canvas());
    return calls.slice(calls.map(({ op }) => op).lastIndexOf('fillRect')).flatMap(({ op, args }) => (op === 'fillText' ? [args[0]] : []));
  };

  beforeEach(() => {
    build({ ...data, landmarks: [...data.landmarks, west, middle] });
    panel.show(at(0, 0));
    show('station');
  });

  it('are listed line by line, in the order of the ride', () => {
    expect([...element('place-list').querySelectorAll('.divider')].map((line) => line.textContent)).toEqual([
      '青線Blue Line',
      '赤線Red Line',
    ]);
    expect(listed()).toEqual([
      ['B1', '西', 'West', '1.0 km'],
      ['B2', '中', 'Middle', '0 m'],
      ['B3', '東', 'East', '1.0 km'],
      ['R1', '西', 'West', '1.0 km'],
      // to the line's own platform
      ['R2', '中', 'Middle', '10 m'],
      ['R3', '南', 'South', '1.0 km'],
    ]);
  });

  it('lead to the landmark with the number of the station, or else to that with its name, or the nearest', () => {
    const led = (row: number): string => {
      rows()[row].click();
      panel.show(at(0, 0));
      return travel.mock.lastCall![0].name;
    };
    expect([led(0), led(1), led(4), led(5)]).toEqual(['West Exit', 'Middle Station', 'Middle Station', 'Crossing']);
  });

  it('have one line stand out when it is tapped, until it is tapped again or something else is shown', () => {
    expect(lines().map((line) => [line.getAttribute('aria-label'), line.textContent])).toEqual([
      ['Blue Line', 'BBlue Line'],
      ['Red Line', 'RRed Line'],
    ]);
    expect(pressed()).toEqual(['false', 'false']);
    lines()[1].click();
    expect(pressed()).toEqual(['false', 'true']);
    expect(written()).toContain('South');
    expect(written()).not.toContain('East');
    lines()[0].click();
    expect(pressed()).toEqual(['true', 'false']);
    lines()[0].click();
    expect(pressed()).toEqual(['false', 'false']);
    lines()[0].click();
    show('bikes');
    expect(element('rail-lines').hidden).toBe(true);
    show('station');
    expect(pressed()).toEqual(['false', 'false']);
  });

  it('have the line that stands out do so in another language too', () => {
    startLanguage(() => ({ getItem: () => 'en', setItem: () => {} }));
    const pick = (lang: string): void => document.querySelector<HTMLElement>(`.languages button[lang="${lang}"]`)!.click();
    lines()[1].click();
    pick('ja');
    expect(lines().map((line) => [line.getAttribute('aria-label'), line.textContent])).toEqual([
      ['青線', 'B青線'],
      ['赤線', 'R赤線'],
    ]);
    expect(pressed()).toEqual(['false', 'true']);
    pick('en');
  });

  it('say on the card which lines stop at a station, and lead there', () => {
    canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    expect(element('spot').querySelector('p')!.textContent).toBe('中駅Middle Station · B2, R20 m');
    element('spot').querySelector('button')!.click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(middle);
  });

  it('say on the card in Chinese what a station with kana in its name is called', () => {
    const airport = structuredClone(railway);
    for (const station of airport.stations) if (station.nameJa === '中') station.nameJa = '羽田空港第3ターミナル';
    build(data, undefined, airport);
    startLanguage(() => ({ getItem: () => 'zh-Hant', setItem: () => {} }));
    panel.show(at(0, 0));
    show('station');
    canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    expect(element('spot').querySelector('p')!.textContent).toContain('羽田機場第3航廈站');
    document.querySelector<HTMLElement>('.languages button[lang="en"]')!.click();
  });

  it('lead to the gates that have neither the number nor the name of the station', () => {
    const metro = structuredClone(railway);
    metro.tracks[2].stops[0].code = 'M08';
    const gates = { ...place('middle', 'Promenade', '地下道', 0, 900), id: 'metro_promenade' };
    const led = (landmarks: Landmark[], row: number): string => {
      build({ ...data, landmarks: [...data.landmarks, west, ...landmarks] }, undefined, metro);
      panel.show(at(0, 0));
      show('station');
      rows()[row].click();
      return travel.mock.lastCall![0].name;
    };
    // the other line's gates stay those with the name
    expect([led([gates], 3), led([gates], 0), led([], 3)]).toEqual(['Promenade', 'West Exit', 'West Exit']);
  });

  it('lead to the gates, not to a tower close by that has the name of the station too', () => {
    const yamanote = structuredClone(railway);
    yamanote.stations[1].code = 'JY20';
    const gate = { ...place('middle', 'Gate by the dog', '中駅改札', 0, 200), id: 'hachiko_gate' };
    build({ ...data, landmarks: [...data.landmarks, place('middle', 'Tower', '中タワー', 0, 20), gate] }, undefined, yamanote);
    panel.show(at(0, 0));
    show('station');
    rows()[1].click();
    expect(travel).toHaveBeenLastCalledWith(gate);
    // and so does its mark
    panel.show(at(0, 0));
    canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    element('spot').querySelector('button')!.click();
    expect(travel).toHaveBeenCalledTimes(2);
    expect(travel).toHaveBeenLastCalledWith(gate);
  });

  it('lead from a platform with a mark of its own to the gates of its line', () => {
    const apart = structuredClone(railway);
    apart.tracks[2].points = [-1000, 200, 0, 200, 0, 1200];
    const red = { ...middle, name: 'Red Gate', z: 260 };
    const blue = { ...middle, name: 'Blue Gate', id: 'b2' };
    build({ ...data, landmarks: [...data.landmarks, blue, red] }, undefined, apart);
    const led = (z: number): string[] => {
      panel.show(at(0, z));
      show('station');
      for (let i = 0; i < 5; i++) element('map-in').click();
      canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
      const said = element('spot').querySelector('p')!.textContent;
      element('spot').querySelector('button')!.click();
      return [said, travel.mock.lastCall![0].name];
    };
    expect(led(0)).toEqual(['中駅Middle Station · B20 m', 'Blue Gate']);
    expect(led(200)).toEqual(['中駅Middle Station · R20 m', 'Red Gate']);
  });

  it('lead from the card to the side of the line that stands out', () => {
    const blue = { ...middle, name: 'Blue Gate', id: 'b2' };
    build({ ...data, landmarks: [...data.landmarks, west, middle, blue] });
    const led = (line: number | null): string => {
      panel.show(at(0, 0));
      show('station');
      if (line !== null) lines()[line].click();
      element('map-me').click();
      canvas().dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
      element('spot').querySelector('button')!.click();
      return travel.mock.lastCall![0].name;
    };
    expect([led(0), led(1), led(null)]).toEqual(['Blue Gate', 'Middle Station', 'Blue Gate']);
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
    const walk = build(guide);
    walk.show(at(-200, 100));
    expect(listed()).toEqual([
      ['SJ', '門', 'Gate', '0 m'],
      ['1', '社', 'Shrine', '1.02 km'],
      ['SB', '交差点', 'Crossing', '2.43 km'],
    ]);
    expect(canvas().getAttribute('aria-label')).toContain('Walking distance from Gate');
    expect(element('place-list').querySelector('.divider')).toBeNull();
    expect([...element('place-list').querySelectorAll('.terminus')].map((mark) => mark.textContent)).toEqual(['SJ', 'SB']);
    rows()[2].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(guide.landmarks[2]);

    // Picking the start on the route looks down the street. The ordinary tab still faces the gate.
    walk.show(at(0, 1500));
    expect(element('route-note').hidden).toBe(true);
    turnTo(1);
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
    turnTo(1);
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
    build(guide).show(at(0, -800));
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
    build(guide).show(at(0, -800));
    expect(rows().map((row) => row.querySelector('.distance')!.textContent)).toEqual(['0 m', 'about 1.6 km', 'about 410 m']);
    const divider = element('place-list').querySelector('.divider')!;
    expect(divider.textContent).toContain('From walk start');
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
    expect(rows()[0].querySelector<HTMLElement>('.name')!.lang).toBe('ja');
    turnTo(2);
    expect(rows().map((row) => row.querySelector('.distance')!.textContent)).toEqual(['2.3 km', '2.3 km']);
  });

  it('takes the player to the place they pick', () => {
    panel.show(at(0, 0));
    turnTo(2);
    rows()[1].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(data.landmarks[4]);
    expect(panel.open).toBe(false);
  });

  it('is back at its top when another district is chosen', () => {
    panel.show(at(0, 0));
    element('place-list').scrollTop = 40;
    turnTo(0);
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
    build({ ...data, apartments: [free, mine] }, (home) => home === mine);
    panel.show(at(0, 1500));
    show('home');
  });

  it('are listed the nearest first, and are houses on the map', () => {
    expect(names()).toEqual(['Your home · go in', 'For rent · ¥98,000 a month']);
    expect(rows().map((row) => row.parentElement!.className)).toEqual(['home rented', 'home']);
    expect(listed()[1].slice(1)).toEqual([`${free.nameJa} 1303`, 'For rent · ¥98,000 a month', '300 m']);
    const fills = canvases.of(canvas()).of('fill');
    expect(fills.some((call) => call.fillStyle === '#8fc31f') && fills.some((call) => call.fillStyle === '#d9553a')).toBe(true);
  });

  it('are visited, not travelled to as a landmark', () => {
    rows()[0].click();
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
    build({ ...data, bikes });
    panel.show(at(200, -900));
    show('bikes');
  });

  it('are listed the nearest first, whatever their district', () => {
    expect(listed().map((row) => row.slice(1))).toEqual([
      ['公園', 'Rental bikes · HELLO CYCLING', '100 m'],
      ['役所', 'Rental bikes · Docomo Bike Share', '224 m'],
      ['北口', 'Rental bikes · Docomo Bike Share', '1.8 km'],
      ['駅前', 'Rental bikes · Docomo Bike Share', '2.5 km'],
    ]);
    rows()[0].click();
    expect(panel.open).toBe(false);
    expect(cycle.mock.calls).toEqual([[bikes[1]]]);
  });

  it('are only those that take the bike back for whoever rides', () => {
    const bike = { service: 'docomo', x: 200, z: -900, ridden: true } as const;
    panel.close();
    panel.show({ ...at(200, -900), bike });
    expect(listed().map((row) => row[1])).toEqual(['役所', '北口', '駅前']);
    // nor has the map the others
    canvases.of(canvas()).calls.length = 0;
    element('map-me').click();
    expect(
      canvases
        .of(canvas())
        .of('fill')
        .some(({ fillStyle }) => fillStyle === '#f4c400'),
    ).toBe(false);
    panel.close();
    panel.show({ ...at(200, -900), bike: { ...bike, ridden: false } });
    expect(rows()).toHaveLength(4);
  });

  it('are on the map in the colours of their services', () => {
    canvases.of(canvas()).calls.length = 0;
    element('map-me').click();
    const fills = canvases.of(canvas()).of('fill');
    expect(['#d3202b', '#f4c400'].map((colour) => fills.filter((c) => c.fillStyle === colour).length)).toEqual([1, 1]);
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

  it('opens round the player, and goes to the district chosen', () => {
    panel.show(at(0, 1500));
    expect(high()).toBeCloseTo(1800);
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shibuya');
    turnTo(0);
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shinjuku');
    expect(high()).toBeLessThan(1800);
  });

  it('goes to the district that is chosen already on the button beside it', () => {
    panel.show(at(0, 1500));
    element('district-show').click();
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shibuya');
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
    const stores = { kinds: {}, sites: [store] };
    build({ ...data, stores });
    panel.show(at(300, 1500));
    show('store');
    expect(names()).toEqual(['Ramen shop']);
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
    expect(districts().selectedIndex).toBe(2);
    expect(high()).toBeLessThan(1800);
    element('map-me').click();
    expect(high()).toBeCloseTo(1800);
  });

  it('has the list beside it or the whole panel to itself', () => {
    panel.show(at(0, 0));
    const [toggle, body] = [element('map-list'), element('places-sheet')];
    toggle.click();
    expect([toggle.getAttribute('aria-expanded'), body.classList.contains('map-only')]).toEqual(['true', false]);
    toggle.click();
    expect([toggle.getAttribute('aria-expanded'), body.classList.contains('map-only')]).toEqual(['false', true]);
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

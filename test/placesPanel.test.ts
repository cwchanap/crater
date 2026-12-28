// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap } from '../src/cityMap';
import { APARTMENTS, type Apartment } from '../src/apartments';
import { element } from '../src/dom';
import { PlacesPanel } from '../src/placesPanel';
import type { BikeStation, District, Landmark, WorldData } from '../src/world';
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
const map = new CityMap([{ bounds: data.bounds, image: picture, at: [0, 0, 1000, 2500] }]);

const at = (x: number, z: number, facing = 0): Parameters<PlacesPanel['show']>[0] => ({ x, z, facing, bike: null });
const dialog = (): HTMLDialogElement => element<HTMLDialogElement>('places');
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
  panel = new PlacesPanel(data, map, { isRented: () => false }, { travel, visit, cycle });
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
    const walk = new PlacesPanel(guide, map, { isRented: () => false }, { travel, visit, cycle });
    walk.show(at(-200, 100));
    expect(listed()).toEqual([
      ['SJ', '門', 'Gate', '0 m'],
      ['1', '社', 'Shrine', '1.02 km'],
      ['SB', '交差点', 'Crossing', '2.43 km'],
    ]);
    expect(canvas().getAttribute('aria-label')).toContain('Walking distance from Gate');
    rows()[2].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(guide.landmarks[2]);

    // Picking the start on the route looks down the street. The ordinary tab still faces the gate.
    walk.show(at(0, 1500));
    const view = canvases.of(canvas());
    view.calls.length = 0;
    tabs()[1].click();
    expect(view.of('fill').at(-1)?.fillStyle).toBe('#fff');
    rows()[0].click();
    expect(travel.mock.lastCall![0].spawn).toEqual([0, -900, Math.atan2(200, -1000)]);
    walk.show(at(0, -900));
    rows()[0].click();
    expect(travel.mock.lastCall![0].spawn).toEqual([0, -900, 0]);
  });

  it('goes on after a walk with the places beside it, but for a station it has already', () => {
    const guide = structuredClone(data);
    guide.districts[0].route = { name: 'Walk', caption: '', points: [0, -900, 0, 0], stops: [{ id: 'Gate', label: '1', metres: 0 }] };
    guide.landmarks.push({ ...guide.landmarks[0], id: 'gate of another line' });
    new PlacesPanel(guide, map, { isRented: () => false }, { travel, visit, cycle }).show(at(0, -800));
    expect(listed()).toEqual([
      ['1', '門', 'Gate', '0 m'],
      ['2', '塔', 'Tower', '361 m'],
    ]);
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

  it('is back at its top when another district is chosen', () => {
    panel.show(at(0, 0));
    const sheet = dialog().querySelector('.sheet')!;
    // whichever of the two scrolls on a screen
    element('place-list').scrollTop = 40;
    sheet.scrollTop = 60;
    tabs()[0].click();
    expect([element('place-list').scrollTop, sheet.scrollTop]).toEqual([0, 0]);
  });
});

describe('the places panel', () => {
  it('credits the data', () => {
    expect([...element('attribution').children].map((line) => line.textContent)).toEqual(['Map data one', 'Survey two']);
  });

  it('closes on its button, on the backdrop and on the key that opened it, which the game then does not see', () => {
    const game = vi.fn();
    window.addEventListener('keydown', game);
    panel.show(at(0, 0));
    element('places-close').click();
    expect(panel.open).toBe(false);

    panel.show(at(0, 0));
    // a click inside the sheet is not the backdrop
    element('place-list').click();
    expect(panel.open).toBe(true);
    dialog().click();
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
    panel = new PlacesPanel({ ...data, apartments: [free, mine] }, map, { isRented: (home) => home === mine }, { travel, visit, cycle });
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
      { travel, visit, cycle },
    );
    panel.show(at(0, z));
    canvases.of(canvas()).calls.length = 0;
    tabs()[2].click();
    const { calls } = canvases.of(canvas());
    const painted = calls.findIndex((c) => c.op === 'fill' && c.fillStyle === '#d9553a');
    // a house is begun at its ridge, 8 px over its middle
    const [x, ridge] = calls
      .slice(0, painted)
      .filter((c) => c.op === 'moveTo')
      .at(-1)!.at;
    const numbers = canvases.of(canvas()).of('arc');
    expect(numbers).toHaveLength(2);
    for (const { at: number } of numbers) expect(Math.hypot(number[0] - x, number[1] - (ridge + 8))).toBeGreaterThanOrEqual(18);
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
    panel = new PlacesPanel({ ...data, bikes }, map, { isRented: () => false }, { travel, visit, cycle });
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
    panel = new PlacesPanel({ ...data, bikes: [...bikes, south] }, map, { isRented: () => false }, { travel, visit, cycle });
    panel.show(at(0, -490));
    expect(selected()[0]).toBe('true');
    expect(listed()[0].slice(1)).toEqual(['境', 'Rental bikes · Docomo Bike Share', '10 m']);
    // and on the map as well, with the larger diamond: its top is 7 px over the station
    const images = canvases.of(canvas()).of('drawImage');
    const [, left, top, width, height] = images[images.length - 1].args as number[];
    const { minX, maxX, minZ, maxZ } = data.bounds;
    const x = left + ((south.x - minX) / (maxX - minX)) * width;
    const y = top + ((south.z - minZ) / (maxZ - minZ)) * height;
    const tops = canvases.of(canvas()).of('moveTo');
    expect(tops.map((c) => c.args)).toContainEqual([expect.closeTo(x), expect.closeTo(y - 7)]);
    expect(y).toBeLessThan(size.height);
  });

  it('are led by one over the border where none of the district takes the bike back', () => {
    element('districts').replaceChildren();
    const [, hello, docomo] = bikes;
    panel = new PlacesPanel({ ...data, bikes: [hello, docomo] }, map, { isRented: () => false }, { travel, visit, cycle });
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
    const fills = canvases.of(canvas()).of('fill');
    expect(['#d3202b', '#f4c400'].map((colour) => fills.filter((c) => c.fillStyle === colour).length)).toEqual([1, 1]);
  });

  it('widen the map of a district to hold them', () => {
    tabs()[2].click();
    const images = canvases.of(canvas()).of('drawImage');
    const [, , top, , height] = images[images.length - 1].args as number[];
    // where 北口, far north of the landmarks, is on the canvas
    const y = top + ((900 - data.bounds.minZ) / (data.bounds.maxZ - data.bounds.minZ)) * height;
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(size.height);
  });
});

describe('the map of a district', () => {
  const drawn = (): ReturnType<ReturnType<typeof fakeCanvas>['of']> => canvases.of(canvas());
  const numbers = (): unknown[][] =>
    drawn()
      .of('fillText')
      .map((c) => [c.args[0], c.at]);
  /** The arrow starts at its tip in local coordinates, unlike the lines on the map. */
  const tips = (): [number, number][] =>
    drawn()
      .of('moveTo')
      .filter((c) => c.args[0] === 0 && c.args[1] === -9)
      .map((c) => c.at);
  const near = (x: number, y: number): unknown[] => [expect.closeTo(x), expect.closeTo(y)];

  it('has each of its places numbered as in the list, and the player pointing the way they face', () => {
    panel.show(at(150, -950, Math.PI / 2));
    expect([canvas().width, canvas().height]).toEqual([400, 300]);
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shinjuku');
    // 900 m from top to bottom, around the middle of the two places
    const perMetre = 1 / 3;
    const middle = [150, -950];
    const on = (x: number, z: number): [number, number] => [200 + (x - middle[0]) * perMetre, 150 + (z - middle[1]) * perMetre];
    const [west, north] = on(-1000, -2000);
    expect(drawn().of('drawImage')[0].args).toEqual([
      picture,
      ...[west, north, 2000 * perMetre, 5000 * perMetre].map((v) => expect.closeTo(v)),
    ]);
    expect(numbers()).toEqual([
      ['1', near(on(0, -900)[0], on(0, -900)[1] + 0.5)],
      ['2', near(on(300, -1000)[0], on(300, -1000)[1] + 0.5)],
    ]);
    // facing west: the tip of the arrow is left of the player, level with them
    const [x, y] = on(150, -950);
    expect(tips()).toEqual([near(x - 9 * 1.1, y)]);
    // white, to stand out from the yellow pins
    expect(
      drawn()
        .of('fill')
        .map((c) => c.fillStyle),
    ).toEqual(['#ffd400', '#ffd400', '#fff']);
  });

  it('keeps close numbers clear of each other and of the player on a small map', () => {
    size = { width: 322, height: 185 };
    panel.show(at(0, 1500));
    const [a, b] = drawn()
      .of('arc')
      .map((c) => c.at);
    const [x, tip] = tips()[0];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(18);
    for (const [u, v] of [a, b]) expect(Math.hypot(u - x, v - (tip + 9 * 1.1))).toBeGreaterThanOrEqual(21);
    expect(rows().map((row) => row.querySelector('.distance')!.textContent)).toEqual(['0 m', '36 m']);
    rows()[0].click();
    expect(travel).toHaveBeenCalledWith(expect.objectContaining({ x: 0, z: 1500 }));
  });

  it('takes in a player who has strayed far from its places', () => {
    panel.show(at(900, 2900));
    const points = [...numbers().map(([, point]) => point as [number, number]), ...tips()];
    expect(points).toHaveLength(3);
    for (const [x, y] of points) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(400);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(300);
    }
  });

  it('shows no player on the map of another district', () => {
    panel.show(at(10, 1500));
    drawn().calls.length = 0;
    tabs()[0].click();
    expect(canvas().getAttribute('aria-label')).toBe('Map of Shinjuku');
    expect(numbers().map(([number]) => number)).toEqual(['1', '2']);
    expect(tips()).toEqual([]);
  });

  it('is as sharp as the screen, and drawn again when the canvas changes its shape', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    panel.show(at(10, 1500));
    expect([canvas().width, canvas().height]).toEqual([800, 600]);
    // the middle of the view is the middle of the canvas at twice the size
    expect(tips()).toEqual([near(400, (150 - 15 / 3 - 9 * 1.1) * 2)]);
    resize(300, 400);
    expect([canvas().width, canvas().height]).toEqual([600, 800]);
    expect(drawn().of('drawImage')).toHaveLength(2);
  });

  it('is left alone while its canvas has no size on screen', () => {
    size = { width: 0, height: 0 };
    panel.show(at(0, 0));
    expect(drawn().calls).toEqual([]);
    expect(names()).toEqual(['Shrine']);
  });

  it('is left out, and only that, where the browser gives no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    panel.show(at(0, 0));
    expect(panel.open).toBe(true);
    expect(names()).toEqual(['Shrine']);
  });
});

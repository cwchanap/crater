// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BigMap, type Chosen, type Covered, type Spot } from '../src/bigMap';
import { CityMap } from '../src/cityMap';
import { RailMap, type MapStation, type MapStop } from '../src/railMap';
import type { District, Landmark } from '../src/world';
import { fakeCanvas, type Call } from './canvas.fixture';
import { railway } from './rail.fixture';

const bounds = { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 };
const image = { width: 100, height: 100 } as ImageBitmap;

const district = (id: string, name: string, x: number, route?: District['route']): District => ({
  id,
  name,
  nameJa: id,
  code: id,
  box: [x - 1000, -1000, x + 1000, 1000],
  route,
});
const landmark = (name: string, x: number, z: number, of: string): Landmark => ({
  id: name,
  name,
  nameJa: name,
  x,
  z,
  district: of,
  spawn: [x, z, 0],
  height: 1,
});
const landmarks = [landmark('Gate', 0, 0, 'A'), landmark('Tower', 10, 0, 'A'), landmark('Port', 3000, 0, 'B')];
const route = { name: 'Walk', caption: '', points: [0, 0, 3000, 0], stops: [] };
const map = new CityMap([{ bounds, tiles: [bounds], picture: image }], [route.points]);
const rail = new RailMap(railway);
const data = {
  bounds,
  districts: [district('A', 'Alpha', 0), district('B', 'Beta', 3000, route), district('C', 'Gamma', -3000)],
  areas: [{ name: 'Old Town', nameJa: '旧市街', x: 200, z: 200, r: 100 }],
  landmarks,
};
const spot = (kind: Spot['kind'], about: string, x: number, z: number, more: Partial<Spot> = {}): Spot => ({
  kind,
  about,
  nameJa: about,
  x,
  z,
  go: vi.fn(),
  ...more,
});
const places = landmarks.map(({ name, x, z }) => spot('landmark', name, x, z));
const [near, far] = [spot('bikes', 'near', 0, 300, { colour: '#111111' }), spot('bikes', 'far', 0, 400, { colour: '#222222' })];
const store = spot('store', 'store', -200, 0, { colour: '#333333' });
const homes = [spot('home', 'for rent', -300, 200), spot('home', 'mine', -400, -300, { rented: true })];
const numbered = (spots: Spot[]): Chosen => new Map(spots.map((p, i) => [p, String(i + 1)]));
const chosen = numbered([places[0], places[1]]);
const stop = (station: MapStation, stops: readonly MapStop[]): Spot =>
  spot('station', station.name, stops[0].x, stops[0].z, { station, stops, part: (some) => stop(station, some) });
const stations = rail.stations.map((station) => stop(station, station.stops));
const player = { x: 0, z: 0, facing: 0, bike: null };

let canvas: HTMLCanvasElement;
let big: BigMap;
let calls: () => Call[];
let pick: ReturnType<typeof vi.fn<(spot: Spot | null) => void>>;
let choose: ReturnType<typeof vi.fn<(district: number) => void>>;
/** The size of the map, what lies on its edges, and what tells it of another size. */
let size: { width: number; height: number };
let covered: Covered;
let resized: () => void;

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      constructor(told: () => void) {
        resized = told;
      }
    },
  );
  size = { width: 600, height: 600 };
  covered = { left: 0, top: 0, right: 0, bottom: 0 };
  const canvases = fakeCanvas();
  canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { get: () => size.width }, clientHeight: { get: () => size.height } });
  pick = vi.fn();
  choose = vi.fn();
  big = new BigMap(canvas, map, data, rail, { pick, choose, covered: () => covered });
  calls = () => {
    // the last picture only
    const all = canvases.of(canvas).calls;
    return all.slice(all.map((c) => c.op === 'fillRect' && c.fillStyle === '#0b0e1a').lastIndexOf(true));
  };
  big.open(player, [...places, near, far, store, ...homes, ...stations]);
  big.choose(chosen, false);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const texts = (): unknown[] => calls().flatMap((c) => (c.op === 'fillText' ? [c.args[0]] : []));
const colours = (): string[] => calls().flatMap((c) => (c.op === 'fill' ? [c.fillStyle] : []));
const where = (text: string): [number, number] => calls().find((c) => c.op === 'fillText' && c.args[0] === text)!.at;
const tap = (x: number, y: number): void => {
  for (const type of ['pointerdown', 'pointerup', 'click'])
    canvas.dispatchEvent(Object.assign(new PointerEvent(type, { pointerId: 1 }), { offsetX: x, offsetY: y }));
};

/** The colours of the bikes, the apartments and the store. */
const [BIKES, HOMES, STORE] = [['#111111', '#222222'], ['#d9553a', '#8fc31f'], ['#333333']];

it('names the districts from afar, and closer in the landmarks and the neighbourhoods', () => {
  // 1800 m across
  expect(texts()).toEqual(expect.arrayContaining(['1', '2', 'Gate', '旧市街', 'Old Town']));
  expect(texts()).not.toContain('Alpha');
  big.toCity();
  expect(texts()).toEqual(expect.arrayContaining(['Alpha', 'Beta', 'Gamma']));
  expect(texts()).not.toContain('1');
});

it('shows one city alone, however far a wide screen reaches', () => {
  size = { width: 3000, height: 600 };
  const sea = landmark('Canal', -20000, 0, 'O');
  const both = { ...data, districts: [...data.districts, district('O', 'Osaka', -20000)], landmarks: [...landmarks, sea] };
  const canal = spot('landmark', 'Canal', -20000, 0);
  big = new BigMap(canvas, map, both, rail, { pick, choose, covered: () => covered });
  big.open(player, [...places, canal]);
  big.toCity();
  expect(texts()).toEqual(expect.arrayContaining(['Alpha', 'Beta', 'Gamma']));
  expect(texts()).not.toContain('Osaka');
  big.enter({ minX: -25000, maxX: -15000, minZ: -5000, maxZ: 5000 });
  expect(texts()).toContain('Osaka');
  expect(texts()).not.toContain('Gamma');
  // nor is the player's arrow there, who is in the other
  expect(colours()).not.toContain('#fff');
});

it('shows one kind of thing at a time', () => {
  const others = (...own: string[]): string[] => [...BIKES, ...HOMES, ...STORE].filter((colour) => !own.includes(colour));
  const only = (...own: string[]): void => {
    expect(colours()).toEqual(expect.arrayContaining(own));
    for (const colour of others(...own)) expect(colours()).not.toContain(colour);
  };
  only();
  for (const [layer, own] of [
    ['bikes', BIKES],
    ['home', HOMES],
    ['store', STORE],
  ] as const) {
    big.show(layer);
    only(...own);
    // the landmarks, their numbers and the walks are gone, but not the neighbourhoods
    expect(texts()).not.toContain('1');
    expect(texts()).not.toContain('Gate');
    expect(texts()).toContain('Old Town');
    expect(calls().some((c) => c.op === 'lineTo' && c.at[0] > 1000)).toBe(false);
    // from afar they are there as well
    big.toCity();
    only(...own);
    big.toPlayer();
  }
  big.show('landmark');
  only();
  expect(texts()).toContain('1');
});

it('backs off to show the railways with their stations, and comes back after them', () => {
  const wide = (): number => (600 / (calls().find((c) => c.op === 'drawImage')!.args[3] as number)) * 10000;
  expect(wide()).toBeCloseTo(1800);
  big.show('station');
  big.show('station');
  expect(wide()).toBeCloseTo(5500);
  expect(texts()).toEqual(expect.arrayContaining(['西', 'West', 'Middle', 'East', 'South']));
  // nothing but the stations has a name, and their numbers are for closer by
  for (const text of ['Gate', 'Old Town', 'Alpha', 'B1 · R1']) expect(texts()).not.toContain(text);
  tap(...where('East'));
  expect(pick).toHaveBeenLastCalledWith(stations[2]);
  tap(300 + (-1000 * 600) / 5500, 300);
  expect(pick).toHaveBeenLastCalledWith(stations[0]);
  big.toPlayer();
  expect(wide()).toBeCloseTo(5500);
  big.zoom(3);
  expect(texts()).toContain('B2 · R2');
  big.zoom(-3);
  big.show('bikes');
  expect(wide()).toBeCloseTo(1800);
});

it('tells the platforms of a station apart from so close by that each has a mark of its own', () => {
  const codes = (): string[] => pick.mock.lastCall![0]!.stops!.map(({ code }) => code);
  const rings = (): number => calls().filter((c) => c.op === 'arc' && c.args[2] === 11).length;
  const apart = structuredClone(railway);
  apart.tracks[2].points = [-1000, 60, 0, 60, 0, 1060];
  const wide = new RailMap(apart);
  const view = new BigMap(canvas, map, data, wide, { pick, choose, covered: () => covered });
  view.open(
    { ...player, x: -1000, z: 30 },
    wide.stations.map((station) => stop(station, station.stops)),
  );
  view.show('station');
  view.zoom(3);
  // 27 pixels from one to the other: one mark for both, also between them
  expect(texts()).toContain('B1 · R1');
  tap(300, 300);
  expect(codes()).toEqual(['B1', 'R1']);
  view.pick(pick.mock.lastCall![0]);
  expect(rings()).toBe(2);

  view.zoom(2);
  expect(texts()).not.toContain('B1 · R1');
  // both are still the picked station
  expect(rings()).toBe(2);
  const [blue, red] = [where('B1'), where('R1')];
  expect(red[1] - blue[1]).toBeGreaterThan(36);
  tap(...blue);
  expect(codes()).toEqual(['B1']);
  tap(...red);
  expect(codes()).toEqual(['R1']);
  // the marks themselves, 60 m apart
  tap(300, 300 - 34);
  expect(codes()).toEqual(['B1']);
  tap(300, 300 + 34);
  expect(codes()).toEqual(['R1']);
  view.pick(pick.mock.lastCall![0]);
  expect(rings()).toBe(1);
  // joined again, the mark has the ring for it
  view.zoom(-2);
  expect(rings()).toBe(2);
});

it('comes back from the railways as close as the map is opened, or stays as far off as it was sent', () => {
  const wide = (): number => (600 / (calls().find((c) => c.op === 'drawImage')!.args[3] as number)) * 10000;
  big.zoom(1);
  big.show('station');
  // a close look from before it was shut is over
  big.open(player, stations);
  big.show('bikes');
  expect(wide()).toBeCloseTo(1800);
  big.zoom(-1);
  big.show('store');
  expect(wide()).toBeCloseTo(1800 * 1.6);
  big.show('station');
  big.toCity();
  const city = wide();
  big.show('bikes');
  expect(wide()).toBeCloseTo(city);
});

it('writes the name of a station at the edge of the map towards its middle', () => {
  big.show('station');
  expect(where('East')[0]).toBeGreaterThan(300 + (1000 * 600) / 5500);
  // East is now 10 px from the right edge
  size = { width: 2 * ((1000 * 600) / 5500 + 10), height: 600 };
  resized();
  expect(texts()).toContain('East');
  expect(where('East')[0]).toBeLessThan(size.width - 20);
});

// at 0.7 pixels to the metre, up to where its name would be
it.each([
  [0, 0],
  [8, 0],
  [16, 0],
  [24, 0],
  [46, 0],
  // above the mark, and in the way on both sides of it
  [0, -18],
  [0, -30],
])('writes the name of a station clear of the player %i m east and %i m south of it', (x, z) => {
  big.open({ ...player, x, z }, stations);
  big.show('station');
  big.zoom(4);
  const [nameX, nameY] = where('Middle');
  expect(Math.hypot(nameX - 300, nameY - 300)).toBeGreaterThan(20);
});

it('follows one line over the map, with its stations alone', () => {
  big.show('station');
  big.follow(rail.lines[1]);
  expect(texts()).toEqual(expect.arrayContaining(['West', 'Middle', 'South']));
  expect(texts()).not.toContain('East');
  for (const name of ['West', 'Middle', 'South']) for (const at of where(name)) expect(Math.abs(at - 300)).toBeLessThan(300);
  big.follow(null);
  big.toPlayer();
  expect(texts()).toContain('East');
  // it is forgotten with the railways
  big.follow(rail.lines[1]);
  big.show('landmark');
  big.show('station');
  expect(texts()).toContain('East');
});

it('has all of a line in view with another size too, until it is moved by hand', () => {
  const wide = (): number => (600 / (calls().find((c) => c.op === 'drawImage')!.args[3] as number)) * 10000;
  big.show('station');
  big.follow(rail.lines[1]);
  const before = wide();
  // the list opens
  size = { width: 300, height: 600 };
  resized();
  for (const name of ['West', 'Middle', 'South']) expect(Math.abs(where(name)[0] - 150)).toBeLessThan(150);
  const narrow = wide();
  expect(narrow).toBeGreaterThan(before * 1.5);
  size = { width: 600, height: 600 };
  resized();
  expect(wide()).toBeCloseTo(before);

  canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  size = { width: 300, height: 600 };
  resized();
  expect(wide()).toBeCloseTo(before);
});

it('goes where there is something to see if there is nothing in view', () => {
  const lone = spot('home', 'far off', 4000, 0);
  big.open(player, [lone, spot('home', 'further', -4900, 0)]);
  big.show('home');
  expect(colours()).toContain('#d9553a');
  // the player is still there to tell how far that is
  expect(calls().some((c) => c.op === 'moveTo' && c.args[1] === -9 && c.at[0] > 0)).toBe(true);
  // of a kind there is none of there is nothing to go to
  big.open(player, []);
  big.show('store');
  expect(texts()).toContain('Old Town');
});

it('shows the sheets arriving together in one redraw of the city', async () => {
  const late = new CityMap(Array.from({ length: 3 }, () => ({ bounds, tiles: [bounds], picture: async () => image })));
  const draw = vi.spyOn(late, 'draw');
  new BigMap(canvas, late, data, rail, { pick, choose, covered: () => covered }).open(player, places);
  const pictures = () => calls().filter((c) => c.op === 'drawImage');
  expect(pictures()).toHaveLength(0);
  await vi.waitFor(() => expect(pictures()).toHaveLength(3));
  expect(draw).toHaveBeenCalledTimes(2);
});

it('names a block spanning several sections once, using the largest visible part with room for the name', () => {
  const block = { name: 'Nagatacho 2-chome', nameJa: '永田町二丁目', x: -450, z: 300, r: 80 };
  const areas = [block, { ...block, x: 450, r: 190 }, { ...block, x: 870, r: 240 }];
  const view = new BigMap(canvas, map, { ...data, areas }, rail, { pick, choose, covered: () => covered });
  view.open(player, []);
  expect(texts()).toEqual(['永田町二丁目', 'Nagatacho 2-chome']);
  // The largest part is centred at 590, but its label would run off the right edge.
  expect(where('永田町二丁目')[0]).toBeCloseTo(450);
  view.open(player, [spot('landmark', 'Office', 450, 300)]);
  expect(texts().filter((t) => t === '永田町二丁目')).toHaveLength(1);
  expect(where('永田町二丁目')[0]).toBeLessThan(300);
});

it('keeps the name of a separate address but does not repeat a nearby labeled sight', () => {
  const areas = [
    { name: 'National Diet Building', nameJa: '国会議事堂', x: -150, z: -570, r: 335 },
    { name: 'Akihabara', nameJa: '秋葉原', x: 400, z: 300, r: 80 },
  ];
  const diet = spot('landmark', 'National Diet Building', -300, -300, { nameJa: '国会議事堂' });
  const station = spot('landmark', 'Akihabara', 400, -300, { nameJa: '秋葉原' });
  const view = new BigMap(canvas, map, { ...data, areas }, rail, { pick, choose, covered: () => covered });
  view.open(player, [diet, station]);
  expect(texts().filter((t) => t === 'National Diet Building')).toHaveLength(1);
  expect(texts()).toContain('秋葉原');
  tap(...where('National Diet Building'));
  expect(pick).toHaveBeenCalledWith(diet);
});

it('keeps names clear of the canvas edges, controls and credits without removing the pins', () => {
  covered = { left: 0, top: 0, right: 56, bottom: 24 };
  const west = spot('landmark', 'Western Tower', -870, -330);
  const east = spot('landmark', 'Museum', 705, 465);
  const south = spot('landmark', 'Garden', 0, 810);
  big.open(player, [west, east, south]);
  for (const pin of [west, east, south]) expect(texts()).not.toContain(pin.about);
  tap(535, 455);
  expect(pick).toHaveBeenLastCalledWith(east);
  big.open({ ...player, x: 500 }, [east]);
  expect(texts()).toContain(east.about);
});

it('omits a fallback circle whose centre is already inside a mapped neighbourhood', () => {
  const areas = [
    { name: 'Kanda 1-chome', nameJa: '神田一丁目', x: -150, z: 420, r: 500, rings: [[-400, 100, 400, 100, 400, 600, -400, 600]] },
    { name: 'Kanda', nameJa: '神田', x: 220, z: 400, r: 300 },
  ];
  const view = new BigMap(canvas, map, { ...data, areas }, rail, { pick, choose, covered: () => covered });
  view.open(player, []);
  expect(texts()).toEqual(['神田一丁目', 'Kanda 1-chome']);
});

it('keeps the numbers clear of each other and of the player, and where they are while the map is dragged', () => {
  const [a, b] = [where('1'), where('2')];
  expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(21);
  for (const [x, y] of [a, b]) expect(Math.hypot(x - 300, y - 300)).toBeGreaterThanOrEqual(23);
  canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  expect(where('1')).toEqual([expect.closeTo(a[0] - 80), expect.closeTo(a[1])]);
  expect(where('2')).toEqual([expect.closeTo(b[0] - 80), expect.closeTo(b[1])]);
  canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
  expect(where('1')[0]).toBeCloseTo(a[0] - 80);
});

it('has the places of a long district numbered on the view of its tab, however far off that is', () => {
  const ends = [spot('landmark', 'North', 0, -4900), spot('landmark', 'South', 0, 4900)];
  big.open(player, ends);
  big.choose(numbered(ends), true);
  expect(texts()).toEqual(expect.arrayContaining(['1', '2']));
});

it('keeps a tab numbered and in full on a map of another size, until the map is moved', () => {
  const ends = [spot('landmark', 'North', 0, -3000), spot('landmark', 'South', 0, 3000)];
  big.open(player, ends);
  big.choose(numbered(ends), true);
  const apart = (): number => where('2')[1] - where('1')[1];
  const before = apart();
  // the list is hidden, and leaves its room to the map
  size.height = 1000;
  resized();
  expect(apart()).toBeGreaterThan(before * 1.5);

  // moved by hand it stays where it is, and the numbers stay too
  canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  const moved = apart();
  size.height = 1400;
  resized();
  expect(apart()).toBeCloseTo(moved);
});

it.each([
  [4, 2000, 230],
  [15, 500, 230],
  [26, 500, 170],
])('keeps both ends of a walk clear of map controls with %i stops crowded at one end', (count, spread, height) => {
  size = { width: 270, height };
  covered = { left: 0, top: 0, right: 97, bottom: 44 };
  const crowd = [...Array(count).keys()].map((i) => spot('landmark', `Stop ${i}`, spread + i, -2500));
  const stops = [spot('landmark', 'Start', -spread, 2500), ...crowd];
  big.open(player, stops);
  big.choose(numbered(stops), true);
  for (const i of stops.keys()) {
    const [x, y] = where(String(i + 1));
    for (let j = 0; j < i; j++) {
      const [u, v] = where(String(j + 1));
      expect(Math.hypot(x - u, y - v)).toBeGreaterThanOrEqual(21);
    }
    for (const [at, end] of [
      [x, size.width - covered.right],
      [y, size.height - covered.bottom],
    ]) {
      expect(at).toBeGreaterThan(9);
      expect(at).toBeLessThan(end - 9);
    }
  }
});

it('keeps the numbers still when a pin is picked at the eastern limit of the map', () => {
  size = { width: 270, height: 230 };
  covered = { left: 0, top: 0, right: 97, bottom: 30 };
  const stops = Array.from({ length: 15 }, (_, i) => spot('landmark', String(i + 1), 4950 + i, i === 0 ? 1800 : -2200));
  big.open(player, stops);
  big.choose(new Map(stops.map((p) => [p, p.about])), true);
  const positions = () => stops.map((p) => where(p.about));
  const before = positions();
  big.pick(stops[0]);
  expect(positions()).toEqual(before);
});

it('finds what is under a finger: the nearest mark, a name of a district from afar, or nothing', () => {
  const long = spot('landmark', 'A long way to go', 200, -300);
  big.open(player, [...places, near, long]);
  big.choose(chosen, false);
  tap(...where('2'));
  expect(pick).toHaveBeenLastCalledWith(places[1]);
  big.show('bikes');
  // 300 m south, a third of a pixel to the metre
  tap(303, 397);
  expect(pick).toHaveBeenLastCalledWith(near);
  big.show('landmark');
  tap(550, 60);
  expect(pick).toHaveBeenLastCalledWith(null);
  // the ends of a long name are far from its mark
  big.zoom(1);
  const [x, y] = where('Old Town');
  tap(x, y);
  expect(pick).toHaveBeenLastCalledWith(null);
  const [portX, portY] = where('A long way to go');
  tap(portX + 45, portY);
  expect(pick).toHaveBeenLastCalledWith(long);
  big.toCity();
  const [betaX, betaY] = where('Beta');
  tap(betaX + 14, betaY);
  expect(choose).toHaveBeenCalledExactlyOnceWith(1);
});

it('selects the visible number even where a second pin is closer under its edge', () => {
  const number = spot('landmark', 'Tokyo · Yamanote Line', 150, 0);
  const behind = spot('landmark', 'Tokyo · Chuo Line', 130, 0);
  big.open(player, [number, behind]);
  big.choose(numbered([number]), false);
  const [x, y] = where('1');
  tap(x - 7, y);
  expect(pick).toHaveBeenLastCalledWith(number);
  tap(x - 11, y);
  expect(pick).toHaveBeenLastCalledWith(behind);
});

it('takes a tap on a name for that place, however near another mark is', () => {
  const [left, right] = [spot('landmark', 'A', 0, 0), spot('landmark', 'A long way to go', 150, 0)];
  big.open({ ...player, z: 2000 }, [left, right]);
  big.choose(numbered([right]), false);
  for (let i = 0; i < 9; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
  const [x, y] = where('A long way to go');
  tap(x - 45, y);
  expect(pick).toHaveBeenLastCalledWith(right);
});

it('finds by Enter what is next to the middle, also a store', () => {
  const enter = (): boolean => canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
  big.open(player, [store]);
  big.show('store');
  big.zoom(2);
  enter();
  expect(pick).not.toHaveBeenCalled();
  // the store is 200 m west, 171 pixels
  for (let i = 0; i < 2; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }));
  enter();
  expect(pick).toHaveBeenCalledExactlyOnceWith(store);
});

it('rings what is picked', () => {
  const rings = (): number => calls().filter((c) => c.op === 'arc' && c.args[2] === 12).length;
  expect(rings()).toBe(0);
  big.show('bikes');
  big.pick(near);
  expect(rings()).toBe(1);
});

it('shows the bike the player left, and not the one they ride', () => {
  const bike = { service: 'docomo', x: 100, z: 0, ridden: false } as const;
  const ring = (): number => calls().filter((c) => c.op === 'arc' && c.args[2] === 6).length;
  big.open({ ...player, bike }, []);
  expect(ring()).toBe(0);
  big.show('bikes');
  expect(ring()).toBe(1);
  big.open({ ...player, bike: { ...bike, ridden: true } }, []);
  expect(ring()).toBe(0);
});

it('draws the walks over the city, never too thin to see', () => {
  const end = (): number => Math.max(...calls().flatMap((c) => (c.op === 'lineTo' && c.args[1] === 0 ? [c.at[0]] : [])));
  expect(end()).toBeCloseTo(300 + 1000);
  big.zoom(1);
  expect(end()).toBeCloseTo(300 + 1600);
});

it('keeps the walking route visible at close zoom while the detailed map loads', async () => {
  const overview = { bounds, tiles: [bounds], picture: { ...image } as ImageBitmap };
  const late = new CityMap([{ ...overview, overview, picture: async () => image }], [route.points]);
  const view = new BigMap(canvas, late, data, rail, { pick, choose, covered: () => covered });
  const routeDrawn = () => calls().some((c) => c.op === 'lineTo' && c.at[0] > 1500);
  view.open(player, places);
  view.zoom(1);
  expect(routeDrawn()).toBe(true);
  await vi.waitFor(() => expect(calls().some((c) => c.op === 'drawImage' && c.args[0] === image)).toBe(true));
  expect(routeDrawn()).toBe(true);
});

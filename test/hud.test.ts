// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap } from '../src/cityMap';
import { APARTMENTS, type Apartment } from '../src/apartments';
import { element } from '../src/dom';
import { TRADES } from '../src/goods';
import { MallGround } from '../src/mallGround';
import { MALLS } from '../src/malls';
import { Hud, type Pose } from '../src/hud';
import type { District, Landmark, WorldData } from '../src/world';
import { railway } from '../e2e/fixtureRailway';
import { fakeCanvas, pageBody } from './canvas.fixture';
import { station } from './station.fixture';

const district = (id: string, code: string, name: string, nameJa: string, box: District['box']): District => ({
  id,
  code,
  name,
  nameJa,
  box,
});

const place = (name: string, nameJa: string, x: number, z: number): Landmark => ({
  id: name,
  district: 'north',
  name,
  nameJa,
  x,
  z,
  spawn: [x, z, 0],
  height: 10,
});

const data: WorldData = {
  bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
  attribution: [],
  tiles: { size: 500, names: [] },
  districts: [
    district('north', 'SJ', 'Shinjuku', '新宿', [-1000, -1000, 1000, 150]),
    district('south', 'HR', 'Harajuku', '原宿', [-1000, 150, 1000, 3000]),
  ],
  landmarks: [place('Gate', '門', 0, -24), place('Tower', '塔', 300, 0)],
  areas: [
    { name: 'Kabukicho', nameJa: '歌舞伎町', x: 0, z: 0, r: 50 },
    { name: 'Nishi', nameJa: '西新宿', x: 200, z: 0, r: 50 },
    { name: 'Omotesando', nameJa: '表参道', x: 0, z: 300, r: 50 },
  ],
  streets: [
    { name: '靖国通り', nameEn: 'Yasukuni-dori', points: [-50, 10, 50, 10] },
    { name: 'Same Road', nameEn: 'Same Road', points: [190, 0, 210, 0] },
    { name: '歌舞伎町', nameEn: 'Kabukicho Street', points: [-30, -30, 30, -30] },
  ],
  signs: [],
  boards: [],
  props: { tree: [], lamp: [], vending: [], signal: [], signal_ped: [] },
  walks: [],
  busy: [],
  traffic: { lanes: [], groups: [], signals: [], crossings: [], pedSignals: [] },
  stores: {
    kinds: { konbini: { size: [8, 8, 2.9], door: [1, 2.6], spots: [], labels: [] } },
    sites: [{ kind: 'konbini', name: 'Corner Mart', x: 24, z: 12, yaw: 0 }],
  },
  bikes: [
    { service: 'docomo', name: '区役所', x: 0, z: 60, yaw: 0, docks: 4, bikes: 2 },
    { service: 'hello', name: 'Park', x: 60, z: 0, yaw: 0, docks: 4, bikes: 2 },
    { service: 'docomo', name: '駅前', x: 0, z: -400, yaw: 0, docks: 4, bikes: 2 },
  ],
  apartments: [
    { ...APARTMENTS[0], x: 60, z: 1560 },
    { ...APARTMENTS[1], x: -60, z: 1560 },
    { ...APARTMENTS[2], x: 0, z: 2400 },
  ],
};
const picture = { width: 512, height: 256 } as ImageBitmap;
const map = new CityMap([{ bounds: data.bounds, tiles: [data.bounds], picture }]);
/** A hall east of x = 100 only. */
const halls = { areaAt: (x: number) => (x > 100 ? { name: 'East Hall', nameJa: '東', level: 'B2', ring: [] } : undefined) };

const pose = (x: number, z: number, more: Partial<Pose> = {}): Pose => ({
  x,
  z,
  heading: 0,
  facing: 0,
  below: null,
  store: null,
  home: null,
  indoors: false,
  station: null,
  bike: null,
  rail: null,
  mall: null,
  ...more,
});
/** Has the places panel show things of this kind. */
const show = (layer: string): void => element('layers').querySelector<HTMLInputElement>(`[value=${layer}]`)!.click();
const text = (id: string): string => element(id).textContent ?? '';
const plate = (): string[] => ['area-code', 'area-number', 'area-ja', 'area-en'].map(text);
const street = () => [text('street-ja'), text('street-en'), element('street').hidden];

let canvases: ReturnType<typeof fakeCanvas>;
let travel: ReturnType<typeof vi.fn<(landmark: Landmark) => void>>;
let visit: ReturnType<typeof vi.fn<(home: Apartment) => void>>;
let cycle: ReturnType<typeof vi.fn<(station: WorldData['bikes'][number]) => void>>;
let hud: Hud;

beforeEach(() => {
  document.body.innerHTML = pageBody();
  canvases = fakeCanvas();
  travel = vi.fn();
  visit = vi.fn();
  cycle = vi.fn();
  // the first apartment is the player's
  hud = new Hud(data, map, travel, station, halls, railway, { isRented: (home) => home === data.apartments[0] }, visit, cycle, vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the display', () => {
  it('offers the other time of day', () => {
    const picture = () => element('btn-time').querySelector('use')!.getAttribute('href');
    hud.setTime('night');
    expect(picture()).toBe('#i-sun');
    expect([text('time-ja'), text('time-en'), element('btn-time').getAttribute('aria-label')]).toEqual(['昼', 'Day', 'Switch to day']);
    hud.setTime('day');
    expect(picture()).toBe('#i-moon');
    expect([text('time-ja'), text('time-en'), element('btn-time').getAttribute('aria-label')]).toEqual(['夜', 'Night', 'Switch to night']);
  });

  it('drops the key hints once dismissed', () => {
    expect(element('hint').classList.contains('gone')).toBe(false);
    hud.dismissHint();
    expect(element('hint').classList.contains('gone')).toBe(true);
  });

  it('opens the places panel on where the player is, and closes it again on the same toggle', () => {
    expect(hud.placesOpen).toBe(false);
    hud.togglePlaces(pose(0, 300));
    expect(hud.placesOpen).toBe(true);
    expect(element<HTMLSelectElement>('district').selectedIndex).toBe(1);
    hud.togglePlaces(pose(0, 0));
    expect(hud.placesOpen).toBe(false);
  });

  it('travels to the place picked on the panel', () => {
    hud.togglePlaces(pose(0, 0));
    element('place-list').querySelector('button')!.click();
    expect(travel.mock.calls).toEqual([[data.landmarks[0]]]);
  });

  it('goes to the bike station picked on the panel', () => {
    hud.togglePlaces(pose(0, 0));
    show('bikes');
    element('place-list').querySelector('button')!.click();
    expect(cycle.mock.calls).toEqual([[data.bikes[0]]]);
  });
});

describe('the apartments', () => {
  it('are houses on the minimap, those near enough, and green if they are rented', () => {
    const canvas = sized();
    hud.update(0, pose(0, 1500));
    const fills = canvases.of(canvas).of('fill');
    expect(fills.filter((call) => call.fillStyle === '#8fc31f')).toHaveLength(1);
    expect(fills.filter((call) => call.fillStyle === '#d9553a')).toHaveLength(1);
  });

  it('are named under the plate, at the door and inside', () => {
    const [mine, free] = data.apartments;
    hud.update(0, pose(0, 0, { home: free }));
    expect(street()).toEqual([free.nameJa, 'Apartment for rent', false]);
    hud.refresh(pose(0, 0, { home: mine }));
    expect(street()).toEqual([mine.nameJa, 'Your home', false]);
    hud.refresh(pose(0, 0, { home: mine, indoors: true }));
    expect(street()).toEqual([`${mine.nameJa} ${mine.number}`, 'Your home, 13th floor', false]);
  });

  it('are visited from the panel', () => {
    hud.togglePlaces(pose(0, 1500));
    show('home');
    element('place-list').querySelector('button')!.click();
    expect(visit.mock.calls).toEqual([[data.apartments[0]]]);
    expect(travel).not.toHaveBeenCalled();
  });
});

describe('the place plate', () => {
  it('names the area around the player, and the street they are on', () => {
    hud.update(0, pose(0, 0));
    expect(plate()).toEqual(['SJ', '01', '歌舞伎町', 'Kabukicho']);
    expect(street()).toEqual(['靖国通り', 'Yasukuni-dori', false]);
  });

  it('counts the areas of each district for themselves, under its code', () => {
    hud.update(0, pose(200, 0));
    expect(plate()).toEqual(['SJ', '02', '西新宿', 'Nishi']);
    hud.refresh(pose(0, 300));
    expect(plate()).toEqual(['HR', '01', '表参道', 'Omotesando']);
  });

  it('falls back to the district and its code alone away from every area, and shows no street from afar', () => {
    hud.update(0, pose(0, 80));
    expect(plate()).toEqual(['', 'SJ', '新宿', 'Shinjuku']);
    expect(street()).toEqual(['', '', true]);
  });

  it('names a street only near where it runs, not on its line beyond its ends', () => {
    hud.update(0, pose(0, 37));
    expect(street()).toEqual(['靖国通り', 'Yasukuni-dori', false]);
    hud.refresh(pose(0, 39));
    expect(element('street').hidden).toBe(true);
    hud.refresh(pose(90, 10));
    expect(element('street').hidden).toBe(true);
  });

  it('does not repeat a street name that has no other reading', () => {
    hud.update(0, pose(200, 0));
    expect(street()).toEqual(['Same Road', '', false]);
  });

  it('leaves out a street that only repeats the name above it', () => {
    hud.update(0, pose(0, -30));
    expect(text('area-ja')).toBe('歌舞伎町');
    expect(element('street').hidden).toBe(true);
  });

  it('tells the style how long the name is, for a long one to be shrunk', () => {
    const chars = (): string => element('plate').style.getPropertyValue('--chars');
    hud.update(0, pose(0, 0));
    expect(chars()).toBe('4');
    hud.refresh(pose(200, 0));
    expect(chars()).toBe('3');
  });

  it('names the convenience store the player is in instead of the street', () => {
    hud.update(0, pose(24, 10, { store: 0 }));
    expect([text('street-ja'), text('street-en'), element('street').hidden]).toEqual(['Corner Mart', 'Convenience store', false]);
  });

  it('names the hall and level below ground, or just the station between halls', () => {
    hud.update(0, pose(0, 0));
    expect(element('street').hidden).toBe(false);
    hud.refresh(pose(200, 0, { below: 1 }));
    expect(plate()).toEqual(['SJ', 'B2', '東', 'East Hall']);
    expect(element('street').hidden).toBe(true);
    hud.refresh(pose(0, 0, { below: 1 }));
    expect(plate()).toEqual(['SJ', 'B1', '新宿駅', 'Shinjuku Station']);
  });

  it('is rewritten four times a second at most, and at once on demand', () => {
    hud.update(1000, pose(0, 0));
    hud.update(1100, pose(200, 0));
    expect(text('area-en')).toBe('Kabukicho');
    hud.update(1250, pose(200, 0));
    expect(text('area-en')).toBe('Nishi');
    hud.refresh(pose(0, 0));
    expect(text('area-en')).toBe('Kabukicho');
  });
});

/** The minimap with a size, without which it is not drawn. */
function sized(): HTMLCanvasElement {
  const canvas = element<HTMLCanvasElement>('minimap');
  Object.defineProperty(canvas, 'clientWidth', { value: 200 });
  return canvas;
}

describe('a mall', () => {
  it('is on the plate with its floor and the shop or what the floor is for, and on the minimap as its plan', () => {
    const ground = new MallGround(MALLS[1]);
    hud.refresh(pose(0, 0, { mall: { ground, shop: null } }));
    expect(plate()).toEqual(['SJ', '1F', 'フラッグス', 'Flags']);
    expect(street()).toEqual(['GAP・カフェ', 'GAP and café', false]);
    hud.refresh(pose(0, 0, { mall: { ground, shop: { name: 'GAP', kind: 'mall-fashion' } } }));
    expect(street()).toEqual(['GAP', 'Fashion', false]);

    const canvas = sized();
    const fills = () =>
      canvases
        .of(canvas)
        .of('fill')
        .map(({ fillStyle }) => fillStyle);
    const hall = '#8b92a5';
    hud.refresh(pose(0, 0));
    expect(fills().length).toBeGreaterThan(0);
    expect(fills()).not.toContain(hall);
    hud.refresh(pose(0, 0, { mall: { ground, shop: null } }));
    expect(fills()).toContain(hall);
  });
});

describe('the minimap', () => {
  it('releases the street map when a station or mall floor replaces it', () => {
    sized();
    const hide = vi.spyOn(map, 'hide');
    hud.update(0, pose(0, 0));
    expect(hide).not.toHaveBeenCalled();
    hud.update(1, pose(0, 0, { below: 1 }));
    expect(hide).toHaveBeenCalledWith('minimap');
    hide.mockClear();
    hud.update(2, pose(0, 0));
    hud.update(3, pose(0, 0, { mall: { ground: new MallGround(MALLS[1]), shop: null } }));
    expect(hide).toHaveBeenCalledWith('minimap');
  });

  /** The dots of the landmarks, not the one the N stands on. */
  const dots = (canvas: HTMLCanvasElement) =>
    canvases
      .of(canvas)
      .of('arc')
      .filter((c) => c.args[2] === 3.5);

  it('is left alone while it has no size on screen', () => {
    hud.update(0, pose(0, 0));
    expect(canvases.all.filter((c) => c.canvas.id === 'minimap')).toEqual([]);
  });

  it('is sharp on a dense screen, but never finer than two pixels to one', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const canvas = sized();
    hud.update(0, pose(0, 0));
    expect([canvas.width, canvas.height]).toEqual([400, 400]);
    expect(canvases.of(canvas).of('fillRect')[0].at).toEqual([0, 0]);
    // drawn at twice the size: N sits at (100, 10.5) of the 200 the minimap takes on screen
    expect(canvases.of(canvas).of('fillText').at(-1)!.at).toEqual([200, 21]);
  });

  it('puts the map under the player, 120 m from middle to rim', () => {
    const canvas = sized();
    hud.update(0, pose(20, 40));
    const [drawn] = canvases.of(canvas).of('drawImage');
    const perMetre = 100 / 120;
    expect(drawn.args).toEqual([picture, -120 * perMetre, -140 * perMetre, 200 * perMetre, 200 * perMetre]);
    // its origin is the centre of the minimap, where the player is
    expect(drawn.at).toEqual([expect.closeTo(100 - 120 * perMetre), expect.closeTo(100 - 140 * perMetre)]);
  });

  it('holds places beyond the rim on it, dimmed', () => {
    const canvas = sized();
    hud.update(0, pose(12, 24));
    const [near, far] = dots(canvas);
    expect([near.at, near.fillStyle]).toEqual([[expect.closeTo(90), expect.closeTo(60)], '#ffd400']);
    // 93 px out from the middle, towards where it is
    expect([far.at, far.fillStyle]).toEqual([[expect.closeTo(192.68), expect.closeTo(92.28)], '#ffd40088']);
  });

  it('marks the convenience stores within the rim, in the street only', () => {
    const canvas = sized();
    const marks = (): [number, number][] =>
      canvases
        .of(canvas)
        .of('rect')
        .map((c) => c.at);
    hud.update(0, pose(0, 0));
    // 6 px across, its middle 24 m east and 12 m south of the player
    expect(marks()).toEqual([[expect.closeTo(100 + 20 - 3), expect.closeTo(100 + 10 - 3)]]);
    hud.update(1, pose(24, 130));
    hud.update(1, pose(24, 12, { below: 0 }));
    expect(marks()).toHaveLength(1);
  });

  it('says what the marks of the stores on it stand for, of the kinds that are there', () => {
    sized();
    const key = element('map-key');
    const lines = (): (string | null)[] => (key.hidden ? [] : [...key.children].map((line) => line.textContent));
    hud.update(0, pose(0, 0));
    expect(lines()).toEqual(['Convenience store']);
    expect((key.firstElementChild as HTMLElement).style.getPropertyValue('--kind')).toBe(TRADES.konbini.pin);
    // out of sight of the store, back, and below ground
    hud.update(1, pose(24, 130));
    expect(lines()).toEqual([]);
    hud.update(1, pose(24, 12));
    expect(lines()).toEqual(['Convenience store']);
    hud.update(1, pose(24, 12, { below: 0 }));
    expect(lines()).toEqual([]);
  });

  it('marks the bike stations, and holds the nearest at the rim, on a bike the nearest that takes it back', () => {
    const canvas = sized();
    /** The top corners of the diamonds drawn last: 5 px over the middle, 7 px for the nearest. */
    const drawn = (more: Partial<Pose>, x = 0, z = 0): [number, number][] => {
      const before = canvases.of(canvas).of('moveTo').length;
      hud.update(0, pose(x, z, more));
      const corners = canvases.of(canvas).of('moveTo').slice(before);
      // the arrow of the player is drawn last
      return corners.slice(0, -1).map((c) => c.at);
    };
    expect(drawn({})).toEqual([
      [expect.closeTo(100), expect.closeTo(150 - 7)],
      [expect.closeTo(150), expect.closeTo(100 - 5)],
    ]);
    // on foot too, but not from the far end of the city
    expect(drawn({}, 0, -1399)).toEqual([[expect.closeTo(100), expect.closeTo(193 - 7)]]);
    expect(drawn({}, 0, -1401)).toEqual([]);
    const bike = { service: 'docomo', x: 0, z: 0, ridden: true } as const;
    expect(drawn({ bike })[0]).toEqual([expect.closeTo(100), expect.closeTo(150 - 7)]);
    // the one to the north is nearer, and kept 17 px off the N
    expect(drawn({ bike }, 0, -260)).toEqual([[expect.closeTo(100), expect.closeTo(27 - 7)]]);
    expect(drawn({ bike, below: 0 })).toEqual([]);
  });

  it('keeps the nearest bike station clear of the N, whichever way the map is turned', () => {
    const canvas = sized();
    for (const heading of [0, 1, Math.PI / 2, 4]) {
      // from just inside the rim to far beyond it, due north and a little to either side
      for (const [x, z] of [
        [0, -300],
        [0, -285],
        [12, -260],
        [-12, -260],
      ]) {
        hud.update(0, pose(x, z, { heading, bike: { service: 'docomo', x, z, ridden: true } }));
        const drawn = canvases.of(canvas);
        const [left, top] = drawn.of('moveTo').at(-2)!.at;
        const [nx, ny] = drawn.of('fillText').at(-1)!.at;
        expect(Math.hypot(left - nx, top + 7 - (ny - 0.5))).toBeGreaterThan(16.99);
      }
    }
  });

  it('shows where a bike was left, at the rim if that is far', () => {
    const canvas = sized();
    const ring = (x: number): [number, number] | undefined => {
      hud.update(0, pose(0, 0, { bike: { service: 'hello', x, z: 0, ridden: false } }));
      return canvases
        .of(canvas)
        .of('arc')
        .filter((c) => c.args[2] === 5)
        .at(-1)?.at;
    };
    expect(ring(24)).toEqual([expect.closeTo(120), expect.closeTo(100)]);
    expect(ring(600)).toEqual([expect.closeTo(193), expect.closeTo(100)]);
  });

  it('leaves off the places more than a kilometre away', () => {
    const canvas = sized();
    // Gate is 1,000 m north, and Tower a little further
    hud.update(0, pose(0, 976));
    expect(dots(canvas).map((c) => c.at)).toEqual([[expect.closeTo(100), expect.closeTo(7)]]);
    // 2 m further south no dot is added
    hud.update(10, pose(0, 978));
    expect(dots(canvas)).toHaveLength(1);
  });

  it('turns with the camera, keeping N towards north', () => {
    const canvas = sized();
    const north = (): [number, number] => canvases.of(canvas).of('fillText').at(-1)!.at;
    hud.update(0, pose(0, 0));
    expect(north()).toEqual([100, 10.5]);
    // looking west, north is to the right
    hud.update(10, pose(0, 0, { heading: Math.PI / 2 }));
    expect(north()).toEqual([expect.closeTo(190), expect.closeTo(100.5)]);
    // and the north-west corner of the map, 100 m off each way, to the top right
    const corner = canvases.of(canvas).of('drawImage').at(-1)!.at;
    expect(corner).toEqual([expect.closeTo(100 + 100 / 1.2), expect.closeTo(100 - 100 / 1.2)]);
  });

  it('points the arrow where the player faces, seen from where the camera looks', () => {
    const canvas = sized();
    const tip = (): [number, number] => canvases.of(canvas).of('moveTo').at(-1)!.at;
    hud.update(0, pose(0, 0, { heading: Math.PI / 2, facing: Math.PI / 2 }));
    expect(tip()).toEqual([expect.closeTo(100), expect.closeTo(91)]);
    // looking west, a player who faces north has turned to the right
    hud.update(10, pose(0, 0, { heading: Math.PI / 2, facing: 0 }));
    expect(tip()).toEqual([expect.closeTo(109), expect.closeTo(100)]);
  });

  it('shows the plan of the station instead of the map below ground, drawn closer: 55 m to the rim', () => {
    const canvas = sized();
    hud.update(0, pose(20, 0, { below: 1 }));
    const drawn = canvases.of(canvas).of('drawImage');
    expect(drawn).toHaveLength(station.sheets.length);
    expect(drawn.map((c) => c.args[0])).not.toContain(picture);
    // the player's own sheet goes on top, bright
    expect(drawn.map((c) => c.alpha)).toEqual([0.3, 0.3, 1]);
    // the hall spans x 10..30 and z -5..5, with 2 m to spare all round
    const perMetre = 100 / 55;
    expect(drawn[2].args.slice(1)).toEqual([-12, -7, 24, 14].map((metres) => expect.closeTo(metres * perMetre)));
  });

  it('leaves the rest of the display working where the browser gives no 2D canvas', () => {
    sized();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    hud.togglePlaces(pose(0, 0));
    hud.update(0, pose(0, 0));
    expect(hud.placesOpen).toBe(true);
    expect(text('area-en')).toBe('Kabukicho');
  });
});

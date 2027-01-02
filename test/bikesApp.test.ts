// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityMap } from '../src/cityMap';
import { BagApp } from '../src/bagApp';
import { BikesApp } from '../src/bikesApp';
import { element } from '../src/dom';
import { Phone } from '../src/phone';
import { Rental, type RentedBike } from '../src/rental';
import { Shop } from '../src/shop';
import type { BikeStation } from '../src/world';
import { fakeCanvas, pageBody } from './canvas.fixture';

const stations: BikeStation[] = [
  { service: 'docomo', name: '駅前', x: 0, z: -400, yaw: 0, docks: 4, bikes: 3 },
  { service: 'hello', name: '公園', x: 100, z: 0, yaw: 0, docks: 3, bikes: 1 },
  { service: 'docomo', name: '役所', x: 0, z: 200, yaw: 0, docks: 5, bikes: 2 },
  { service: 'docomo', name: '北口', x: 0, z: -2500, yaw: 0, docks: 4, bikes: 2 },
];
const bounds = { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 };
const picture = { width: 512, height: 512 } as ImageBitmap;
const map = new CityMap([{ bounds, tiles: [bounds], picture }]);

const screen = (): HTMLElement => element('phone-screen');
const rows = (): string[] => [...screen().querySelectorAll('.stations .row')].map((row) => row.textContent!.replace(/\u00a0/g, ' '));
const chosen = (): string => screen().querySelector('.stations .on .words span')!.textContent!;
const own = (): string | undefined =>
  screen()
    .querySelector('.own')
    ?.textContent?.replace(/\u00a0/g, ' ');
const canvas = (): HTMLCanvasElement => screen().querySelector('canvas')!;
const button = (words: string): HTMLButtonElement => [...screen().querySelectorAll('button')].find((b) => b.textContent!.includes(words))!;

let rental: Rental;
let phone: Phone;
let size: { width: number; height: number };
let canvases: ReturnType<typeof fakeCanvas>;
let at: { x: number; z: number };
const goTo = vi.fn();
const goToBike = vi.fn();
const bike = (more: Partial<RentedBike>): RentedBike => ({ service: 'docomo', home: 0, x: 0, z: 0, yaw: 0, ridden: true, ...more });

const phoneOf = (rental: Rental, of = map): Phone => {
  const app = new BikesApp(rental, of, bounds, { player: () => ({ ...at, facing: 0 }), goTo, goToBike });
  const on = { opening: () => {}, closed: () => {}, time: () => 'day' as const, place: () => ['新宿', 'Shinjuku', '新宿'] as const };
  return new Phone([app], new BagApp({ bag: new Map() }), { purse: 5000 }, on);
};
const open = (): void => {
  phone.takeOut();
  button('Bikes').click();
};
/** The numbers on the pins as last drawn, and where their heads are. */
const pins = (): { number: string; at: [number, number] }[] => {
  const all = canvases.of(canvas()).calls;
  const last = all.map((c) => c.op).lastIndexOf('drawImage');
  return all.slice(last).flatMap(({ op, args, at }) => (op === 'fillText' ? [{ number: String(args[0]), at }] : []));
};

beforeEach(() => {
  document.body.innerHTML = pageBody();
  canvases = fakeCanvas();
  size = { width: 324, height: 238 };
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly report: () => void) {}
      observe(): void {
        this.report();
      }
      disconnect = vi.fn();
    },
  );
  at = { x: 0, z: 0 };
  goTo.mockReset();
  goToBike.mockReset();
  const shop = new Shop(() => ({ getItem: () => null, setItem: () => {} }));
  rental = new Rental(stations, shop, () => {});
  phone = phoneOf(rental);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the bikes app', () => {
  it('has none in the other city', () => {
    at = { x: -20_000, z: 0 };
    open();
    expect(rows()).toEqual([]);
    expect(screen().textContent).toContain('There are none in this city yet.');
  });

  it('lists the stations by distance with the bikes they have, the nearest open', () => {
    open();
    expect(rows()).toEqual([
      '公園HELLO CYCLING · 1 bike100 m',
      '役所Docomo Bike Share · 2 bikes200 m',
      '駅前Docomo Bike Share · 3 bikes400 m',
      '北口Docomo Bike Share · 2 bikes2.5 km',
    ]);
    expect(chosen()).toBe('公園');
    expect(screen().querySelector('.do')!.textContent).toContain('¥160a ride, paid at the rack');
    expect(own()).toBeUndefined();
  });

  it('leads to the station chosen in the list', () => {
    open();
    button('駅前').click();
    expect(chosen()).toBe('駅前');
    expect(document.activeElement!.textContent).toContain('駅前');
    expect(document.activeElement!.getAttribute('aria-expanded')).toBe('true');
    button('Go there').click();
    expect([phone.isOpen, goTo.mock.calls]).toEqual([false, [[stations[0]]]]);
  });

  it('has a pin for each with its bikes, the chosen one last and larger, to be pressed', () => {
    open();
    expect(pins().map((p) => p.number)).toEqual(['2', '3', '2', '1']);
    const [, station] = pins();
    canvas().dispatchEvent(new MouseEvent('click', { clientX: 1, clientY: 1 }));
    expect(chosen()).toBe('公園');
    const press = new MouseEvent('click');
    Object.defineProperties(press, { offsetX: { value: station.at[0] + 5 }, offsetY: { value: station.at[1] } });
    canvas().dispatchEvent(press);
    expect(chosen()).toBe('駅前');
    expect(pins().at(-1)!.number).toBe('3');
  });

  it('shows the city as soon as its picture has come in', async () => {
    phone = phoneOf(rental, new CityMap([{ bounds, tiles: [bounds], picture: async () => picture }]));
    open();
    const painted = (): number => canvases.of(canvas()).of('drawImage').length;
    expect(painted()).toBe(0);
    await vi.waitFor(() => expect(painted()).toBe(1));
  });

  it.each(['home', 'bag', 'close'])('releases the map when leaving Bikes via %s without a resize', async (way) => {
    const close = vi.fn();
    const load = vi.fn(async () => ({ ...picture, close }));
    phone = phoneOf(rental, new CityMap([{ bounds, tiles: [bounds], picture: load }]));
    open();
    await Promise.resolve();
    expect(canvases.of(canvas()).of('drawImage')).toHaveLength(1);
    if (way === 'home') element('phone-bar').click();
    else if (way === 'bag') element('phone').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' }));
    else phone.close();
    expect(close).toHaveBeenCalledOnce();
    open();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('takes a press on pins over each other for the one on top, and a press beside them for the nearest', () => {
    // 14 px apart, with the nearest station's larger pin over the other
    at = { x: 0, z: 195 };
    rental = new Rental(
      [stations[2], { ...stations[1], x: 0, z: 240 }],
      new Shop(() => ({ getItem: () => null, setItem: () => {} })),
      () => {},
    );
    phone = phoneOf(rental);
    open();
    const press = (x: number, y: number): void => {
      const click = new MouseEvent('click');
      Object.defineProperties(click, { offsetX: { value: x }, offsetY: { value: y } });
      canvas().dispatchEvent(click);
    };
    const [under, over] = pins();
    const [dx, dy] = [under.at[0] - over.at[0], under.at[1] - over.at[1]];
    const apart = Math.hypot(dx, dy);
    expect(apart).toBeLessThan(26);
    // in the head on top, but nearer to the middle of the one under it
    const part = 15 / apart;
    expect(part).toBeGreaterThan(0.5);
    press(over.at[0] + dx * part, over.at[1] + dy * part);
    expect(chosen()).toBe('役所');
    press(under.at[0] + (dx / apart) * 14, under.at[1] + (dy / apart) * 14);
    expect(chosen()).toBe('公園');
  });

  it('is drawn closer where the map is low', () => {
    open();
    const wide = canvases.of(canvas()).of('drawImage').at(-1)!.args[3] as number;
    size.height = 104;
    open();
    expect(canvases.of(canvas()).of('drawImage').at(-1)!.args[3]).toBeCloseTo((6000 * 80) / 240);
    expect(wide).toBeLessThan(6000 * 0.4);
  });

  it('has the stations that take the bike back for whoever rides, with their free places', () => {
    rental.bike = bike({});
    rental.docks[0].fill(true);
    open();
    expect(rows()).toEqual([
      '役所Docomo Bike Share · 3 free200 m',
      '駅前Docomo Bike Share · takes yours too400 m',
      '北口Docomo Bike Share · 2 free2.5 km',
    ]);
    expect(own()).toBe('You are ridingReturn it at any Docomo Bike Share station');
    expect(screen().querySelector('.do')!.textContent).toContain('Hand your bike in here');
  });

  it('leaves out the station a bike was just taken from until it has been ridden off', () => {
    const near = { x: 0, z: -398.8, yaw: 0, speed: 0 };
    at = near;
    rental.update(near);
    rental.use();
    open();
    expect(rows().map((row) => row.slice(0, 2))).toEqual(['役所', '北口']);
    rental.update({ ...near, z: -380 });
    open();
    expect(rows().map((row) => row.slice(0, 2))).toEqual(['駅前', '役所', '北口']);
  });

  it('keeps the distances and the map up to date aboard a train, in the order they were', () => {
    rental.bike = bike({ x: 0, z: 30, ridden: false });
    open();
    const maps = (): number => canvases.of(canvas()).of('drawImage').length;
    const before = maps();
    at = { x: 0, z: -2 };
    phone.update();
    expect([own(), maps()]).toEqual(['Your bikeLeft in the street, 32 mGo to it', before]);
    at = { x: 0, z: -400 };
    phone.update();
    phone.update();
    expect(rows().map((row) => row.slice(0, 2) + row.split(/bikes?/)[1])).toEqual(['公園412 m', '役所600 m', '駅前0 m', '北口2.1 km']);
    expect([own(), maps()]).toEqual(['Your bikeLeft in the street, 430 mGo to it', before + 1]);
    // the chosen one still has its distance after the list is made again
    button('駅前').click();
    expect(rows()[2]).toContain('0 m');
  });

  it('leads back to a bike left in the street', () => {
    rental.bike = bike({ service: 'hello', x: 30, z: 40, ridden: false });
    open();
    expect(own()).toBe('Your bikeLeft in the street, 50 mGo to it');
    // as a ring on the map
    expect(canvases.of(canvas()).of('arc').at(-1)!.args[2]).toBe(7);
    expect(rows()).toHaveLength(4);
    button('Go to it').click();
    expect([phone.isOpen, goToBike.mock.calls]).toEqual([false, [[rental.bike]]]);
  });
});

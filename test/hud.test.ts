// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { element, Hud, type Pose } from '../src/hud';
import type { WorldData } from '../src/world';
import { fakeCanvas } from './canvas.fixture';
import { station } from './station.fixture';

const html = readFileSync('index.html', 'utf8');
/** The game's own markup, without the script that would start it. */
const BODY = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');

const place = (name: string, nameJa: string, x: number, z: number): WorldData['landmarks'][number] => ({
  id: name,
  name,
  nameJa,
  x,
  z,
  spawn: [x, z, 0],
  height: 10,
});

const data: WorldData = {
  bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
  attribution: ['Map data one', 'Survey two'],
  landmarks: [place('Gate', '門', 0, -24), place('Tower', '塔', 300, 0)],
  areas: [
    { name: 'Kabukicho', nameJa: '歌舞伎町', x: 0, z: 0, r: 50 },
    { name: 'Nishi', nameJa: '西新宿', x: 200, z: 0, r: 50 },
  ],
  streets: [
    { name: '靖国通り', nameEn: 'Yasukuni-dori', points: [-50, 10, 50, 10] },
    { name: 'Same Road', nameEn: 'Same Road', points: [190, 0, 210, 0] },
  ],
  signs: [],
  props: { tree: [], lamp: [], vending: [], signal: [], signal_ped: [] },
  walks: [],
  traffic: { lanes: [], groups: [], signals: [], crossings: [], pedSignals: [] },
  stores: { size: [8, 8, 2.9], door: [1, 2.6], spots: [], sites: [{ name: 'Corner Mart', x: 24, z: 12, yaw: 0 }] },
};
const map = { width: 512, height: 256 } as ImageBitmap;
/** A hall east of x = 100 only. */
const halls = { areaAt: (x: number) => (x > 100 ? { name: 'East Hall', nameJa: '東', level: 'B2', ring: [] } : undefined) };

const pose = (x: number, z: number, more: Partial<Pose> = {}): Pose => ({ x, z, heading: 0, facing: 0, below: null, store: null, ...more });
const text = (id: string): string => element(id).textContent ?? '';
const plate = (): string[] => ['area-number', 'area-ja', 'area-en'].map(text);

let canvases: ReturnType<typeof fakeCanvas>;
let travel: ReturnType<typeof vi.fn<(landmark: WorldData['landmarks'][number]) => void>>;
let hud: Hud;

beforeEach(() => {
  document.body.innerHTML = BODY;
  canvases = fakeCanvas();
  travel = vi.fn();
  hud = new Hud(data, map, travel, station, halls);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the parts of the page', () => {
  it('are found by id, and a missing one is named', () => {
    expect(element('minimap').tagName).toBe('CANVAS');
    expect(() => element('nope')).toThrow('missing #nope');
  });

  it('credit the data', () => {
    expect([...element('attribution').children].map((p) => p.textContent)).toEqual(['Map data one', 'Survey two']);
  });

  it('offer the other time of day', () => {
    hud.setTime('night');
    expect([text('time-ja'), text('time-en'), element('btn-time').getAttribute('aria-label')]).toEqual(['昼', 'Day', 'Switch to day']);
    hud.setTime('day');
    expect([text('time-ja'), text('time-en'), element('btn-time').getAttribute('aria-label')]).toEqual(['夜', 'Night', 'Switch to night']);
  });

  it('drop the key hints once dismissed', () => {
    expect(element('hint').classList.contains('gone')).toBe(false);
    hud.dismissHint();
    expect(element('hint').classList.contains('gone')).toBe(true);
  });
});

describe('the place plate', () => {
  it('names the area around the player, and the street they are on', () => {
    hud.update(0, pose(0, 0));
    expect(plate()).toEqual(['02', '歌舞伎町', 'Kabukicho']);
    expect([text('street-ja'), text('street-en'), element('street').hidden]).toEqual(['靖国通り', 'Yasukuni-dori', false]);
  });

  it('falls back to the district away from every area, and shows no street from afar', () => {
    hud.update(0, pose(0, 80));
    expect(plate()).toEqual(['01', '新宿', 'Shinjuku']);
    expect(element('street').hidden).toBe(true);
    expect(text('street-ja')).toBe('');
  });

  it('does not repeat a street name that has no other reading', () => {
    hud.update(0, pose(200, 0));
    expect([text('street-ja'), text('street-en')]).toEqual(['Same Road', '']);
    expect(plate()).toEqual(['03', '西新宿', 'Nishi']);
  });

  it('names the convenience store the player is in instead of the street', () => {
    hud.update(0, pose(24, 10, { store: 0 }));
    expect([text('street-ja'), text('street-en'), element('street').hidden]).toEqual(['Corner Mart', 'Convenience store', false]);
  });

  it('names the hall and level below ground, or just the station between halls', () => {
    hud.update(0, pose(0, 0));
    expect(element('street').hidden).toBe(false);
    hud.refresh(pose(200, 0, { below: 1 }));
    expect(plate()).toEqual(['B2', '東', 'East Hall']);
    expect(element('street').hidden).toBe(true);
    hud.refresh(pose(0, 0, { below: 1 }));
    expect(plate()).toEqual(['B1', '新宿駅', 'Shinjuku Station']);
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

describe('the places panel', () => {
  const dialog = (): HTMLDialogElement => element<HTMLDialogElement>('places');
  const buttons = (): HTMLButtonElement[] => [...element('place-list').querySelectorAll('button')];
  const key = (code: string, repeat = false): void => {
    buttons()[0].dispatchEvent(new KeyboardEvent('keydown', { code, repeat, bubbles: true }));
  };

  it('lists the places with their distance, and closes again on the same toggle', () => {
    expect(hud.placesOpen).toBe(false);
    hud.togglePlaces(pose(60, 56));
    expect(hud.placesOpen).toBe(true);
    expect(buttons().map((b) => [...b.children].map((part) => part.textContent))).toEqual([
      ['1', '門', 'Gate', '100 m'],
      ['2', '塔', 'Tower', '246 m'],
    ]);
    expect(buttons()[0].querySelector<HTMLElement>('.ja')!.lang).toBe('ja');
    hud.togglePlaces(pose(0, 0));
    expect(hud.placesOpen).toBe(false);
  });

  it('takes the player to the place they pick', () => {
    hud.togglePlaces(pose(0, 0));
    buttons()[1].click();
    expect(travel).toHaveBeenCalledExactlyOnceWith(data.landmarks[1]);
    expect(hud.placesOpen).toBe(false);
  });

  it('closes on its button, on the backdrop and on the key that opened it, which the game then does not see', () => {
    const game = vi.fn();
    window.addEventListener('keydown', game);
    hud.togglePlaces(pose(0, 0));
    element('places-close').click();
    expect(hud.placesOpen).toBe(false);

    hud.togglePlaces(pose(0, 0));
    // a click inside the sheet is not the backdrop
    element('place-list').click();
    expect(hud.placesOpen).toBe(true);
    dialog().click();
    expect(hud.placesOpen).toBe(false);

    hud.togglePlaces(pose(0, 0));
    key('KeyW');
    key('KeyM', true);
    expect(hud.placesOpen).toBe(true);
    expect(game).toHaveBeenCalledTimes(2);
    key('KeyM');
    expect(hud.placesOpen).toBe(false);
    expect(game).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', game);
  });

  it('draws the whole map with each place numbered and the player pointing the way they face', () => {
    hud.togglePlaces(pose(50, 50, { facing: Math.PI / 2 }));
    const canvas = element<HTMLCanvasElement>('overview');
    expect([canvas.width, canvas.height]).toEqual([512, 256]);
    const ctx = canvases.of(canvas);
    expect(ctx.of('drawImage').map((c) => c.args)).toEqual([[map, 0, 0]]);
    // the middle of the world is the middle of the map
    expect(ctx.of('fillText').map((c) => [c.args[0], c.at])).toEqual([
      ['1', [256, (76 / 200) * 256 + 1]],
      ['2', [1024, 129]],
    ]);
    const [tip] = ctx.of('moveTo').map((c) => c.at);
    // facing west: the tip of the arrow is left of the player, level with them
    expect(tip[0]).toBeCloseTo(384 - 9 * 2.2);
    expect(tip[1]).toBeCloseTo(192);
  });
});

describe('the minimap', () => {
  const sized = (): HTMLCanvasElement => {
    const canvas = element<HTMLCanvasElement>('minimap');
    Object.defineProperty(canvas, 'clientWidth', { value: 200 });
    return canvas;
  };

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
    expect(drawn.args).toEqual([map, -120 * perMetre, -140 * perMetre, 200 * perMetre, 200 * perMetre]);
    // its origin is the centre of the minimap, where the player is
    expect(drawn.at).toEqual([expect.closeTo(100 - 120 * perMetre), expect.closeTo(100 - 140 * perMetre)]);
  });

  it('holds places beyond the rim on it, dimmed', () => {
    const canvas = sized();
    hud.update(0, pose(12, 24));
    const [near, far] = canvases.of(canvas).of('arc');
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

  it('turns with the camera, keeping N towards north', () => {
    const canvas = sized();
    const north = (): [number, number] => canvases.of(canvas).of('fillText').at(-1)!.at;
    hud.update(0, pose(0, 0));
    expect(north()).toEqual([100, 10.5]);
    // looking west, north is to the right
    hud.update(10, pose(0, 0, { heading: Math.PI / 2, facing: Math.PI / 2 }));
    expect(north()).toEqual([expect.closeTo(190), expect.closeTo(100.5)]);
    // and the north-west corner of the map, 100 m off each way, to the top right
    const corner = canvases.of(canvas).of('drawImage').at(-1)!.at;
    expect(corner).toEqual([expect.closeTo(100 + 100 / 1.2), expect.closeTo(100 - 100 / 1.2)]);
    // and the arrow of a player facing the way the camera looks points up
    const [tipX, tipY] = canvases.of(canvas).of('moveTo').at(-1)!.at;
    expect([tipX, tipY]).toEqual([expect.closeTo(100), expect.closeTo(91)]);
  });

  it('shows the plan of the station instead of the map below ground', () => {
    const canvas = sized();
    hud.update(0, pose(20, 0, { below: 1 }));
    const drawn = canvases.of(canvas).of('drawImage');
    expect(drawn).toHaveLength(station.sheets.length);
    expect(drawn.map((c) => c.args[0])).not.toContain(map);
    // the player's own sheet goes on top, bright
    expect(drawn.map((c) => c.alpha)).toEqual([0.3, 0.3, 1]);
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

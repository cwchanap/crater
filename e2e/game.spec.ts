/** Drives the production build with real key presses, mouse and touch. */
import { existsSync } from 'node:fs';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import central from '../data/central/guide.json';
import { APARTMENTS } from '../src/apartments';
import { type Bounds, CollisionWorld } from '../src/collision';
import { doorstep } from '../src/homes';
import { TRADES } from '../src/goods';
import { WORKPLACE } from '../src/jobs';
import { MallGround } from '../src/mallGround';
import { doorInCity, flightsFrom, frameOf, lanes, streetFloor } from '../src/mallPlan';
import { inDoorway, mallLandmarks, MALLS } from '../src/malls';
import { yawFromDirection } from '../src/math';
import { RAMEN } from '../src/meals';
import { Places, type Spot } from '../src/places';
import { SERVICES } from '../src/rental';
import { LINES, SECTIONS } from '../src/sections';
import { addressOf, toWorld } from '../src/storeRooms';
import { TILE_RANGE, tileAt, tileGrid, tilesWithin } from '../src/tiles';
import type { RailwayData, StationData, WorldData } from '../src/world';
import { FLIGHT, foot, INNER, NORTH, OUTER, SOUTH } from './fixtureRailway';
import { FIXTURE, readWorld } from './world';

const R = 0.35;

interface Stats {
  player: { x: number; y: number; z: number; yaw: number; speed: number };
  firstPerson: boolean;
  time: string;
  camera: [number, number, number];
  /** 'street' or the id of a sheet of station.json */
  place: string;
  calls: number;
  triangles: number;
  cars: number;
  carsDrawn: number;
  carsMoving: number;
  carsRescued: number;
  /** The store the player is in, and the id of the spot within reach there */
  store: number | null;
  spot: string | null;
  /** The meal they have a ticket for there, how much is left of the one before them, and whether they sit. */
  ticket: string | null;
  dish: number | null;
  seated: boolean;
  /** The bike station the player is at, what E does with bikes there, and the bike they have out. */
  station: number | null;
  offer: string | null;
  bike: { service: string; x: number; z: number; ridden: boolean } | null;
  /** The apartment the player is in, the one they are in or at the door of, and what E does there. */
  apartment: string | null;
  entrance: string | null;
  homeOffer: string | null;
  /** The mall the player is in, by its id, the floor by its name, and the shop they are at. */
  mall: { id: string; floor: string; shop: string | null } | null;
  purse: number;
  bank: number;
  /** The shift the player is on, the shelf that has run out, whether they hold the crate for it, and how many queue. */
  shift: { clock: string; served: number; pay: number } | null;
  short: string | null;
  crate: boolean;
  queue: number;
  behind: boolean;
  basket: number;
  bag: number;
  /** The names of the tiles that are in. */
  tiles: string[];
  signCount: number;
  textures: number;
  geometries: number;
  people: [x: number, z: number][];
  /** Cars of trains drawn in full and as stand-ins, and those riding in them. */
  trainsDrawn: [number, number];
  riders: number;
}

/** Every test also fails if its page logs or throws an error. */
const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(e.message));
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const stats = (page: Page): Promise<Stats> => page.evaluate(() => window.__crater.stats() as unknown as Stats);
const step = (page: Page, seconds: number): Promise<void> => page.evaluate((s) => window.__crater.step(s), seconds);
const settled = (page: Page): Promise<void> => page.evaluate(() => window.__crater.settled());

/** What is called out aboard a train, and the station with it. */
const called = async (page: Page): Promise<string> =>
  (await Promise.all(['#next-call', '#next-about'].map((part) => page.locator(part).textContent()))).join(' ');

/** What the open places panel lists. */
const PLACES = '#place-list button';

/** Opens the list of the open places panel, which leaves the map all the room until it is asked for. */
async function openList(page: Page): Promise<void> {
  if (!(await page.locator('#place-list').isVisible())) await page.locator('#map-list').click();
  await expect(page.locator('#place-list')).toBeVisible();
}

/** Has the open places panel show things of this kind, by the value of its button. */
const showLayer = (page: Page, layer: string): Promise<void> =>
  page.locator('#layers label', { has: page.locator(`[value=${layer}]`) }).click();

/** Chooses a district in the list of the open places panel, by its number or by its name. */
async function choose(page: Page, district: number | RegExp): Promise<void> {
  await openList(page);
  const names = page.locator('#district option');
  const index = typeof district === 'number' ? district : (await names.allTextContents()).findIndex((name) => district.test(name));
  expect(index, String(district)).toBeGreaterThanOrEqual(0);
  await page.locator('#district').selectOption({ index });
}

/** Picks a place from the list of the open places panel, and waits to have arrived. */
async function pick(page: Page, index: number): Promise<void> {
  await openList(page);
  await page.locator(PLACES).nth(index).click();
  await settled(page);
}

/** The number of the district with this id, north to south, as the places panel has them. */
const numberOf = (id: string): number => readWorld<WorldData>('world.json').districts.findIndex((d) => d.id === id);

/** Those of the wards' guide come after the lines. The malls are the game's own, and come last. */
const everyLandmark = (): WorldData['landmarks'] => [
  ...[
    readWorld<WorldData>('world.json'),
    ...[...LINES, 'central/guide'].map((guide) => readWorld<WorldData>(`${guide}.json`, 'data')),
  ].flatMap(({ landmarks }) => landmarks),
  ...mallLandmarks(MALLS),
];
/** Those and the ones of the walks around them, in no order of the lists. */
const everySight = (): WorldData['landmarks'] => [
  ...everyLandmark(),
  ...SECTIONS.flatMap((name) => readWorld<WorldData>(`${name}.json`, 'data').landmarks),
];
const landmarksOf = (district: string): WorldData['landmarks'] => everyLandmark().filter((l) => l.district === district);

/** Shows the district of a landmark in the list of the open places panel, and returns its button there. */
async function listed(page: Page, { id, district }: WorldData['landmarks'][number]): Promise<Locator> {
  // a city of one district has none to choose from
  if (readWorld<WorldData>('world.json').districts.length > 1) await choose(page, numberOf(district));
  else await openList(page);
  return page.locator(PLACES).nth(landmarksOf(district).findIndex((l) => l.id === id));
}

/** The number that the game has for a track of a section or a line, the first or the `i`th after it: the west's come first. */
function trackOf(name: string, i = 0): number {
  const count = (railway?: Pick<RailwayData, 'tracks'>): number => railway?.tracks.length ?? 0;
  const east = [...SECTIONS, ...LINES];
  return east
    .slice(0, east.indexOf(name))
    .map((guide) => count(readWorld<{ railway?: RailwayData }>(`${guide}.json`, 'data').railway))
    .reduce((sum, tracks) => sum + tracks, count(readWorld<RailwayData>('railway.json')) + i);
}

/** The place in the street that is furthest from where the walk starts. */
function furthest(): WorldData['landmarks'][number] {
  const { landmarks } = readWorld<WorldData>('world.json');
  const [x, z] = landmarks[0].spawn;
  const away = (l: WorldData['landmarks'][number]): number => (l.sheet === undefined ? Math.hypot(l.spawn[0] - x, l.spawn[1] - z) : -1);
  return landmarks.reduce((a, b) => (away(b) > away(a) ? b : a));
}

/** What has to be true of the tiles and signs that are there when the player stands at (x, z). */
function expectTilesAround({ tiles, signCount }: Stats, x: number, z: number): void {
  const data = readWorld<WorldData>('world.json');
  // the walks around the old city come in with it, and bring their own signs
  const strips: Record<string, Bounds> = {};
  for (const name of SECTIONS) {
    const walk = readWorld<Pick<WorldData, 'signs'> & { tiles?: Record<string, number[]> }>(`${name}.json`, 'data');
    for (const [tile, [minX, minZ, maxX, maxZ]] of Object.entries(walk.tiles ?? {})) strips[tile] = { minX, minZ, maxX, maxZ };
    if (walk.tiles) data.signs.push(...walk.signs);
  }
  data.tiles = { ...data.tiles, names: [...data.tiles.names, ...Object.keys(strips)], strips };
  const grid = tileGrid(data);
  const { near, far } = TILE_RANGE.desktop;
  expect(tiles).toEqual(expect.arrayContaining(tilesWithin(grid, x, z, near)));
  // the stations of the subway come in by their own names
  const above = tiles.filter((name) => !/^[mg]\d\d$/.test(name));
  expect(tilesWithin(grid, x, z, far)).toEqual(expect.arrayContaining(above));
  // no board hangs where a mall has its doors
  const signs = data.signs.filter((s) => !inDoorway(MALLS, s));
  expect(signCount).toBe(signs.filter((s) => tiles.includes(tileAt(grid, s.x, s.z))).length);
}

/** Loads the game and walks in. The live loop is stopped, so that time only passes in `step`. */
async function enter(page: Page): Promise<void> {
  await page.goto('./');
  await page.locator('#start').click();
  await page.evaluate(() => window.__crater.stop());
}

/** Fails if any two of the HUD's parts that are on screen overlap, or one of `shown` is not there. */
async function checkApart(page: Page, shown: string[], maybe: string[] = []): Promise<void> {
  const boxes = await Promise.all(
    [...shown, ...maybe].map(async (id) => {
      const box = (await page.locator(id).isVisible()) ? await page.locator(id).boundingBox() : null;
      if (!box && shown.includes(id)) throw new Error(`${id} is not shown`);
      return box && { id, ...box };
    }),
  );
  const there = boxes.filter((box) => box !== null);
  for (const [i, a] of there.entries()) {
    for (const b of there.slice(i + 1)) {
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart, `${a.id} and ${b.id} overlap at ${JSON.stringify(page.viewportSize())}`).toBe(true);
    }
  }
}

/** Has the large map tell what it writes where, from the start of the page on. */
async function readMap(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const written: Record<string, [number, number]> = {};
    Object.assign(window, { written });
    const { fillRect, fillText } = CanvasRenderingContext2D.prototype;
    const large = (ctx: CanvasRenderingContext2D): boolean => (ctx.canvas as HTMLCanvasElement).id === 'overview';
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      // each picture starts with its ground
      if (large(this)) for (const text of Object.keys(written)) delete written[text];
      fillRect.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (large(this)) written[args[0]] = [args[1], args[2]];
      fillText.apply(this, args);
    };
  });
}

/** Every number of the list is on the large map too, with nothing over it that would take the tap. Needs `readMap`. */
async function checkNumbers(page: Page): Promise<void> {
  const labels = (await page.locator('#place-list .number').allTextContents()).map((label) => label.trim()).filter(Boolean);
  expect(labels.length).toBeGreaterThan(1);
  const lost = (): Promise<string[]> =>
    page.evaluate((all) => {
      const { written } = window as unknown as { written: Record<string, [number, number]> };
      const map = document.getElementById('overview') as HTMLCanvasElement;
      const { x, y } = map.getBoundingClientRect();
      // until it is drawn anew at a new size, what was written is where it no longer will be
      if (map.height !== Math.round(map.clientHeight * devicePixelRatio) || map.width !== Math.round(map.clientWidth * devicePixelRatio))
        return all;
      // A centre can still take a tap when half the number is behind the credits or off the map.
      const offsets = [
        [0, 0],
        [-9, 0],
        [9, 0],
        [0, -9],
        [0, 9],
      ];
      return all.filter(
        (n) => !written[n] || offsets.some(([dx, dy]) => document.elementFromPoint(x + written[n][0] + dx, y + written[n][1] + dy) !== map),
      );
    }, labels);
  // the map may still glide
  await expect.poll(lost, { message: `out of reach at ${JSON.stringify(page.viewportSize())}` }).toEqual([]);
}

/** Waits for the large map to fill its place and to end its glide: a tap stops it, and would miss what has moved since. Needs `readMap`. */
async function mapRests(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { written } = window as unknown as { written: Record<string, [number, number]> };
    const map = document.getElementById('overview') as HTMLCanvasElement;
    const fits = (): boolean => map.height === Math.round(map.clientHeight * devicePixelRatio);
    for (let last = ''; !fits() || last !== JSON.stringify(written); await new Promise(requestAnimationFrame))
      last = JSON.stringify(written);
  });
}

/** One tap on any number of a district's walk shows its card, also where that comes up under the finger, and does no more. */
async function tapNumbers(page: Page, district: RegExp): Promise<void> {
  await choose(page, district);
  const items = page.locator('#place-list li', { has: page.locator('.number', { hasText: /\w/ }) });
  for (const item of await items.all()) {
    // puts the card before this away
    await choose(page, district);
    await expect(page.locator('#spot')).toBeHidden();
    await mapRests(page);
    await checkNumbers(page);
    const label = (await item.locator('.number').textContent())!.trim();
    const [x, y] = await page.evaluate((n) => (window as unknown as { written: Record<string, [number, number]> }).written[n], label);
    const map = (await page.locator('#overview').boundingBox())!;
    await page.touchscreen.tap(map.x + x, map.y + y);
    await expect(page.locator('#places')).toBeVisible();
    await expect(page.locator('#spot b')).toHaveText((await item.locator('[lang=ja]').first().textContent())!);
  }
}

/** The parts of the HUD that a finger always has. */
const TOUCH_HUD = ['#plate', '#minimap-button', '#tools', '#btn-run', '#btn-jump'];

/**
 * With a shelf empty and a customer waiting in the fixture's shop: both marks can be read, whole and with nothing over them, from
 * the front aisle and from the till, whichever way one looks.
 */
async function checkMarks(page: Page, sizes: number[][], shown: string[]): Promise<void> {
  const marks = page.locator('#marks p');
  const ways = new Set<string>();
  for (const [x, z] of [
    [-9.6, -13.2],
    [-6.4, -15.2],
  ]) {
    for (const yaw of [0, 1, 2, Math.PI, 4, 5]) {
      await page.evaluate((pose) => window.__crater.setPose(...pose), [x, z, yaw] as [number, number, number]);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await step(page, 0.02);
        await expect(marks).toHaveCount(2);
        await checkApart(page, ['#marks p:nth-child(1)', '#marks p:nth-child(2)', '#shift', ...shown], ['#use', '#hint']);
        // being off the screen is being apart too
        for (const mark of await marks.all()) await expect(mark).toBeInViewport({ ratio: 0.99 });
      }
      ways.add((await marks.evaluateAll((all) => all.map((mark) => (mark as HTMLElement).dataset.way))).join());
    }
  }
  expect([...ways]).toEqual(expect.arrayContaining(['left,left', 'right,right']));
}

/** A page whose chances a test can decide. */
type Fated = Window & typeof globalThis & { chance?: number };

/** A long, straight wall with open ground in front of it, near the first landmark. */
function findWall(): { mx: number; mz: number; nx: number; nz: number; tx: number; tz: number } {
  const { polygons } = readWorld<{ polygons: number[][] }>('collision.json');
  const data = readWorld<WorldData>('world.json');
  const world = new CollisionWorld(polygons, data.bounds);
  const [sx, sz] = data.landmarks[0].spawn;
  for (const [, ...p] of polygons) {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const [ax, az, bx, bz] = [p[i], p[i + 1], p[i + 2], p[i + 3]];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 18 || Math.hypot(ax - sx, az - sz) > 400) continue;
      const tx = (bx - ax) / length;
      const tz = (bz - az) / length;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      for (const s of [1, -1]) {
        const nx = -tz * s;
        const nz = tx * s;
        let clear = true;
        for (let out = 0.4; out <= 5 && clear; out += 0.3) {
          for (let along = -5; along <= 7 && clear; along += 0.5)
            clear = world.isClear(mx + nx * out + tx * along, mz + nz * out + tz * along, R);
        }
        if (clear) return { mx, mz, nx, nz, tx, tz };
      }
    }
  }
  throw new Error('no suitable wall in collision.json');
}

/** A stair to walk: from (x, z) on `sheet`, below ground, straight ahead along `yaw` comes out on the street. */
function findStair(): Spot & { yaw: number } {
  const { polygons } = readWorld<{ polygons: number[][] }>('collision.json');
  const station = readWorld<StationData>('station.json');
  const places = new Places(new CollisionWorld(polygons, readWorld<WorldData>('world.json').bounds), station);
  const walk = (from: Spot, dx: number, dz: number, until: (at: Spot) => boolean): Spot | null => {
    let at = from;
    for (let i = 0; i < 200; i++) {
      at = places.move(at, dx * 0.1, dz * 0.1, R);
      if (until(at)) return at;
    }
    return null;
  };
  for (const ring of station.holes) {
    for (let i = 0; i < ring.length; i += 2) {
      const [ax, az] = [ring[i], ring[i + 1]];
      const [bx, bz] = [ring[(i + 2) % ring.length], ring[(i + 3) % ring.length]];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1) continue;
      for (const side of [1, -1]) {
        const dx = (-(bz - az) / length) * side;
        const dz = ((bx - ax) / length) * side;
        const top: Spot = { x: (ax + bx) / 2 - dx, z: (az + bz) / 2 - dz, sheet: null };
        if (places.inHole(top.x, top.z)) continue;
        const foot = walk(top, dx, dz, (at) => at.sheet !== null && places.floor(at.sheet, at.x, at.z) < -2.5);
        if (!foot || !walk(foot, -dx, -dz, (at) => at.sheet === null && Math.hypot(at.x - top.x, at.z - top.z) < 0.5)) continue;
        return { ...foot, yaw: yawFromDirection(-dx, -dz) };
      }
    }
  }
  throw new Error('no straight stair in station.json');
}

test('starts the walk silently if the browser cannot open audio', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = new Proxy(AudioContext, {
      construct() {
        throw new Error('Audio unavailable');
      },
    });
  });
  await enter(page);
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toBeVisible();
  await expect(page.locator('#sound')).toBeDisabled();
  await expect(page.locator('#sound-state')).toHaveText('None here');
});

test('plays sounds and mutes from the settings when the sound pack is installed', async ({ page }) => {
  // CI plays the generated world without access to the Drive remote.
  if (!existsSync('src/sfx')) {
    await enter(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#sound')).toBeDisabled();
    return;
  }
  // Observe the real Web Audio nodes so a broken URL or undecodable file fails this test.
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    const counts = { loop: 0, shot: 0 };
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      const kind = this.loop ? 'loop' : 'shot';
      document.documentElement.dataset[kind] = String(++counts[kind]);
      const context = this.context;
      if (this.loop && counts.loop === 1 && context instanceof AudioContext) {
        document.addEventListener('interrupt', () => void context.suspend());
      }
      context.onstatechange = () => (document.documentElement.dataset.audio = context.state);
      document.documentElement.dataset.audio = context.state;
    };
  });
  await enter(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-loop', '8');
  await expect(html).toHaveAttribute('data-audio', 'running');
  await expect(html).toHaveAttribute('data-shot', '1'); // Start walking
  await page.locator('#btn-time').click();
  await expect(html).toHaveAttribute('data-shot', '2');
  await page.locator('#btn-lock').click(); // pointerdown followed by click
  await expect(html).toHaveAttribute('data-shot', '3');
  await page.locator('#btn-places').click();
  await page.locator('#places-close').press('Enter');
  await expect(html).toHaveAttribute('data-shot', '5');
  await step(page, 0.1);
  await page.keyboard.down('KeyW');
  await step(page, 1);
  await page.keyboard.up('KeyW');
  await page.locator('#view').press('Space');
  await step(page, 0.2);
  expect((await stats(page)).player.y).toBeGreaterThan(0.3);
  const shots = Number(await html.getAttribute('data-shot'));
  expect(shots).toBeGreaterThan(5);
  await page.keyboard.press('Escape');
  const sound = page.getByRole('button', { name: 'Sound' });
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await expect(html).toHaveAttribute('data-audio', 'suspended');
  await page.locator('#settings-close').click();
  await step(page, 1); // Land while muted.
  expect((await stats(page)).player.y).toBe(0);
  await page.locator('#btn-settings').click();
  await expect(html).toHaveAttribute('data-shot', String(shots + 1)); // Only Esc before mute
  await sound.click();
  await expect(html).toHaveAttribute('data-shot', String(shots + 2));
  await expect(html).toHaveAttribute('data-audio', 'running');
  await step(page, 0.1);
  expect(await html.getAttribute('data-shot')).toBe(String(shots + 2)); // No delayed landing.
  await page.evaluate(() => document.dispatchEvent(new Event('interrupt')));
  await expect(html).toHaveAttribute('data-audio', 'suspended');
  await page.locator('#settings-close').click();
  await expect(html).toHaveAttribute('data-audio', 'running');
  await page.evaluate(() => document.dispatchEvent(new Event('interrupt')));
  await expect(html).toHaveAttribute('data-audio', 'suspended');
  await page.keyboard.press('KeyW');
  await expect(html).toHaveAttribute('data-audio', 'running');
  await expect(html).toHaveAttribute('data-loop', '8');
});

test('walks forward in the live loop when W is held', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#start')).toBeVisible();
  // the line on the title sign is full once the city is in
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(page.locator('#progress .stop.on').filter({ hasText: 'Ochanomizu' })).toHaveCount(1);
  await expect(page.locator('#progress .stop:not(.on)')).toHaveCount(0);
  await page.locator('#start').click();
  const before = (await stats(page)).player;
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    ([x, z]) => {
      const p = (window.__crater.stats() as unknown as Stats).player;
      return Math.hypot(p.x - x, p.z - z) > 2;
    },
    [before.x, before.z],
    { timeout: 90_000, polling: 500 },
  );
  await page.keyboard.up('KeyW');
});

test('bumps into a wall at an angle and slides along it without going in', async ({ page }) => {
  await enter(page);
  const { mx, mz, nx, nz, tx, tz } = findWall();
  const angle = 0.6;
  const yaw = yawFromDirection(-nx * Math.cos(angle) + tx * Math.sin(angle), -nz * Math.cos(angle) + tz * Math.sin(angle));
  await page.evaluate(([x, z, h]) => window.__crater.setPose(x, z, h), [mx + nx * 3 - tx * 3, mz + nz * 3 - tz * 3, yaw]);
  const gap = (p: Stats['player']): number => (p.x - mx) * nx + (p.z - mz) * nz;
  const along = (p: Stats['player']): number => (p.x - mx) * tx + (p.z - mz) * tz;
  const start = (await stats(page)).player;

  await page.keyboard.down('KeyW');
  let player = start;
  for (let i = 0; i < 20; i++) {
    await step(page, 0.1);
    player = (await stats(page)).player;
    expect(gap(player)).toBeGreaterThan(R - 0.02);
  }
  await page.keyboard.up('KeyW');
  expect(gap(player)).toBeLessThan(R + 0.05);
  expect(along(player) - along(start)).toBeGreaterThan(3);
});

test('runs with Shift and hops with Space', async ({ page }) => {
  await enter(page);
  const { mx, mz, nx, nz, tx, tz } = findWall();
  const yaw = yawFromDirection(tx, tz);
  await page.evaluate(([x, z, h]) => window.__crater.setPose(x, z, h), [mx + nx * 3 - tx * 4, mz + nz * 3 - tz * 4, yaw]);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await step(page, 0.7);
  expect((await stats(page)).player.speed).toBeGreaterThan(7);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.press('Space');
  await step(page, 0.25);
  expect((await stats(page)).player.y).toBeGreaterThan(0.3);
  await step(page, 1);
  expect((await stats(page)).player.y).toBe(0);
});

test('switches view and time of day and opens the places panel from the keyboard', async ({ page }) => {
  await enter(page);
  await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyN');
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ firstPerson: true, time: 'day' });
  // there is nothing to lock in first person
  await page.keyboard.press('KeyL');
  await expect(page.locator('#btn-lock')).toBeDisabled();
  // walking backwards there does not leave the player facing the camera
  const ahead = (await stats(page)).player.yaw;
  await page.keyboard.down('KeyS');
  await step(page, 0.5);
  // not even when the key is let go and the view switched between two frames
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyS' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
    window.__crater.step(0.02);
  });
  expect(Math.cos((await stats(page)).player.yaw - ahead)).toBeCloseTo(1, 3);
  await page.keyboard.up('KeyS');
  await step(page, 1);
  expect(Math.cos((await stats(page)).player.yaw - ahead)).toBeCloseTo(1, 3);
  // and while they still walk backwards, they go on facing that way
  await page.keyboard.press('KeyV');
  await page.keyboard.down('KeyS');
  await step(page, 0.5);
  await page.keyboard.press('KeyV');
  await step(page, 0.02);
  expect(Math.cos((await stats(page)).player.yaw - ahead)).toBeCloseTo(-1, 3);
  await page.keyboard.up('KeyS');
  await expect(page.locator('#btn-lock')).toBeEnabled();
  await expect(page.locator('#btn-lock')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyN');

  await page.keyboard.press('KeyM');
  await expect(page.locator('#places')).toBeVisible();
  const before = (await stats(page)).player;
  await pick(page, 2);
  const after = (await stats(page)).player;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(20);
});

test('opens the map with its list hidden, which has the district the player is in, and travels to another by keyboard', async ({
  page,
}) => {
  test.skip(readWorld<WorldData>('world.json').districts.length < 2, 'a city of one district has none to choose from');
  await enter(page);
  const { districts, landmarks } = readWorld<WorldData>('world.json');
  const start = numberOf(landmarks[0].district);
  const next = (start + 1) % districts.length;
  const chosen = page.locator('#district option:checked');
  const items = page.locator(PLACES);
  /** That this district is chosen, and its places are the ones listed. */
  const expectDistrict = async (index: number): Promise<void> => {
    await expect(chosen).toContainText(districts[index].name);
    const names = landmarksOf(districts[index].id).map((l) => l.name);
    await expect(items).toHaveCount(names.length);
    await expect(items).toContainText(names);
  };

  await page.keyboard.press('KeyM');
  await expect(page.getByRole('radio', { name: 'Landmarks' })).toBeFocused();
  await expect(page.locator('#place-list')).toBeHidden();
  await page.locator('#map-list').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#place-list')).toBeVisible();
  await expect(page.locator('#district option')).toHaveCount(districts.length + SECTIONS.filter((id) => !id.startsWith('osaka')).length);
  await expectDistrict(start);
  await expect(chosen).toContainText('Here');
  await page.locator('#district').selectOption({ index: next });
  await expectDistrict(next);
  await expect(chosen).not.toContainText('Here');

  await items.first().focus();
  await page.keyboard.press('Enter');
  await settled(page);
  const [landmark] = landmarksOf(districts[next].id);
  const { player } = await stats(page);
  expect(Math.hypot(player.x - landmark.spawn[0], player.z - landmark.spawn[1])).toBeLessThan(20);
  await expect(page.locator('#plate .badge')).toContainText(districts[next].code);

  await page.keyboard.press('KeyM');
  await expectDistrict(next);
  await expect(chosen).toContainText('Here');
  await page.keyboard.press('Escape');
  await expect(page.locator('#places')).toBeHidden();
  await expect(page.locator('#settings')).toBeHidden();
});

test('shows one kind of thing on the map at a time, with the trains by their lines, and goes to a station', async ({ page }) => {
  await readMap(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  const written = (): Promise<string[]> => page.evaluate(() => Object.keys((window as unknown as { written: object }).written));
  const { apartments = APARTMENTS, landmarks, stores, bikes } = readWorld<WorldData>('world.json');
  const railway = readWorld<RailwayData>('railway.json');
  await page.keyboard.press('KeyM');
  await openList(page);
  await expect(page.locator('#rail-lines')).toBeHidden();
  expect(await written()).toContain('1');

  // the arrow keys go from one kind to the next
  await page.getByRole('radio', { name: 'Landmarks' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Trains' })).toBeChecked();
  await expect(page.locator('#side-title')).toContainText('Trains');
  expect(await written()).not.toContain('1');
  expect(await written()).toContain(railway.stations[0].name);
  const lines = page.locator('#rail-lines button');
  await expect(lines).toHaveCount(await page.locator('#place-list .divider').count());
  const line = lines.last();
  await line.click();
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  const last = await page.locator('#place-list .about').last().textContent();
  expect(await written()).toContain(last);
  await line.click();
  await expect(line).toHaveAttribute('aria-pressed', 'false');

  for (const [layer, count] of [
    ['bikes', bikes.length],
    ['home', apartments.length],
    ['store', stores.sites.length],
  ] as const) {
    await showLayer(page, layer);
    await expect(page.locator('#rail-lines')).toBeHidden();
    await expect(page.locator('#district')).toBeHidden();
    await expect.poll(() => page.locator(PLACES).count()).toBeGreaterThanOrEqual(count);
    expect(await written()).not.toContain('1');
  }

  // back among the trains the list leads to the gates
  await showLayer(page, 'station');
  await page.getByRole('button', { name: 'JY18' }).first().click();
  await settled(page);
  const { player } = await stats(page);
  const [x, z] = landmarks.find(({ id }) => id === 'yoyogi_station')!.spawn;
  expect(Math.hypot(x - player.x, z - player.z)).toBeLessThan(0.5);
});

test('opens the settings on Esc and on their button, holds the walk meanwhile, and closes them on Esc', async ({ page }) => {
  await enter(page);
  const settings = page.locator('#settings');
  // held a little long it does not close them again
  for (let i = 0; i < 3; i++) await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
  await expect(settings).toBeVisible();
  const before = (await stats(page)).player;
  await page.keyboard.down('KeyW');
  await step(page, 0.5);
  await page.keyboard.up('KeyW');
  expect((await stats(page)).player).toMatchObject({ x: before.x, z: before.z });
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await step(page, 0.1);
  await page.keyboard.down('KeyW');
  await step(page, 0.5);
  await page.keyboard.up('KeyW');
  const after = (await stats(page)).player;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.5);

  await page.locator('#btn-settings').click();
  await expect(settings).toBeVisible();
  await page.locator('#settings-close').click();
  await expect(settings).toBeHidden();
  await step(page, 0.1);
  // the map has no sound to turn off, and Esc there closes the map alone
  await page.keyboard.press('KeyM');
  await expect(page.locator('#places')).toBeVisible();
  await expect(page.locator('#places').getByRole('button', { name: 'Sound' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#places')).toBeHidden();
  await expect(settings).toBeHidden();
});

test('is read in the language picked on the title or in the settings, on the next visit too', async ({ page }) => {
  await page.goto('./');
  const start = page.locator('#start');
  const language = (name: string, where = '#title'): Locator => page.locator(where).getByRole('button', { name });
  await expect(start).toHaveText('Start walking');
  await language('繁體中文').click();
  await expect(start).toHaveText('出發散步');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  await start.click();
  await page.evaluate(() => window.__crater.stop());

  // a place has its name as it is written there, and what it is called in Chinese under it
  await page.keyboard.press('KeyM');
  await openList(page);
  const [place] = await page.locator(PLACES).all();
  await expect(page.locator('#side-title')).toHaveText('景點');
  await expect(place.locator('.name')).toHaveAttribute('lang', 'ja');
  await page.keyboard.press('Escape');
  await step(page, 0.1);

  // what is on the screen already changes with it
  await page.keyboard.press('Escape');
  await language('日本語', '#settings').click();
  await expect(language('日本語', '#settings')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings-title')).toHaveText('設定');
  await expect(page.locator('#btn-places .tip')).toHaveText('行き先');
  await page.keyboard.press('Escape');
  await step(page, 0.1);
  await expect(page.locator('#area-about')).toHaveText('');
  await page.keyboard.press('KeyM');
  await expect(page.locator('#side-title')).toHaveText('名所');
  await page.reload();
  await expect(start).toContainText('つづける');
  await language('English').click();
  await expect(start).toContainText('Continue at ');
});

test('travels between Shinjuku and Shibuya and names the square, station gates and shopping street separately', async ({ page }) => {
  test.skip(FIXTURE, 'the western guide belongs to the full city');
  const { landmarks } = readWorld<WorldData>('world.json');
  await enter(page);
  for (const [id, area] of [
    ['west_exit', '新宿駅西口'],
    ['south_gate', '新宿駅南口'],
    ['hachiko_gate', '渋谷駅ハチ公改札'],
    ['hachiko', 'ハチ公前広場'],
    ['center_gai', 'センター街'],
    ['shibuya109', '道玄坂'],
    ['shinsen_station', '神泉'],
  ]) {
    const mark = landmarks.find((l) => l.id === id)!;
    await page.keyboard.press('KeyM');
    const button = await listed(page, mark);
    await expect(button).toContainText(mark.name);
    await button.click();
    await settled(page);
    const { player, place } = await stats(page);
    expect(place).toBe('street');
    expect(Math.hypot(player.x - mark.spawn[0], player.z - mark.spawn[1])).toBeLessThan(0.5);
    await expect(page.locator('#area-name')).toHaveText(area);
  }
});

test('drags and zooms the map, finds a place on it and goes there', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 640 });
  await enter(page);
  await page.keyboard.press('KeyM');
  const map = page.locator('#overview');
  const box = (await map.boundingBox())!;
  // all of the screen, until the list is asked for
  expect(box).toEqual({ x: 0, y: 0, width: 1000, height: 640 });
  await openList(page);
  expect((await map.boundingBox())!.width).toBeLessThan(800);
  await page.locator('#map-list').click();
  await expect(page.locator('#place-list')).toBeHidden();

  const picture = (): Promise<string> => map.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  /** Waits for a glide to end. */
  const still = async (): Promise<string> => {
    let last = '';
    await expect.poll(async () => last === (last = await picture())).toBe(true);
    return last;
  };
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const opened = await still();
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -200);
  const closer = await still();
  expect(closer).not.toBe(opened);
  await page.mouse.down();
  await page.mouse.move(x + 120, y - 60, { steps: 4 });
  await page.mouse.up();
  expect(await still()).not.toBe(closer);
  // a drag picks nothing
  await expect(page.locator('#spot')).toBeHidden();

  // out to the whole city and back to the player
  await page.locator('#map-city').click();
  await still();
  await page.locator('#map-me').click();
  await still();
  const { player } = await stats(page);
  const at = readWorld<WorldData>('world.json').landmarks.reduce((a, b) =>
    Math.hypot(b.x - player.x, b.z - player.z) < Math.hypot(a.x - player.x, a.z - player.z) ? b : a,
  );
  const scale = Math.min(box.width, box.height) / 1800;
  // numbers near the player are moved aside, so look round the place for it
  const card = page.locator('#spot');
  for (let i = 0; i < 16 && !(await card.filter({ hasText: at.name }).isVisible()); i++) {
    const angle = (i * Math.PI) / 8;
    await page.mouse.click(x + (at.x - player.x) * scale + 26 * Math.sin(angle), y + (at.z - player.z) * scale - 26 * Math.cos(angle));
  }
  await expect(card).toContainText(at.name);
  await card.getByRole('button', { name: 'Go there' }).click();
  await expect(page.locator('#places')).toBeHidden();
  await settled(page);
  const { player: arrived } = await stats(page);
  expect(Math.hypot(arrived.x - at.spawn[0], arrived.z - at.spawn[1])).toBeLessThan(20);
});

test('gives the keyboard back to the game after the panel and HUD buttons are used', async ({ page }) => {
  await enter(page);
  const places = page.locator('#places');
  const hops = async (): Promise<void> => {
    await page.keyboard.press('Space');
    await step(page, 0.25);
    await expect(places).toBeHidden();
    expect((await stats(page)).player.y).toBeGreaterThan(0.3);
    await step(page, 1);
  };

  await page.keyboard.press('KeyM');
  await pick(page, 2);
  await hops();

  await page.locator('#btn-places').click();
  await pick(page, 0);
  await hops();

  await page.locator('#btn-time').click();
  await hops();
  expect(await stats(page)).toMatchObject({ time: 'day' });
  await page.keyboard.press('KeyN');

  await page.locator('#btn-lock').click();
  await hops();
  // Space has not pressed it again
  await expect(page.locator('#btn-lock')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyL');

  await page.keyboard.press('KeyM');
  await expect(places).toBeVisible();
  await page.keyboard.press('KeyM');
  await expect(places).toBeHidden();

  // opened with the mouse and closed with Esc, focus must not go back to the button
  await page.locator('#btn-places').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#view')).toBeFocused();
  await hops();
});

test('turns the player and the camera behind them on mouse drag, and zooms on the wheel', async ({ page }) => {
  await enter(page);
  const [x, z, yaw] = readWorld<WorldData>('world.json').landmarks[0].spawn;
  await page.evaluate(([a, b, c]) => window.__crater.setPose(a, b, c), [x, z, yaw]);
  const reach = (s: Stats): number => Math.hypot(s.camera[0] - s.player.x, s.camera[2] - s.player.z);
  const before = await stats(page);

  await page.mouse.move(320, 200);
  await page.mouse.down();
  await page.mouse.move(380, 200, { steps: 4 });
  await page.mouse.up();
  await step(page, 0.2);
  const turned = await stats(page);
  expect(Math.hypot(turned.camera[0] - before.camera[0], turned.camera[2] - before.camera[2])).toBeGreaterThan(0.5);
  expect(Math.abs(turned.player.yaw - before.player.yaw)).toBeGreaterThan(0.2);

  // a step to the side turns the player to where they go, and leaves the camera as it looks
  await page.keyboard.down('KeyD');
  await step(page, 0.3);
  await page.keyboard.up('KeyD');
  await step(page, 0.5);
  const aside = await stats(page);
  expect(Math.hypot(aside.player.x - turned.player.x, aside.player.z - turned.player.z)).toBeGreaterThan(0.3);
  expect(turned.player.yaw - aside.player.yaw).toBeGreaterThan(1.4);
  const offset = (s: Stats): number[] => [s.camera[0] - s.player.x, s.camera[2] - s.player.z];
  offset(turned).forEach((v, i) => expect(offset(aside)[i]).toBeCloseTo(v, 1));

  // a short press turns them all the way, too
  await page.keyboard.down('KeyS');
  await step(page, 0.1);
  await page.keyboard.up('KeyS');
  await step(page, 1);
  expect(Math.cos((await stats(page)).player.yaw - turned.player.yaw)).toBeCloseTo(-1, 3);

  // unlocked, a step to the other side turns them as well; the button locks the view behind them again
  await page.keyboard.press('KeyL');
  await expect(page.locator('#btn-lock')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.down('KeyA');
  await step(page, 0.5);
  await page.keyboard.up('KeyA');
  const free = await stats(page);
  // round to the left of the view, whichever way they went about
  expect(Math.sin(free.player.yaw - turned.player.yaw)).toBeGreaterThan(0.98);
  await page.locator('#btn-lock').click();
  await expect(page.locator('#btn-lock')).toHaveAttribute('aria-pressed', 'true');
  await step(page, 1);
  expect(Math.cos((await stats(page)).player.yaw - turned.player.yaw)).toBeCloseTo(1, 5);

  // off the button, back over the view
  await page.mouse.move(320, 200);
  await page.mouse.wheel(0, -400);
  // wheel events are delivered after the call returns
  await expect.poll(async () => (await step(page, 0.2), reach(await stats(page)))).toBeLessThan(reach(turned) - 0.5);
});

test('travels into the station, walks there, and takes a stair up to the street and back down', async ({ page }) => {
  await enter(page);
  const { landmarks } = readWorld<WorldData>('world.json');
  const { sheets } = readWorld<StationData>('station.json');
  const [below] = landmarks.filter((l) => l.sheet !== undefined);
  await page.locator('#btn-places').click();
  await (await listed(page, below)).click();
  await settled(page);
  const arrived = await stats(page);
  expect(arrived.place).toBe(sheets[below.sheet ?? -1].id);
  expect(arrived.player.y).toBeLessThan(-1);
  expect(arrived.camera[1]).toBeLessThan(0);
  expect(arrived.camera[1]).toBeGreaterThan(arrived.player.y);

  await page.keyboard.down('KeyW');
  await step(page, 1);
  await page.keyboard.up('KeyW');
  const walked = await stats(page);
  expect(Math.hypot(walked.player.x - arrived.player.x, walked.player.z - arrived.player.z)).toBeGreaterThan(2);
  expect(walked.place).not.toBe('street');

  const stair = findStair();
  await page.evaluate(
    ([x, z, yaw, sheet]) => window.__crater.setPose(x, z, yaw, -0.06, 5.5, sheet),
    [stair.x, stair.z, stair.yaw, stair.sheet ?? 0],
  );
  const walkUntil = async (key: string, done: (s: Stats) => boolean): Promise<Stats> => {
    await page.keyboard.down(key);
    let now = await stats(page);
    for (let i = 0; i < 80 && !done(now); i++) {
      await step(page, 0.2);
      const next = await stats(page);
      // stairs are followed, not fallen down
      expect(Math.abs(next.player.y - now.player.y)).toBeLessThan(1.5);
      now = next;
    }
    await page.keyboard.up(key);
    expect(done(now)).toBe(true);
    return now;
  };
  const up = await walkUntil('KeyW', (s) => s.place === 'street' && s.player.y === 0);
  expect(up.camera[1]).toBeGreaterThan(0);
  const down = await walkUntil('KeyS', (s) => s.place !== 'street' && s.player.y < -2.5);
  expect(down.camera[1]).toBeGreaterThan(down.player.y);
  await page.evaluate(() => window.__crater.renderOnce());
  expect((await stats(page)).calls).toBeGreaterThan(5);
});

/** Holds `key` until the player has got where `there` says. */
async function walk(page: Page, key: string, there: (at: Stats['player']) => boolean): Promise<Stats> {
  await page.keyboard.down(key);
  let now = await stats(page);
  for (let i = 0; i < 100 && !there(now.player); i++) {
    await step(page, 0.1);
    now = await stats(page);
    // never from higher than the shop's ceiling, once inside it
    if (now.store !== null) expect(now.camera[1]).toBeLessThan(2.51);
  }
  await page.keyboard.up(key);
  expect(there(now.player)).toBe(true);
  await step(page, 0.1);
  return stats(page);
}

test('walks into a store from the street, shops at a shelf, pays at the till and walks out', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's shop only");
  await enter(page);
  // the fixture's shop faces +z at (-8, -12): its door is at x -6.2, the till at z -15.2, the drinks at the back left
  await page.evaluate(() => window.__crater.setPose(-6.2, -7, 0));
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ store: null, spot: null, purse: 5000 });
  const use = page.locator('#use');
  const dialog = page.locator('#shop');
  await expect(use).toBeHidden();

  expect(await walk(page, 'KeyW', (at) => at.z < -15.2)).toMatchObject({ store: 0, spot: 'till' });
  await expect(use).toContainText('Go to the till');
  await expect(page.locator('#street')).toContainText('テストマート 試験店');
  await expect(page.locator('#purse')).toContainText('¥5,000');
  for (const [width, height] of [
    [1280, 720],
    [800, 400],
    [480, 400],
    [640, 360],
  ]) {
    await page.setViewportSize({ width, height });
    await checkApart(page, ['#map-key', '#purse', '#use', '#plate', '#minimap-button', '#tools']);
  }

  await walk(page, 'KeyW', (at) => at.z < -18.6);
  expect(await walk(page, 'KeyA', (at) => at.x < -8.4)).toMatchObject({ spot: 'drinks' });
  await expect(use).toContainText('Look at the drinks');
  await page.keyboard.press('KeyE');
  await expect(dialog).toBeVisible();
  await dialog.locator('.take').nth(0).click();
  await dialog.locator('.take').nth(3).click();
  expect(await stats(page)).toMatchObject({ basket: 2, purse: 5000 });
  /** The dialog is gone and, with its next frame, the game has its keys again. */
  const back = async (): Promise<void> => {
    await expect(dialog).toBeHidden();
    await expect(page.locator('#view')).toBeFocused();
    await step(page, 0.1);
  };
  await page.keyboard.press('KeyE');
  await back();
  await expect(page.locator('#purse-basket')).toHaveText('2');

  await walk(page, 'KeyD', (at) => at.x > -6.4);
  expect(await walk(page, 'KeyS', (at) => at.z > -15.4)).toMatchObject({ spot: 'till' });
  // opened with the mouse, the keys still close it
  await use.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.sheet')).toHaveCSS('background-color', 'rgb(246, 244, 238)');
  await page.keyboard.press('KeyE');
  await back();
  await use.click();
  await expect(dialog.locator('#shop-go')).toContainText('Pay ¥357');
  await dialog.locator('#shop-go').click();
  await expect(dialog).toContainText('¥4,643');
  expect(await stats(page)).toMatchObject({ purse: 4643, basket: 0, bag: 2 });
  await page.keyboard.press('Escape');
  await back();
  await expect(page.locator('#purse-basket')).toBeHidden();
  const phone = page.locator('#phone');
  await page.keyboard.press('KeyB');
  await expect(phone).toContainText('Green tea');
  await expect(phone).toContainText('Cola');
  await page.keyboard.press('KeyB');
  await expect(phone).toBeHidden();
  await back();

  // something taken and not paid for stays behind
  await page.keyboard.press('KeyE');
  await dialog.locator('.take').nth(0).click();
  await page.keyboard.press('Escape');
  await back();
  expect(await walk(page, 'KeyS', (at) => at.z > -8)).toMatchObject({ store: null, spot: null, basket: 0, bag: 2, purse: 4643 });
  await expect(page.locator('#toast')).toContainText('Your basket went back on the shelves.');
  await expect(use).toBeHidden();
  await expect(page.locator('#purse')).toBeHidden();
});

test('works a shift in a store: fills a shelf, serves a customer, and is paid', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's shop only");
  await enter(page);
  const { stores } = readWorld<WorldData>('world.json');
  const [site] = stores.sites;
  const use = page.locator('#use');
  const job = page.locator('#job');
  /** Puts the player before a spot of the fixture's shop, which is not turned. */
  const stand = async (x: number, z: number): Promise<void> => {
    await page.evaluate(([px, pz]) => window.__crater.setPose(px, pz, 0), [site.x + x, site.z + z]);
    await step(page, 0.1);
  };
  const room = stores.kinds[site.kind];
  const till = room.spots.find(({ kind }) => kind === 'till')!;
  const staffDoor = (): Promise<void> => stand(till.x, 0.9 - room.size[1]);
  const until = async (there: (now: Stats) => boolean): Promise<void> => {
    for (let i = 0; i < 80 && !there(await stats(page)); i++) await step(page, 0.5);
    expect(there(await stats(page))).toBe(true);
  };

  await staffDoor();
  await expect(use).toContainText('Work a shift here');
  await page.keyboard.press('KeyE');
  await expect(job).toContainText('¥10,400');
  await job.getByRole('button', { name: 'Night' }).click();
  await job.getByRole('button', { name: 'Start the shift' }).click();
  // which the browser tells of a little after the sheet is gone
  await expect.poll(async () => (await stats(page)).shift).not.toBeNull();
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ time: 'night', shift: { served: 0 }, purse: 5000, bank: 0 });
  await expect(page.locator('#shift')).toContainText('until 6:00');
  await expect(page.locator('#purse')).toBeHidden();
  await expect(page.locator('#map-key')).toBeHidden();
  for (const [width, height] of [
    [1280, 720],
    [800, 600],
    [640, 360],
    [360, 560],
  ]) {
    await page.setViewportSize({ width, height });
    await checkApart(page, ['#shift', '#plate', '#minimap-button', '#tools'], ['#use']);
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // a shelf runs out
  await until((now) => now.short !== null);
  await expect(page.locator('#marks')).toContainText('Crate: ');
  await expect(use).toContainText('Take the crate');
  for (let i = 0; i < 40 && (await page.locator('#marks p').count()) < 2; i++) await step(page, 0.5);
  await page.keyboard.press('KeyV');
  const windows = [
    [640, 360],
    [800, 450],
    [800, 600],
    [1280, 720],
  ];
  await checkMarks(page, windows, ['#plate', '#minimap-button', '#tools']);
  await page.keyboard.press('KeyV');
  await staffDoor();
  await expect(use).toContainText('Take the crate');
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  const { short, crate } = await stats(page);
  expect(crate).toBe(true);
  const shelf = room.spots.find(({ id }) => id === short)!;
  await stand(shelf.x, shelf.z);
  await expect(use).toContainText('Fill the shelf');
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ short: null, crate: false });

  // someone comes to the till
  await stand(till.x, till.z);
  await until((now) => now.queue > 0);
  for (let i = 0; i < 20 && !(await use.textContent())?.includes('Serve'); i++) await step(page, 0.5);
  await expect(page.locator('#marks .urgent')).toContainText('Waiting at the till');
  // on the narrowest phone in Japanese, whose names have no reading below them, each of the goods keeps to its own column
  const speak = (lang: string): Promise<void> =>
    page.evaluate((to) => document.querySelector<HTMLElement>(`#settings .languages [lang="${to}"]`)!.click(), lang);
  const roomy = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 568 });
  await speak('ja');
  await page.keyboard.press('KeyE');
  await expect(job).toContainText('フライドチキン');
  const spilt = await job
    .locator('.goods li')
    .evaluateAll((all) => all.filter((item) => item.scrollWidth > item.clientWidth).map((item) => item.textContent));
  expect(spilt).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(job).toBeHidden();
  await speak('en');
  await page.setViewportSize(roomy);
  // the player steps back from the counter a moment after the sheet has gone
  await expect(async () => {
    await step(page, 0.1);
    await expect(use).toContainText('Serve', { timeout: 100 });
  }).toPass();
  await page.keyboard.press('KeyE');
  await expect(job).toContainText('On the counter');
  await step(page, 0.1);
  expect((await stats(page)).behind).toBe(true);
  const go = job.locator('#job-go');
  await expect(go).toBeDisabled();
  for (const item of await job.locator('.scan .take').all()) await item.click();
  const said = await job.locator('.say b').textContent();
  for (const item of await job.locator('.counter .take').all()) {
    if (said!.includes((await item.locator('small').first().textContent())!.toLowerCase())) await item.click();
  }
  await expect(go).toBeEnabled();
  await go.click();
  // cash, unless they paid by card
  if (await job.locator('.drawer').isVisible()) {
    let due = Number((await job.locator('.sums .total span').last().textContent())!.replace(/\D/g, ''));
    for (const coin of [5000, 1000, 500, 100, 50, 10, 5, 1]) {
      for (; due >= coin; due -= coin) await job.getByRole('button', { name: `¥${coin.toLocaleString('en-US')}`, exact: true }).click();
    }
    await go.click();
  }
  await expect(job.locator('.drawer')).toBeHidden();
  await until((now) => now.shift?.served === 1);

  // out of the door, and paid for that long
  await page.evaluate(() => window.__crater.setPose(-6.2, -7, 0));
  await step(page, 0.3);
  const after = await stats(page);
  expect(after).toMatchObject({ shift: null, behind: false, purse: 5000 });
  expect(after.bank).toBeGreaterThan(1000);
  await expect(page.locator('#toast')).toContainText('paid into your bank account');
  await expect(page.locator('#shift')).toBeHidden();

  // the cash machine has it, and the phone knows
  const atm = room.spots.find(({ kind }) => kind === 'atm')!;
  await stand(atm.x, atm.z);
  await page.keyboard.press('KeyE');
  await page.locator('#shop').getByRole('button', { name: 'All of it' }).click();
  expect(await stats(page)).toMatchObject({ bank: 0, purse: 5000 + after.bank });
  await page.keyboard.press('Escape');
  await expect(page.locator('#shop')).toBeHidden();
  await step(page, 0.1);
  await page.keyboard.press('KeyP');
  await page.locator('#phone').getByRole('button', { name: 'Jobs' }).click();
  await expect(page.locator('#phone')).toContainText('Shifts worked1');
  await page.locator('#phone .hiring button').first().click();
  await settled(page);
  await step(page, 0.1);
  // at the door of the only store there is
  const { player } = await stats(page);
  expect(Math.hypot(player.x - site.x, player.z - site.z)).toBeLessThan(5);
});

test('buys a meal ticket, sits down, eats what it brings and walks out', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's restaurant only");
  await enter(page);
  // its front faces +z at (14, -12): the door is at x 12.8, the ticket machine on the left inside, the stools along the way
  await page.evaluate(() => window.__crater.setPose(12.8, -8, 0));
  const use = page.locator('#use');
  const dialog = page.locator('#shop');
  expect(await walk(page, 'KeyW', (at) => at.z < -12.9)).toMatchObject({ store: 1, spot: 'machine', ticket: null });
  await expect(use).toContainText('Buy a meal ticket');

  // not without a ticket
  expect(await walk(page, 'KeyW', (at) => at.z < -14.4)).toMatchObject({ spot: 'seat_1' });
  await page.keyboard.press('KeyE');
  await expect(page.locator('#toast')).toContainText('Buy a meal ticket at the machine');
  expect((await stats(page)).seated).toBe(false);

  await walk(page, 'KeyS', (at) => at.z > -13.2);
  await use.click();
  await expect(dialog).toContainText('Miso ramen');
  await dialog.locator('.machine button').nth(1).click();
  await dialog.locator('#shop-go').click();
  await expect(dialog).toBeHidden();
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ ticket: 'miso', purse: 3920 });

  await walk(page, 'KeyW', (at) => at.z < -14.4);
  await expect(use).toContainText('Take a seat with your ticket');
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ seated: true, dish: null });
  await expect(use).toBeHidden();
  await step(page, 3);
  expect(await stats(page)).toMatchObject({ dish: 1 });
  await expect(use).toContainText('Eat the miso ramen');
  await page.keyboard.press('KeyE');
  await step(page, 3);
  const { dish, camera } = await stats(page);
  expect(dish).toBeGreaterThan(0);
  expect(dish).toBeLessThan(1);
  expect(camera[1]).toBeLessThan(2.51);
  await step(page, 3.5);
  expect(await stats(page)).toMatchObject({ seated: true, dish: 0, ticket: null });
  await expect(use).toContainText('Get up');
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ seated: false, dish: null, ticket: null, purse: 3920 });

  // the view is still turned to the counter
  await page.evaluate(() => window.__crater.setPose(12.7, -14.5, 0));
  expect(await walk(page, 'KeyS', (at) => at.z > -8)).toMatchObject({ store: null, spot: null });
  await expect(use).toBeHidden();
});

test('rents a bike at a station, rides it, leaves it, and returns it at another station', async ({ page }) => {
  await enter(page);
  const { bikes } = readWorld<WorldData>('world.json');
  // two stations of one service, the first with the most room to set off
  const [from, to] = bikes.filter((s) => s.service === 'docomo').sort((a, b) => b.docks - a.docks);
  /** Puts the player 1 m before a station, looking at its bikes. */
  const visit = async (station: typeof from): Promise<Stats> => {
    const [x, z] = [station.x + Math.sin(station.yaw), station.z + Math.cos(station.yaw)];
    await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), [x, z, station.yaw]);
    await step(page, 0.1);
    return stats(page);
  };
  const use = page.locator('#use');
  expect(await visit(from)).toMatchObject({ station: bikes.indexOf(from), offer: 'rent', bike: null, purse: 5000 });
  await expect(use).toContainText('Rent a bike for ¥165');
  await expect(page.locator('#purse')).toContainText('¥5,000');
  await expect(page.locator('#street')).toContainText(from.name);

  await page.keyboard.press('KeyE');
  await expect(page.locator('#toast')).toContainText('Paid ¥165');
  const before = await stats(page);
  expect(before).toMatchObject({ purse: 4835, bike: { service: 'docomo', ridden: true } });
  await page.keyboard.down('KeyW');
  await step(page, 1.5);
  await page.keyboard.up('KeyW');
  const riding = await stats(page);
  expect(Math.hypot(riding.player.x - before.player.x, riding.player.z - before.player.z)).toBeGreaterThan(2);
  expect(riding.bike).toMatchObject({ x: riding.player.x, z: riding.player.z });

  // it does not roll on behind a dialog
  await page.keyboard.press('KeyM');
  await expect(page.locator('#places')).toBeVisible();
  const { x, z } = (await stats(page)).player;
  await step(page, 1);
  expect((await stats(page)).player).toMatchObject({ x, z });
  await page.keyboard.press('Escape');
  await expect(page.locator('#places')).toBeHidden();
  await step(page, 0.1);

  // under a free camera one can look around without turning the bike
  await page.keyboard.press('KeyL');
  await page.mouse.move(320, 160);
  await page.mouse.down();
  await page.mouse.move(400, 160, { steps: 4 });
  await page.mouse.up();
  await step(page, 0.5);
  /** Which way the camera is from the player. */
  const side = ({ camera, player }: Stats): number => Math.atan2(camera[0] - player.x, camera[2] - player.z);
  const looking = await stats(page);
  expect(looking.player.yaw).toBeCloseTo(riding.player.yaw, 1);
  expect(Math.abs(side(looking) - side(riding))).toBeGreaterThan(0.3);
  // nor does going to first person and back turn it
  await page.keyboard.press('KeyV');
  await page.keyboard.down('KeyW');
  await step(page, 0.5);
  await page.keyboard.up('KeyW');
  expect((await stats(page)).player.yaw).toBeCloseTo(looking.player.yaw, 1);
  await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyL');

  // brakes, gets off, and gets on again
  await page.keyboard.down('KeyS');
  await step(page, 0.8);
  await page.keyboard.up('KeyS');
  await step(page, 1.5);
  await expect(use).toContainText(/Get off the bike|Return the bike/);
  if ((await stats(page)).offer === 'leave') {
    await page.keyboard.press('KeyE');
    await step(page, 0.1);
    expect((await stats(page)).bike).toMatchObject({ ridden: false });
    await expect(use).toContainText('Ride your bike');
    await page.keyboard.press('KeyE');
    await step(page, 0.1);
  }
  expect((await stats(page)).bike).toMatchObject({ ridden: true });

  // backed through the door of a store, it stays outside
  const { sites, kinds } = readWorld<WorldData>('world.json').stores;
  const [site] = sites;
  const middle = (kinds[site.kind].door[0] + kinds[site.kind].door[1]) / 2;
  const [sin, cos] = [Math.sin(site.yaw), Math.cos(site.yaw)];
  await page.evaluate(
    ([x, z, yaw]) => window.__crater.setPose(x, z, yaw),
    [site.x + middle * cos + 1.5 * sin, site.z - middle * sin + 1.5 * cos, site.yaw + Math.PI],
  );
  await page.keyboard.down('KeyS');
  await step(page, 3);
  await page.keyboard.up('KeyS');
  const { bike } = await stats(page);
  expect(bike).toMatchObject({ ridden: false });
  expect((bike!.x - site.x) * sin + (bike!.z - site.z) * cos).toBeGreaterThan(0.5);
  // fetched again, for the trip to the other station
  await page.evaluate(([x, z]) => window.__crater.setPose(x, z, 0), [bike!.x, bike!.z]);
  await step(page, 0.1);
  await page.keyboard.press('KeyE');
  await step(page, 0.1);

  expect(await visit(to)).toMatchObject({ offer: 'return' });
  await expect(use).toContainText('Return the bike');
  await use.dispatchEvent('pointerdown', { button: 0 });
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ bike: null, purse: 4835, offer: 'rent' });
});

test('rents an apartment at its door, sleeps up there, comes down again, and finds it in Places', async ({ page }) => {
  const { apartments = APARTMENTS } = readWorld<Partial<WorldData>>('world.json');
  const [home] = apartments;
  await page.addInitScript(() => localStorage.setItem('crater.shop', JSON.stringify({ purse: 700_000, bank: 0, bag: {} })));
  await enter(page);
  /** Holds a key until `there`, for 6 s of the game at most. */
  const walk = async (key: string, there: (s: Stats) => boolean): Promise<Stats> => {
    await page.keyboard.down(key);
    for (let i = 0; i < 60 && !there(await stats(page)); i++) await step(page, 0.1);
    await page.keyboard.up(key);
    const at = await stats(page);
    expect(there(at)).toBe(true);
    return at;
  };
  const use = page.locator('#use');
  const { x, z, yaw } = doorstep(home, 4);
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), [x, z, yaw]);
  await settled(page);
  expect(await walk('KeyW', (s) => s.homeOffer !== null)).toMatchObject({ entrance: home.id, homeOffer: 'see', apartment: null });
  await expect(use).toContainText('See the apartment for rent');
  await expect(page.locator('#street')).toContainText('Apartment for rent');

  await page.keyboard.press('KeyE');
  await expect(page.locator('#lease')).toContainText(home.name);
  await page.locator('#lease-go').click();
  expect((await stats(page)).purse).toBe(700_000 - home.rent);
  await page.locator('#lease-go').click();
  await settled(page);
  const up = await stats(page);
  expect(up).toMatchObject({ apartment: home.id, time: 'night', place: 'street' });
  expect(up.player.y).toBeCloseTo(home.y);
  await expect(page.locator('#street')).toContainText('Your home');

  // the room has walls: on to the window, and no further
  await page.keyboard.down('KeyW');
  await step(page, 4);
  await page.keyboard.up('KeyW');
  const window_ = await stats(page);
  expect(window_.player.y).toBeCloseTo(home.y);
  expect(Math.hypot(window_.player.x - home.x, window_.player.z - home.z)).toBeLessThan(3);

  // the bed is on the left of the window in every layout
  await walk('KeyA', (s) => s.homeOffer === 'sleep');
  await expect(use).toContainText('Sleep until morning');
  await page.keyboard.press('KeyE');
  await expect(page.locator('#travel')).toContainText('Good morning');
  await settled(page);
  expect(await stats(page)).toMatchObject({ time: 'day', apartment: home.id });

  // from anywhere in the city Places leads straight up, out of a train too
  await page.evaluate(() => window.__crater.ride(0, 0, 4, true));
  expect(await stats(page)).toMatchObject({ apartment: null, place: 'train' });
  await page.keyboard.press('KeyM');
  await showLayer(page, 'home');
  await openList(page);
  await page.locator('#place-list .home.rented button').click();
  await settled(page);
  const again = await stats(page);
  expect(again).toMatchObject({ apartment: home.id, place: 'street', rail: { aboard: null } });
  expect(again.player.y).toBeCloseTo(home.y);

  // back out by the front door, behind where one comes in
  await walk('KeyS', (s) => s.homeOffer === 'leave');
  await expect(use).toContainText('Go down to the street');
  await page.keyboard.press('KeyE');
  await settled(page);
  const down = await stats(page);
  expect(down).toMatchObject({ apartment: null, entrance: home.id, homeOffer: 'enter', player: { y: 0 } });
  await expect(use).toContainText('Go up to your apartment');

  // the phone leads in from elsewhere too, such as a mall, and out for good
  await page.evaluate(() => window.__crater.visit('flags', '3F'));
  await settled(page);
  expect((await stats(page)).mall).toMatchObject({ floor: '3F' });
  const phone = page.locator('#phone');
  await page.locator('#btn-phone').click();
  await phone.getByRole('button', { name: 'Homes' }).click();
  await phone.locator('.mine button').click();
  await phone.getByRole('button', { name: 'Go in' }).click();
  await expect(phone).toBeHidden();
  await settled(page);
  expect(await stats(page)).toMatchObject({ apartment: home.id, mall: null });
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Homes' }).click();
  await expect(phone.locator('.mine')).toContainText('You are here');
  await phone.locator('.mine button').click();
  await phone.getByRole('button', { name: 'Move out' }).click();
  await phone.getByRole('alertdialog').getByRole('button', { name: 'Move out' }).click();
  await expect(phone).toBeHidden();
  await settled(page);
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ apartment: null, entrance: home.id, homeOffer: 'see', purse: 700_000 - home.rent });
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Map' }).click();
  await expect(phone).toBeHidden();
  await expect(page.locator('#places')).toBeVisible();
});

test('walks into a mall from the street, rides its escalator and its lift, buys something and walks out', async ({ page }) => {
  const mall = MALLS.find(({ id }) => id === 'flags')!;
  const ground = new MallGround(mall);
  const frame = frameOf(mall);
  const door = doorInCity(mall, mall.doors[0]);
  const [x, z] = toWorld(door, 0, 5);
  const inwards = yawFromDirection(door.x - x, door.z - z);
  const on = (floor: string): number => mall.floors.findIndex(({ label }) => label === floor);
  const put = (floor: string, at: { x: number; z: number; yaw: number }): Promise<void> =>
    page.evaluate(([mall, floor, at]) => window.__crater.visit(mall, floor, at), [mall.id, floor, at] as const);
  /** Holds W until `there`, for 30 s of the game at most. */
  const ahead = async (there: (s: Stats) => boolean): Promise<Stats> => {
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 300 && !there(await stats(page)); i++) await step(page, 0.1);
    await page.keyboard.up('KeyW');
    const at = await stats(page);
    expect(there(at)).toBe(true);
    return at;
  };
  await enter(page);
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), [x, z, inwards]);
  await settled(page);
  expect((await stats(page)).mall).toBeNull();
  expect((await ahead((s) => s.mall !== null)).mall).toMatchObject({ id: 'flags', floor: '1F' });
  await expect(page.locator('#area-name')).toHaveText('フラッグス');

  // up the escalator, which carries on by itself
  const street = streetFloor(mall);
  const [flight] = flightsFrom(mall, street);
  const { rect, way } = flight;
  const up = lanes(flight).find((lane) => lane.up === 1)!;
  const foot = toWorld(frame, (up.x0 + up.x1) / 2, way === 1 ? rect[1] - 0.6 : rect[3] + 0.6);
  const head = toWorld(frame, (up.x0 + up.x1) / 2, way === 1 ? rect[3] : rect[1]);
  await put('1F', { x: foot[0], z: foot[1], yaw: yawFromDirection(head[0] - foot[0], head[1] - foot[1]) });
  await ahead((s) => s.player.y > 0.5);
  const { y } = (await stats(page)).player;
  await step(page, 3);
  expect((await stats(page)).player.y).toBeGreaterThan(y + 0.5);
  expect((await ahead((s) => Math.abs(s.player.y - mall.floors[street + 1].y) < 0.05)).mall).toMatchObject({ floor: '2F' });

  // the lift to the top
  await page.evaluate(() => window.__crater.visit('flags', '2F'));
  const guide = page.locator('#floors');
  await expect(page.locator('#use')).toContainText('Take the lift');
  await page.keyboard.press('KeyE');
  await expect(guide.locator('li')).toHaveCount(mall.floors.length);
  await expect(guide).toContainText('UNIQLO');
  await guide.locator('button', { hasText: '10F' }).click();
  await settled(page);
  expect((await stats(page)).mall).toMatchObject({ floor: '10F' });
  await expect(guide).toBeHidden();
  await expect(page.locator('#area-name')).toHaveText('フラッグス');

  // something from the shelf, paid at the till
  const top = ground.at(on('10F'));
  const shelf = ground.front(top.units[0]);
  await put('10F', { ...shelf, yaw: 0 });
  expect((await stats(page)).mall!.shop).toBe('TOWER RECORDS');
  const dialog = page.locator('#shop');
  /** Closes the shop's window; the game has its keys again with its next frame, which the stopped loop does not draw. */
  const back = async (): Promise<void> => {
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await step(page, 0.1);
  };
  await page.keyboard.press('KeyE');
  await dialog.locator('.take').nth(0).click();
  await back();
  const [tx, tz] = toWorld(frame, ...top.fittings[0].till);
  await put('10F', { x: tx, z: tz, yaw: 0 });
  const { purse } = await stats(page);
  await expect(page.locator('#use')).toContainText('Go to the till');
  await page.keyboard.press('KeyE');
  await dialog.locator('#shop-go').click();
  const paid = await stats(page);
  expect(paid).toMatchObject({ basket: 0, bag: 1 });
  expect(paid.purse).toBeLessThan(purse);
  await back();

  // and out to the street
  const [ix, iz] = toWorld(door, 0, -3);
  await put('1F', { x: ix, z: iz, yaw: yawFromDirection(x - ix, z - iz) });
  const out = await ahead((s) => s.mall === null);
  expect(out).toMatchObject({ place: 'street', bag: 1 });
  expect(out.player.y).toBeCloseTo(0, 1);
  expect(out.tiles.length).toBeGreaterThan(0);

  if (FIXTURE) return;
  // Places leads to its door
  await page.keyboard.press('KeyM');
  await choose(page, /新宿|Shinjuku/);
  await page.locator(PLACES, { hasText: 'Lumine Est' }).click();
  await settled(page);
  expect((await ahead((s) => s.mall !== null)).mall).toMatchObject({ id: 'lumine-est' });
});

/** Opens the page anew and goes on with the walk. The live loop is stopped again. */
async function comeBack(page: Page): Promise<Stats> {
  const start = page.locator('#start');
  await page.reload();
  await start.waitFor(); // The hidden button still has its default text while the city loads.
  await expect(start).toContainText('Continue at ');
  // there already behind the title
  const there = await stats(page);
  await start.click();
  await page.evaluate(() => window.__crater.stop());
  const now = await stats(page);
  expect(Math.hypot(now.player.x - there.player.x, now.player.z - there.player.z)).toBeLessThan(0.5);
  return now;
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }): void => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1.5);

test('goes on where the last visit left off, and starts over when told to twice', async ({ page }) => {
  test.slow(!FIXTURE, 'Loads the full city five times with software rendering.');
  const { bikes, landmarks } = readWorld<WorldData>('world.json');
  const start = page.locator('#start');
  const over = page.locator('#start-over');

  await page.goto('./');
  await expect(start).toContainText('Start walking');
  await expect(over).toBeHidden();
  await start.click();
  await page.evaluate(() => window.__crater.stop());

  // off on a rented bike, by day
  const [station] = bikes;
  await page.evaluate(
    ([x, z, yaw]) => window.__crater.setPose(x, z, yaw),
    [station.x + Math.sin(station.yaw) * 1.2, station.z + Math.cos(station.yaw) * 1.2, station.yaw],
  );
  await page.evaluate(() => window.__crater.setTime('day'));
  await settled(page);
  await page.keyboard.press('KeyE');
  await page.keyboard.down('KeyW');
  await step(page, 2);
  await page.keyboard.up('KeyW');
  // looking aside from the saddle, which does not turn the bike
  await page.keyboard.press('KeyL');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(800, 300, { steps: 4 });
  await page.mouse.up();
  await step(page, 0.1);
  const riding = await stats(page);
  expect(riding.bike).toMatchObject({ ridden: true });
  const back = await comeBack(page);
  expect(back).toMatchObject({ time: 'day', place: 'street', purse: riding.purse, bike: { service: station.service, ridden: true } });
  near(back.player, riding.player);
  expect(Math.cos(back.player.yaw - riding.player.yaw)).toBeGreaterThan(0.9);

  // out of a train, onto the platform it stands at, with the ride still to be paid for
  await page.evaluate(() => window.__crater.ride(0, 0, 4, true));
  const aboard = await stats(page);
  expect(aboard.place).toBe('train');
  const platform = await comeBack(page);
  expect(platform.place).not.toMatch(/^(train|street)$/);
  expect(platform).toMatchObject({ rail: { aboard: null, from: (aboard as unknown as { rail: { from: number } }).rail.from } });

  // all over again
  await page.reload();
  await over.waitFor();
  const original = page.viewportSize()!;
  for (const [width, height] of [
    [520, 761],
    [520, 301],
    [520, 260],
    [390, 360],
    [320, 840],
    [600, 640],
    [1200, 620],
    [1440, 840],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#title .sign')).toBeInViewport({ ratio: 1 });
    await expect(over).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize(original);
  await over.click();
  await expect(page.locator('#sure-no')).toBeFocused();
  await page.locator('#sure-no').click();
  await expect(start).toBeVisible();
  await expect(over).toBeFocused();
  await over.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toBeHidden();
  await expect(start).toBeVisible();
  await expect(over).toBeFocused();
  await over.click();
  await page.locator('#sure-yes').click();
  await expect(start).toContainText('Start walking');
  await expect(over).toBeHidden();
  await start.click();
  const anew = await stats(page);
  expect(anew).toMatchObject({ purse: 5000, bike: null, apartment: null, time: 'night' });
  const [x, z] = landmarks[0].spawn;
  expect(Math.hypot(anew.player.x - x, anew.player.z - z)).toBeLessThan(6);
});

/** Opens the gallery from the phone, at its page of sights, stations or restaurants. */
async function openGallery(page: Page, kind: 'Landmarks' | 'Stations' | 'Restaurants'): Promise<Locator> {
  await page.keyboard.press('KeyP');
  await page.locator('#phone').getByRole('button', { name: 'Gallery' }).click();
  const tab = page.locator('#gallery-tabs button', { hasText: kind });
  await tab.click();
  return tab.locator('b');
}

test('takes a photo of each sight on the first visit and keeps it in the gallery until one starts over', async ({ page }) => {
  await enter(page);
  // the one where the walk starts, in first person
  const [first] = readWorld<WorldData>('world.json').landmarks;
  const visit = async (): Promise<void> => {
    await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), first.spawn);
    await settled(page);
    await step(page, 1);
  };
  await page.keyboard.press('KeyV');
  await visit();
  await expect(page.locator('#toast')).toContainText(`Photo taken: ${first.name}`);
  const seen = page.locator('#gallery-entries [data-photo]');
  /** The bytes of the photo on the page, which has the one. */
  const photo = async (): Promise<number> => {
    await expect(seen).toHaveCount(1);
    await expect(seen).toHaveCSS('background-image', /blob:/);
    return seen.evaluate(async (card) => {
      const [, url] = /"(.+)"/.exec(getComputedStyle(card).backgroundImage)!;
      return (await (await fetch(url)).blob()).size;
    });
  };
  const count = await openGallery(page, 'Landmarks');
  await expect(count).toHaveText(/^1\//);
  const size = await photo();
  expect(size).toBeGreaterThan(2000);

  // the card opens over the gallery, and Esc closes one at a time
  const card = page.getByRole('dialog', { name: first.name });
  await page.getByRole('button', { name: first.name, exact: true }).click();
  await expect(card).toContainText('at night');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(page.locator('#gallery')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#gallery')).toBeHidden();

  // no second photo of it, and the first is there again on the next visit
  await visit();
  await comeBack(page);
  await openGallery(page, 'Landmarks');
  expect(await photo()).toBe(size);

  // off to one that is still to be seen
  const other = page.locator('#gallery-entries button', { hasNot: page.locator('[data-photo]') }).first();
  const name = (await other.getAttribute('aria-label'))!.replace(', not visited yet', '');
  await other.click();
  await page.getByRole('button', { name: 'Go there' }).click();
  await expect(page.locator('#gallery')).toBeHidden();
  await expect(page.locator('#travel-about')).toHaveText(name);
  await settled(page);
  await step(page, 1);
  await expect(page.locator('#toast')).toContainText(`Photo taken: ${name}`);
  await expect(await openGallery(page, 'Landmarks')).toHaveText(/^2\//);

  await page.reload();
  await page.locator('#start-over').click();
  await page.locator('#sure-yes').click();
  await expect(page.locator('#start')).toContainText('Start walking');
  const left = await page.evaluate(async () => {
    const open = indexedDB.open('crater');
    const database = await new Promise<IDBDatabase>((resolve) => (open.onsuccess = () => resolve(open.result)));
    const keys = database.transaction('photos').objectStore('photos').getAllKeys();
    return new Promise((resolve) => (keys.onsuccess = () => resolve([keys.result.length, localStorage.getItem('crater.gallery')])));
  });
  expect(left).toEqual([0, null]);
});

test('takes the photo of a mall from the street, and none from inside', async ({ page }) => {
  await enter(page);
  const mall = MALLS.find(({ id }) => id === 'flags')!;
  const door = doorInCity(mall, mall.doors[0]);
  const [x, z] = toWorld(door, 0, -4);
  const at = { x, z, yaw: yawFromDirection(door.x - x, door.z - z) };
  const toast = page.locator('#toast');
  await page.evaluate((at) => window.__crater.visit('flags', '1F', at), at);
  await settled(page);
  await step(page, 2);
  expect((await stats(page)).mall).toMatchObject({ id: 'flags' });
  await expect(toast).not.toContainText('Photo taken');
  const [{ spawn }] = mallLandmarks([mall]);
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), spawn);
  await settled(page);
  await step(page, 1);
  await expect(toast).toContainText('Photo taken: Flags');
});

test('counts the gates walked through and the dishes eaten', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's station and restaurant only");
  await enter(page);
  // down the flight of the second station, out through its gate and back in
  const sheet = readWorld<StationData>('station.json').sheets.length + 1;
  await page.evaluate(([x, z, sheet]) => window.__crater.setPose(x, z, 0, -0.06, 5.5, sheet), [INNER - 3.575, SOUTH - 112, sheet]);
  const go = async (key: string): Promise<void> => {
    await page.keyboard.down(key);
    await step(page, 14);
    await page.keyboard.up(key);
  };
  await go('KeyW');
  expect((await stats(page)).place).toBe('street');
  await go('KeyS');

  // a meal, as it is had above
  await page.evaluate(() => window.__crater.setPose(12.8, -8, 0));
  await walk(page, 'KeyW', (at) => at.z < -12.9);
  await page.locator('#use').click();
  await page.locator('#shop .machine button').nth(1).click();
  await page.locator('#shop-go').click();
  await expect(page.locator('#shop')).toBeHidden();
  await step(page, 0.1);
  await walk(page, 'KeyW', (at) => at.z < -14.4);
  await page.keyboard.press('KeyE');
  await step(page, 3);
  await page.keyboard.press('KeyE');
  await step(page, 7);
  await page.keyboard.press('KeyE');
  await step(page, 0.5);

  // all of it is there on the next visit, which does not count as another
  await comeBack(page);
  await expect(await openGallery(page, 'Restaurants')).toHaveText(/^1\//);
  await page.getByRole('button', { name: 'テストラーメン, once' }).click();
  const card = page.getByRole('dialog', { name: 'テストラーメン' });
  await expect(card).toContainText('1 visit');
  await expect(card.locator('li', { hasText: 'Miso ramen' })).toContainText('×1');
  await expect(card.locator('li', { hasText: 'Soy sauce ramen' })).toContainText('×0');
  await page.keyboard.press('Escape');
  await page.locator('#gallery-tabs button', { hasText: 'Stations' }).click();
  await expect(page.getByRole('button', { name: 'Test Lower, once in, once out' })).toBeVisible();
});

test('goes on in the apartment it was left in, or before it once that is given up', async ({ page }) => {
  test.slow(!FIXTURE, 'Loads the full city four times with software rendering.');
  const { apartments = APARTMENTS } = readWorld<Partial<WorldData>>('world.json');
  const [home] = apartments;
  await enter(page);
  // at home, where it is known without anything done there
  await page.evaluate((id) => localStorage.setItem('crater.homes', JSON.stringify([id])), home.id);
  await page.reload();
  await page.locator('#start').click();
  await page.evaluate(() => window.__crater.stop());
  await page.keyboard.press('KeyM');
  await showLayer(page, 'home');
  await openList(page);
  await page.locator('#place-list .home.rented button').click();
  await settled(page);
  expect(await stats(page)).toMatchObject({ apartment: home.id });
  // by the bed, which is on the left of the window
  await page.keyboard.down('KeyW');
  await step(page, 4);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyA');
  for (let i = 0; i < 60 && (await stats(page)).homeOffer !== 'sleep'; i++) await step(page, 0.1);
  await page.keyboard.up('KeyA');
  const bedside = await stats(page);
  expect(bedside).toMatchObject({ homeOffer: 'sleep' });
  const inside = await comeBack(page);
  expect(inside).toMatchObject({ apartment: home.id, homeOffer: 'sleep' });
  expect(Math.hypot(inside.player.x - bedside.player.x, inside.player.z - bedside.player.z)).toBeLessThan(0.3);
  expect(inside.player.y).toBeCloseTo(home.y);

  // an apartment that is theirs no more: in the street before it
  await page.evaluate(() => localStorage.setItem('crater.homes', '[]'));
  const out = await comeBack(page);
  expect(out).toMatchObject({ apartment: null, place: 'street' });
  near(out.player, { x: home.x + Math.sin(home.yaw) * 1.4, z: home.z + Math.cos(home.yaw) * 1.4 });
  // with the back to it
  expect(Math.cos(out.player.yaw - home.yaw)).toBeLessThan(-0.9);
});

test('pays the wages of a shift that the end of a visit cut short, once', async ({ page }) => {
  test.slow(!FIXTURE, 'Loads the full city three times with software rendering.');
  const { stores } = readWorld<WorldData>('world.json');
  const site = stores.sites.find(({ kind }) => kind === WORKPLACE)!;
  const room = stores.kinds[WORKPLACE];
  const till = room.spots.find(({ kind }) => kind === 'till')!;
  await enter(page);
  // at the staff door
  const [x, z] = toWorld(site, till.x, 0.9 - room.size[1]);
  await page.evaluate(([px, pz, yaw]) => window.__crater.setPose(px, pz, yaw), [x, z, site.yaw]);
  await settled(page);
  await page.keyboard.press('KeyE');
  const job = page.locator('#job');
  await job.getByRole('button', { name: 'Day' }).click();
  await job.getByRole('button', { name: 'Start the shift' }).click();
  await expect.poll(async () => (await stats(page)).shift).not.toBeNull();

  // more is earned after the last save in the shift, so that it takes the one at the end of the visit
  await step(page, 12);
  const { pay } = (await stats(page)).shift!;
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('crater.walk')!) as { wages: number }).wages);
  expect(saved).toBeGreaterThan(0);
  expect(pay).toBeGreaterThan(saved);
  for (let visit = 0; visit < 2; visit++) expect(await comeBack(page)).toMatchObject({ shift: null, bank: pay });
});

test('draws the scene and its traffic', async ({ page }) => {
  await enter(page);
  // across the avenue from the Kabukicho gate, or facing the fixture's street
  const pose = FIXTURE ? [10, 50, Math.PI] : readWorld<WorldData>('world.json').landmarks[0].spawn;
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), pose);
  await step(page, 10);
  await page.evaluate(() => window.__crater.renderOnce());
  const { calls, triangles, cars, carsDrawn, carsRescued } = await stats(page);
  // the street props are few triangles but 6 draw calls of the fixture's 33 to 35, which depend on the cars in view
  expect(calls).toBeGreaterThan(FIXTURE ? 29 : 20);
  // a missing city, or missing people, fails here
  expect(triangles).toBeGreaterThan(FIXTURE ? 20_000 : 100_000);
  expect(cars).toBeGreaterThan(FIXTURE ? 5 : 100);
  expect(carsDrawn).toBeGreaterThan(0);
  expect(carsRescued).toBe(0);
  // whatever the lights show just now, someone drives before they have gone round
  await expect.poll(async () => (await step(page, 2), (await stats(page)).carsMoving)).toBeGreaterThan(0);
});

test('keeps people off the road but for the crossing', async ({ page }) => {
  test.skip(!FIXTURE, 'the crowd of the built city is checked by test/walkers.world.test.ts');
  await enter(page);
  await page.evaluate(() => window.__crater.setPose(10, 44, Math.PI));
  let onRoad = 0;
  // long enough for the lights to let them over
  for (let i = 0; i < 45; i++) {
    await step(page, 2);
    for (const [x, z] of (await stats(page)).people) {
      // the fixture's street, which a walk crosses at x = 0
      if (z <= 53 || z >= 66) continue;
      expect(Math.abs(x)).toBeLessThan(1.5);
      onRoad++;
    }
  }
  expect(onRoad).toBeGreaterThan(0);
});

test('has what comes in below ground on the GPU before the way up', async ({ page }) => {
  await enter(page);
  const data = readWorld<WorldData>('world.json');
  const [below] = data.landmarks.filter((l) => l.sheet !== undefined);
  // further from every stairwell than the city is drawn from, which the fixture's hall is not
  const [x, z, yaw, sheet] = FIXTURE ? [40, -42, 0, 2] : [...below.spawn, below.sheet ?? 0];
  // from the far end, so that the city round the station has to come in again
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), furthest().spawn);
  await settled(page);
  // a look all round there, for some of what is in stays in range of the station
  await page.evaluate(([x, z]) => {
    for (let k = 0; k < 6; k++) {
      window.__crater.setPose(x, z, (k * Math.PI) / 3);
      window.__crater.renderOnce();
    }
  }, furthest().spawn);
  // only the live loop hands the GPU what it streams
  await page.evaluate(
    ([x, z, yaw, sheet]) => {
      window.__crater.setPose(x, z, yaw, -0.06, 5.5, sheet);
      window.__crater.start();
    },
    [x, z, yaw, sheet],
  );
  // the nearest tiles are enough, and all of them would take software rendering minutes
  const nearest = tilesWithin(tileGrid(data), x, z, 150);
  await expect.poll(async () => (await stats(page)).tiles, { timeout: 120_000 }).toEqual(expect.arrayContaining(nearest));
  await page.evaluate(() => window.__crater.stop());
  const under = await stats(page);
  expect(under.place).not.toBe('street');
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), [x, z, yaw]);
  await page.evaluate(() => window.__crater.renderOnce());
  const up = await stats(page);
  expect(up.geometries).toBeLessThanOrEqual(under.geometries);
  expect(up.textures).toBeLessThanOrEqual(under.textures);
});

test('holds the tiles around the player and frees those left far behind', async ({ page }) => {
  await enter(page);
  const visit = async ([x, z, yaw]: [number, number, number]): Promise<Stats> => {
    await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), [x, z, yaw]);
    await settled(page);
    await page.evaluate(() => window.__crater.renderOnce());
    const now = await stats(page);
    expectTilesAround(now, x, z);
    return now;
  };
  const start = readWorld<WorldData>('world.json').landmarks[0].spawn;
  const away = furthest().spawn;
  const there = await visit(away);
  const back = await visit(start);
  expect(back.tiles).not.toEqual(there.tiles);
  const thereAgain = await visit(away);
  const backAgain = await visit(start);
  // whatever a dropped tile and its signs took is given back
  expect(thereAgain.tiles).toEqual(there.tiles);
  expect(backAgain.tiles).toEqual(back.tiles);
  expect(backAgain.textures).toBe(back.textures);
  expect(backAgain.geometries).toBeLessThan(back.geometries * 1.02);
});

test('has room for every place on the line, on the title and on the board of a journey', async ({ page }) => {
  await page.goto('./');
  async function checkLine(id: string): Promise<void> {
    for (const [width, height] of [
      [1280, 720],
      [768, 1024],
      [568, 320],
      [390, 844],
      [375, 667],
      [320, 568],
      [520, 301],
      [390, 360],
      [320, 360],
    ]) {
      await page.setViewportSize({ width, height });
      const { badges, sign } = await page.locator(id).evaluate((line) => {
        const box = (e: Element): number[] => {
          const { left, top, right, bottom } = e.getBoundingClientRect();
          return [left, top, right, bottom];
        };
        return { badges: [...line.querySelectorAll('.stop b')].map(box), sign: box(line.closest('.sign')!) };
      });
      const at = `${id} at ${width} x ${height}`;
      expect(badges.length, at).toBeGreaterThan(12);
      expect(sign[1], at).toBeGreaterThanOrEqual(0);
      expect(sign[3], at).toBeLessThanOrEqual(height);
      badges.forEach(([left, top, right, bottom], i) => {
        expect(left, at).toBeGreaterThanOrEqual(sign[0]);
        expect(right, at).toBeLessThanOrEqual(sign[2]);
        const over = badges.slice(0, i).filter(([l, t, r, b]) => l < right && left < r && t < bottom && top < b);
        expect(over, at).toEqual([]);
      });
    }
  }
  await checkLine('#progress');
  // the button is in sight as well
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(page.locator('#start')).toBeInViewport({ ratio: 1 });
  await page.locator('#start').click();
  const longest = (key: 'name' | 'nameJa'): string => everySight().reduce((a, b) => (b[key].length > a[key].length ? b : a))[key];
  await page.evaluate(
    ([name, about]) => {
      window.__crater.stop();
      document.querySelector('#travel-name')!.textContent = name;
      document.querySelector('#travel-about')!.textContent = about;
      document.querySelector<HTMLElement>('#travel')!.hidden = false;
    },
    [longest('nameJa'), longest('name')],
  );
  await checkLine('#travel-line');
});

test("travels in the dark under the place's name, with the keys off, and arrives to a city that is there", async ({ page }) => {
  await enter(page);
  const landmark = furthest();
  await page.keyboard.press('KeyM');
  await (await listed(page, landmark)).click();
  const panel = page.locator('#travel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(landmark.nameJa);
  await expect(panel).toContainText(landmark.name);
  // the line under the name has the stop of its district marked
  const { code } = readWorld<WorldData>('world.json').districts[numberOf(landmark.district)];
  await expect(panel.locator('[aria-current="true"]')).toContainText(code);
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyM');
  await expect(page.locator('#places')).toBeHidden();
  await page.keyboard.down('KeyW');
  await step(page, 0.3);
  expect((await stats(page)).player.speed).toBe(0);
  await page.keyboard.up('KeyW');

  await settled(page);
  await expect(panel).toBeHidden();
  const arrived = await stats(page);
  const [x, z] = landmark.spawn;
  expect(Math.hypot(arrived.player.x - x, arrived.player.z - z)).toBeLessThan(20);
  expectTilesAround(arrived, arrived.player.x, arrived.player.z);
  await page.keyboard.down('KeyW');
  await step(page, 0.3);
  expect((await stats(page)).player.speed).toBeGreaterThan(1);
  await page.keyboard.up('KeyW');
});

test('lifts the dark by itself while the game runs', async ({ page }) => {
  await page.goto('./');
  await page.locator('#start').click();
  const landmark = furthest();
  await page.locator('#btn-places').click();
  await (await listed(page, landmark)).click();
  await expect(page.locator('#travel')).toBeVisible();
  // at most 12 s, and a little for slow frames
  await expect(page.locator('#travel')).toBeHidden({ timeout: 60_000 });
  const { player } = await stats(page);
  expect(Math.hypot(player.x - landmark.spawn[0], player.z - landmark.spawn[1])).toBeLessThan(20);
});

test('starts the walk when the railway poster sheet cannot be decoded', async ({ page }) => {
  test.skip(!existsSync('src/posters.webp'), 'requires the DVC poster sheet');
  let requested = false;
  await page.route('**/posters-*.webp', (route) => {
    requested = true;
    return route.fulfill({ contentType: 'image/webp', body: 'invalid image' });
  });
  await enter(page);
  expect(requested).toBe(true);
  await expect(page.locator('#hud')).toBeVisible();
});

// `base`, not `test`: these pages are meant to log errors
base('says what went wrong when a file fails to load', async ({ page }) => {
  await page.route('**/skyline.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto('./');
  await expect(page.locator('#status')).toContainText('skyline.glb: HTTP 404');
  await expect(page.locator('#retry')).toBeVisible();
});

base('offers a retry if the browser cannot draw the combined map', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(target, canvas, args) {
        if (args[0] === '2d') throw new Error('Map canvas unavailable');
        return Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto('./');
  await expect(page.locator('#status')).toContainText('Map canvas unavailable');
  await expect(page.locator('#retry')).toBeVisible();
});

base('starts without a tile that fails to load, and asks for it again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const data = readWorld<WorldData>('world.json');
  const [x, z] = data.landmarks[0].spawn;
  const name = tileAt(tileGrid(data), x, z);
  let asked = 0;
  await page.route(`**/tiles/${name}.glb`, (route) => (asked++ ? route.continue() : route.fulfill({ status: 404 })));
  await enter(page);
  await expect.poll(async () => (await step(page, 0.1), (await stats(page)).tiles)).toContain(name);
  expect(asked).toBe(2);
  expect(errors).toEqual([]);
});

test('boards a train, rides it to the end of the line, and pays on the way out', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's line only");
  await enter(page);
  /** Holds `keys` until the player has got where `there` says. */
  const walk = async (keys: string[], there: (s: Stats) => boolean, most = 100): Promise<Stats> => {
    for (const key of keys) await page.keyboard.down(key);
    let now = await stats(page);
    for (let i = 0; i < most && !there(now); i++) {
      await step(page, 0.1);
      now = await stats(page);
    }
    for (const key of [...keys].reverse()) await page.keyboard.up(key);
    expect(there(now)).toBe(true);
    await step(page, 0.1);
    return stats(page);
  };

  // in through the gate at the foot of the first station's flight, and up it
  await page.evaluate(([x, z]) => window.__crater.setPose(x, z, Math.PI), [(INNER + OUTER) / 2, foot({ s: NORTH }) - 2]);
  await walk(['KeyW'], (s) => s.place === 'north' && s.player.z > foot({ s: NORTH }) + FLIGHT);

  // on its platform, four seconds after a train has come in, facing its door
  await page.evaluate(() => window.__crater.ride(0, 0, 4));
  expect(await stats(page)).toMatchObject({ place: 'north', purse: 5000 });
  await expect(page.locator('#area-number')).toHaveText('17');
  await expect(page.locator('#street-name')).toHaveText('1番線');

  await walk(['KeyW'], (s) => s.place === 'train');
  // on past the door: whoever stops in front of it is put back on the platform when it shuts
  await page.keyboard.down('KeyW');
  await step(page, 0.3);
  await page.keyboard.up('KeyW');
  expect(await called(page)).toBe('Now at Test Upper');
  await expect(page.locator('#next-name')).toHaveText('試験上');
  await expect(page.locator('#side')).toHaveText('← Doors open on the left');
  await page.evaluate(() => window.__crater.renderOnce());
  const inside = await stats(page);
  expect(inside.trainsDrawn[0]).toBeGreaterThan(0);
  expect(inside.riders).toBeGreaterThan(0);
  expect(inside.camera[1]).toBeGreaterThan(inside.player.y);
  expect(inside.camera[1]).toBeLessThan(inside.player.y + 2.3);

  // in a window as low as a phone held sideways, too, nothing is over anything
  await page.setViewportSize({ width: 480, height: 320 });
  await checkApart(page, ['#plate', '#minimap-button', '#tools'], ['#purse', '#use', '#map-key']);
  await expect(page.locator('#btn-settings')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 640, height: 360 });

  // the phone tells how far the homes are, as the train goes
  await page.keyboard.press('KeyP');
  const phone = page.locator('#phone');
  const homes = phone.locator('.free .words');
  await phone.getByRole('button', { name: 'Homes' }).click();
  const before = await homes.allTextContents();

  // the doors shut, the train goes, and comes to the next station
  const calls = ['Next Test Lower', 'Arriving at Test Lower', 'Now at Test Lower'];
  for (const call of calls) {
    for (let i = 0; i < 80 && (await called(page)) !== call; i++) {
      await step(page, 1);
      const now = await stats(page);
      expect(now.place).toBe('train');
      // the floor of the car is under the player all the way, and the camera under its ceiling
      expect(now.player.y).toBeCloseTo(inside.player.y, 1);
      expect(now.camera[1]).toBeLessThan(now.player.y + 2.3);
    }
    expect(await called(page)).toBe(call);
  }
  const after = await homes.allTextContents();
  expect(after).not.toEqual(before);
  const names = (rows: string[]): string[] => rows.map((row) => row.replace(/[\d.]+\s(k?m)$/, '$1'));
  expect(names(after)).toEqual(names(before));
  // as the list would have it, opened now
  await page.locator('#phone-bar').click();
  await phone.getByRole('button', { name: 'Homes' }).click();
  expect((await homes.allTextContents()).sort()).toEqual(after.sort());
  await page.keyboard.press('KeyP');
  await expect(phone).toBeHidden();

  // which is the last: whoever is still aboard is walked off
  for (let i = 0; i < 40 && (await stats(page)).place === 'train'; i++) await step(page, 1);
  expect((await stats(page)).place).toBe('south_inner');
  await expect(page.locator('#toast')).toContainText('End of the line');
  await expect(page.locator('#ride')).toBeHidden();

  // along to the head of the flight, down it and out through the gate; the view still looks the way it got on
  await walk(['KeyW'], (s) => s.player.x < 62.7);
  const out = await walk(['ShiftLeft', 'KeyD'], (s) => s.place === 'street' && s.player.z < 652, 300);
  expect(out.purse).toBe(4845);
  await expect(page.locator('#toast')).toContainText('Paid ¥155, Test Upper to Test Lower');

  // the gallery has each end of it the right way round, on the next visit too
  await comeBack(page);
  await openGallery(page, 'Stations');
  await expect(page.getByRole('button', { name: 'Test Upper, once in, 0 times out' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test Lower, 0 times in, once out' })).toBeVisible();
});

test('plays games on the phone, which wait while it is away', async ({ page }) => {
  await enter(page);
  const phone = page.locator('#phone');
  const figure = (label: string): Locator => phone.locator('.play dl div').filter({ hasText: label }).locator('dd');
  const before = await stats(page);
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Games' }).click();
  await expect(phone.locator('.game')).toHaveCount(6);

  // with the keys, which are the game's and not the walker's
  await phone.locator('.game').filter({ hasText: 'Fireworks' }).click();
  await phone.getByRole('button', { name: 'Play' }).click();
  await step(page, 1.5);
  await expect(figure('Seconds')).toHaveText('59');
  await page.keyboard.down('KeyW');
  await step(page, 1);
  await page.keyboard.up('KeyW');
  expect((await stats(page)).player).toEqual(before.player);
  await page.keyboard.press('KeyP');
  await expect(phone).toBeHidden();
  await step(page, 5);
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Games' }).click();
  await expect(phone.locator('.card')).toContainText('Paused');
  await step(page, 5);
  await expect(figure('Seconds')).toHaveText('58');
  await page.keyboard.press('Enter');
  await expect(phone.locator('.card')).toBeHidden();
  await step(page, 60);
  await expect(phone.locator('.card')).toContainText('The show is over');
  await phone.getByRole('button', { name: 'All games' }).last().click();

  // with the mouse: the game itself shows a move after a while
  await phone.locator('.game').filter({ hasText: 'Bento Box' }).click();
  await phone.getByRole('button', { name: '1', exact: true }).click();
  await step(page, 6.1);
  const [from, to] = await Promise.all([0, 1].map((i) => phone.locator('.tile.hint').nth(i).boundingBox()));
  const middle = (box: typeof from): [number, number] => [box!.x + box!.width / 2, box!.y + box!.height / 2];
  await page.mouse.move(...middle(from));
  await page.mouse.down();
  await page.mouse.move(...middle(to), { steps: 4 });
  await page.mouse.up();
  await expect(figure('Moves left')).toHaveText('15');
  await step(page, 4);
  await expect(phone.locator('.tile')).toHaveCount(56);
  await phone.getByRole('button', { name: 'All games' }).click();
  await expect(phone.locator('.game').filter({ hasText: 'Bento Box' })).toContainText('Paused');
  // the arrow is over the card of the pause, too
  await phone.locator('.game').filter({ hasText: 'Bento Box' }).click();
  await expect(phone.locator('.card')).toContainText('Paused');
  await phone.getByRole('button', { name: 'All games' }).click();

  // to its end, and the best time is still there the next day
  await phone.locator('.game').filter({ hasText: 'Sudoku' }).click();
  await phone.getByRole('button', { name: 'Easy' }).click();
  const empty = Number(await figure('Still empty').textContent());
  for (let left = empty; left > 0; left--) {
    await phone.locator('.numbers > div').filter({ hasNotText: /\d/ }).first().click();
    await phone.getByRole('button', { name: 'Hint' }).click();
  }
  await expect(phone.locator('.card')).toContainText('Solved!');
  // half a minute for each hint
  const time = `${Math.floor(empty / 2)}:${empty % 2 ? '30' : '00'}`;
  await page.reload();
  await page.locator('#start').click();
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Games' }).click();
  await expect(phone.locator('.game').filter({ hasText: 'Sudoku' })).toContainText(`Best time ${time}`);
});

test('has every game whole on the phone, however low the window', async ({ page }) => {
  await enter(page);
  const phone = page.locator('#phone');
  await page.keyboard.press('KeyP');
  await phone.getByRole('button', { name: 'Games' }).click();
  const games = await phone.locator('.game i + span').allTextContents();
  expect(games).toHaveLength(6);
  const sizes = [
    [1280, 760],
    [390, 844],
    [360, 560],
    [800, 450],
    [568, 320],
    [480, 320],
    [480, 360],
    [512, 432],
    [560, 520],
    [512, 540],
  ];
  /** What of these is not all within the phone's screen. */
  const cut = (selector: string): Promise<string[]> =>
    phone.evaluate((dialog, parts) => {
      const screen = dialog.querySelector('#phone-screen')!.getBoundingClientRect();
      return [...dialog.querySelectorAll(parts)].flatMap((part) => {
        const { left, top, right, bottom, width } = part.getBoundingClientRect();
        const within = left > screen.left - 1 && top > screen.top - 1 && right < screen.right + 1 && bottom < screen.bottom + 1;
        return width && within ? [] : [part.className || part.tagName];
      });
    }, selector);
  const parts = '.play h2, .play dd, .leave, .match, .order, .tickets, .numbers, .controls button';
  /** What a notice as long as they get would hide of the game, if it came now. Its words fit into it, too. */
  const hidden = (): Promise<string[]> =>
    phone.evaluate((dialog) => {
      const told = dialog.querySelector<HTMLElement>('.told')!;
      told.style.transition = 'none';
      told.classList.add('shown');
      const words = ['高輪ゲートウェイに到着', 'Now at Takanawa Gateway'].map((line) => {
        told.textContent = line;
        const range = document.createRange();
        range.selectNodeContents(told);
        return range.getBoundingClientRect().width;
      });
      const notice = told.getBoundingClientRect();
      if (Math.max(...words) > notice.width - 8) return ['its own words'];
      return [...dialog.querySelectorAll('.match, .order, .tickets, .field canvas:not(.sky), .controls button, .play dd')].flatMap(
        (part) => {
          const { left, top, right, bottom } = part.getBoundingClientRect();
          const apart = left >= notice.right || right <= notice.left || top >= notice.bottom || bottom <= notice.top;
          return apart ? [] : [part.className || part.tagName];
        },
      );
    });
  for (const game of games) {
    await phone.locator('.game').filter({ hasText: game }).click();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      expect(await cut('.back, .foot button'), `${game} before it starts, at ${width} by ${height}`).toEqual([]);
    }
    await phone.locator('.foot button').first().click();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await step(page, 0.05);
      expect(await cut(parts), `${game} at ${width} by ${height}`).toEqual([]);
      // nobody is told anything in Sudoku, whose buttons take up the room
      if (game !== 'Sudoku') {
        expect(await hidden(), `behind a notice of ${game} at ${width} by ${height}`).toEqual([]);
        expect(await cut('.told'), `a notice of ${game} at ${width} by ${height}`).toEqual([]);
      }
      const board = await phone.locator('.field :is(.match, canvas:not(.sky), .tickets, .numbers)').boundingBox();
      expect(Math.min(board!.width, board!.height), `the board of ${game} at ${width} by ${height}`).toBeGreaterThan(180);
    }
    await phone.locator('.leave').click();
  }
});

test('shows the home that the keyboard comes to first, in a window as low as a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await enter(page);
  await page.keyboard.press('KeyP');
  await page.keyboard.press('Enter');
  const first = page.locator('#phone .free button').first();
  await expect(first).toBeFocused();
  /** From the title of the app down to the bar. */
  const edges = await page.locator('#phone').evaluate((phone) => {
    const rect = (selector: string): DOMRect => phone.querySelector(selector)!.getBoundingClientRect();
    return [rect('.app > header').bottom, rect('.free button').top, rect('.free button').bottom, rect('#phone-bar').top];
  });
  expect(edges).toEqual([...edges].sort((a, b) => a - b));

  // whoever points at things gets the list from its top
  await page.locator('#phone-bar').click();
  await page.locator('#phone').getByRole('button', { name: 'Homes' }).click();
  expect(await page.locator('#phone .scroll').evaluate((list) => list.scrollTop)).toBe(0);
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('taps the prompt in a store, which keeps clear of the other controls', async ({ page }) => {
    test.skip(!FIXTURE, "knows its way round the fixture's shop only");
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.evaluate(() => window.__crater.setPose(-6.4, -15.2, 0));
    await step(page, 0.5);
    const apart = (): Promise<void> => checkApart(page, ['#use', '#purse', '#map-key', ...TOUCH_HUD]);
    await apart();
    await page.locator('#use').tap();
    await expect(page.locator('#shop')).toBeVisible();
    await page.locator('.take').first().tap();
    await page.locator('#shop-close').tap();
    await expect(page.locator('#shop')).toBeHidden();
    await step(page, 0.1);
    await expect(page.locator('#purse-basket')).toBeVisible();
    await apart();

    // nor do they meet on a small phone, upright or held sideways, on either side of the narrow layout's limit
    for (const [width, height] of [
      [360, 560],
      [360, 460],
      [480, 320],
      [560, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await apart();
    }
    // where the screen stands at the right edge and leaves the shelf in view
    await page.setViewportSize({ width: 568, height: 320 });
    await apart();
    await page.locator('#use').tap();
    const sheet = await page.locator('#shop').boundingBox();
    expect(sheet?.width).toBe(430);
    expect(sheet && sheet.x + sheet.width).toBe(560);
  });

  test('works a shift, with the till clear of the hands on any phone', async ({ page }) => {
    test.skip(!FIXTURE, "knows its way round the fixture's shop only");
    // chance, until the test has a say in it
    await page.addInitScript(() => {
      const chance = Math.random;
      Math.random = () => (window as Fated).chance ?? chance();
    });
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.evaluate(() => window.__crater.setPose(-6.4, -19.1, 0));
    await step(page, 0.5);
    await page.locator('#use').tap();
    await page.locator('#job-go').tap();
    await expect.poll(async () => (await stats(page)).shift).not.toBeNull();
    await page.evaluate(() => window.__crater.setPose(-6.4, -15.2, 0));
    const use = page.locator('#use');
    const both = async (): Promise<boolean> => !!(await use.textContent())?.includes('Serve') && (await stats(page)).short !== null;
    for (let i = 0; i < 80 && !(await both()); i++) await step(page, 0.5);
    const sizes = [
      [390, 844],
      [360, 560],
      [360, 720],
      [480, 320],
      [1024, 600],
      [568, 320],
    ];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await checkApart(page, ['#shift', '#use', ...TOUCH_HUD]);
    }

    // a shelf is empty too
    await page.getByRole('button', { name: 'View' }).tap();
    await checkMarks(page, sizes, TOUCH_HUD);

    await page.evaluate(() => window.__crater.setPose(-6.4, -15.2, 0));
    await step(page, 0.1);
    // cash, and with the largest note
    await page.evaluate(() => {
      (window as Fated).chance = 0.9;
    });
    await use.tap();
    // held sideways all of the till is there at once
    for (const list of ['.scan', '.counter']) await expect(page.locator(`#job ${list} .take`).last()).toBeInViewport({ ratio: 1 });
    const go = page.locator('#job-go');
    await expect(go).toBeInViewport({ ratio: 1 });
    for (const item of await page.locator('#job .scan .take').all()) await item.tap();
    await go.tap();

    // the drawer is all there and stays where it is, whatever is on the tray
    const drawer = page.locator('#job .drawer button');
    const press = (yen: string): Promise<void> =>
      page
        .locator('#job')
        .getByRole('button', { name: `¥${yen}`, exact: true })
        .tap();
    const places = async (): Promise<number[][]> => {
      const all = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        for (const button of await drawer.all()) await expect(button).toBeInViewport({ ratio: 1 });
        all.push(await drawer.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top)));
      }
      return all;
    };
    const empty = await places();
    for (const coin of ['1,000', '1,000', '1,000', '1,000', '500', '100', '100', '100', '10', '10', '5', '1', '1']) await press(coin);
    for (const coin of ['5,000', '50']) await press(coin);
    expect(await places()).toEqual(empty);
    await expect(page.locator('#job-note')).toContainText('¥9,877');
  });

  test('puts what can be done at an apartment in place of the instructions for whoever has not walked yet', async ({ page }) => {
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await expect(page.locator('#hint')).toBeVisible();
    // pictures, but not to a screen reader
    for (const name of ['Places', 'Phone', 'Switch to day', 'View', 'Lock', 'Settings', 'Run', 'Jump'])
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    await page.locator('#btn-places').tap();
    await showLayer(page, 'home');
    await openList(page);
    await page.locator('#place-list .home button').first().tap();
    await settled(page);
    await step(page, 0.1);
    await expect(page.locator('#use')).toContainText('See the apartment for rent');
    await expect(page.locator('#hint')).toBeHidden();
    await checkApart(page, ['#use', ...TOUCH_HUD], ['#purse', '#hint', '#map-key']);
  });

  test('has the map, its buttons and its list apart on every phone, and zooms it with two fingers', async ({ page }) => {
    await readMap(page);
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [568, 320],
      [480, 320],
      [667, 260],
    ]) {
      await page.setViewportSize({ width, height });
      await page.locator('#btn-places').tap();
      const buttons = ['#cities', '#layers', '#map-list', '.zoom', '#credits', '#places-close'];
      await checkApart(page, buttons);
      await showLayer(page, 'station');
      await checkApart(page, [...buttons, '#rail-lines']);
      await showLayer(page, 'landmark');
      await openList(page);
      const parts = [...buttons, '#side-title > span', '#district', '#district-show', '#place-list'];
      await checkApart(page, parts);
      // and with the card of a place, whose button is the next stop of the keyboard
      await expect(async () => {
        await page.locator('#overview').press('+');
        await page.keyboard.press('Enter');
        await expect(page.locator('#spot')).toBeVisible({ timeout: 500 });
      }).toPass();
      await checkApart(page, [...parts, '#spot']);
      await page.keyboard.press('Tab');
      await expect(page.locator('#spot .go')).toBeFocused();
      // each number of a walk is under the finger, with the list and without it
      for (const district of [/Ueno/, (await page.locator('#district option').count()) - 1]) {
        await choose(page, district);
        await checkNumbers(page);
        await page.locator('#map-list').tap();
        await checkNumbers(page);
        await page.locator('#map-list').tap();
      }
      for (const button of await page.locator('.sheet .map button:visible').all()) await expect(button).toBeInViewport({ ratio: 1 });
      const map = (await page.locator('#overview').boundingBox())!;
      // hidden again for the next size
      await page.locator('#map-list').tap();
      expect(map.height, `${width} x ${height}`).toBeGreaterThan(height * 0.4);
      await page.locator('#places-close').tap();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-places').tap();
    const { x, y, width, height } = (await page.locator('#overview').boundingBox())!;
    const picture = (): Promise<string> => page.locator('#overview').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    const before = await picture();
    const cdp = await page.context().newCDPSession(page);
    const fingers = (type: string, apart: number): Promise<unknown> =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [-1, 1].map((side, id) => ({ id, x: x + width / 2 + side * apart, y: y + height / 2 })),
      } as Parameters<typeof cdp.send<'Input.dispatchTouchEvent'>>[1]);
    await fingers('touchStart', 30);
    for (const apart of [50, 70, 90]) await fingers('touchMove', apart);
    await fingers('touchEnd', 90);
    expect(await picture()).not.toBe(before);
    // the page itself has not zoomed
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
  });

  test('keeps the numbered station tappable and a long place name visible on a short phone', async ({ page }) => {
    await readMap(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.locator('#btn-places').tap();
    await choose(page, /Ueno/);
    await page.locator('#map-list').tap();
    await mapRests(page);
    await checkNumbers(page);
    // The Chuo Line pin sits behind the left half of the Yamanote Line number.
    const [x, y] = await page.evaluate(() => (window as unknown as { written: Record<string, [number, number]> }).written['1']);
    const map = (await page.locator('#overview').boundingBox())!;
    await page.touchscreen.tap(map.x + x - 7, map.y + y);
    await expect.soft(page.locator('#spot')).toContainText('Tokyo · Yamanote Line');

    await page.locator('#map-list').tap();
    await page.setViewportSize({ width: 667, height: 260 });
    for (const [tab, name] of [
      ['akasaka', 'House of Representatives'],
      ['minowa', 'Taito Riverside Stadium'],
      ['aomi', 'Aomi Minami Pier Park'],
      ['aomi', 'Akatsuki Pier Park'],
      ['toranomon', 'Toranomon Hills Business Tower'],
      ['sunamachi', 'Minami-suna SUNAMO'],
    ]) {
      await choose(page, new RegExp(tab, 'i'));
      const stop = page.locator('#place-list button', { hasText: name });
      await stop.focus();
      const row = (await stop.boundingBox())!;
      const heading = (await page.locator('#place-list .divider').boundingBox())!;
      const list = (await page.locator('#place-list').boundingBox())!;
      expect(row.height, name).toBeLessThanOrEqual(list.height - heading.height);
      expect(row.y, name).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
      expect(row.y + row.height, name).toBeLessThanOrEqual(list.y + list.height + 1);
    }
  });

  test('has room for the gallery on the smallest phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.locator('#btn-phone').tap();
    await page.locator('#phone').getByText('Gallery', { exact: true }).tap();
    await page.locator('#gallery-tabs button', { hasText: 'Restaurants' }).tap();
    // plain card in every design, as none has been visited
    const box = page.locator('.matchbox').first();
    for (const design of ['0', '1', '2', '3']) {
      await box.evaluate((one, design) => (one.dataset.design = design), design);
      expect.soft(await box.evaluate((one) => getComputedStyle(one).backgroundImage), design).toBe('none');
    }
    const dishes = page.locator('#gallery-dishes');
    const { x, y, width, height } = (await dishes.boundingBox())!;
    for (const dish of await dishes.locator('[title]').all()) {
      const of = (await dish.boundingBox())!;
      expect.soft(of.x).toBeGreaterThanOrEqual(x);
      expect.soft(of.x + of.width).toBeLessThanOrEqual(x + width);
    }
    // a tap that misses them does not put the gallery away
    await page.touchscreen.tap(3, y + height / 2);
    expect.soft(await page.locator('#gallery').isVisible()).toBe(true);
    await page.locator('#gallery-entries button').first().tap({ timeout: 3000 });
    const entry = page.locator('#gallery-entry');
    await expect(entry).toBeVisible();
    expect(await entry.evaluate((dialog) => dialog.scrollTop)).toBe(0);
    await entry.locator('.close').tap({ timeout: 3000 });
    await expect(entry).toBeHidden();
  });

  test('has the whole name on every postcard, and of every district above them, upright and sideways', async ({ page }) => {
    const sights = Object.fromEntries(everySight().map(({ id }) => [id, { date: '2027-01-02', time: 'day' }]));
    await page.addInitScript((kept) => localStorage.setItem('crater.gallery', kept), JSON.stringify({ sights }));
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.locator('#btn-phone').tap();
    await page.locator('#phone').getByText('Gallery', { exact: true }).tap();
    for (const [width, height] of [
      [320, 568],
      [667, 375],
    ]) {
      await page.setViewportSize({ width, height });
      const { spilt, cards } = await page.evaluate(() => {
        /** Whether the letters of `text` are all in `box`. */
        const fits = (text: Element, box: DOMRect): boolean => {
          const letters = document.createRange();
          letters.selectNodeContents(text);
          const { left, right, top, bottom } = letters.getBoundingClientRect();
          return left > box.left - 1 && right < box.right + 1 && top > box.top - 1 && bottom < box.bottom + 1;
        };
        const title = document.querySelector('#gallery .turn')!;
        const spilt: string[] = [];
        let cards = 0;
        const first = title.textContent;
        do {
          cards += document.querySelectorAll('#gallery .postcard').length;
          if (![...title.children].every((part) => fits(part, title.getBoundingClientRect()))) spilt.push(title.textContent);
          for (const blank of document.querySelectorAll('#gallery .postcard.blank')) spilt.push(`not seen: ${blank.textContent}`);
          for (const name of document.querySelectorAll('#gallery .postcard:not(.blank) p span'))
            if (!fits(name, name.closest('.postcard')!.getBoundingClientRect())) spilt.push(name.textContent);
          document.querySelector<HTMLElement>('#gallery-next')!.click();
        } while (title.textContent !== first && spilt.length < 20);
        return { spilt, cards };
      });
      expect.soft(spilt, `${width}x${height}`).toEqual([]);
      // every sight that is counted is on a page
      await expect.soft(page.locator('#gallery-tabs button').first().locator('b')).toHaveText(`${cards}/${cards}`);
    }
  });

  test('fits a whole menu on a matchbox, and the dishes of the whole city below, upright and sideways', async ({ page }) => {
    const site = readWorld<WorldData>('world.json').stores.sites.find(({ kind }) => kind === 'ramen')!;
    const meals = Object.fromEntries(RAMEN.map(({ id }) => [id, 12]));
    const kept = JSON.stringify({ restaurants: { [addressOf(site)]: { visits: 12, meals } } });
    await page.addInitScript((kept) => localStorage.setItem('crater.gallery', kept), kept);
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    await page.locator('#btn-phone').tap();
    await page.locator('#phone').getByText('Gallery', { exact: true }).tap();
    await page.locator('#gallery-tabs button', { hasText: 'Restaurants' }).tap();
    for (let i = 0; i < 40 && !(await page.locator('.matchbox:not(.blank)').count()); i++) await page.locator('#gallery-next').tap();
    /** Of what there is `many` of in a box, all in view. */
    const within = async (box: Locator, parts: string, many: number): Promise<void> => {
      await expect(box.locator(parts)).toHaveCount(many);
      const { x, y, width, height } = (await box.boundingBox())!;
      for (const part of await box.locator(parts).all()) {
        const of = (await part.boundingBox())!;
        expect.soft(Math.min(of.x - x, of.y - y, x + width - of.x - of.width, y + height - of.y - of.height)).toBeGreaterThanOrEqual(0);
      }
    };
    const menu = Object.values(TRADES).flatMap(({ meals = [] }) => meals).length;
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await within(page.locator('#gallery-entries .matchbox:not(.blank)'), 'p span', RAMEN.length);
      await within(page.locator('#gallery-dishes'), '[title]', menu);
      await expect(page.locator('#gallery-dishes')).toBeInViewport({ ratio: 1 });
    }
  });

  test('shows a place on the map with one tap, and goes there with a second one on its card', async ({ page }) => {
    await readMap(page);
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    for (const [width, height] of [
      [390, 844],
      [480, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await page.locator('#btn-places').tap();
      await tapNumbers(page, /Haneda/);
      await page.locator('#spot .go').tap();
      await expect(page.locator('#places')).toBeHidden();
      await settled(page);
      await expect(page.locator('#plate')).toContainText('Haneda');
    }
  });

  test('opens the apps of the phone by their names too, however low the screen is', async ({ page }) => {
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    const phone = page.locator('#phone');
    for (const [width, height] of [
      [390, 844],
      [568, 320],
      [480, 320],
      [667, 260],
    ]) {
      await page.setViewportSize({ width, height });
      await page.locator('#btn-phone').tap();
      await phone.getByText('Bag', { exact: true }).tap({ timeout: 3000 });
      await expect(phone).toHaveAttribute('aria-label', 'Bag');
      await page.locator('#phone-bar').tap();
      await phone.getByText('Map', { exact: true }).tap({ timeout: 3000 });
      await expect(phone).toBeHidden();
      await page.locator('#places-close').tap();
      await page.locator('#btn-phone').tap();
      await phone.getByText('Gallery', { exact: true }).tap({ timeout: 3000 });
      await expect(phone).toBeHidden();
      await page.locator('#gallery-entries button').first().tap();
      await page.locator('#gallery-entry .close').tap();
      await page.locator('#gallery-close').tap();
    }
  });

  test('tells the station and the ride on the line with nothing over anything', async ({ page }) => {
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    const sizes = [
      [390, 844],
      [320, 640],
      [360, 560],
      [480, 320],
      [568, 320],
      [600, 960],
    ];
    // the longest of the line's notices, which may be up at any of this
    await page.locator('#toast').evaluate((toast) => {
      toast.textContent = 'End of the line: stepping off onto the platform';
      toast.style.transition = 'none';
    });
    const everywhere = async (): Promise<void> => {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await step(page, 0.1);
        await page.locator('#toast').evaluate((toast) => toast.classList.add('shown'));
        await checkApart(page, [...TOUCH_HUD, '#toast'], ['#purse', '#use', '#map-key']);
        const plate = await page.locator('#plate').boundingBox();
        expect(plate && plate.x >= 0 && plate.x + plate.width <= width && plate.y + plate.height <= height).toBe(true);
      }
    };

    // on the platform
    await page.evaluate(() => window.__crater.ride(0, 0, 4));
    await expect(page.locator('#street')).toBeVisible();
    await everywhere();

    // aboard, standing at the first station and then on the way
    await page.evaluate(() => window.__crater.ride(0, 0, 4, true));
    await expect(page.locator('#ride')).toBeVisible();
    await everywhere();
    await step(page, 25);
    await expect(page.locator('#next-call')).not.toContainText('Now');
    await everywhere();
  });

  test('walks with the left thumb and looks with the right', async ({ page }) => {
    await page.goto('./');
    await page.locator('#start').tap();
    await page.evaluate(() => window.__crater.stop());
    const advance = (): Promise<void> => step(page, 0.5);
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number): Promise<void> => {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined || y === undefined ? [] : [{ x, y }] });
    };
    await advance();
    const start = await stats(page);

    await touch('touchStart', 80, 600);
    await touch('touchMove', 80, 550);
    await advance();
    await advance();
    const walked = await stats(page);
    await touch('touchEnd');
    expect(Math.hypot(walked.player.x - start.player.x, walked.player.z - start.player.z)).toBeGreaterThan(1.5);

    await advance();
    const still = await stats(page);
    await touch('touchStart', 300, 500);
    await touch('touchMove', 220, 500);
    await touch('touchEnd');
    await advance();
    const looked = await stats(page);
    expect(Math.hypot(looked.camera[0] - still.camera[0], looked.camera[2] - still.camera[2])).toBeGreaterThan(0.5);
    expect(Math.hypot(looked.player.x - still.player.x, looked.player.z - still.player.z)).toBeLessThan(0.05);

    // the stick held to a side turns the player that way, not the locked camera
    await touch('touchStart', 80, 600);
    await touch('touchMove', 130, 600);
    await advance();
    const aside = await stats(page);
    await touch('touchEnd');
    expect(Math.hypot(aside.player.x - looked.player.x, aside.player.z - looked.player.z)).toBeGreaterThan(0.5);
    expect(Math.abs(aside.player.yaw - looked.player.yaw)).toBeGreaterThan(1.4);
    await advance();

    // Jump, Run and Lock work for a second finger while the first holds the stick
    const press = async (id: string): Promise<void> => {
      const box = await page.locator(id).boundingBox();
      if (!box) throw new Error(`${id} is not shown`);
      const stick = { x: 80, y: 550, id: 1 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...stick, y: 600 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [stick] });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [stick, { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 }],
      });
    };
    await press('#btn-jump');
    await step(page, 0.25);
    expect((await stats(page)).player.y).toBeGreaterThan(0.3);
    await touch('touchEnd');
    await advance();
    await advance();
    await press('#btn-run');
    await expect(page.locator('#btn-run')).toHaveAttribute('aria-pressed', 'true');
    await touch('touchEnd');
    await press('#btn-lock');
    await expect(page.locator('#btn-lock')).toHaveAttribute('aria-pressed', 'false');
    await touch('touchEnd');
  });
});

test('travels from the Chiyoda shrines to Ameyoko and Ueno Park with the right badges and view', async ({ page }) => {
  await enter(page);
  for (const [tab, id, badge] of [
    [/Akasaka/, 'hie', '日枝神社'],
    [/Kasumigaseki/, 'diet', '国会議事堂'],
    [/Iidabashi/, 'daijingu', '東京大神宮'],
    [/Ueno/, 'kanda_myojin', '神田明神'],
    [/Ueno/, 'ameyoko', 'アメ横'],
    [/Ueno/, 'toshogu', '上野東照宮'],
  ] as const) {
    const mark = central.landmarks.find((m) => m.id === id)!;
    await page.keyboard.press('KeyM');
    await choose(page, tab);
    if (id === 'hie') await expect(page.locator('#route-note')).toContainText('Walking distance from Misuji-dori');
    if (id === 'kanda_myojin') {
      await expect(page.locator('#place-list .divider')).toContainText('From walk start');
      const walk = central.repairs.find((route) => route.id === 'ueno')!;
      const sideTrips = central.landmarks.filter((m) => m.district === 'ueno' && !walk.stops.some((stop) => stop.id === m.id));
      const names = await page.locator('#place-list .divider ~ li .about').allTextContents();
      expect(names).toEqual(expect.arrayContaining(sideTrips.map((m) => m.name)));
    }
    await page
      .locator(PLACES)
      .filter({ has: page.getByText(mark.name, { exact: true }) })
      .click();
    await settled(page);
    const { player, place } = await stats(page);
    const [x, z, yaw] = mark.spawn;
    expect(place).toBe('street');
    expect(Math.hypot(player.x - x, player.z - z), id).toBeLessThan(0.1);
    expect(Math.cos(player.yaw - yaw), id).toBeCloseTo(1);
    await expect(page.locator('#area-name')).toHaveText(badge);
    if (id === 'ameyoko') await expect(page.locator('#street-name')).toHaveText('アメ横通り');
  }
});

test('follows the five ward guides from Places to the street, including side trips and the islands', async ({ page }) => {
  test.slow();
  await enter(page);
  for (const [district, name, sight, badge] of [
    ['kudan', /Kudan/, 'Nippon Budokan', '日本武道館'],
    ['yanaka', /Yanaka/, 'Tokyo National Museum', '東京国立博物館'],
    ['tsukiji', /Tsukiji/, 'Kabukiza Theatre', '歌舞伎座'],
    ['shiba', /Shiba Park/, 'Shiba Daijingu Shrine', '芝大門'],
    ['odaiba', /Odaiba/, 'Daiba Battery No. 6 (island)', '第六台場'],
    ['ariake', /Ariake/, 'Tokyo Big Sight', '東京ビッグサイト'],
    ['uminomori', /Umi-no-Mori/, 'Sea Forest Park', '海の森公園'],
  ] as const) {
    await page.keyboard.press('KeyM');
    await choose(page, name);
    await expect(page.locator('#route-note')).toContainText('Walking distance from');
    await page
      .locator(PLACES)
      .filter({ has: page.getByText(sight, { exact: true }) })
      .click();
    await settled(page);
    const { player, place, tiles } = await stats(page);
    expect(place, sight).toBe('street');
    expect(
      tiles.some((tile) => tile.startsWith(district + '_')),
      sight,
    ).toBe(true);
    await expect(page.locator('#area-name')).toContainText(badge);
    await expect(page.locator('#area-about')).not.toBeEmpty();
    await page.keyboard.down('KeyW');
    await step(page, 0.6);
    await page.keyboard.up('KeyW');
    const next = (await stats(page)).player;
    expect(Math.hypot(player.x - next.x, player.z - next.z), sight).toBeGreaterThan(0.3);
  }
});

test('travels to Osaka and back by the map alone, which has one city at a time', async ({ page }) => {
  await enter(page);
  const [station] = readWorld<WorldData>('world.json').bikes;
  await page.evaluate(
    ([x, z, yaw]) => window.__crater.setPose(x, z, yaw),
    [station.x + Math.sin(station.yaw), station.z + Math.cos(station.yaw), station.yaw],
  );
  await step(page, 0.1);
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  expect((await stats(page)).bike).toMatchObject({ ridden: true });
  const cities = page.locator('#cities input');
  const districts = page.locator('#district option');
  await page.keyboard.press('KeyM');
  await expect(cities.nth(0)).toBeChecked();
  const tokyo = await districts.count();
  await cities.nth(1).check();
  await expect(districts).toHaveText([/Shinsaibashi/, /Namba/, /Shinsekai/]);
  // there are no trains, bikes, apartments or stores yet
  await expect(page.locator('#layers input:disabled')).toHaveCount(4);
  for (const [district, sight, name, badge] of [
    ['shinsaibashi', 'Triangle Park', /Shinsaibashi/, 'アメリカ村'],
    ['namba', 'Dotonbori', /Namba/, '道頓堀'],
    ['shinsekai', 'Tsutenkaku', /Shinsekai/, '新世界'],
  ] as const) {
    if (!(await page.locator('#places').isVisible())) await page.keyboard.press('KeyM');
    await expect(cities.nth(1)).toBeChecked();
    await choose(page, name);
    await page
      .locator(PLACES)
      .filter({ has: page.getByText(sight, { exact: true }) })
      .click();
    await expect(page.locator('#travel-line .stop')).toHaveCount(3);
    await settled(page);
    const { player, place, tiles, bike } = await stats(page);
    expect(place, sight).toBe('street');
    expect(player.x, sight).toBeLessThan(-19_000);
    // the rental bike stays in Tokyo, where its stations are
    expect(bike!.ridden, sight).toBe(false);
    expect(bike!.x, sight).toBeGreaterThan(-2_000);
    expect(
      tiles.some((tile) => tile.startsWith(district + '_')),
      sight,
    ).toBe(true);
    await expect(page.locator('#area-name')).toContainText(badge);
    await page.keyboard.down('KeyW');
    await step(page, 0.6);
    await page.keyboard.up('KeyW');
    const next = (await stats(page)).player;
    expect(Math.hypot(player.x - next.x, player.z - next.z), sight).toBeGreaterThan(0.3);
  }
  // nothing of Tokyo is a distance away from here
  await page.keyboard.press('KeyM');
  await cities.nth(0).check();
  await expect(districts).toHaveCount(tokyo);
  await choose(page, 0);
  await page.locator(PLACES).first().click();
  await settled(page);
  expect((await stats(page)).player.x).toBeGreaterThan(-2_000);
});

test('keeps Daimyo-koji and Marunouchi on the badge when walking from the Ginza map to Tokyo Station', async ({ page }) => {
  await enter(page);
  await page.evaluate(() => window.__crater.setPose(5648, 1485, -0.267));
  await settled(page);
  await expect(page.locator('#area-code')).toHaveText('GZ');
  await expect(page.locator('#street-name')).toHaveText('大名小路');
  await page.keyboard.down('KeyW');
  await step(page, 17);
  await page.keyboard.up('KeyW');
  await settled(page);
  expect((await stats(page)).player.z).toBeLessThan(1440);
  await expect(page.locator('#area-code')).toHaveText('TY');
  await expect(page.locator('#area-name')).toHaveText('丸の内三丁目');
  await expect(page.locator('#street')).toBeVisible();
  await expect(page.locator('#street-about')).toHaveText('Daimyo-koji');
});

test('walks in Tokyo Station and travels back to the western map', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'OffscreenCanvas'));
  await enter(page);
  const origin = (await stats(page)).player;
  await page.keyboard.press('KeyM');
  await choose(page, /Tokyo Station/);
  await expect(page.locator('#overview')).toHaveAttribute('aria-label', /Tokyo → Yurakucho/);
  await expect(page.locator('#attribution')).toContainText('Chiyoda 2025');
  await page.getByRole('button', { name: /Tokyo Station · Marunouchi/ }).click();
  await settled(page);
  const station = await stats(page);
  expect(station.tiles).toEqual(expect.arrayContaining(['sakurada', 'tokyo']));
  expect(station.signCount).toBeGreaterThan(0);
  await expect(page.locator('#plate')).toContainText('Marunouchi');
  await page.keyboard.down('KeyW');
  await step(page, 2);
  await page.keyboard.up('KeyW');
  expect((await stats(page)).player.x).toBeGreaterThan(station.player.x + 2);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.keyboard.press('KeyM');
  await expect(page.locator('#district option:checked')).toContainText('Tokyo Station');
  await page.getByRole('button', { name: /Yaesu/ }).click();
  await settled(page);
  await expect(page.locator('#plate')).toContainText('Yaesu');
  await page.keyboard.press('KeyM');
  await choose(page, 0);
  await pick(page, 0);
  const back = await stats(page);
  expect(back.tiles).not.toContain('tokyo');
  expect(back.player.x).toBeCloseTo(origin.x, 0);
});

test('walks across the Shinjuku and Gyoko-dori joins without opening Places', async ({ page }) => {
  await enter(page);
  for (const [x, z, tile] of [
    [857, 138, 'gyoen'],
    [5517, 837, 'tokyo'],
  ] as const) {
    await page.evaluate(([x, z]) => window.__crater.setPose(x, z, -Math.PI / 2), [x, z]);
    await settled(page);
    expect((await stats(page)).tiles).toContain(tile);
    await page.keyboard.down('KeyW');
    await step(page, 4);
    await page.keyboard.up('KeyW');
    expect((await stats(page)).player.x).toBeGreaterThan(x + 4);
    await page.keyboard.down('KeyS');
    await step(page, 4);
    await page.keyboard.up('KeyS');
    expect((await stats(page)).player.x).toBeLessThan(x + 3);
    await expect(page.locator('#travel')).toBeHidden();
  }
  await page.keyboard.press('KeyM');
  await choose(page, /Yotsuya/);
  const stops = page.locator(PLACES);
  await expect(stops.first()).toContainText('Shinjuku Station East Exit');
  await expect(page.locator('#place-list .terminus')).toHaveText(['SJ', 'TY']);
  const end = page.getByRole('button', { name: /Tokyo Station · Marunouchi/ });
  await expect(end).toBeVisible();
  await page.getByRole('button', { name: /Yotsuya-mitsuke/ }).click();
  await settled(page);
  await expect(page.locator('#plate')).toContainText('Yotsuya');
  expect((await stats(page)).tiles).toContain('yotsuya');
  // the crossing lies in the streets along the Chuo Line, whose district is chosen there
  await page.keyboard.press('KeyM');
  await choose(page, /Yotsuya/);
  await end.click();
  await settled(page);
  await expect(page.locator('#plate')).toContainText('Marunouchi');
  await page.keyboard.press('KeyM');
  await choose(page, /Yotsuya/);
  await pick(page, 0);
  const start = (await stats(page)).player;
  expect(start.x).toBeCloseTo(120, 0);
  await page.keyboard.down('KeyW');
  await step(page, 3);
  await page.keyboard.up('KeyW');
  expect((await stats(page)).player.x).toBeGreaterThan(start.x + 4);
});

test('leads to the nearest bike station from Places', async ({ page }) => {
  const { bikes, landmarks } = readWorld<WorldData>('world.json');
  await enter(page);
  // looking up at the sky
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw, 0.6), landmarks[0].spawn);
  await page.keyboard.press('KeyM');
  await showLayer(page, 'bikes');
  await openList(page);
  await page.locator('#place-list .bikes button').first().focus();
  await page.keyboard.press('Enter');
  await settled(page);
  await step(page, 0.1);
  const { player, camera, station, offer } = await stats(page);
  const [x, z] = landmarks[0].spawn;
  const away = (at: { x: number; z: number }): number => Math.hypot(at.x - x, at.z - z);
  const nearest = bikes.reduce((a, b) => (away(b) < away(a) ? b : a));
  expect(Math.hypot(player.x - nearest.x, player.z - nearest.z)).toBeLessThan(3);
  expect([station, offer]).toEqual([bikes.indexOf(nearest), 'rent']);
  // the view is down at the bikes, from over the player's head
  expect(camera[1] - player.y).toBeGreaterThan(2.2);
});

test('shows the nearest bike station on the minimap when it is due north, clear of the N', async ({ page }) => {
  test.skip(!FIXTURE, "knows the fixture's stations only");
  await enter(page);
  /** How many pixels of the minimap have the colour of the station's service, with the station at the rim. */
  const red = async (x: number): Promise<number> => {
    await page.evaluate((east) => window.__crater.setPose(east, 240, 0), x);
    await step(page, 0.1);
    return page.evaluate((colour) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#minimap')!;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count++;
      return count;
    }, SERVICES.docomo.colour);
  };
  const aside = await red(60);
  expect(aside).toBeGreaterThan(30);
  // the edges of a diamond fall differently between pixels
  expect(await red(4)).toBeGreaterThan(aside * 0.7);
});

test('visits all eleven Yamanote gates of the east and rides between Ueno and Shinagawa in both directions', async ({ page }) => {
  // Simulating both directions at 60 Hz takes about nine minutes on the full city with SwiftShader.
  test.setTimeout(12 * 60_000);
  await enter(page);
  const stations = [
    ['ueno/ueno', /Ueno/, ['Ueno', 'Okachimachi', 'Akihabara', 'Kanda']],
    ['shinagawa/line', /Tokyo Station/, ['Tokyo']],
    ['shinagawa/line', /Ginza/, ['Yurakucho']],
    ['minato/shimbashi', /Shimbashi/, ['Shimbashi', 'Hamamatsucho']],
    ['minato/mita', /Mita/, ['Tamachi']],
    ['minato/shinagawa', /Shinagawa/, ['Takanawa Gateway', 'Shinagawa']],
  ] as const;
  const stops = stations.flatMap(([guide, tab, names]) => names.map((name) => ({ guide, tab, name })));
  const names: string[] = stops.map(({ name }) => name);
  for (const { guide, tab, name } of stops) {
    await page.keyboard.press('KeyM');
    await choose(page, tab);
    // Tokyo and Kanda have gates of the Chuo Line too
    const called = ['Tokyo', 'Kanda'].includes(name) ? `${name} · Yamanote Line` : name;
    await pick(page, (await page.locator(`${PLACES} .about`).allTextContents()).indexOf(called));
    await expect(page.locator('#plate')).toContainText(name);
    expect((await stats(page)).place).toBe('street');
    // Where a walk starts or ends, one looks along the yellow line first: turn to the gates.
    const { landmarks } = readWorld<Pick<WorldData, 'landmarks'>>(`${guide}.json`, 'data');
    await page.evaluate((pose) => window.__crater.setPose(...pose), landmarks.find((l) => l.name === called)!.spawn);
    // Each destination faces an open ticket lane and the stair beyond it.
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await step(page, 6.5);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    const landing = await stats(page);
    expect(landing.place, name).toMatch(/^east_r/);
    expect(landing.player.y, name).toBeCloseTo(7.29, 1);
    await expect(page.locator('#plate')).toContainText(name);
  }

  for (const order of [names, [...names].reverse()]) {
    await page.evaluate((line) => window.__crater.ride(line, 0, 4), trackOf('shinagawa/line', order === names ? 0 : 1));
    await settled(page);
    await page.keyboard.down('KeyW');
    await step(page, 1.25);
    await page.keyboard.up('KeyW');
    expect((await stats(page)).place).toBe('train');
    await expect(page.locator('#ride-line small')).toHaveText(order);
    for (const name of order.slice(1)) {
      await step(page, 60);
      for (let i = 0; i < 12 && (await called(page)) !== 'Now at ' + name; i++) await step(page, 5);
      expect(await called(page)).toBe('Now at ' + name);
      await settled(page);
    }
    await step(page, 19);
    expect((await stats(page)).place).toMatch(/^east_r/);
    await expect(page.locator('#plate')).toContainText(order.at(-1)!);
    await expect(page.locator('#plate')).toContainText('arrivals only');
  }
});

test('has streets and sights in every part of Minato, and a way up to the Rainbow Bridge at either end', async ({ page }) => {
  test.slow();
  await enter(page);
  for (const [name, section] of [
    ['Nogizaka', 'nogizaka'],
    ['Roppongi', 'roppongi'],
    ['Azabu-Juban', 'azabu'],
    ['Shiba Park', 'shiba'],
    ['Shimbashi', 'shimbashi'],
    ['Mita', 'mita'],
    ['Shirokane', 'shirokane'],
    ['Shinagawa', 'shinagawa'],
    ['Odaiba', 'odaiba'],
  ]) {
    await page.keyboard.press('KeyM');
    await choose(page, new RegExp(name));
    const { landmarks } = readWorld<Pick<WorldData, 'landmarks'>>(`minato/${section}.json`, 'data');
    // the last of its sights, not where the walk through it begins
    const [sight] = landmarks.filter((l) => !l.id.startsWith('jy')).slice(-1);
    await pick(page, (await page.locator(`${PLACES} .about`).allTextContents()).indexOf(sight.name));
    const { player, tiles, signCount, place } = await stats(page);
    expect(Math.hypot(player.x - sight.spawn[0], player.z - sight.spawn[1]), name).toBeLessThan(3);
    expect(tiles.filter((tile) => tile.startsWith(`${section}_`)).length, name).toBeGreaterThan(0);
    expect(signCount, name).toBeGreaterThan(0);
    expect(place).toBe('street');
  }

  // from the foot of its ramp, near the beach of Odaiba
  await page.evaluate(() => window.__crater.setPose(6788, 6080, 0.654));
  await settled(page);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await step(page, 7);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  const { player, place, camera } = await stats(page);
  expect(place).toBe('rainbow_bridge');
  expect(player.y).toBeGreaterThan(1.5);
  expect(camera[1]).toBeGreaterThan(player.y + 1);

  // up the much steeper stairs at its other end, at Shibaura, then half a turn on them and down again
  await page.evaluate(() => window.__crater.setPose(5227.2, 5731, 4.34));
  await settled(page);
  expect((await walk(page, 'KeyW', ({ y }) => y > 9)).place).toBe('rainbow_bridge');
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(220, 150);
    await page.mouse.down();
    await page.mouse.move(569, 150, { steps: 4 });
    await page.mouse.up();
    await step(page, 0.2);
  }
  const down = await walk(page, 'KeyW', ({ y }) => y < 6);
  const behind = Math.hypot(down.camera[0] - down.player.x, down.camera[2] - down.player.z);
  expect(behind).toBeGreaterThan(4);
  // by 5 m for every 8 m the steps under the camera are higher than those under the player, and drawn 0.35 m over the floor
  expect(down.camera[1]).toBeGreaterThan(down.player.y + (behind * 5) / 8 + 0.35);
});

test('goes in at the Keikyu gates, down to the airport’s platforms, and rides from Kamata to either end', async ({ page }) => {
  test.slow(); // Simulate the rides at 60 Hz: test/haneda.test.ts checks the whole line.
  await enter(page);
  const stations = [
    ['Shinagawa', /Old Tokaido/, 7.29],
    ['Keikyu Kamata', /Kamata/, 7.29],
    ['Haneda Airport Terminal 3', /Haneda Airport/, -7.29],
  ] as const;
  for (const [name, tab, height] of stations) {
    await page.keyboard.press('KeyM');
    await choose(page, tab);
    const places = await page.locator(`${PLACES} .about`).allTextContents();
    await pick(page, places.indexOf(name));
    expect((await stats(page)).place).toBe('street');
    // The station's own tab faces the gates, even where a walk starts at Shinagawa.
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await step(page, 7);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    const landing = await stats(page);
    expect(landing.place, name).toMatch(/^keikyu_r/);
    expect(landing.player.y, name).toBeCloseTo(height, 1);
    await expect(page.locator('#plate')).toContainText(name);
  }

  const names = stations.map(([name]) => name);
  for (const order of [names, [...names].reverse()]) {
    const end = order.at(-1)!;
    await page.evaluate((line) => window.__crater.ride(line, 1, 8, true), trackOf('keikyu/haneda', order === names ? 0 : 1));
    await settled(page);
    expect((await stats(page)).place).toBe('train');
    await expect(page.locator('#ride-line small')).toHaveCount(3);
    for (let i = 0; i < 180 && (await called(page)) !== 'Now at ' + end; i++) await step(page, 5);
    expect(await called(page)).toBe('Now at ' + end);
    await settled(page);
    await step(page, 19);
    expect((await stats(page)).place).toMatch(/^keikyu_r/);
    await expect(page.locator('#plate')).toContainText(end);
    await expect(page.locator('#plate')).toContainText('arrivals only');
  }
});

test('goes in at the Chuo Line’s gates and rides the orange and the yellow trains to the end', async ({ page }) => {
  test.slow(); // Simulate the rides at 60 Hz: test/chuo.test.ts checks the whole line.
  await enter(page);
  const stations = [
    ['Sendagaya', /Jingu Gaien/, 'gaien', 'jb12'],
    ['Iidabashi', /Iidabashi/, 'iidabashi', 'jb16'],
    ['Suidobashi', /Ochanomizu/, 'ochanomizu', 'jb17'],
  ] as const;
  for (const [name, tab, part, id] of stations) {
    await page.keyboard.press('KeyM');
    await choose(page, tab);
    const places = await page.locator(`${PLACES} .about`).allTextContents();
    await pick(page, places.indexOf(name));
    expect((await stats(page)).place).toBe('street');
    const { landmarks } = readWorld<Pick<WorldData, 'landmarks'>>(`${part}.json`, 'data/chuo');
    await page.evaluate((pose) => window.__crater.setPose(...pose), landmarks.find((l) => l.id === id)!.spawn);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await step(page, 7);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    const landing = await stats(page);
    expect(landing.place, name).toMatch(/^chuo_r/);
    expect(landing.player.y, name).toBeCloseTo(7.29, 1);
    await expect(page.locator('#plate')).toContainText(name);
  }

  // `west` are its stops in Shinjuku and Yoyogi, which the fixture's city has no platforms for
  for (const [track, end, count, west, last] of [
    [0, 'Tokyo', 5, 1, 3],
    [2, 'Ochanomizu', 9, 2, 2],
  ] as const) {
    const stops = FIXTURE ? count - west : count;
    const line = trackOf('chuo/ochanomizu', track);
    await page.evaluate(([line, from]) => window.__crater.ride(line, from, 8, true), [line, stops - last] as const);
    await settled(page);
    expect((await stats(page)).place).toBe('train');
    await expect(page.locator('#ride-line small')).toHaveCount(stops);
    for (let i = 0; i < 90 && (await called(page)) !== 'Now at ' + end; i++) await step(page, 5);
    expect(await called(page)).toBe('Now at ' + end);
    await settled(page);
    await step(page, 19);
    expect((await stats(page)).place).not.toBe('train');
    await expect(page.locator('#plate')).toContainText(end);
  }
});

/** Do any numbers in the row of a line's stations lie on each other? */
const numbersOverlap = (page: Page): Promise<boolean> =>
  page.locator('#ride-line b').evaluateAll((badges) => {
    const shown = badges.filter((badge) => getComputedStyle(badge).fontSize !== '0px').map((badge) => badge.getBoundingClientRect());
    return shown.some(({ left }, i) => i > 0 && left < shown[i - 1].right);
  });

for (const { line, train, folder, stations, ends, count } of [
  {
    line: 'Marunouchi Line',
    train: 'red',
    folder: 'marunouchi',
    stations: [
      ['Akasaka-mitsuke', /Akasaka/, 'm13'],
      ['Kasumigaseki', /Kasumigaseki/, 'm15'],
      ['Ginza', /Ginza/, 'm16'],
    ],
    ends: ['Tokyo', 'Shinjuku'],
    count: 10,
  },
  {
    line: 'Ginza Line',
    train: 'yellow',
    folder: 'ginza',
    stations: [
      ['Omotesando', /Aoyama/, 'g02'],
      ['Nihombashi', /Nihombashi/, 'g11'],
      ['Asakusa', /Asakusa/, 'g19'],
    ],
    ends: ['Asakusa', 'Shibuya'],
    count: 19,
  },
] as const) {
  test(`goes down the stairs to the ${line}, and rides the ${train} train to the end both ways`, async ({ page }) => {
    test.slow(); // Simulate the rides at 60 Hz: test/metro.test.ts checks the whole of either line.
    await enter(page);
    const { landmarks } = readWorld<Pick<WorldData, 'landmarks'>>('line.json', `data/${folder}`);
    for (const [name, tab, id] of stations) {
      await page.keyboard.press('KeyM');
      await choose(page, tab);
      const places = await page.locator(`${PLACES} .about`).allTextContents();
      await pick(page, places.indexOf(landmarks.find((l) => l.id === id)!.name));
      expect((await stats(page)).place).toBe('street');
      await page.keyboard.down('ShiftLeft');
      await page.keyboard.down('KeyW');
      await step(page, 4);
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
      const landing = await stats(page);
      expect(landing.place, name).toMatch(/^[mg]\d\d_/);
      expect(landing.player.y, name).toBeCloseTo(-5.6, 1);
      await expect(page.locator('#plate')).toContainText(name);
    }

    for (const [i, end] of ends.entries()) {
      await page.evaluate(([track, from]) => window.__crater.ride(track, from, 8, true), [
        trackOf(`${folder}/line`, i),
        count - 3,
      ] as const);
      await settled(page);
      expect((await stats(page)).place).toBe('train');
      await expect(page.locator('#ride-line small')).toHaveCount(count);
      for (let i = 0; i < 90 && (await called(page)) !== 'Now at ' + end; i++) {
        await step(page, 5);
        expect(await numbersOverlap(page)).toBe(false);
      }
      expect(await called(page)).toBe('Now at ' + end);
      await settled(page);
      await step(page, 19);
      expect((await stats(page)).place).toMatch(/^[mg]\d\d_/);
      await expect(page.locator('#plate')).toContainText(end);
    }
  });
}

test('finds bikes, a place to return one and the one left behind on the phone', async ({ page }) => {
  await enter(page);
  const { bikes } = readWorld<WorldData>('world.json');
  const phone = page.locator('#phone');
  const openApp = async (): Promise<void> => {
    await page.keyboard.press('KeyP');
    await phone.getByRole('button', { name: 'Bikes' }).click();
  };
  const go = async (name: string): Promise<Stats> => {
    await phone.getByRole('button', { name }).click();
    await expect(phone).toBeHidden();
    await settled(page);
    await step(page, 0.1);
    return stats(page);
  };
  await openApp();
  await expect(phone.locator('.stations li')).toHaveCount(bikes.length);
  const docomo = phone.locator('.stations .row', { hasText: 'Docomo Bike Share' });
  await docomo.first().click();
  const name = await phone.locator('.stations .on .words span').textContent();
  const first = bikes.findIndex((station) => station.name === name);
  expect(await go('Go there')).toMatchObject({ station: first, offer: 'rent' });

  // on the bike only those of its service are left, without the one it was just taken from, and it comes along
  await page.keyboard.press('KeyE');
  await openApp();
  await expect(phone.locator('.own')).toContainText('Return it at any Docomo Bike Share station');
  await expect(phone.locator('.stations li')).toHaveCount(bikes.filter((station) => station.service === 'docomo').length - 1);
  await docomo.first().click();
  const there = await go('Go there');
  expect(there).toMatchObject({ offer: 'return', bike: { ridden: true } });
  expect(there.station).not.toBe(first);

  // handed in, and another taken and left with its back to a wall, where the camera has no room. It is found again
  for (const offer of ['rent', 'leave']) {
    await page.keyboard.press('KeyE');
    await step(page, 0.1);
    expect((await stats(page)).offer).toBe(offer);
  }
  await page.evaluate(() => window.__crater.setPose(-29.3, 8, -Math.PI / 2));
  await page.keyboard.press('KeyE');
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ offer: 'ride', bike: { ridden: false } });
  await openApp();
  await docomo.nth(1).click();
  await go('Go there');
  await openApp();
  await expect(phone.locator('.own')).toContainText('Left in the street');
  expect(await go('Go to it')).toMatchObject({ offer: 'ride', bike: { ridden: false } });
});

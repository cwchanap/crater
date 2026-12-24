/** Drives the production build with real key presses, mouse and touch. */
import { test as base, expect, type Page } from '@playwright/test';
import { CollisionWorld } from '../src/collision';
import { yawFromDirection } from '../src/math';
import { Places, type Spot } from '../src/places';
import type { StationData, WorldData } from '../src/world';
import { FIXTURE, readWorld } from './world';

const R = 0.35;

interface Stats {
  player: { x: number; y: number; z: number; speed: number };
  firstPerson: boolean;
  time: string;
  camera: [number, number, number];
  /** 'street' or the id of a sheet of station.json */
  place: string;
  calls: number;
  triangles: number;
  cars: number;
  carsDrawn: number;
  carsRescued: number;
  /** The store the player is in, and the id of the spot within reach there */
  store: number | null;
  spot: string | null;
  purse: number;
  basket: number;
  bag: number;
  people: [x: number, z: number][];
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

/** Loads the game and walks in. The live loop is stopped, so that time only passes in `step`. */
async function enter(page: Page): Promise<void> {
  await page.goto('./');
  await page.locator('#start').click();
  await page.evaluate(() => window.__crater.stop());
}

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

test('walks forward in the live loop when W is held', async ({ page }) => {
  await page.goto('./');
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
  await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyN');

  await page.keyboard.press('KeyM');
  await expect(page.locator('#places')).toBeVisible();
  const before = (await stats(page)).player;
  await page.locator('#place-list button').nth(2).click();
  await step(page, 0.1);
  const after = (await stats(page)).player;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(20);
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
  await page.locator('#place-list button').nth(2).click();
  await hops();

  await page.locator('#btn-places').click();
  await page.locator('#place-list button').nth(0).click();
  await hops();

  await page.locator('#btn-time').click();
  await hops();
  expect(await stats(page)).toMatchObject({ time: 'day' });
  await page.keyboard.press('KeyN');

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

test('orbits on mouse drag and zooms on the wheel', async ({ page }) => {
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

  await page.mouse.wheel(0, -400);
  // wheel events are delivered after the call returns
  await expect.poll(async () => (await step(page, 0.2), reach(await stats(page)))).toBeLessThan(reach(turned) - 0.5);
});

test('travels into the station, walks there, and takes a stair up to the street and back down', async ({ page }) => {
  await enter(page);
  const { landmarks } = readWorld<WorldData>('world.json');
  const { sheets } = readWorld<StationData>('station.json');
  const index = landmarks.findIndex((l) => l.sheet !== undefined);
  await page.locator('#btn-places').click();
  await page.locator('#place-list button').nth(index).click();
  await step(page, 0.1);
  const arrived = await stats(page);
  expect(arrived.place).toBe(sheets[landmarks[index].sheet ?? -1].id);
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

test('walks into a store from the street, shops at a shelf, pays at the till and walks out', async ({ page }) => {
  test.skip(!FIXTURE, "knows its way round the fixture's shop only");
  await enter(page);
  /** Holds `key` until the player has got where `there` says. */
  const walk = async (key: string, there: (at: Stats['player']) => boolean): Promise<Stats> => {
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
  };
  // the fixture's shop faces +z at (-8, -12): its door is at x -6.2, the till at z -15.2, the drinks at the back left
  await page.evaluate(() => window.__crater.setPose(-6.2, -7, 0));
  await step(page, 0.1);
  expect(await stats(page)).toMatchObject({ store: null, spot: null, purse: 5000 });
  const use = page.locator('#use');
  const dialog = page.locator('#shop');
  await expect(use).toBeHidden();

  expect(await walk('KeyW', (at) => at.z < -15.2)).toMatchObject({ store: 0, spot: 'till' });
  await expect(use).toContainText('Go to the till');
  await expect(page.locator('#street')).toContainText('テストマート 試験店');
  await expect(page.locator('#purse')).toContainText('¥5,000');

  await walk('KeyW', (at) => at.z < -18.6);
  expect(await walk('KeyA', (at) => at.x < -8.4)).toMatchObject({ spot: 'drinks' });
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
  await expect(page.locator('#purse-basket')).toHaveText('かごBasket2');

  await walk('KeyD', (at) => at.x > -6.4);
  expect(await walk('KeyS', (at) => at.z > -15.4)).toMatchObject({ spot: 'till' });
  // opened with the mouse, the keys still close it
  await use.click();
  await expect(dialog).toBeVisible();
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
  await page.keyboard.press('KeyB');
  await expect(dialog).toContainText('Green tea');
  await expect(dialog).toContainText('Cola');
  await page.keyboard.press('KeyB');
  await back();

  // something taken and not paid for stays behind
  await page.keyboard.press('KeyE');
  await dialog.locator('.take').nth(0).click();
  await page.keyboard.press('Escape');
  await back();
  expect(await walk('KeyS', (at) => at.z > -8)).toMatchObject({ store: null, spot: null, basket: 0, bag: 2, purse: 4643 });
  await expect(page.locator('#toast')).toContainText('Your basket went back on the shelves.');
  await expect(use).toBeHidden();
  await expect(page.locator('#purse')).toBeHidden();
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

// `base`, not `test`: this page is meant to log errors
base('says what went wrong when a file fails to load', async ({ page }) => {
  await page.route('**/city.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto('./');
  await expect(page.locator('#status')).toContainText('city.glb: HTTP 404');
  await expect(page.locator('#retry')).toBeVisible();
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
    const checkApart = async (): Promise<void> => {
      const boxes = await Promise.all(
        ['#use', '#purse', '#plate', '#minimap-button', '#tools', '#btn-run', '#btn-jump'].map(async (id) => {
          const box = await page.locator(id).boundingBox();
          if (!box) throw new Error(`${id} is not shown`);
          return { id, ...box };
        }),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${a.id} and ${b.id} overlap`).toBe(true);
        }
      }
    };
    await checkApart();
    await page.locator('#use').tap();
    await expect(page.locator('#shop')).toBeVisible();
    await page.locator('.take').first().tap();
    await page.locator('#shop-close').tap();
    await expect(page.locator('#shop')).toBeHidden();
    await step(page, 0.1);
    await expect(page.locator('#purse-basket')).toBeVisible();
    await checkApart();

    // a small phone held sideways: the screen stands at the right edge and leaves the shelf in view
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator('#use').tap();
    const sheet = await page.locator('#shop').boundingBox();
    expect(sheet?.width).toBe(430);
    expect(sheet && sheet.x + sheet.width).toBe(560);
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

    // Jump and Run work for a second finger while the first holds the stick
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
  });
});

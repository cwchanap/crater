/** Drives the production build with real key presses, mouse and touch. */
import { test as base, expect, type Page } from '@playwright/test';
import { CollisionWorld } from '../src/collision';
import { yawFromDirection } from '../src/math';
import type { WorldData } from '../src/world';
import { FIXTURE, readWorld } from './world';

const R = 0.35;

interface Stats {
  player: { x: number; y: number; z: number; speed: number };
  firstPerson: boolean;
  time: string;
  camera: [number, number, number];
  calls: number;
  triangles: number;
  cars: number;
  carsDrawn: number;
  carsRescued: number;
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

test('draws the scene and its traffic', async ({ page }) => {
  await enter(page);
  // across the avenue from the Kabukicho gate, or facing the fixture's street
  const pose = FIXTURE ? [10, 50, Math.PI] : readWorld<WorldData>('world.json').landmarks[0].spawn;
  await page.evaluate(([x, z, yaw]) => window.__crater.setPose(x, z, yaw), pose);
  await step(page, 10);
  await page.evaluate(() => window.__crater.renderOnce());
  const { calls, triangles, cars, carsDrawn, carsRescued } = await stats(page);
  // the street props are few triangles but 2 draw calls of the fixture's 32
  expect(calls).toBeGreaterThan(FIXTURE ? 30 : 20);
  // a missing city, or missing people, fails here
  expect(triangles).toBeGreaterThan(FIXTURE ? 25_000 : 100_000);
  expect(cars).toBeGreaterThan(FIXTURE ? 5 : 100);
  expect(carsDrawn).toBeGreaterThan(0);
  expect(carsRescued).toBe(0);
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

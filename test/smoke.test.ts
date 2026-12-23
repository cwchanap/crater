/**
 * Drives the production build in headless Chrome with real key presses. Slow without a GPU, so it
 * only runs on request: `bun run test:browser`.
 */
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build, preview, type PreviewServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { yawFromDirection } from '../src/math';
import type { WorldData } from '../src/world';

const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const R = 0.35;

interface Stats {
  player: { x: number; y: number; z: number; speed: number };
  firstPerson: boolean;
  time: string;
  camera: [number, number, number];
  calls: number;
  triangles: number;
}

const read = <T>(name: string): T => JSON.parse(readFileSync(`public/world/${name}`, 'utf8')) as T;

/** A long, straight wall with open ground in front of it, near the first landmark. */
function findWall(): { mx: number; mz: number; nx: number; nz: number; tx: number; tz: number } {
  const { polygons } = read<{ polygons: number[][] }>('collision.json');
  const data = read<WorldData>('world.json');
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

describe.runIf(process.env.SMOKE)('the built game in a browser', () => {
  let server: PreviewServer;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];
  let url = '';

  const stats = (): Promise<Stats> => page.evaluate(() => window.__crater.stats() as unknown as Stats);
  const step = (seconds: number): Promise<void> => page.evaluate((s) => window.__crater.step(s), seconds);

  beforeAll(async () => {
    await build({ logLevel: 'error' });
    server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
    url = server.resolvedUrls?.local[0] ?? '';
    browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    });
    page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.locator('#start').click({ timeout: 120_000 });
  });

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('walks forward in the live loop when W is held', async () => {
    const before = (await stats()).player;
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
    await page.evaluate(() => window.__crater.stop());
  });

  it('bumps into a wall at an angle and slides along it without going in', async () => {
    const { mx, mz, nx, nz, tx, tz } = findWall();
    const angle = 0.6;
    const yaw = yawFromDirection(-nx * Math.cos(angle) + tx * Math.sin(angle), -nz * Math.cos(angle) + tz * Math.sin(angle));
    await page.evaluate(([x, z, h]) => window.__crater.setPose(x, z, h), [mx + nx * 3 - tx * 3, mz + nz * 3 - tz * 3, yaw]);
    const gap = (p: Stats['player']): number => (p.x - mx) * nx + (p.z - mz) * nz;
    const along = (p: Stats['player']): number => (p.x - mx) * tx + (p.z - mz) * tz;
    const start = (await stats()).player;

    await page.keyboard.down('KeyW');
    let player = start;
    for (let i = 0; i < 20; i++) {
      await step(0.1);
      player = (await stats()).player;
      expect(gap(player)).toBeGreaterThan(R - 0.02);
    }
    await page.keyboard.up('KeyW');
    expect(gap(player)).toBeLessThan(R + 0.05);
    expect(along(player) - along(start)).toBeGreaterThan(3);
  });

  it('runs with Shift and hops with Space', async () => {
    const { mx, mz, nx, nz, tx, tz } = findWall();
    const yaw = yawFromDirection(tx, tz);
    await page.evaluate(([x, z, h]) => window.__crater.setPose(x, z, h), [mx + nx * 3 - tx * 4, mz + nz * 3 - tz * 4, yaw]);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await step(0.7);
    expect((await stats()).player.speed).toBeGreaterThan(7);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.press('Space');
    await step(0.25);
    expect((await stats()).player.y).toBeGreaterThan(0.3);
    await step(1);
    expect((await stats()).player.y).toBe(0);
  });

  it('switches view and time of day and opens the places panel from the keyboard', async () => {
    await page.keyboard.press('KeyV');
    await page.keyboard.press('KeyN');
    await step(0.1);
    expect(await stats()).toMatchObject({ firstPerson: true, time: 'day' });
    await page.keyboard.press('KeyV');
    await page.keyboard.press('KeyN');

    await page.keyboard.press('KeyM');
    expect(await page.locator('#places').isVisible()).toBe(true);
    const before = (await stats()).player;
    await page.locator('#place-list button').nth(2).click();
    await step(0.1);
    const after = (await stats()).player;
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(20);
  });

  it('gives the keyboard back to the game after the panel and HUD buttons are used', async () => {
    const places = page.locator('#places');
    // the previous test travelled by clicking a place
    await page.keyboard.press('Space');
    await step(0.25);
    expect((await stats()).player.y).toBeGreaterThan(0.3);
    expect(await places.isVisible()).toBe(false);
    await step(1);

    await page.locator('#btn-places').click();
    await page.locator('#place-list button').nth(0).click();
    await page.keyboard.press('Space');
    await step(0.25);
    expect(await places.isVisible()).toBe(false);
    expect((await stats()).player.y).toBeGreaterThan(0.3);
    await step(1);

    await page.locator('#btn-time').click();
    await page.keyboard.press('Space');
    await step(0.25);
    expect(await stats()).toMatchObject({ time: 'day' });
    expect((await stats()).player.y).toBeGreaterThan(0.3);
    await page.keyboard.press('KeyN');
    await step(1);

    await page.keyboard.press('KeyM');
    expect(await places.isVisible()).toBe(true);
    await page.keyboard.press('KeyM');
    expect(await places.isVisible()).toBe(false);

    // opened with the mouse and closed with Esc, focus must not go back to the button
    await page.locator('#btn-places').click();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('view');
    await page.keyboard.press('Space');
    await step(0.25);
    expect(await places.isVisible()).toBe(false);
    expect((await stats()).player.y).toBeGreaterThan(0.3);
    await step(1);
  });

  it('orbits on mouse drag and zooms on the wheel', async () => {
    const [x, z, yaw] = read<WorldData>('world.json').landmarks[0].spawn;
    await page.evaluate(([a, b, c]) => window.__crater.setPose(a, b, c), [x, z, yaw]);
    const reach = (s: Stats): number => Math.hypot(s.camera[0] - s.player.x, s.camera[2] - s.player.z);
    const before = await stats();

    await page.mouse.move(320, 200);
    await page.mouse.down();
    await page.mouse.move(380, 200, { steps: 4 });
    await page.mouse.up();
    await step(0.2);
    const turned = await stats();
    expect(Math.hypot(turned.camera[0] - before.camera[0], turned.camera[2] - before.camera[2])).toBeGreaterThan(0.5);

    await page.mouse.wheel(0, -400);
    // wheel events are delivered after the call returns
    await expect.poll(async () => (await step(0.2), reach(await stats()))).toBeLessThan(reach(turned) - 0.5);
  });

  it('walks with the left thumb and looks with the right on a touch screen', async () => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.goto(url);
    await phone.locator('#start').tap({ timeout: 120_000 });
    await phone.evaluate(() => window.__crater.stop());
    const read = (): Promise<Stats> => phone.evaluate(() => window.__crater.stats() as unknown as Stats);
    const advance = (): Promise<void> => phone.evaluate(() => window.__crater.step(0.5));
    const cdp = await phone.context().newCDPSession(phone);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number): Promise<void> => {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined || y === undefined ? [] : [{ x, y }] });
    };
    await advance();
    const start = await read();

    await touch('touchStart', 80, 600);
    await touch('touchMove', 80, 550);
    await advance();
    await advance();
    const walked = await read();
    await touch('touchEnd');
    expect(Math.hypot(walked.player.x - start.player.x, walked.player.z - start.player.z)).toBeGreaterThan(1.5);

    await advance();
    const still = await read();
    await touch('touchStart', 300, 500);
    await touch('touchMove', 220, 500);
    await touch('touchEnd');
    await advance();
    const looked = await read();
    expect(Math.hypot(looked.camera[0] - still.camera[0], looked.camera[2] - still.camera[2])).toBeGreaterThan(0.5);
    expect(Math.hypot(looked.player.x - still.player.x, looked.player.z - still.player.z)).toBeLessThan(0.05);

    // Jump and Run work for a second finger while the first holds the stick
    const press = async (id: string): Promise<void> => {
      const box = await phone.locator(id).boundingBox();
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
    await phone.evaluate(() => window.__crater.step(0.25));
    expect((await read()).player.y).toBeGreaterThan(0.3);
    await touch('touchEnd');
    await advance();
    await advance();
    await press('#btn-run');
    expect(await phone.getAttribute('#btn-run', 'aria-pressed')).toBe('true');
    await touch('touchEnd');
    await phone.close();
  });

  it('draws the scene without console errors', async () => {
    await page.evaluate(() => window.__crater.renderOnce());
    const { calls, triangles } = await stats();
    expect(calls).toBeGreaterThan(20);
    expect(triangles).toBeGreaterThan(100_000);
    expect(errors).toEqual([]);
  });

  it('says what went wrong when a file fails to load', async () => {
    const broken = await browser.newPage();
    await broken.route('**/city.glb', (route) => route.fulfill({ status: 404 }));
    await broken.goto(url);
    await expect.poll(() => broken.textContent('#status'), { timeout: 60_000 }).toContain('city.glb: HTTP 404');
    expect(await broken.locator('#retry').isVisible()).toBe(true);
    await broken.close();
  });
});

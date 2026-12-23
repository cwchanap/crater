/**
 * Measures the built game on this computer's graphics card: `bun run build && bun run bench`.
 * At every landmark it stands for half a second after jumping there (`settle`: the worst frame of that, which shows
 * hitches from the jump itself), then walks, and prints the frame rate with and without the display's frame cap.
 */
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.CHROME ?? (existsSync(MAC_CHROME) ? MAC_CHROME : '/usr/bin/google-chrome');
const SECONDS = Number(process.env.SECONDS ?? 2);
const software = process.env.SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];

const server = await preview({ preview: { port: 4185 } });
const uncap = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
for (const [label, flags] of [
  ['capped', []],
  ['uncapped', uncap],
]) {
  const browser = await chromium.launch({ executablePath, args: ['--headless=new', '--enable-gpu', ...flags, ...software] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const opened = Date.now();
  await page.goto('http://localhost:4185/');
  await page.waitForFunction(() => window.__crater.stats && !document.querySelector('#start').hidden, null, { timeout: 180_000 });
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  });
  console.log(`\n${label}: ${gpu}, ready to start after ${((Date.now() - opened) / 1000).toFixed(1)} s`);
  // lettering the rest of the signs would slow the first walks; it goes fastest behind the title screen
  await page.waitForFunction(() => window.__crater.stats().signsDone, null, { timeout: 180_000 });
  await page.click('#start');
  // the same pixels for every figure, not whatever the game would have adapted to
  await page.evaluate(() => window.__crater.holdResolution(2));
  // frame times over the next `ms`, counting from just before the jump to `pose` if one is given
  const measure = (ms, pose) =>
    page.evaluate(
      ([ms, pose]) =>
        new Promise((resolve) => {
          const times = [];
          let last = performance.now();
          if (pose) {
            const [[x, z, yaw], time, sheet] = pose;
            window.__crater.setPose(x, z, yaw, 0.1, undefined, sheet ?? undefined);
            window.__crater.setTime(time);
          }
          const end = performance.now() + ms;
          const tick = (now) => {
            times.push(now - last);
            last = now;
            if (now < end) requestAnimationFrame(tick);
            else resolve(times);
          };
          requestAnimationFrame(tick);
        }),
      [ms, pose],
    );
  const landmarks = await page.evaluate(async () => (await (await fetch('./world/world.json')).json()).landmarks);
  for (const time of ['night', 'day']) {
    for (const { id, spawn, sheet = null } of landmarks) {
      const settle = Math.max(...(await measure(500, [spawn, time, sheet])));
      await page.keyboard.down('w');
      const times = (await measure(SECONDS * 1000)).sort((a, b) => a - b);
      const { calls, triangles, pixelRatio } = await page.evaluate(() => window.__crater.stats());
      await page.keyboard.up('w');
      const fps = 1000 / (times.reduce((s, t) => s + t, 0) / times.length);
      const p95 = times[Math.floor(times.length * 0.95)];
      console.log(
        `${time.padEnd(6)}${id.padEnd(18)}${fps.toFixed(0).padStart(5)} fps  p95 ${p95.toFixed(1)} ms  worst ${times.at(-1).toFixed(0)} ms  settle ${settle.toFixed(0)} ms  ratio ${pixelRatio.toFixed(2)}  ${calls} calls  ${(triangles / 1000).toFixed(0)}k tris`,
      );
    }
  }
  await browser.close();
}
await server.close();

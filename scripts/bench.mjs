/**
 * Measures the built game on this computer's graphics card: `npm run build && npm run bench`.
 * Walks for a few seconds at every landmark and prints the frame rate with and without the display's frame cap.
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.CHROME ?? (existsSync(MAC_CHROME) ? MAC_CHROME : '/usr/bin/google-chrome');
const SECONDS = Number(process.env.SECONDS ?? 3);
const software = process.env.SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];

const server = await preview({ preview: { port: 4185 } });
const uncap = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
for (const [label, flags] of [['capped', []], ['uncapped', uncap]]) {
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
  await page.click('#start');
  const landmarks = await page.evaluate(async () => (await (await fetch('./world/world.json')).json()).landmarks);
  for (const time of ['night', 'day']) {
    for (const { id, spawn } of landmarks) {
      await page.evaluate(([[x, z, yaw], t]) => { window.__crater.setPose(x, z, yaw, 0.1); window.__crater.setTime(t); }, [spawn, time]);
      await page.keyboard.down('w');
      const r = await page.evaluate((ms) => new Promise((resolve) => {
        const times = [];
        let last = performance.now();
        const end = last + ms;
        const tick = (now) => {
          times.push(now - last);
          last = now;
          if (now < end) return requestAnimationFrame(tick);
          times.sort((a, b) => a - b);
          const mean = times.reduce((s, t) => s + t, 0) / times.length;
          const { calls, triangles, pixelRatio } = window.__crater.stats();
          resolve({ fps: 1000 / mean, p95: times[Math.floor(times.length * 0.95)], worst: times.at(-1), calls, triangles, pixelRatio });
        };
        requestAnimationFrame(tick);
      }), SECONDS * 1000);
      await page.keyboard.up('w');
      console.log(`${time.padEnd(6)}${id.padEnd(18)}${r.fps.toFixed(0).padStart(5)} fps  p95 ${r.p95.toFixed(1)} ms  worst ${r.worst.toFixed(0)} ms  ratio ${r.pixelRatio.toFixed(2)}  ${r.calls} calls  ${(r.triangles / 1000).toFixed(0)}k tris`);
    }
  }
  await browser.close();
}
await server.close();

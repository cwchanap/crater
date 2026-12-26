/**
 * Prepares a build for hosting as a Claude artifact, which does not serve .glb files to every viewer:
 * each model becomes a JSON file holding its base64 text (read back in src/world.ts).
 */
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

const out = 'dist-claude';
const all = () => readdirSync(out, { recursive: true }).map((name) => `${out}/${name}`);
for (const path of all().filter((p) => p.endsWith('.glb'))) {
  writeFileSync(`${path}.json`, JSON.stringify([readFileSync(path, 'base64')]));
  rmSync(path);
}

const SUMMARY =
  'A 3D walk built from open city data. Explore Shinjuku, Yoyogi, Harajuku and Shibuya or follow the route via Yotsuya to Tokyo Station. ' +
  'Walk, run and hop through neon streets at night or by day, and open Places to jump to landmarks such as Kabukicho, ' +
  'the Tokyo Metropolitan Government Building, Meiji Shrine, Takeshita Street and the Shibuya Scramble Crossing. ' +
  'Low-poly third-person or first-person city explorer that runs in the browser.';
const page = readFileSync(`${out}/index.html`, 'utf8');
writeFileSync(`${out}/index.html`, page.replace('</title>', `</title>\n    <meta name="claude:search" content="${SUMMARY}">`));

// what the page of an artifact may hold
const sizes = all()
  .map((path) => statSync(path))
  .filter((stat) => stat.isFile())
  .map((stat) => stat.size);
const total = sizes.reduce((sum, size) => sum + size, 0);
const held = `${sizes.length} files, ${(total / 1e6).toFixed(1)} MB`;
if (sizes.length > 256 || total > 64e6) throw new Error(`${out}/ is too big for an artifact: ${held} (at most 256 files and 64 MB)`);
console.log(`${out}/: ${held}`);

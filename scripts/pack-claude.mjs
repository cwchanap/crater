/**
 * Prepares a build for hosting as a Claude artifact, which does not serve .glb files to every viewer:
 * each model becomes a JSON file holding its base64 text (read back in src/world.ts).
 */
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const out = 'dist-claude';
const world = `${out}/world`;
for (const name of readdirSync(world).filter((n) => n.endsWith('.glb'))) {
  writeFileSync(`${world}/${name}.json`, JSON.stringify([readFileSync(`${world}/${name}`, 'base64')]));
  rmSync(`${world}/${name}`);
}

const SUMMARY =
  'A 3D walking game set in Shinjuku, Tokyo, built from open city data. Walk, run and hop through neon streets at night or by day, ' +
  'and open Places to jump to landmarks such as Kabukicho, Golden Gai and the Tokyo Metropolitan Government Building. ' +
  'Low-poly third-person or first-person city explorer that runs in the browser.';
const page = readFileSync(`${out}/index.html`, 'utf8');
writeFileSync(`${out}/index.html`, page.replace('</title>', `</title>\n    <meta name="claude:search" content="${SUMMARY}">`));

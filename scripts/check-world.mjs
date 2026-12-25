/** Stops a deploy without the whole city: git does not hold the world files, and a rebuild that broke off leaves gaps. */
import { existsSync, readFileSync } from 'node:fs';

const WORLD = 'public/world/';
/** What `loadWorld` (src/world.ts) cannot start without; the tiles are named in world.json. */
const files = [
  'world.json',
  'skyline.glb',
  'station.json',
  'station.glb',
  'collision.json',
  'props.glb',
  'store.glb',
  'character.glb',
  'glow.png',
  'minimap.png',
];
if (existsSync(`${WORLD}world.json`)) {
  const { tiles } = JSON.parse(readFileSync(`${WORLD}world.json`, 'utf8'));
  files.push(...tiles.names.map((name) => `tiles/${name}.glb`));
}

const missing = files.filter((file) => !existsSync(WORLD + file));
if (missing.length) {
  console.error(`Not in ${WORLD}: ${missing.join(', ')}\nRun \`dvc pull\` or finish the rebuild first, see README.md`);
  process.exit(1);
}

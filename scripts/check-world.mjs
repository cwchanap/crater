/** Stops a deploy without the whole city: git does not hold the world files, and a rebuild that broke off leaves gaps. */
import { readFileSync, statSync } from 'node:fs';
import { START_FILES } from '../src/worldFiles.ts';

const WORLD = 'public/world/';

function stop(problem) {
  console.error(`${problem}\nRun \`dvc pull\` or finish the rebuild first, see README.md`);
  process.exit(1);
}

/** Stops unless all of them are there with something in them. */
function need(files) {
  const missing = files.filter((file) => !statSync(WORLD + file, { throwIfNoEntry: false })?.size);
  if (missing.length) stop(`Missing or empty in ${WORLD}: ${missing.join(', ')}`);
}

function tileNames() {
  try {
    return JSON.parse(readFileSync(`${WORLD}world.json`, 'utf8')).tiles.names;
  } catch {
    return [];
  }
}

need(Object.keys(START_FILES));
const tiles = tileNames();
if (!Array.isArray(tiles) || !tiles.length) stop(`${WORLD}world.json is cut off or names no tiles`);
need(tiles.map((name) => `tiles/${name}.glb`));

/** Require the DVC sound pack, posters and complete city before deploying. */
import { readFileSync, statSync } from 'node:fs';
import { START_FILES } from '../src/worldFiles.ts';

const WORLD = 'public/world/';

function stop(problem) {
  console.error(`${problem}\nRun \`dvc pull\` or finish the rebuild first, see README.md`);
  process.exit(1);
}

/** Stops unless all of them are there with something in them. */
function need(files, directory = WORLD) {
  const missing = files.filter((file) => !statSync(directory + file, { throwIfNoEntry: false })?.size);
  if (missing.length) stop(`Missing or empty in ${directory}: ${missing.join(', ')}`);
}

function tileNames() {
  try {
    return JSON.parse(readFileSync(`${WORLD}world.json`, 'utf8')).tiles.names;
  } catch {
    return [];
  }
}

const sounds = ['street', 'station', 'store', 'bike', 'click', 'lock', 'pay', 'basket', 'land'];
sounds.push(
  'lift',
  'enter',
  'exit',
  'stamp',
  'bed',
  'morning',
  'evening',
  'dayRoom',
  'nightRoom',
  'chime',
  'open',
  'close',
  'gate',
  'car',
  'pass',
  'brake',
  'depart',
  'Shinjuku',
  'Yoyogi',
  'Harajuku',
  'Shibuya',
);
for (let step = 1; step <= 6; step++) sounds.push(`step${step}`);
need(
  sounds.map((name) => `${name}.mp3`),
  'src/sfx/',
);
need(['posters.webp'], 'src/');
need(Object.keys(START_FILES));
const tiles = tileNames();
if (!Array.isArray(tiles) || !tiles.length) stop(`${WORLD}world.json is cut off or names no tiles`);
need(tiles.map((name) => `tiles/${name}.glb`));

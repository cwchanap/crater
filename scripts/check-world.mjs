/** Stops a deploy that would put a game without its city online: git does not hold the world files. */
import { existsSync } from 'node:fs';

if (!existsSync('public/world/world.json')) {
  console.error('public/world/ is not there: run `dvc pull` first, see Assets in README.md');
  process.exit(1);
}

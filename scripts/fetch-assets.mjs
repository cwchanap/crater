/** Before a build on Cloudflare: brings the world, posters and sounds from Drive. Does nothing on other computers. */
import { spawnSync } from 'node:child_process';

function run(...args) {
  const uv = ['run', '--no-project', '--python', '3.12', '--with-requirements', 'requirements-dvc.txt', 'dvc'];
  const { status, error } = spawnSync('uv', [...uv, ...args], { stdio: 'inherit' });
  if (error) console.error(error.message);
  if (status !== 0) process.exit(1);
}

if (process.env.WORKERS_CI) {
  if (!process.env.GDRIVE_CREDENTIALS_DATA) {
    console.error('The build secret GDRIVE_CREDENTIALS_DATA is missing, see Deploy in README.md');
    process.exit(1);
  }
  run('remote', 'modify', '--local', 'gdrive_storage', 'gdrive_use_service_account', 'true');
  run('pull', 'public.dvc', 'src/sfx.dvc', 'src/posters.webp.dvc');
}

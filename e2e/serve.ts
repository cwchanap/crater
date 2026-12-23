/** Builds the game around the world under test and serves it: the web server of playwright.config.ts. */
import { build, preview } from 'vite';
import { writeFixtureWorld } from './fixtureWorld';
import { FIXTURE, PUBLIC_DIR } from './world';

if (FIXTURE) writeFixtureWorld(`${PUBLIC_DIR}/world`);
const config = { publicDir: PUBLIC_DIR, build: { outDir: 'dist-e2e' } };
await build(config);
await preview({ ...config, preview: { host: '127.0.0.1', port: Number(process.argv[2]), strictPort: true } });

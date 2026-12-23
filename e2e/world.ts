import { existsSync, readFileSync } from 'node:fs';

/** True when the tests run on the generated fixture: forced with FIXTURE=1, or because the real world was not fetched. */
export const FIXTURE = Boolean(process.env.FIXTURE) || !existsSync('public/world/world.json');

/** What the server's publicDir is: the directory holding the world/ under test. */
export const PUBLIC_DIR = FIXTURE ? 'e2e/.world' : 'public';

export const readWorld = <T>(name: string): T => JSON.parse(readFileSync(`${PUBLIC_DIR}/world/${name}`, 'utf8')) as T;

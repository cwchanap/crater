/**
 * Where the walk was left (docs/progress.md), so that opening the page again goes on from there. Money, bag, homes, meal
 * tickets, work and game records are each kept by their own modules when they change; this has what changes all the time.
 * In localStorage where that is allowed.
 */
import type { KeptBike } from './rental';
import type { TimeOfDay } from './sky';

const PREFIX = 'crater.';
const KEY = `${PREFIX}walk`;
/** A choice about the page, not something the player has achieved: starting over leaves it. */
const SETTINGS = [`${PREFIX}sound`, `${PREFIX}language`];

/** Everything goes by its id or its place in the city: the numbers change when the city is built with more in it. */
export interface Walk {
  x: number;
  z: number;
  /** The way they look. */
  yaw: number;
  /** The floor of a station they are on; null in the street. */
  sheet: string | null;
  /** The apartment they are up in. */
  home: string | null;
  time: TimeOfDay;
  bike: KeptBike | null;
  /** The station a ride began at that is not paid for yet. */
  from: string | null;
  /** ¥ earned in a shift that is not over yet. */
  wages: number;
}

const idOrNull = (value: unknown): boolean => value === null || typeof value === 'string';

function isBike({ service, home, x, z, yaw, ridden, leaving }: Partial<KeptBike>): boolean {
  return (
    typeof service === 'string' &&
    Array.isArray(home) &&
    home.length === 2 &&
    [...home, x, z, yaw].every(Number.isFinite) &&
    typeof ridden === 'boolean' &&
    typeof leaving === 'boolean'
  );
}

function isWalk(kept: Partial<Walk> | null): kept is Walk {
  return (
    [kept?.x, kept?.z, kept?.yaw].every(Number.isFinite) &&
    [kept!.sheet, kept!.home, kept!.from].every(idOrNull) &&
    (kept!.time === 'day' || kept!.time === 'night') &&
    (kept!.bike === null || isBike(kept!.bike ?? {})) &&
    Number.isSafeInteger(kept!.wages) &&
    kept!.wages! >= 0
  );
}

export class Progress {
  /** The walk as it was left, or null for a first one. */
  readonly left: Walk | null;

  /** `storage` is a function because in a sandboxed frame even reaching for localStorage throws. */
  constructor(private readonly storage: () => Storage = () => localStorage) {
    this.left = this.load();
  }

  private load(): Walk | null {
    try {
      const kept = JSON.parse(this.storage().getItem(KEY) ?? 'null') as Partial<Walk> | null;
      return isWalk(kept) ? kept : null;
    } catch {
      return null; // no storage, or not JSON: a first walk
    }
  }

  save(walk: Walk): void {
    try {
      this.storage().setItem(KEY, JSON.stringify(walk));
    } catch {
      /* private window or sandbox: the walk lasts as long as the page */
    }
  }

  /** Forgets all that was achieved, other modules' part too. They have read theirs already, so the page is to be loaded again. */
  erase(): void {
    const storage = this.storage();
    for (const key of Object.keys(storage)) if (key.startsWith(PREFIX) && !SETTINGS.includes(key)) storage.removeItem(key);
  }
}

/**
 * What the player has collected (docs/gallery.md): the sights they have been to, how often they went through the gates of each
 * station, and their visits to each restaurant with what they ate there. The photos of the sights are in photos.ts. Kept in
 * localStorage where that is allowed.
 */
import type { Kept } from './shop';
import type { TimeOfDay } from './sky';

const KEY = 'crater.gallery';

export interface Sight {
  /** The day of the first visit, where the player is: 2027-01-31. */
  date: string;
  time: TimeOfDay;
}

export type Way = 'in' | 'out';
export type Passes = Record<Way, number>;

export interface Patronage {
  visits: number;
  /** How often each dish was eaten, by its id. */
  meals: Record<string, number>;
}

const isCount = (kept: unknown): boolean => Number.isSafeInteger(kept) && (kept as number) >= 0;
const isSight = (kept: Partial<Sight> | null): boolean =>
  /^\d{4}-\d\d-\d\d$/.test(String(kept?.date)) && (kept!.time === 'day' || kept!.time === 'night');
const arePasses = (kept: Partial<Passes> | null): boolean => isCount(kept?.in) && isCount(kept!.out);
const isPatronage = (kept: Partial<Patronage> | null): boolean =>
  isCount(kept?.visits) && kept!.meals instanceof Object && Object.values(kept!.meals).every(isCount);

const two = (n: number): string => String(n).padStart(2, '0');

export class Collection {
  /** By the landmark's id. */
  readonly sights = new Map<string, Sight>();
  /** By the station's id, which stations of one name on two lines each have. */
  readonly gates = new Map<string, Passes>();
  /** By the restaurant's address (storeRooms.ts). */
  readonly restaurants = new Map<string, Patronage>();

  /** `storage` is a function because in a sandboxed frame even reaching for localStorage throws. */
  constructor(private readonly storage: () => Kept = () => localStorage) {
    try {
      const kept = JSON.parse(this.storage().getItem(KEY) ?? '{}') as Record<string, unknown>;
      for (const [of, map, isOne] of this.shelves) {
        for (const [id, one] of Object.entries(kept[of] ?? {})) if (isOne(one as never)) map.set(id, one);
      }
    } catch {
      /* no storage, or not JSON: nothing collected yet */
    }
  }

  /** The name each is kept under, and what one of its entries has to be. */
  private get shelves(): [string, Map<string, unknown>, (kept: never) => boolean][] {
    return [
      ['sights', this.sights, isSight],
      ['gates', this.gates, arePasses],
      ['restaurants', this.restaurants, isPatronage],
    ];
  }

  /** The player has been at this landmark. Only the first time counts. */
  see(landmark: string, time: TimeOfDay, now = new Date()): void {
    if (this.sights.has(landmark)) return;
    this.sights.set(landmark, { date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`, time });
    this.save();
  }

  /** They went through a gate of this station. */
  pass(station: string, way: Way): void {
    const passes = this.gates.get(station) ?? { in: 0, out: 0 };
    passes[way]++;
    this.gates.set(station, passes);
    this.save();
  }

  /** They walked into the restaurant at this address. */
  enter(address: string): void {
    this.patronage(address).visits++;
    this.save();
  }

  eat(address: string, meal: string): void {
    const { meals } = this.patronage(address);
    meals[meal] = (meals[meal] ?? 0) + 1;
    this.save();
  }

  private patronage(address: string): Patronage {
    let found = this.restaurants.get(address);
    if (!found) this.restaurants.set(address, (found = { visits: 0, meals: {} }));
    return found;
  }

  private save(): void {
    try {
      this.storage().setItem(KEY, JSON.stringify(Object.fromEntries(this.shelves.map(([of, map]) => [of, Object.fromEntries(map)]))));
    } catch {
      /* private window or sandbox: the collection lasts as long as the page */
    }
  }
}

/**
 * The shopping itself: what is in the purse, at the bank, in the basket and in the bag, as plain data. Wages go to the bank
 * (docs/jobs.md), and the cash machine pays them out. All but the basket is kept in localStorage where that is allowed; the
 * basket goes back on the shelves when the player leaves.
 */
import { TRADES, type Good } from './goods';

export const START_MONEY = 5000;
const KEY = 'crater.shop';

export const GOODS: ReadonlyMap<string, Good> = new Map(
  Object.values(TRADES).flatMap(({ shelves }) => shelves.flatMap((shelf) => shelf.goods.map((good) => [good.id, good] as const))),
);

/** How many of each good there are, by its id. */
export type Items = Map<string, number>;

export type Kept = Pick<Storage, 'getItem' | 'setItem'>;

export const count = (items: Items): number => [...items.values()].reduce((sum, n) => sum + n, 0);

function add(items: Items, id: string, n: number): void {
  const left = (items.get(id) ?? 0) + n;
  if (left > 0) items.set(id, left);
  else items.delete(id);
}

const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

export class Shop {
  purse = START_MONEY;
  /** What the player has earned and not taken out yet. */
  bank = 0;
  readonly basket: Items = new Map();
  readonly bag: Items = new Map();

  /** `storage` is a function because in a sandboxed frame even reaching for localStorage throws. */
  constructor(private readonly storage: () => Kept = () => localStorage) {
    this.load();
  }

  take(id: string): void {
    if (GOODS.has(id)) add(this.basket, id, 1);
  }

  putBack(id: string): void {
    add(this.basket, id, -1);
  }

  /** Puts the whole basket back; true if there was anything in it. */
  putAllBack(): boolean {
    const had = this.basket.size > 0;
    this.basket.clear();
    return had;
  }

  /** What the basket costs. */
  total(): number {
    return [...this.basket].reduce((sum, [id, n]) => sum + GOODS.get(id)!.price * n, 0);
  }

  /** Pays for the basket and bags it. False, with nothing changed, if it is empty or the purse is short. */
  pay(): boolean {
    const total = this.total();
    if (!this.basket.size || total > this.purse) return false;
    this.purse -= total;
    for (const [id, n] of this.basket) add(this.bag, id, n);
    this.basket.clear();
    this.save();
    return true;
  }

  /** Pays for something that goes in no bag. False, with nothing changed, if the purse is short. */
  spend(amount: number): boolean {
    if (amount > this.purse) return false;
    this.purse -= amount;
    this.save();
    return true;
  }

  /** Wages, paid into the bank. */
  earn(amount: number): void {
    this.bank += amount;
    this.save();
  }

  /** What the cash machine does. False, with nothing changed, if there is not that much at the bank. */
  withdraw(amount: number): boolean {
    if (amount > this.bank) return false;
    this.bank -= amount;
    this.purse += amount;
    this.save();
    return true;
  }

  private load(): void {
    try {
      const kept = JSON.parse(this.storage().getItem(KEY) ?? 'null') as { purse?: unknown; bank?: unknown; bag?: unknown } | null;
      // anything that is not what was saved means starting afresh, with all of it
      if (!whole(kept?.purse) || !whole(kept.bank) || typeof kept.bag !== 'object' || !kept.bag) return;
      const bag = Object.entries(kept.bag);
      if (!bag.every(([id, n]) => GOODS.has(id) && whole(n) && n > 0)) return;
      this.purse = kept.purse;
      this.bank = kept.bank;
      for (const [id, n] of bag) this.bag.set(id, n as number);
    } catch {
      /* no storage, or not JSON: start afresh */
    }
  }

  private save(): void {
    try {
      this.storage().setItem(KEY, JSON.stringify({ purse: this.purse, bank: this.bank, bag: Object.fromEntries(this.bag) }));
    } catch {
      /* private window or sandbox: the shopping lasts as long as the page */
    }
  }
}

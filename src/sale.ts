/** What goes on at the till for one customer: what they want, what is scanned, how they pay and the change on the tray. */
import { GOODS } from './shop';

/** The notes and coins of the drawer. */
export const CASH = [5000, 1000, 500, 100, 50, 10, 5, 1] as const;
/** The part of the customers who pay with their IC card, to the yen. */
const CARD = 0.3;

const cost = (ids: Iterable<string>): number => [...ids].reduce((sum, id) => sum + GOODS.get(id)!.price, 0);

/** What someone hands over for `total`: the next note or coin up, or with the odd yen on top for lighter change. */
export function tender(total: number, random: () => number): number {
  const note = Math.ceil(total / 1000) * 1000;
  const ways = [note, note, Math.ceil(total / 500) * 500, note + (total % 100), Math.ceil(total / 5000) * 5000];
  return ways[Math.floor(random() * ways.length)];
}

export class Sale {
  readonly scanned = new Set<string>();
  /** The change laid out so far. */
  readonly tray: number[] = [];
  /** What the customer has handed over, once asked to pay. */
  paid: number | null = null;
  private readonly card: boolean;

  /** `goods` are on the counter, and `hot` is what they ask for on top of that. */
  constructor(
    readonly goods: readonly string[],
    readonly hot: string | null,
    private readonly random: () => number,
  ) {
    this.card = random() < CARD;
  }

  get wanted(): string[] {
    return this.hot ? [...this.goods, this.hot] : [...this.goods];
  }

  /** Scans one, or takes it off the bill again. */
  toggle(id: string): void {
    if (!this.scanned.delete(id)) this.scanned.add(id);
  }

  get total(): number {
    return cost(this.scanned);
  }

  /** How much is still to be scanned, and whether something is that they do not want. */
  get missing(): number {
    return this.wanted.filter((id) => !this.scanned.has(id)).length;
  }

  get extra(): boolean {
    return [...this.scanned].some((id) => !this.wanted.includes(id));
  }

  get ready(): boolean {
    return !this.missing && !this.extra;
  }

  /** Asks for the money. True if that settles it, with no change to give. */
  charge(): boolean {
    this.paid = this.card ? this.total : tender(this.total, this.random);
    return this.due === 0;
  }

  /** The change to give. */
  get due(): number {
    return (this.paid ?? this.total) - this.total;
  }

  get given(): number {
    return this.tray.reduce((sum, coin) => sum + coin, 0);
  }

  get settled(): boolean {
    return this.paid !== null && this.given === this.due;
  }
}

/**
 * Eating out: a ticket from the machine, a seat, the dish that comes for the ticket, and eating it. Which restaurant and
 * what is within reach there is from stores.ts, the machine's screen from shopPanel.ts, and dishes.ts draws the dish.
 * The tickets are kept in localStorage where that is allowed.
 */
import type { Point } from './collision';
import { TRADES } from './goods';
import { clamp } from './math';
import type { Meal } from './meals';
import type { Words } from './language';
import type { MoveIntent, Player } from './player';
import type { Kept, Shop } from './shop';
import { addressOf, toWorld, type StoreRooms } from './storeRooms';
import type { StoreSeat, StoreSpot } from './world';

/** s the kitchen takes, and one bite, and how many of those a dish is. */
const COOKING = 2.5;
const BITE = 0.95;
const BITES = 6;
/**
 * m from the front: a guest who has it this near on their right, as at a counter on the right, has its wall and the ticket
 * machine in the way there. At a counter on the left it is their left side.
 */
const BY_DOOR = 3;
const KEY = 'crater.tickets';

/** A dish on the table: where in the world, which way its near side is, and how much is still in it, 1 to 0. */
export interface Dish {
  meal: string;
  at: [x: number, y: number, z: number];
  yaw: number;
  left: number;
}

/** From sitting down to an empty dish. */
type Course = 'waiting' | 'served' | 'eating' | 'done';

const STILL: MoveIntent = { x: 0, y: 0, run: false, jump: false };

export class Dining {
  /** The meals that are paid for, by the restaurant that owes them. */
  private readonly tickets = new Map<number, Meal>();
  /** Where the player sits, and the meal that is for them there. */
  private place: { store: number; meal: Meal; stand: StoreSpot; seat: StoreSeat; yaw: number } | null = null;
  private course: Course = 'waiting';
  /** s since the course began. */
  private time = 0;
  /** The store the player is in and the seat within reach there. */
  private inside: number | null = null;
  private free: StoreSpot | null = null;

  /**
   * `sat` is told which way the player faces on the seat they have taken, and which hand to see them from, 1 for the right.
   * `ate` is told of a dish as it is begun.
   */
  constructor(
    private readonly rooms: StoreRooms,
    private readonly shop: Pick<Shop, 'spend'>,
    private readonly player: Pick<Player, 'ground' | 'seated' | 'rest' | 'rise' | 'dine'>,
    private readonly on: {
      tell(words: Words): void;
      sat(yaw: number, side: 1 | -1): void;
      served(): void;
      ate(store: number, meal: Meal): void;
    },
    private readonly storage: () => Kept = () => localStorage,
  ) {
    this.load();
  }

  /** The meal the player has a ticket for in `store`. */
  owed(store: number | null): Meal | null {
    return (store !== null && this.tickets.get(store)) || null;
  }

  /** Buys a ticket at the machine of `store`. False, with nothing changed, if the purse is short. */
  buy(store: number, meal: Meal): boolean {
    if (!this.shop.spend(meal.price)) return false;
    this.tickets.set(store, meal);
    this.save();
    return true;
  }

  /** Where the player gets up to from their seat, while they have one. */
  get standing(): Point | null {
    if (!this.place) return null;
    const { store, stand } = this.place;
    const [x, z] = toWorld(this.rooms.data.sites[store], stand.x, stand.z);
    return { x, z };
  }

  /** What E does here, if it is for this. */
  get prompt(): Words | null {
    if (this.place) {
      if (this.course === 'done') return ['ごちそうさま', 'Get up', '用餐完畢，起身'];
      const [ja, en, zh] = this.place.meal.names;
      return this.course === 'served' ? [`${ja}を食べる`, `Eat the ${en.toLowerCase()}`, `享用${zh}`] : null;
    }
    if (!this.free) return null;
    return this.owed(this.inside)
      ? ['食券を出して席にすわる', 'Take a seat with your ticket', '持餐券入座']
      : ['席にすわる', 'Take a seat', '入座'];
  }

  /** Does that. False if there is nothing to do. */
  use(): boolean {
    if (!this.prompt) return false;
    if (!this.place) this.sit();
    else if (this.course === 'served') this.eat();
    else this.rise();
    return true;
  }

  private sit(): void {
    const [store, stand] = [this.inside!, this.free!];
    const meal = this.owed(store);
    if (!meal) {
      return this.on.tell([
        '先に入口の券売機で食券をお求めください',
        'Buy a meal ticket at the machine by the door first.',
        '請先在門口的售票機購買餐券',
      ]);
    }
    const seat = stand.seat!;
    this.place = { store, meal, stand, seat, yaw: this.rooms.data.sites[store].yaw + (seat.yaw * Math.PI) / 180 };
    this.settle();
    this.go('waiting');
    this.on.sat(this.place.yaw, seat.yaw < 0 && seat.z > -BY_DOOR ? -1 : 1);
    const [ja, en, zh] = meal.names;
    this.on.tell([`${ja}をお持ちします。少々お待ちください`, `Your ${en.toLowerCase()} will be right with you.`, `${zh}馬上送來，請稍候`]);
  }

  /** Puts the player on their seat, hands in the lap. */
  private settle(): void {
    const { store, seat, yaw } = this.place!;
    this.player.rest(...toWorld(this.rooms.data.sites[store], seat.x, seat.z), seat.y - this.player.ground, yaw);
  }

  private go(course: Course): void {
    this.course = course;
    this.time = 0;
  }

  /** Takes the first bite, which is what the ticket is spent on. */
  private eat(): void {
    const { store, meal } = this.place!;
    this.tickets.delete(store);
    this.save();
    this.go('eating');
    this.on.ate(store, meal);
  }

  /** Gets up. The ticket is still good if the meal has not been touched. */
  private rise(): void {
    const { x, z } = this.standing!;
    this.player.rise(x, z);
    this.place = null;
  }

  private load(): void {
    try {
      const kept = new Map(Object.entries(JSON.parse(this.storage().getItem(KEY) ?? '{}') as Record<string, unknown>));
      this.rooms.data.sites.forEach((site, store) => {
        const id = kept.get(addressOf(site));
        const meal = TRADES[site.kind]?.meals?.find((one) => one.id === id);
        if (meal) this.tickets.set(store, meal);
      });
    } catch {
      /* no storage, or not JSON: no tickets */
    }
  }

  private save(): void {
    const tickets = [...this.tickets].map(([store, meal]) => [addressOf(this.rooms.data.sites[store]), meal.id]);
    try {
      this.storage().setItem(KEY, JSON.stringify(Object.fromEntries(tickets)));
    } catch {
      /* private window or sandbox: the tickets last as long as the page */
    }
  }

  /** What the player does this frame, given what the keys say: to walk off is to get up, though not with a mouthful. */
  steer(intent: MoveIntent): MoveIntent {
    if (!this.place) return intent;
    if (this.course !== 'eating' && (intent.jump || Math.hypot(intent.x, intent.y) > 0.3)) this.rise();
    return STILL;
  }

  /** `inside` is the store the player is in, and `spot` what is within reach there. */
  update(dt: number, inside: number | null, spot: StoreSpot | null): void {
    this.inside = inside;
    this.free = spot?.kind === 'seat' ? spot : null;
    if (!this.place) return;
    if (!this.player.seated) {
      // taken elsewhere, as on a trip
      this.place = null;
      return;
    }
    this.time += dt;
    if (this.course === 'waiting' && this.time >= COOKING) {
      this.go('served');
      this.on.served();
    } else if (this.course === 'eating') {
      if (this.time >= BITE * BITES) {
        this.go('done');
        this.settle();
      } else {
        this.player.dine(this.place.seat.dish[1] - this.player.ground, Math.sin((this.time / BITE) * Math.PI) ** 2);
      }
    }
  }

  /** What stands before the player. */
  get dish(): Dish | null {
    if (!this.place || this.course === 'waiting') return null;
    const { store, meal, seat, yaw } = this.place;
    const [x, y, z] = seat.dish;
    const [wx, wz] = toWorld(this.rooms.data.sites[store], x, z);
    // each bite is gone from the dish as the hand leaves it
    const bites = this.time / BITE;
    const eaten = this.course === 'eating' ? (Math.floor(bites) + clamp((bites % 1) * 4, 0, 1)) / BITES : 0;
    return { meal: meal.id, at: [wx, y, wz], yaw, left: this.course === 'done' ? 0 : 1 - eaten };
  }
}

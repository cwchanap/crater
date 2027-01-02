/**
 * Renting apartments (docs/apartments.md): which are the player's, which one they are at the door of or in, and what E does
 * there. One pays once and keeps the apartment, in localStorage where that is allowed.
 */
import { ApartmentRoom } from './apartmentRoom';
import type { Apartment } from './apartments';
import type { Point } from './collision';
import type { Words } from './language';
import { yen } from './notices';
import type { Kept, Shop } from './shop';
import { toLocal, toWorld } from './storeRooms';

const KEY = 'crater.homes';
/** m either side of the middle of a building's entrance, and before it, from where it can be used. */
const BESIDE = 1.5;
const BEFORE = 2.2;

export type HomeOffer = 'see' | 'enter' | 'leave' | 'sleep';

/** In the street before the entrance, facing it. */
export function doorstep(home: Apartment, out: number): Point & { yaw: number } {
  const [x, z] = toWorld(home, 0, out);
  return { x, z, yaw: home.yaw };
}

/** 13 as "13th", and as 13階. */
export function storey(n: number): Words {
  const teen = Math.floor((n % 100) / 10) === 1;
  return [`${n}階`, `${n}${(!teen && ['th', 'st', 'nd', 'rd'][n % 10]) || 'th'}`, `${n}樓`];
}

export const onFloor = (n: number): Words => {
  const [ja, en, zh] = storey(n);
  return [ja, `${en} floor`, zh];
};

export class Homes {
  private readonly rented = new Set<string>();
  /** The apartment the player is in. */
  room: ApartmentRoom | null = null;
  /** The apartment they are in, or at the street door of. */
  at: Apartment | null = null;
  /** What E does here. */
  offer: HomeOffer | null = null;

  constructor(
    readonly list: readonly Apartment[],
    private readonly shop: Pick<Shop, 'purse' | 'spend'>,
    private readonly storage: () => Kept = () => localStorage,
  ) {
    try {
      const kept: unknown = JSON.parse(storage().getItem(KEY) ?? '[]');
      for (const { id } of list) if (Array.isArray(kept) && kept.includes(id)) this.rented.add(id);
    } catch {
      /* no storage, or not JSON: nothing rented yet */
    }
  }

  isRented({ id }: Apartment): boolean {
    return this.rented.has(id);
  }

  /**
   * Follows someone on foot in the street or in an apartment; null while they are anywhere else, or on a bike. `bike` is
   * how many metres it is to one of their own that they could get on: a door further off than that has to wait for it.
   */
  update(player: Point | null, bike = Infinity): void {
    if (this.room) {
      const use = player && this.room.use(player);
      this.offer = use === 'door' ? 'leave' : use === 'bed' ? 'sleep' : null;
      return;
    }
    this.at = (player && this.list.find((home) => this.atDoor(home, player))) ?? null;
    const door = this.at && player ? Math.hypot(player.x - this.at.x, player.z - this.at.z) : Infinity;
    this.offer = this.at && door <= bike ? (this.isRented(this.at) ? 'enter' : 'see') : null;
  }

  private atDoor(home: Apartment, { x, z }: Point): boolean {
    if (Math.abs(x - home.x) > 20 || Math.abs(z - home.z) > 20) return false;
    const [lx, lz] = toLocal(home, x, z);
    return Math.abs(lx) < BESIDE && lz > -0.5 && lz < BEFORE;
  }

  /** The offer in words. */
  prompt(night: boolean): Words | null {
    const { at, offer } = this;
    if (offer === 'see') {
      const rent = yen(at!.rent);
      return [`空室を見る ${rent}`, `See the apartment for rent, ${rent}`, `看看出租套房 ${rent}`];
    }
    if (offer === 'enter') return ['部屋に入る', 'Go up to your apartment', '回到住處'];
    if (offer === 'leave') return ['外に出る', 'Go down to the street', '下樓到街上'];
    if (offer === 'sleep')
      return night ? ['朝まで寝る', 'Sleep until morning', '睡到早上'] : ['夜まで寝る', 'Sleep until night', '睡到晚上'];
    return null;
  }

  /** Pays the rent of an apartment. False, with nothing changed, if the purse is short. */
  rent(home: Apartment): boolean {
    if (this.isRented(home)) return true;
    if (!this.shop.spend(home.rent)) return false;
    this.rented.add(home.id);
    this.save();
    return true;
  }

  /** Gives an apartment up: it is for rent again, and what it cost is not paid back. */
  moveOut({ id }: Apartment): void {
    this.rented.delete(id);
    this.save();
  }

  private save(): void {
    try {
      this.storage().setItem(KEY, JSON.stringify([...this.rented]));
    } catch {
      /* private window or sandbox: it lasts as long as the page */
    }
  }

  enter(home: Apartment): ApartmentRoom {
    this.at = home;
    this.offer = null;
    return (this.room = new ApartmentRoom(home));
  }

  /** Whoever goes anywhere else is no longer in. */
  leave(): void {
    this.room = null;
  }
}

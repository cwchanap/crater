/**
 * Renting bikes (docs/bikes.md): which bikes stand where, the one the player has out, and what can be done with it from
 * here. One pays once, on taking a bike, and may leave it anywhere; taking another sends the first one home.
 */
import { forwardFromYaw, mulberry32 } from './math';
import type { Words } from './language';
import { yen } from './notices';
import type { Shop } from './shop';
import { toLocal, toWorld } from './storeRooms';
import type { BikeStation } from './world';

export interface Service {
  names: Words;
  /** Of its bikes and signs, and of what is written on those. */
  colour: string;
  ink: string;
  /** ¥ for a ride: what the first half hour costs. */
  fare: number;
}

export const SERVICES: Record<BikeStation['service'], Service> = {
  docomo: { names: ['ドコモ・バイクシェア', 'Docomo Bike Share', 'DOCOMO共享單車'], colour: '#d3202b', ink: '#ffffff', fare: 165 },
  hello: { names: ['ハローサイクリング', 'HELLO CYCLING', 'HELLO CYCLING'], colour: '#f4c400', ink: '#1a1c22', fare: 160 },
};

/** m between two bikes at a station, how deep they stand and what its sign takes, as in tools/bikes.py. */
export const PITCH = 0.62;
export const DEPTH = 1.75;
export const SIGN = 0.6;
/** m round a station's bikes from where it can be used, and before them, on foot and from the saddle. */
const BESIDE = 0.9;
const BEFORE = 1.9;
const RIDING_UP = 3;
/** m to one's own bike from where one can get on. */
const AT_HAND = 1.7;
/** m/s: slower than this one can get off, and at a station hand the bike in. */
const SLOW = 1.2;
const ROLLING = 5;

const width = ({ docks }: BikeStation): number => docks * PITCH + SIGN;

/** Where the middle of a station's place number `dock` is, in its own frame. */
export const dockAt = (station: BikeStation, dock: number): number => SIGN + (dock + 0.5) * PITCH - width(station) / 2;

export interface RentedBike {
  service: BikeStation['service'];
  /** The station it is from. */
  home: number;
  x: number;
  z: number;
  yaw: number;
  /** Whether the player is on it. */
  ridden: boolean;
}

/**
 * A bike as it is kept until the next visit: its station by where that is, as its number changes with the city, and whether
 * it is `leaving` there still.
 */
export type KeptBike = Omit<RentedBike, 'home'> & { home: [x: number, z: number]; leaving: boolean };

export type Offer = { act: 'rent'; station: number } | { act: 'return'; station: number } | { act: 'ride' } | { act: 'leave' };

export interface Rider {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

export class Rental {
  /** Which places of each station have a bike. */
  readonly docks: boolean[][];
  bike: RentedBike | null = null;
  /** What E does here. */
  offer: Offer | null = null;
  /** The station the player is at. */
  station: number | null = null;
  /** Goes up whenever a parked bike comes or goes. */
  changes = 0;
  /** The station a bike was taken from and has not left yet: a second press of E is not to hand it straight back. */
  private leaving: number | null = null;
  private at: Rider = { x: 0, z: 0, yaw: 0, speed: 0 };

  constructor(
    readonly stations: readonly BikeStation[],
    private readonly shop: Pick<Shop, 'purse' | 'spend'>,
    private readonly tell: (words: Words) => void,
  ) {
    const random = mulberry32(21);
    this.docks = stations.map(({ docks, bikes }) => {
      const places = Array.from({ length: docks }, (_, i) => ({ i, order: random() })).sort((a, b) => a.order - b.order);
      const taken = new Set(places.slice(0, bikes).map((p) => p.i));
      return Array.from({ length: docks }, (_, i) => taken.has(i));
    });
  }

  get riding(): boolean {
    return this.bike?.ridden ?? false;
  }

  /** m to their own bike, if they can get on it from here. */
  get toBike(): number {
    const { bike, offer, at } = this;
    return bike && offer?.act === 'ride' ? Math.hypot(bike.x - at.x, bike.z - at.z) : Infinity;
  }

  /** Whether a station takes back the bike the player is on: one of its service, but not the one it is only just from. */
  takesBack(station: number): boolean {
    return this.riding && station !== this.leaving && this.stations[station].service === this.bike!.service;
  }

  /** The bike they have out, to be handed to `restore` on the next visit. */
  get kept(): KeptBike | null {
    const { bike, stations } = this;
    return bike && { ...bike, home: [stations[bike.home].x, stations[bike.home].z], leaving: this.leaving === bike.home };
  }

  /** Has that bike out again, unless its station is gone. */
  restore({ service, home: [x, z], leaving, ...bike }: KeptBike): void {
    const home = this.stations.findIndex((s) => s.service === service && s.x === x && s.z === z);
    if (home < 0) return;
    const dock = this.nearest(home, true, x, z);
    if (dock !== null) this.docks[home][dock] = false;
    this.bike = { ...bike, service, home };
    this.leaving = leaving ? home : null;
    this.changes++;
  }

  /** Follows the player about the streets; null while they are anywhere else, where no bike goes. */
  update(rider: Rider | null): void {
    if (!rider) {
      this.offer = this.station = null;
      return;
    }
    this.at = { ...rider };
    if (this.bike?.ridden) Object.assign(this.bike, { x: rider.x, z: rider.z, yaw: rider.yaw });
    this.station = this.near(rider);
    if (this.station !== this.leaving) this.leaving = null;
    this.offer = this.choose(rider);
  }

  /** Of the stations within reach, which may stand side by side: the nearest, on a bike of those it can go back to. */
  private near({ x, z }: Rider): number | null {
    const before = this.riding ? RIDING_UP : BEFORE;
    let found: number | null = null;
    let least = Infinity;
    this.stations.forEach((s, i) => {
      if (Math.abs(x - s.x) > 14 || Math.abs(z - s.z) > 14) return;
      const [lx, lz] = toLocal(s, x, z);
      const beside = Math.max(Math.abs(lx) - width(s) / 2, 0);
      if (beside >= BESIDE || lz >= before || lz <= -DEPTH - BESIDE) return;
      // one that does not take the bike back comes after any that does
      const other = this.bike?.ridden && s.service !== this.bike.service ? 100 : 0;
      const away = other + Math.hypot(beside, Math.max(lz, -DEPTH - lz, 0));
      if (away < least) [found, least] = [i, away];
    });
    return found;
  }

  private choose({ x, z, speed }: Rider): Offer | null {
    const { bike, station } = this;
    if (bike?.ridden) {
      if (station !== null && speed < ROLLING && this.takesBack(station)) return { act: 'return', station };
      return speed < SLOW ? { act: 'leave' } : null;
    }
    if (bike && Math.hypot(bike.x - x, bike.z - z) < AT_HAND) return { act: 'ride' };
    return station === null ? null : { act: 'rent', station };
  }

  /** The offer in words. */
  get prompt(): Words | null {
    const { offer } = this;
    if (!offer) return null;
    if (offer.act === 'leave') return ['自転車を降りる', 'Get off the bike', '下車'];
    if (offer.act === 'ride') return ['自転車に乗る', 'Ride your bike', '騎上自行車'];
    if (offer.act === 'return') return ['自転車を返却する', 'Return the bike', '歸還自行車'];
    const fare = yen(SERVICES[this.stations[offer.station].service].fare);
    return [`自転車を借りる ${fare}`, `Rent a bike for ${fare}`, `租借自行車 ${fare}`];
  }

  /** Does what is on offer. False if there is nothing. */
  use(): boolean {
    const { offer } = this;
    if (!offer) return false;
    if (offer.act === 'rent') this.rent(offer.station);
    else if (offer.act === 'return') this.giveBack(offer.station);
    else if (offer.act === 'leave') this.leave();
    else this.bike!.ridden = true;
    this.changes++;
    this.update(this.at);
    return true;
  }

  /** Gets off and leaves the bike where it was last in the street, or that many metres back from there: negative is ahead. */
  leave(back = 0): void {
    const { bike } = this;
    if (!bike?.ridden) return;
    const [fx, fz] = forwardFromYaw(bike.yaw);
    Object.assign(bike, { x: bike.x - fx * back, z: bike.z - fz * back, ridden: false });
    this.changes++;
  }

  private rent(station: number): void {
    const { service } = this.stations[station];
    const { fare, names } = SERVICES[service];
    if (!this.shop.spend(fare)) {
      this.tell([
        `1回${yen(fare)}です。コンビニで働くか、お給料をATMで引き出せます。`,
        `A ride is ${yen(fare)}. Work a shift in a store, or take your wages out at its cash machine.`,
        `騎一次要${yen(fare)}。可以到便利商店打工，或在店內提款機領取薪水。`,
      ]);
      return;
    }
    if (this.bike) this.fill(this.bike.home, this.stations[this.bike.home].x, this.stations[this.bike.home].z);
    const dock = this.nearest(station, true);
    if (dock !== null) this.docks[station][dock] = false;
    this.bike = { service, home: station, x: this.at.x, z: this.at.z, yaw: this.at.yaw, ridden: true };
    this.leaving = station;
    const [ja, en, zh] = names;
    const left = yen(this.shop.purse);
    this.tell([
      `${yen(fare)}支払いました（残り${left}）。${ja}のポートに返却できます`,
      `Paid ${yen(fare)}, ${left} left. Return it at any ${en} station.`,
      `已支付${yen(fare)}，剩餘${left}。可在任一${zh}租借站還車`,
    ]);
  }

  private giveBack(station: number): void {
    const { home } = this.bike!;
    this.bike = null;
    this.fill(station);
    // the station it was the last bike of gets another, so that wherever one can be rented there is one to see
    if (!this.docks[home].includes(true)) this.fill(home, this.stations[home].x, this.stations[home].z);
    const { name } = this.stations[station];
    this.tell([`${name}に返却しました`, `Returned at ${name}.`, `已在${name}還車`]);
  }

  /** Puts a bike in the free place of a station nearest to (x, z). A full one has it taken away. */
  private fill(station: number, x = this.at.x, z = this.at.z): void {
    const dock = this.nearest(station, false, x, z);
    if (dock !== null) this.docks[station][dock] = true;
  }

  private nearest(station: number, taken: boolean, x = this.at.x, z = this.at.z): number | null {
    const site = this.stations[station];
    let best: number | null = null;
    let least = Infinity;
    this.docks[station].forEach((has, dock) => {
      const [dx, dz] = toWorld(site, dockAt(site, dock), -DEPTH / 2);
      const away = Math.hypot(dx - x, dz - z);
      if (has === taken && away < least) [best, least] = [dock, away];
    });
    return best;
  }
}

/**
 * What there is to do on a shift in a convenience store, as plain data in the store's own frame (docs/stores.md): the
 * customers who walk in, pick things off the shelves and queue at the till, and the shelf that has run out.
 */
import type { Point } from './collision';
import { TRADES, type Shelf } from './goods';
import { WORKPLACE } from './jobs';
import { angleDelta } from './math';
import { Sale } from './sale';
import type { StoreKind } from './world';

/** m/s: everyone is in a bit of a hurry. */
const PACE = 1.7;
/** s until the first customer comes in, and between one and the next. */
const FIRST = 1.5;
const BETWEEN = [16, 22] as const;
/** Customers in the shop at a time. */
const MOST = 4;
/** No more come in once this much of the shift is over. */
const LAST = 0.92;
/** s in the queue that are not yet a long wait. */
export const PATIENCE = 25;
/** s until a shelf runs out, at first and after one is filled, and how long it may be empty before customers leave over it. */
const RUNS_OUT = [14, 30] as const;
const GRACE = 20;
/** The part of the customers who want something hot as well. */
const HOT = 0.4;
/** m behind the front along which one gets to every aisle, and out on the pavement to where nobody inside sees anyone come and go. */
const LANE = -1.2;
const STREET = 1.3;
const ASIDE = 2.2;

/** The places in the queue, from the middle of the floor before the till: the first at the counter, the others behind. */
const QUEUE: readonly Point[] = [
  { x: -0.07, z: 0.8 },
  { x: -0.75, z: 0.05 },
  { x: -0.8, z: -0.75 },
  { x: -0.8, z: -1.55 },
];

type Step = Point | { shelf: Shelf; left: number };

export interface Customer {
  readonly id: number;
  x: number;
  z: number;
  /** As three.js turns: 0 looks along +z. */
  yaw: number;
  /** m walked so far, for the legs, and whether they are walking now. */
  walked: number;
  walking: boolean;
  readonly goods: string[];
  /** s in the queue. */
  waited: number;
}

interface Visitor extends Customer {
  steps: Step[];
  sale: Sale | null;
}

export class StoreDuty {
  /** Everyone in the shop. */
  readonly customers: Customer[] = [];
  /** Those of them in the queue, the first at the counter. */
  private readonly line: Visitor[] = [];
  /** The shelf that has run out, and whether the player carries the crate for it. */
  short: Shelf | null = null;
  crate = false;
  /** Whether the first in the queue is being served, and so waits no longer. */
  serving = false;
  private readonly till: Point;
  private readonly door: number;
  private readonly shelves: Shelf[];
  private next = FIRST;
  private runsOut: number = RUNS_OUT[0];
  private shortFor = 0;
  private count = 0;

  /** `lost` is called with the shelf a customer found empty and left over. */
  constructor(
    private readonly room: Pick<StoreKind, 'spots' | 'door' | 'size'>,
    private readonly lost: (shelf: Shelf) => void,
    private readonly random: () => number = Math.random,
    private readonly entered?: () => void,
  ) {
    this.till = room.spots.find((spot) => spot.kind === 'till')!;
    this.door = (room.door[0] + room.door[1]) / 2;
    this.shelves = TRADES[WORKPLACE].shelves.filter((shelf) => room.spots.some((spot) => spot.id === shelf.id));
  }

  /** Whoever stands at the counter, ready to be served. */
  get atTill(): Customer | null {
    const [first] = this.line;
    return first && !first.steps.length && this.toCounter(first) < 0.05 ? first : null;
  }

  get waiting(): number {
    return this.line.length;
  }

  /** What is going on at the till; it waits there for whoever turns away from it. */
  get sale(): Sale | null {
    return this.line[0]?.sale ?? null;
  }

  /** Whether the next one is about to step up to the counter. */
  get nextIsClose(): boolean {
    const [first] = this.line;
    return first !== undefined && this.toCounter(first) < 2.5;
  }

  /** Whether someone is on their way through the door. */
  get atDoor(): boolean {
    return this.customers.some(({ x, z }) => Math.hypot(x - this.door, z) < 2);
  }

  /** Begins with whoever stands at the counter, or goes on. */
  serve(): Sale | null {
    const { atTill } = this;
    if (!atTill) return null;
    this.serving = true;
    const [first] = this.line;
    return (first.sale ??= new Sale([...first.goods], this.random() < HOT ? this.pick(HOT_FOOD).id : null, this.random));
  }

  /** Sends the first in the queue off with their shopping. True if they had not waited long. */
  done(): boolean {
    this.serving = false;
    const first = this.line.shift()!;
    first.goods.length = 0;
    this.leave(first);
    return first.waited <= PATIENCE;
  }

  fill(): void {
    this.short = null;
    this.crate = false;
    this.runsOut = RUNS_OUT[1];
  }

  /** `progress` is how much of the shift is over. */
  update(dt: number, progress: number): void {
    this.next -= dt;
    if (this.next <= 0 && progress < LAST && this.customers.length < MOST) {
      this.next = BETWEEN[0] + this.random() * (BETWEEN[1] - BETWEEN[0]);
      this.arrive();
    }
    this.shortFor += dt;
    if (!this.short && (this.runsOut -= dt) <= 0) {
      this.short = this.pick(this.shelves);
      this.shortFor = 0;
    }
    for (const customer of [...this.customers] as Visitor[]) this.walk(customer, dt);
    this.line.forEach((customer, place) => {
      if (place || !this.serving) customer.waited += dt;
      if (customer.steps.length) return;
      this.go(customer, this.slot(place), dt);
      // to the counter, or to whoever is in front
      if (!customer.walking)
        this.face(customer, place ? Math.atan2(QUEUE[place - 1].x - QUEUE[place].x, QUEUE[place - 1].z - QUEUE[place].z) : Math.PI / 2, dt);
    });
  }

  private pick<T>(from: readonly T[]): T {
    return from[Math.floor(this.random() * from.length)];
  }

  private toCounter({ x, z }: Point): number {
    const first = this.slot(0);
    return Math.hypot(x - first.x, z - first.z);
  }

  private slot(place: number): Point {
    const { x, z } = QUEUE[Math.min(place, QUEUE.length - 1)];
    return { x: this.till.x + x, z: this.till.z + z };
  }

  /** Past the shopfront to one side, where the wall hides who has just come or is about to go. */
  private get street(): Point {
    const side = this.random() < 0.5 ? -1 : 1;
    return { x: side * (this.room.size[0] / 2 + ASIDE), z: STREET };
  }

  private arrive(): void {
    const { street } = this;
    const steps: Step[] = [
      { x: this.door, z: STREET },
      { x: this.door, z: LANE },
    ];
    const first = this.pick(this.shelves);
    const second = this.pick(this.shelves);
    for (const shelf of new Set([first, second])) {
      const spot = this.room.spots.find(({ id }) => id === shelf.id)!;
      const lane = { x: spot.x, z: LANE };
      steps.push(lane, { x: spot.x, z: spot.z }, { shelf, left: 1.5 + this.random() }, lane);
    }
    const customer: Visitor = { id: this.count++, ...street, yaw: 0, walked: 0, walking: true, goods: [], waited: 0, steps, sale: null };
    this.customers.push(customer);
  }

  private leave(customer: Visitor): void {
    // straight out of the aisle first, rather than through the shelves
    customer.steps = [{ x: customer.x, z: LANE }, { x: this.door, z: LANE }, { x: this.door, z: STREET }, this.street];
  }

  /** On to the next thing they have in mind. */
  private walk(customer: Visitor, dt: number): void {
    const [step] = customer.steps;
    if (!step) return;
    if ('shelf' in step) {
      customer.walking = false;
      this.face(customer, this.towards(step.shelf), dt);
      if ((step.left -= dt) > 0) return;
      if (step.shelf === this.short && this.shortFor > GRACE) {
        this.lost(step.shelf);
        customer.goods.length = 0;
        return this.leave(customer);
      }
      const left = step.shelf.goods.filter((good) => !customer.goods.includes(good.id));
      customer.goods.push(this.pick(left).id);
      if (this.random() < 0.4) customer.goods.push(this.pick(left.filter((good) => !customer.goods.includes(good.id))).id);
    } else {
      const outside = customer.z > 0;
      this.go(customer, step, dt);
      if (outside && customer.z <= 0) this.entered?.();
      if (customer.walking) return;
    }
    customer.steps.shift();
    if (customer.steps.length || this.line.includes(customer)) return;
    if (!customer.goods.length) return void this.customers.splice(this.customers.indexOf(customer), 1);
    this.line.push(customer);
    // round the end of the shelves, rather than through them
    customer.steps.push({ x: this.slot(this.line.length - 1).x, z: LANE });
  }

  /** The shelves along the back and the front are faced straight on, those of the aisles to the nearer side. */
  private towards({ id }: Shelf): number {
    if (id === 'drinks') return Math.PI;
    if (id === 'magazines') return 0;
    return -Math.PI / 2;
  }

  /** A stretch of the way to `to`; they walk until they are there. */
  private go(customer: Customer, to: Point, dt: number): void {
    const [dx, dz] = [to.x - customer.x, to.z - customer.z];
    const far = Math.hypot(dx, dz);
    customer.walking = far > 0.02;
    if (!customer.walking) return;
    const stretch = Math.min(far, PACE * dt);
    customer.x += (dx / far) * stretch;
    customer.z += (dz / far) * stretch;
    customer.walked += stretch;
    this.face(customer, Math.atan2(dx, dz), dt);
  }

  private face(customer: Customer, yaw: number, dt: number): void {
    customer.yaw += angleDelta(customer.yaw, yaw) * (1 - Math.exp(-10 * dt));
  }
}

const HOT_FOOD = TRADES[WORKPLACE].shelves.find((shelf) => shelf.id === 'counter')!.goods;

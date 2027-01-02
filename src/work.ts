/**
 * The player at work (docs/jobs.md): begins a shift at a store's staff door, does what E does there meanwhile, puts the
 * player behind the counter to serve, and pays them when it is over or they leave.
 */
import type { PerspectiveCamera } from 'three';
import type { Shelf } from './goods';
import type { JobPanel } from './jobPanel';
import { STORE_JOB, type Hours, type WorkRecord } from './jobs';
import type { Words } from './language';
import { yen, type Notices } from './notices';
import type { Sale } from './sale';
import { Shift } from './shift';
import type { Mark } from './shiftHud';
import type { Shop } from './shop';
import { StoreDuty } from './storeDuty';
import { toWorld } from './storeRooms';
import type { StoreKind, StoreSite, StoreSpot } from './world';

/** Behind the counter: where the eyes are from where the clerk stands, and what they look at from the floor before the till. */
const EYES = { x: 0.07, y: 1.62, z: 0.58 };
const LOOKS = { x: -0.85, y: 1.12, z: 0.38 };
const LOOKS_UPRIGHT = { x: -0.07, y: 0.62, z: 0.76 };
/** m over the floor the marks point at: over a shelf, and over a customer's head. */
const OVER_SHELF = 1.75;
const OVER_HEAD = 1.95;

/** The shelf's names, the English as it is within a sentence. */
const within = ({ names: [ja, en, zh] }: Shelf): Words => [ja, en.toLowerCase(), zh];

export class Work {
  shift: Shift | null = null;
  duty: StoreDuty | null = null;
  /** Whether the player stands behind the counter. */
  behind = false;
  private store: number | null = null;
  private spot: StoreSpot | null = null;

  /** `room` is what the stores one can work in share, and `clerk` where a clerk stands, in the store's frame. `started` comes at the start of a shift, and `ended` after it, with whether it was worked to its end. */
  constructor(
    private readonly room: StoreKind,
    private readonly sites: readonly StoreSite[],
    private readonly clerk: { readonly x: number; readonly z: number },
    private readonly shop: Pick<Shop, 'earn' | 'bank' | 'putAllBack'>,
    private readonly record: Pick<WorkRecord, 'add'>,
    private readonly panel: Pick<JobPanel, 'offer' | 'till' | 'slip' | 'open' | 'close'>,
    private readonly on: {
      started(hours: Hours): void;
      ended(over: boolean): void;
      tell: Notices['tell'];
      sound(cue: 'crate' | 'fill' | 'doorbell'): void;
    },
    private readonly random: () => number = Math.random,
  ) {}

  /** The store the player works in. */
  get site(): StoreSite | null {
    return this.shift && this.store !== null ? this.sites[this.store] : null;
  }

  /** Whether what E does in a store is for work to say, and not for the shopping. */
  get minds(): boolean {
    return this.shift !== null || this.spot?.kind === 'staff';
  }

  /** What E does here, if it is for this. */
  get prompt(): Words | null {
    const { duty, spot } = this;
    if (this.panel.open || this.behind || !spot) return null;
    if (!duty) return spot.kind === 'staff' ? ['アルバイトをする', 'Work a shift here', '在這裡打工'] : null;
    const { short, crate, atTill } = duty;
    if (spot.kind === 'till') return atTill && ['レジに入る', 'Serve the customer', '為客人結帳'];
    if (!short) return null;
    const [ja, en, zh] = within(short);
    if (spot.kind === 'staff') return crate ? null : [`${ja}の箱を運ぶ`, `Take the crate for the ${en}`, `搬運${zh}的箱子`];
    return crate && short.id === spot.id ? [`${ja}を並べる`, `Fill the shelf: ${en}`, `把${zh}上架`] : null;
  }

  /** Does it. False if there is nothing to do here. */
  use(): boolean {
    if (!this.prompt) return false;
    const { duty, spot } = this;
    if (!duty) this.panel.offer(STORE_JOB, (hours) => this.start(hours));
    else if (spot!.kind === 'till') {
      this.behind = true;
      this.serve();
    } else if (duty.crate) {
      duty.fill();
      this.on.sound('fill');
    } else {
      duty.crate = true;
      this.on.sound('crate');
    }
    return true;
  }

  /** `inside` is the store the player is in and `spot` what is within reach there; `busy` says that some other screen is up. */
  update(dt: number, inside: number | null, spot: StoreSpot | null, busy: boolean): void {
    this.spot = spot;
    const { shift, duty } = this;
    if (!shift || !duty) {
      if (inside === null && this.panel.open) this.panel.close();
      this.store = inside;
      return;
    }
    if (inside !== this.store) return this.finish(true);
    shift.update(dt);
    duty.update(dt, shift.progress);
    if (this.behind && !this.panel.open) {
      if (duty.atTill && !shift.over) this.serve();
      else if (!duty.nextIsClose || shift.over) this.behind = false;
    }
    if (shift.over && !this.behind && !busy) this.finish();
  }

  /** Where the player is wanted. */
  get marks(): Mark[] {
    const { duty, site } = this;
    if (!duty || !site || this.behind) return [];
    const over = (words: Words, { x, z }: { x: number; z: number }, y: number, urgent = false): Mark => {
      const [wx, wz] = toWorld(site, x, z);
      return { words, urgent, x: wx, y, z: wz };
    };
    const spot = (id: string): StoreSpot => this.room.spots.find((s) => s.id === id)!;
    const marks: Mark[] = [];
    if (duty.short) {
      const [ja, en, zh] = within(duty.short);
      if (duty.crate) marks.push(over([`${ja}を並べる`, `Fill the ${en}`, `補上${zh}`], spot(duty.short.id), OVER_SHELF));
      else marks.push(over([`箱：${ja}`, `Crate: ${en}`, `箱子：${zh}`], spot('staff'), OVER_SHELF));
    }
    if (duty.atTill) marks.push(over(['お客様がお待ちです', 'Waiting at the till', '客人在收銀台等候'], duty.atTill, OVER_HEAD, true));
    return marks;
  }

  /** Puts the camera where the player's eyes are behind the counter. */
  view(camera: PerspectiveCamera): void {
    const till = this.room.spots.find((s) => s.kind === 'till')!;
    const site = this.site!;
    const [x, z] = toWorld(site, this.clerk.x + EYES.x, till.z + EYES.z);
    // the sheet is beside the customer, or upright under them
    const looks = camera.aspect < 1 ? LOOKS_UPRIGHT : LOOKS;
    const [lx, lz] = toWorld(site, till.x + looks.x, till.z + looks.z);
    camera.position.set(x, EYES.y, z);
    camera.lookAt(lx, looks.y, lz);
  }

  private start(hours: Hours): void {
    if (this.store === null) return;
    this.shop.putAllBack();
    this.shift = new Shift(STORE_JOB, hours);
    this.duty = new StoreDuty(
      this.room,
      (shelf) => {
        const [ja, en, zh] = within(shelf);
        this.on.tell([
          `お客様が帰りました：${ja}が品切れです`,
          `A customer left: nothing on the shelf for ${en}.`,
          `客人離開了：${zh}缺貨`,
        ]);
      },
      this.random,
      () => this.on.sound('doorbell'),
    );
    this.on.started(hours);
  }

  private serve(): void {
    const { shift, duty } = this;
    const sale: Sale | null = duty!.serve();
    if (!sale) return;
    this.panel.till(sale, (served) => {
      if (served) shift!.serve(duty!.done());
      else {
        duty!.serving = false;
        this.behind = false;
      }
    });
  }

  /** Pays for what was worked. `left` is for someone who has walked out, whom a line has to do. */
  private finish(left = false): void {
    const { shift } = this;
    this.shift = this.duty = null;
    this.behind = false;
    this.shop.earn(shift!.pay);
    this.record.add(shift!.pay);
    const pay = yen(shift!.pay);
    if (left) {
      this.on.tell([
        `お疲れさまでした。${pay}が銀行口座に入りました`,
        `Shift over: ${pay} paid into your bank account.`,
        `下班了：${pay}已匯入銀行帳戶`,
      ]);
    } else this.panel.slip(shift!, this.shop.bank);
    this.on.ended(shift!.over);
  }
}

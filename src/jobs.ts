/** The part-time jobs (docs/jobs.md): what each kind of place pays for which hours, and what the player has worked so far. */
import type { Words } from './language';
import { yen } from './notices';
import type { Kept } from './shop';
import type { TimeOfDay } from './sky';
import type { StoresData, StoreSpot } from './world';

export interface Hours {
  names: Words;
  /** The hour it starts at, and how many there are. */
  from: number;
  length: number;
  /** Yen an hour. */
  wage: number;
  time: TimeOfDay;
}

export interface Job {
  hours: readonly Hours[];
  /** Yen for each customer who did not have to wait long. */
  bonus: number;
  /** What there is to do: a line, and how. */
  work: readonly (readonly [what: Words, how: Words])[];
}

/** The kind of store that takes on staff. */
export const WORKPLACE = 'konbini';

/** Tokyo's minimum wage is ¥1,280 since October 2026, and a quarter more is due after ten in the evening. */
export const STORE_JOB: Job = {
  hours: [
    { names: ['昼', 'Day', '日班'], from: 9, length: 8, wage: 1300, time: 'day' },
    { names: ['夜', 'Night', '大夜班'], from: 22, length: 8, wage: 1625, time: 'night' },
  ],
  bonus: 150,
  work: [
    [
      ['レジで接客', 'Serve at the till', '收銀'],
      ['読み取り、レジ横の注文、おつり', 'Scan, add hot food, give change', '掃描商品、加點熱食、找零'],
    ],
    [
      ['品出し', 'Keep the shelves full', '補貨'],
      [
        'スタッフ用ドアから、印のついた棚へ箱を運ぶ',
        'Carry a crate from the staff door to the marked shelf',
        '把箱子從員工門搬到有標記的貨架',
      ],
    ],
  ],
};

export const anHour = (wage: number): Words => [`時給${yen(wage)}`, `${yen(wage)} an hour`, `時薪${yen(wage)}`];

/** The hour as a clock has it: 17 is 17:00, and 30 is 6:00. */
export const oclock = (hour: number): string => `${hour % 24}:00`;

/**
 * The stores with one more spot where one can work: before the staff door, which a convenience store has in the corner behind
 * the counter, in line with the till. It takes up all of that corner, or the fridges beside it would nearly always be nearer.
 */
export function withStaffDoor(stores: StoresData): StoresData {
  const room = stores.kinds[WORKPLACE];
  const till = room?.spots.find((spot) => spot.kind === 'till');
  if (!till) return stores;
  const door: StoreSpot = { id: 'staff', kind: 'staff', x: till.x - 0.3, z: 0.9 - room.size[1], w: 0.6, d: 1 };
  return { ...stores, kinds: { ...stores.kinds, [WORKPLACE]: { ...room, spots: [...room.spots, door] } } };
}

const KEY = 'crater.work';

/** How often the player has worked and what it came to, kept in localStorage where that is allowed. */
export class WorkRecord {
  shifts = 0;
  earned = 0;

  /** `storage` is a function because in a sandboxed frame even reaching for localStorage throws. */
  constructor(private readonly storage: () => Kept = () => localStorage) {
    try {
      const { shifts, earned } = JSON.parse(this.storage().getItem(KEY) ?? '{}') as Record<string, unknown>;
      if (!Number.isSafeInteger(shifts) || !Number.isSafeInteger(earned)) return;
      this.shifts = shifts as number;
      this.earned = earned as number;
    } catch {
      /* no storage, or not JSON: start afresh */
    }
  }

  add(pay: number): void {
    this.shifts++;
    this.earned += pay;
    try {
      this.storage().setItem(KEY, JSON.stringify({ shifts: this.shifts, earned: this.earned }));
    } catch {
      /* private window or sandbox: it lasts as long as the page */
    }
  }
}

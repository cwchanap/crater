import { PerspectiveCamera, Vector3 } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Words } from '../src/language';
import { STORE_JOB, withStaffDoor, WORKPLACE, type Hours, type Job } from '../src/jobs';
import { mulberry32 } from '../src/math';
import type { Sale } from '../src/sale';
import { HOUR, type Shift } from '../src/shift';
import { Work } from '../src/work';
import type { StoreKind, StoreSite } from '../src/world';

const shelf = (id: string, x: number, z: number) => ({ id, kind: 'shelf' as const, x, z, w: 0, d: 0 });
const sites: StoreSite[] = [
  { kind: WORKPLACE, name: 'a', x: 100, z: 50, yaw: 0 },
  { kind: WORKPLACE, name: 'b', x: 0, z: 0, yaw: Math.PI },
];
const konbini: StoreKind = {
  size: [9, 7.5, 2.9],
  door: [0.3, 2.1],
  spots: [{ id: 'till', kind: 'till', x: 2.45, z: -3, w: 0, d: 1.6 }, shelf('drinks', -0.8, -6.2), shelf('snacks', -1.15, -3.6)],
  labels: [],
};
const room = withStaffDoor({ kinds: { [WORKPLACE]: konbini }, sites }).kinds[WORKPLACE];
const spot = (id: string) => room.spots.find((s) => s.id === id)!;
const DT = 0.05;

/** A panel that does as it is told by the test. */
class Sheet {
  open = false;
  start: ((hours: Hours) => void) | null = null;
  end: ((served: boolean) => void) | null = null;
  sale: Sale | null = null;
  slips: [Shift, number][] = [];
  offer(_: Job, start: (hours: Hours) => void): void {
    this.open = true;
    this.start = start;
  }
  till(sale: Sale, end: (served: boolean) => void): void {
    this.open = true;
    this.sale = sale;
    this.end = end;
  }
  slip(shift: Shift, bank: number): void {
    this.open = true;
    this.slips.push([shift, bank]);
  }
  close(): void {
    this.open = false;
  }
  begin(hours = STORE_JOB.hours[0]): void {
    this.open = false;
    this.start!(hours);
  }
  finish(served: boolean): void {
    this.open = false;
    this.end!(served);
  }
}

let sheet: Sheet;
let shop: { bank: number; earn(yen: number): void; putAllBack: ReturnType<typeof vi.fn<() => boolean>> };
let record: { add: ReturnType<typeof vi.fn<(pay: number) => void>> };
let on: {
  started: ReturnType<typeof vi.fn<(hours: Hours) => void>>;
  ended: ReturnType<typeof vi.fn<(over: boolean) => void>>;
  tell: ReturnType<typeof vi.fn<(words: Words) => void>>;
  sound: ReturnType<typeof vi.fn<(cue: 'crate' | 'fill' | 'doorbell') => void>>;
};
let work: Work;
/** Lets time pass with the player before one spot of a store, until something is so if that is given. */
const pass = (seconds: number, at: string | null, there: () => unknown = () => false, inside: number | null = 0): void => {
  for (let t = 0; t < seconds && !there(); t += DT) work.update(DT, inside, at === null ? null : spot(at), false);
};
const begin = (hours?: Hours): void => {
  pass(DT, 'staff');
  work.use();
  sheet.begin(hours);
  pass(DT, 'staff');
};

beforeEach(() => {
  sheet = new Sheet();
  shop = { bank: 0, earn: (yen) => void (shop.bank += yen), putAllBack: vi.fn() };
  record = { add: vi.fn() };
  on = { started: vi.fn(), ended: vi.fn(), tell: vi.fn(), sound: vi.fn() };
  work = new Work(room, sites, { x: 3.88, z: -3 }, shop, record, sheet, on, mulberry32(3));
});

describe('off work', () => {
  it('has a job to offer at the staff door alone', () => {
    pass(DT, 'drinks');
    expect([work.prompt, work.minds, work.use()]).toEqual([null, false, false]);
    pass(DT, 'staff');
    expect([work.prompt?.[1], work.minds, work.site]).toEqual(['Work a shift here', true, null]);
    expect(work.use()).toBe(true);
    // not over its own sheet
    expect(work.prompt).toBeNull();
    pass(DT, null, undefined, null);
    expect(sheet.open).toBe(false);
  });

  it('does not begin outside of a store', () => {
    pass(DT, 'staff');
    work.use();
    pass(DT, null, undefined, null);
    sheet.begin();
    expect(work.shift).toBeNull();
  });
});

describe('at work', () => {
  it('begins with the hours chosen and an empty basket', () => {
    begin(STORE_JOB.hours[1]);
    expect(on.started).toHaveBeenCalledExactlyOnceWith(STORE_JOB.hours[1]);
    expect(shop.putAllBack).toHaveBeenCalledOnce();
    expect(work.site).toBe(sites[0]);
    expect(work.prompt).toBeNull();
  });

  it('brings a crate from the staff door to the shelf that ran out', () => {
    begin();
    pass(30, 'staff', () => work.duty!.short);
    const { id } = work.duty!.short!;
    expect(work.prompt?.[1]).toMatch(/^Take the crate for the /);
    expect(work.marks[0]).toMatchObject({
      urgent: false,
      words: [expect.any(String), expect.stringContaining('Crate'), expect.any(String)],
    });
    work.use();
    expect([work.duty!.crate, work.prompt]).toEqual([true, null]);
    expect(work.marks[0].words[0]).toMatch(/を並べる$/);
    expect([work.marks[0].x, work.marks[0].z]).toEqual([expect.closeTo(100 + spot(id).x), expect.closeTo(50 + spot(id).z)]);
    pass(DT, id === 'drinks' ? 'snacks' : 'drinks');
    expect(work.prompt).toBeNull();
    pass(DT, id);
    expect(work.prompt?.[1]).toMatch(/^Fill the shelf/);
    work.use();
    expect([work.duty!.short, work.duty!.crate]).toEqual([null, false]);
    expect(on.sound.mock.calls.flat()).toEqual(['doorbell', 'crate', 'fill']);
  });

  it('serves customers from behind the counter, and stays there while the next is close', () => {
    begin();
    pass(60, 'till', () => work.duty!.atTill);
    expect(work.marks.some(({ urgent }) => urgent)).toBe(true);
    expect(work.prompt?.[1]).toBe('Serve the customer');
    work.use();
    expect([work.behind, sheet.sale!.goods.length > 0, work.marks, work.prompt]).toEqual([true, true, [], null]);

    // turned away from the till for a moment
    sheet.finish(false);
    expect([work.behind, work.duty!.serving, work.shift!.served]).toEqual([false, false, 0]);
    pass(120, 'till', () => work.duty!.waiting > 1);
    // until they have closed up
    pass(5, 'till');
    work.use();
    sheet.finish(true);
    expect([work.shift!.served, work.behind]).toEqual([1, true]);
    pass(5, 'till', () => sheet.open);
    expect([work.behind, sheet.open]).toEqual([true, true]);

    sheet.finish(true);
    pass(DT, 'till');
    // nobody else yet: back on the floor
    if (!work.duty!.nextIsClose) expect(work.behind).toBe(false);
  });

  it('looks at the customer over the counter', () => {
    begin();
    const camera = new PerspectiveCamera(60, 16 / 9);
    const ahead = (): Vector3 => {
      work.view(camera);
      return camera.getWorldDirection(new Vector3());
    };
    const wide = ahead();
    // from where the clerk stands, back over the counter into the shop
    expect(camera.position.x).toBeGreaterThan(100 + 3.5);
    expect(camera.position.y).toBeGreaterThan(1.5);
    expect(wide.x).toBeLessThan(-0.8);
    camera.aspect = 0.5;
    expect(ahead().y).toBeLessThan(wide.y);
  });

  it('tells of customers lost over an empty shelf', () => {
    begin();
    pass(150, null, () => on.tell.mock.calls.length);
    expect(on.tell.mock.calls[0][0][1]).toMatch(/^A customer left: nothing on the shelf for /);
  });
});

describe('the end of a shift', () => {
  it('pays for all of it, with a slip', () => {
    begin();
    pass(HOUR * 8 + 1, null);
    expect(work.shift).toBeNull();
    expect(shop.bank).toBe(10_400);
    expect(record.add).toHaveBeenCalledExactlyOnceWith(10_400);
    expect(sheet.slips).toEqual([[expect.anything(), 10_400]]);
    expect(on.ended).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('waits for the customer being served', () => {
    begin();
    pass(60, 'till', () => work.duty!.atTill);
    work.use();
    pass(HOUR * 8, 'till');
    expect(work.shift?.over).toBe(true);
    sheet.finish(true);
    pass(DT, 'till');
    expect([work.shift, shop.bank]).toEqual([null, 10_550]);
  });

  it('comes at once for someone who walks out, with the hours worked', () => {
    begin();
    pass(HOUR, 'drinks');
    pass(DT, null, undefined, null);
    expect(work.shift).toBeNull();
    expect(sheet.slips).toHaveLength(0);
    expect(on.ended).toHaveBeenCalledExactlyOnceWith(false);
    expect(on.tell).toHaveBeenLastCalledWith(expect.arrayContaining([expect.stringMatching(/^Shift over: ¥1,\d{3} paid/)]));
  });
});

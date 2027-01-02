// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BagApp } from '../src/bagApp';
import { element } from '../src/dom';
import { STORE_JOB } from '../src/jobs';
import { JobsApp } from '../src/jobsApp';
import { Phone } from '../src/phone';
import { Shift } from '../src/shift';
import { Shop } from '../src/shop';
import type { StoreSite } from '../src/world';
import { pageBody } from './canvas.fixture';

const sites: StoreSite[] = Array.from({ length: 9 }, (_, i) => ({ kind: 'konbini', name: `店${i}`, x: 100 * (9 - i), z: 0, yaw: 0 }));
const text = (): string => (element('phone-screen').textContent ?? '').replace(/\s+/g, ' ').trim();
const buttons = (): HTMLButtonElement[] => [...element('phone-screen').querySelectorAll('button')];
const rows = (): HTMLButtonElement[] => buttons().filter((b) => b.textContent!.includes('an hour'));

let shift: Shift | null;
let player: { x: number; z: number };
let goTo: ReturnType<typeof vi.fn<(site: StoreSite) => void>>;
let phone: Phone;
beforeEach(() => {
  document.body.innerHTML = pageBody();
  [shift, player, goTo] = [null, { x: 0, z: 0 }, vi.fn()];
  const shop = new Shop(() => ({ getItem: () => null, setItem: () => {} }));
  shop.earn(11_750);
  const app = new JobsApp(
    sites,
    shop,
    { shifts: 2, earned: 15_780 },
    {
      player: () => player,
      whereabouts: () => 'Kabukicho',
      shift: () => shift,
      goTo,
    },
  );
  const bag = new BagApp(shop);
  phone = new Phone([app, bag], bag, shop, {
    opening: vi.fn(),
    closed: vi.fn(),
    time: () => 'day',
    place: () => ['新宿', 'Shinjuku', '新宿'],
  });
  phone.takeOut();
});
const open = (): void =>
  buttons()
    .find((b) => b.textContent!.includes('Jobs'))!
    .click();

describe('the Jobs app', () => {
  it('tells what is at the bank and what was worked, and the six nearest stores', () => {
    open();
    expect(text()).toContain('¥11,750');
    expect(text()).toContain('Shifts worked2');
    expect(text()).toContain('¥15,780');
    expect(rows().map((row) => row.textContent!.slice(0, 2))).toEqual(['店8', '店7', '店6', '店5', '店4', '店3']);
    expect(rows()[0].textContent).toContain('Kabukicho · from ¥1,300 an hour');
    expect(rows()[0].textContent).toContain('100\u00a0m');
    // which are not where they were, on a train
    player.x = 50;
    phone.update();
    expect(rows()[0].textContent).toContain('50\u00a0m');
  });

  it('leads to one of them', () => {
    open();
    rows()[1].click();
    expect(phone.isOpen).toBe(false);
    expect(goTo).toHaveBeenCalledExactlyOnceWith(sites[7]);
  });

  it('has nothing to offer on a shift', () => {
    shift = new Shift(STORE_JOB, STORE_JOB.hours[0]);
    open();
    expect(rows()).toHaveLength(0);
    expect(text()).toContain('You are on a shift.');
  });
});

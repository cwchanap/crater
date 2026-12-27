// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APARTMENTS, LAYOUTS, type Apartment } from '../src/apartments';
import { element } from '../src/dom';
import { floorPlan } from '../src/floorPlan';
import { Homes } from '../src/homes';
import { LeasePanel } from '../src/leasePanel';
import { Shop } from '../src/shop';
import { pageBody } from './canvas.fixture';

const [cheap] = APARTMENTS;
const storage = () => ({ getItem: () => null, setItem: () => {} });
const text = (id: string): string => (element(id).textContent ?? '').replace(/\s+/g, ' ').trim();
const go = (): HTMLButtonElement => element<HTMLButtonElement>('lease-go');

let shop: Shop;
let panel: LeasePanel;
let on: Record<'opening' | 'closed' | 'paid', ReturnType<typeof vi.fn<() => void>>> & {
  enter: ReturnType<typeof vi.fn<(home: Apartment) => void>>;
};

beforeEach(() => {
  document.body.innerHTML = pageBody();
  shop = new Shop(storage);
  on = { opening: vi.fn<() => void>(), closed: vi.fn<() => void>(), paid: vi.fn<() => void>(), enter: vi.fn<(home: Apartment) => void>() };
  panel = new LeasePanel(new Homes(APARTMENTS, shop, storage), shop, on);
});

describe('the sheet', () => {
  it('says what the apartment is like and what it costs', () => {
    expect(panel.open).toBe(false);
    panel.show(cheap);
    expect([panel.open, on.opening.mock.calls.length]).toEqual([true, 1]);
    expect(text('lease-title')).toBe('歌舞伎町ハイツ 1303Kabukicho Heights, apartment 1303');
    for (const said of ['¥98,000', '1R studio, 26 m²', '13th', 'The neon of Kabukicho']) expect(text('lease-body')).toContain(said);
    expect(element('lease-body').querySelector('.plan svg')).not.toBeNull();
  });

  it('sends whoever is short of money to work', () => {
    panel.show(cheap);
    expect(go().disabled).toBe(true);
    expect(text('lease-note')).toContain('You have ¥5,000. Convenience stores are hiring, and their cash machines pay out your wages.');
    expect(document.activeElement).toBe(element('lease-close'));
    element('lease-close').click();
    expect([panel.open, on.closed.mock.calls.length]).toEqual([false, 1]);
  });

  it('takes the rent, and then leads up to the apartment', () => {
    shop.earn(300_000);
    shop.withdraw(300_000);
    panel.show(cheap);
    expect([text('lease-note'), text('lease-go')]).toEqual(['お財布 Purse¥305,000', '契約するRent for ¥98,000']);
    go().click();
    expect([shop.purse, on.paid.mock.calls.length, on.enter.mock.calls.length]).toEqual([207_000, 1, 0]);
    expect(text('lease-note')).toContain('It is yours');
    expect([text('lease-go'), document.activeElement]).toEqual(['部屋に入るGo up', go()]);
    go().click();
    expect([shop.purse, panel.open, on.enter.mock.calls]).toEqual([207_000, false, [[cheap]]]);
  });

  it('closes on E, and on a press beside it', () => {
    panel.show(cheap);
    const dialog = element<HTMLDialogElement>('lease');
    dialog.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
    expect(panel.open).toBe(false);
    panel.show(cheap);
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(panel.open).toBe(false);
  });
});

it('draws a plan of every layout with its window at the top and its door at the bottom', () => {
  for (const layout of Object.values(LAYOUTS)) {
    const holder = document.createElement('div');
    holder.innerHTML = floorPlan(layout);
    const [width, depth] = layout.size;
    const rects = [...holder.querySelectorAll('rect')].slice(1);
    expect(rects.length).toBeGreaterThan(4);
    for (const rect of rects) {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)));
      expect(x > -0.02 && y > -0.02 && x + w < width + 0.02 && y + h < depth + 0.02).toBe(true);
    }
    // the bathroom is on the right of someone who looks at the window, as it is in the room
    const bath = rects.find((rect) => rect.getAttribute('fill') === '#cfe3ea')!;
    expect(Number(bath.getAttribute('x'))).toBeGreaterThan(width / 2 - 0.9);
    expect(holder.textContent).toContain('玄関');
  }
});

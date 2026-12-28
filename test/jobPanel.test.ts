// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { JobPanel } from '../src/jobPanel';
import { STORE_JOB } from '../src/jobs';
import { Sale } from '../src/sale';
import { HOUR, Shift } from '../src/shift';
import { pageBody } from './canvas.fixture';

const dialog = (): HTMLDialogElement => element<HTMLDialogElement>('job');
const text = (id = 'job'): string => (element(id).textContent ?? '').replace(/\s+/g, ' ').trim();
const go = (): HTMLButtonElement => element<HTMLButtonElement>('job-go');
const button = (words: string): HTMLButtonElement => {
  const all = [...dialog().querySelectorAll('button')];
  // by its label first: ¥5 is in the words on the ¥5,000 note too
  const labelled = all.find((b) => b.ariaLabel === words || b.getAttribute('aria-label') === words);
  const found = labelled ?? all.find((b) => b.textContent!.includes(words));
  if (!found) throw new Error(`no button "${words}"`);
  return found;
};
/** Random numbers in turn, the first of which decides between card and cash. */
const rolls =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;

let on: {
  opening: ReturnType<typeof vi.fn<() => void>>;
  closed: ReturnType<typeof vi.fn<() => void>>;
  sound: ReturnType<typeof vi.fn<(cue: 'scan' | 'coin' | 'pay' | 'drawer' | 'click') => void>>;
};
let panel: JobPanel;
beforeEach(() => {
  document.body.innerHTML = pageBody();
  on = { opening: vi.fn(), closed: vi.fn(), sound: vi.fn() };
  panel = new JobPanel(on);
});

describe('the offer', () => {
  it('starts the hours chosen, with the keyboard on the button', () => {
    const start = vi.fn();
    panel.offer(STORE_JOB, start);
    expect([panel.open, dialog().open, document.activeElement]).toEqual([true, true, go()]);
    expect(on.opening).toHaveBeenCalledOnce();
    expect(text()).toContain('¥10,400');
    button('Night').click();
    expect(text()).toContain('¥13,000');
    expect(button('Night').getAttribute('aria-pressed')).toBe('true');
    expect(button('Day').getAttribute('aria-pressed')).toBe('false');
    expect(start).not.toHaveBeenCalled();
    go().click();
    expect(start).toHaveBeenCalledExactlyOnceWith(STORE_JOB.hours[1]);
    expect([panel.open, dialog().open]).toEqual([false, false]);
    expect(on.closed).toHaveBeenCalledOnce();
  });

  it('starts nothing when it is only closed', () => {
    const start = vi.fn();
    panel.offer(STORE_JOB, start);
    element('job-close').click();
    expect(panel.open).toBe(false);
    expect(start).not.toHaveBeenCalled();
  });
});

describe('the till', () => {
  it('takes payment once all that was asked for is scanned, and nothing else', () => {
    const end = vi.fn();
    panel.till(new Sale(['green-tea', 'milk'], 'fried-chicken', rolls(0)), end);
    expect(text()).toContain('And fried chicken, please.');
    expect([text('job-note'), go().disabled]).toEqual(['3 still to go¥0', true]);
    button('Green tea').click();
    button('Milk').click();
    expect(text('job-note')).toBe('1 still to go¥311');
    button('Fried chicken').click();
    button('Hot coffee').click();
    expect([text('job-note'), go().disabled]).toEqual(['They did not ask for all of that¥691', true]);
    button('Hot coffee').click();
    expect([text('job-note'), go().disabled]).toEqual(['That is all they wanted¥551', false]);
    expect(button('Milk').getAttribute('aria-pressed')).toBe('true');
    expect(button('Hot coffee').getAttribute('aria-pressed')).toBe('false');
    // this one pays by card: that is that
    go().click();
    expect(end).toHaveBeenCalledExactlyOnceWith(true);
    expect(on.sound.mock.calls.flat()).toEqual(['scan', 'scan', 'scan', 'scan', 'scan', 'pay']);
  });

  it('gives change from the drawer, to the yen', () => {
    const end = vi.fn();
    panel.till(new Sale(['green-tea', 'milk'], null, rolls(0.9, 0)), end);
    expect(text()).toContain('Just these, please.');
    button('Green tea').click();
    button('Milk').click();
    go().click();
    expect(end).not.toHaveBeenCalled();
    expect(on.opening).toHaveBeenCalledOnce();
    expect(on.sound).toHaveBeenLastCalledWith('drawer');
    expect(text()).toContain('Out of ¥1,000, please.');
    expect([text('job-note'), go().disabled]).toEqual(['On the tray¥0', true]);
    on.sound.mockClear();
    button('Tray, empty').click();
    expect(on.sound).not.toHaveBeenCalled();
    button('¥1,000').click();
    expect(text('job-note')).toBe('On the tray¥1,000, too much');
    // the tray puts it all back
    button('Tray with ¥1,000. Put it all back.').click();
    expect(on.sound.mock.calls.flat()).toEqual(['click', 'click']);
    expect(button('Tray, empty').textContent).toContain('goes on this tray');
    for (const coin of [500, 100, 50, 10, 10, 10, 5, 1, 1, 1, 1]) button(`¥${coin}`).click();
    expect(on.sound.mock.calls.flat().filter((cue) => cue === 'coin')).toHaveLength(11);
    expect([text('job-note'), go().disabled]).toEqual(['On the tray¥689', false]);
    expect(button('Tray with ¥689. Put it all back.').textContent).toBe('5001005010×351×4');
    go().click();
    expect(end).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('is as it was left for whoever comes back to it', () => {
    const sale = new Sale(['green-tea'], null, rolls(0.9, 0));
    const end = vi.fn();
    panel.till(sale, end);
    button('Green tea').click();
    element('job-close').click();
    expect(end).toHaveBeenLastCalledWith(false);
    panel.till(sale, end);
    expect(go().disabled).toBe(false);
    go().click();
    button('¥500').click();
    panel.close();
    expect(end).toHaveBeenLastCalledWith(false);
    panel.till(sale, end);
    expect(text('job-title')).toBe('おつりChange');
    expect(text('job-note')).toBe('On the tray¥500');
  });
});

it('the pay slip says how the money came together', () => {
  const shift = new Shift(STORE_JOB, STORE_JOB.hours[0]);
  shift.update(HOUR * 8);
  shift.serve(true);
  shift.serve(false);
  panel.slip(shift, 20_000);
  expect(text()).toContain('¥10,550');
  expect(text()).toContain('8 hours at ¥1,300¥10,400');
  expect(text()).toContain('1 of 2 customers without a long wait¥150');
  expect(text()).toContain('In your bank account¥20,000');
  go().click();
  expect(panel.open).toBe(false);
});

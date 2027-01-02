// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { startLanguage } from '../src/language';
import { Notices } from '../src/notices';
import { pageBody } from './canvas.fixture';

const use = vi.fn<() => void>();
let notices: Notices;

beforeEach(() => {
  document.body.innerHTML = pageBody();
  use.mockClear();
  notices = new Notices(use);
});
afterEach(() => void vi.useRealTimers());

it('says what E does here, and does it when pressed', () => {
  notices.offer(['乗る', 'Ride', '搭乘']);
  expect([element('use').hidden, element('use-words').textContent]).toEqual([false, 'Ride']);
  element('use').dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
  expect(use).toHaveBeenCalledOnce();
  notices.offer(null);
  expect(element('use').hidden).toBe(true);
});

it('tells what happened for a while, the last thing the longest', () => {
  vi.useFakeTimers();
  const shown = (): boolean => element('toast').classList.contains('shown');
  notices.tell(['一', 'One', '一']);
  vi.advanceTimersByTime(3000);
  notices.tell(['二', 'Two', '二']);
  vi.advanceTimersByTime(3000);
  expect([shown(), element('toast').textContent]).toEqual([true, 'Two']);
  vi.advanceTimersByTime(1000);
  expect(shown()).toBe(false);
});

it('tells it in another language once that is picked, and no longer for it', () => {
  vi.useFakeTimers();
  startLanguage(() => ({ getItem: () => 'en', setItem: () => {} }));
  const pick = (lang: string): void => document.querySelector<HTMLElement>(`.languages button[lang="${lang}"]`)!.click();
  notices.tell(['借りました', 'Rented', '已租借']);
  vi.advanceTimersByTime(3000);
  pick('zh-Hant');
  expect([notices.telling, element('toast').textContent]).toEqual([true, '已租借']);
  vi.advanceTimersByTime(600);
  expect(notices.telling).toBe(false);
  pick('en');
});

it('knows whether it is telling something', () => {
  vi.useFakeTimers();
  expect(notices.telling).toBe(false);
  notices.tell(['一', 'One', '一']);
  expect(notices.telling).toBe(true);
  vi.advanceTimersByTime(4000);
  expect(notices.telling).toBe(false);
});

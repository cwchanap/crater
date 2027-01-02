// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { showStart } from '../src/startButtons';
import { pageBody } from './canvas.fixture';

const on = { enter: vi.fn<() => void>(), startOver: vi.fn<() => void>() };
const shown = (): string[] => ['start', 'start-over', 'sure'].filter((id) => !element(id).hidden);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = pageBody();
  vi.clearAllMocks();
});

afterEach(() => void vi.useRealTimers());

it('a first walk has only the way in', () => {
  expect(shown()).toEqual([]);
  showStart(null, on);
  expect(shown()).toEqual(['start']);
  expect(element('start').textContent).toContain('Start walking');
  expect(document.activeElement).toBe(element('start'));
  element('start').click();
  expect(on.enter).toHaveBeenCalledOnce();
});

it('a later one goes on, or starts over once that is said twice', () => {
  showStart(['原宿', 'Harajuku', '原宿'], on);
  expect(shown()).toEqual(['start', 'start-over']);
  expect(element('start').textContent).toBe('Continue at Harajuku');
  element('start-over').click();
  expect(shown()).toEqual(['sure']);
  // Enter once more is not to erase anything
  expect(document.activeElement).toBe(element('sure-no'));
  vi.advanceTimersByTime(500);
  element('sure-no').click();
  expect(shown()).toEqual(['start', 'start-over']);
  expect(document.activeElement).toBe(element('start-over'));
  expect(on.startOver).not.toHaveBeenCalled();
  // Esc is a no too
  element('start-over').click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(shown()).toEqual(['start', 'start-over']);
  expect(document.activeElement).toBe(element('start-over'));
  element('start-over').click();
  // a double tap does not say it twice, however soon it is asked again
  vi.advanceTimersByTime(200);
  element('sure-yes').click();
  expect(on.startOver).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  element('sure-yes').click();
  expect(on.startOver).toHaveBeenCalledOnce();
  expect(on.enter).not.toHaveBeenCalled();
});

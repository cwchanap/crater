// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { showStart } from '../src/startButtons';
import { pageBody } from './canvas.fixture';

const on = { enter: vi.fn<() => void>(), startOver: vi.fn<() => void>() };
const shown = (): string[] => ['start', 'start-over', 'sure'].filter((id) => !element(id).hidden);

beforeEach(() => {
  document.body.innerHTML = pageBody();
  vi.clearAllMocks();
});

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
  showStart('Harajuku', on);
  expect(shown()).toEqual(['start', 'start-over']);
  expect(element('start').textContent).toBe('つづきからContinue at Harajuku');
  element('start-over').click();
  expect(shown()).toEqual(['sure']);
  // Enter once more is not to erase anything
  expect(document.activeElement).toBe(element('sure-no'));
  element('sure-no').click();
  expect(shown()).toEqual(['start', 'start-over']);
  expect(document.activeElement).toBe(element('start-over'));
  expect(on.startOver).not.toHaveBeenCalled();
  element('start-over').click();
  element('sure-yes').click();
  expect(on.startOver).toHaveBeenCalledOnce();
  expect(on.enter).not.toHaveBeenCalled();
});

// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { SettingsPanel } from '../src/settingsPanel';
import { pageBody } from './canvas.fixture';

const [opening, closed] = [vi.fn(), vi.fn()];
let panel: SettingsPanel;

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = pageBody();
  panel = new SettingsPanel({ opening, closed });
});

it('take the controls over while they are open, and give them back once', () => {
  expect(panel.open).toBe(false);
  panel.show();
  panel.show();
  expect(panel.open).toBe(true);
  expect(opening).toHaveBeenCalledOnce();
  expect(closed).not.toHaveBeenCalled();
  element('settings-close').click();
  expect(panel.open).toBe(false);
  expect(closed).toHaveBeenCalledOnce();
});

it('have the sound, which the map has no longer', () => {
  expect(element('sound').closest('dialog')!.id).toBe('settings');
  expect(element('places').querySelector('#sound')).toBeNull();
});

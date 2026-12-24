// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { element, make } from '../src/dom';
import { pageBody } from './canvas.fixture';

beforeEach(() => {
  document.body.innerHTML = pageBody();
});

describe('the parts of the page', () => {
  it('are found by id, and a missing one is named', () => {
    expect(element('minimap').tagName).toBe('CANVAS');
    expect(() => element('nope')).toThrow('missing #nope');
  });

  it('are made with their properties and children, text taken as text', () => {
    const inner = make('b', { textContent: '1' });
    const button = make('button', { type: 'button', className: 'number' }, inner, '<i>Gate</i>');
    expect([button.tagName, button.type, button.className]).toEqual(['BUTTON', 'button', 'number']);
    expect([...button.childNodes]).toEqual([inner, expect.objectContaining({ textContent: '<i>Gate</i>' })]);
    expect(button.querySelector('i')).toBeNull();
  });
});

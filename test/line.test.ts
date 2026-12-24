// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildLine, fillLine } from '../src/line';
import type { District } from '../src/world';

const district = (id: string, code: string, name: string, nameJa: string): District => ({ id, code, name, nameJa, box: [0, 0, 1, 1] });
const DISTRICTS = [
  district('north', 'SJ', 'Shinjuku', '新宿'),
  district('middle', 'HR', 'Harajuku', '原宿'),
  district('south', 'SB', 'Shibuya', '渋谷'),
];

const lit = (line: HTMLElement): boolean[] => [...line.querySelectorAll('.stop')].map((stop) => stop.classList.contains('on'));
const style = (line: HTMLElement): string[] => ['--done', '--stops'].map((name) => line.style.getPropertyValue(name));

describe('a line through the city', () => {
  it('has a stop for each district in their order, with its code and both its names', () => {
    const line = document.createElement('div');
    const stops = buildLine(line, DISTRICTS, 'div');
    expect([...line.children]).toEqual(stops);
    expect(stops.map((stop) => [stop.tagName, stop.className.split(' ')[0]])).toEqual(Array(3).fill(['DIV', 'stop']));
    expect(stops.map((stop) => [...stop.children].map((part) => part.textContent))).toEqual([
      ['SJ', '新宿', 'Shinjuku'],
      ['HR', '原宿', 'Harajuku'],
      ['SB', '渋谷', 'Shibuya'],
    ]);
    expect(stops[0].querySelector('span')!.lang).toBe('ja');
  });

  it('takes the place of what was there, filled all the way', () => {
    const line = document.createElement('div');
    buildLine(line, DISTRICTS, 'div');
    const stops = buildLine(line, DISTRICTS.slice(0, 2), 'button');
    expect([...line.children]).toEqual(stops);
    expect(stops.map((stop) => stop.tagName)).toEqual(['BUTTON', 'BUTTON']);
    expect(lit(line)).toEqual([true, true]);
    expect(style(line)).toEqual(['1', '2']);
  });

  it('lights each stop once it is filled that far', () => {
    const line = document.createElement('div');
    buildLine(line, DISTRICTS, 'div');
    const filled = (done: number): boolean[] => {
      fillLine(line, done);
      return lit(line);
    };
    expect(filled(0)).toEqual([true, false, false]);
    expect(filled(0.49)).toEqual([true, false, false]);
    expect(filled(0.5)).toEqual([true, true, false]);
    expect(filled(0.92)).toEqual([true, true, false]);
    expect(filled(1)).toEqual([true, true, true]);
    expect(filled(0.25)).toEqual([true, false, false]);
    expect(style(line)).toEqual(['0.25', '3']);
  });
});

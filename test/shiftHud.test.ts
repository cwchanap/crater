// @vitest-environment happy-dom
import { PerspectiveCamera } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { element } from '../src/dom';
import { STORE_JOB } from '../src/jobs';
import { HOUR, Shift } from '../src/shift';
import { ShiftHud, type Mark } from '../src/shiftHud';
import { pageBody } from './canvas.fixture';

const text = (id: string): string => element(id).textContent!.trim();
const marks = (): HTMLElement[] => [...element('marks').children] as HTMLElement[];
const mark = (x: number, y: number, z: number, urgent = false): Mark => ({ words: ['補充', 'Crate: drinks'], urgent, x, y, z });

let hud: ShiftHud;
let camera: PerspectiveCamera;
beforeEach(() => {
  document.body.innerHTML = pageBody();
  hud = new ShiftHud();
  // at the origin, looking along -z
  camera = new PerspectiveCamera(60, 1, 0.1, 100);
});

describe('the shift at the top of the screen', () => {
  it('shows its clock, what is done of it and what it has brought in', () => {
    const shift = new Shift(STORE_JOB, STORE_JOB.hours[1]);
    shift.update(HOUR * 2);
    shift.serve(true);
    hud.update(shift, [], camera);
    expect(element('shift').hidden).toBe(false);
    expect(['shift-clock', 'shift-until', 'shift-served', 'shift-earned'].map(text)).toEqual(['0:00', 'until 6:00', '1', '¥3,400']);
    expect(element('shift-done').style.width).toBe('25.0%');
  });

  it('is gone after work, with its marks', () => {
    hud.update(new Shift(STORE_JOB, STORE_JOB.hours[0]), [mark(0, 0, -5)], camera);
    expect(marks()).toHaveLength(1);
    hud.update(null, [], camera);
    expect([element('shift').hidden, marks().length]).toEqual([true, 0]);
  });
});

describe('the marks', () => {
  const show = (...list: Mark[]) => {
    hud.update(new Shift(STORE_JOB, STORE_JOB.hours[0]), list, camera);
    return marks().map(({ dataset, style }) => [
      dataset.way,
      parseFloat(style.getPropertyValue('--x')),
      parseFloat(style.getPropertyValue('--y')),
    ]);
  };

  it('are over what they stand for', () => {
    expect(show(mark(0, 0, -5), mark(1, 1, -5, true))).toEqual([
      ['here', 50, 50],
      ['here', expect.closeTo(67.32, 1), expect.closeTo(32.68, 1)],
    ]);
    expect(marks().map((node) => node.classList.contains('urgent'))).toEqual([false, true]);
    expect(marks()[0].textContent).toBe('補充Crate: drinks');
  });

  it('stay at the edge, pointing to the side, for what is out of view or behind', () => {
    expect(show(mark(-20, 0, -5), mark(20, 0, -5), mark(-1, 0, 5), mark(1, 0, 5)).map(([way]) => way)).toEqual([
      'left',
      'right',
      'left',
      'right',
    ]);
    // neither at the very top nor at the bottom, where the controls are
    const [[, , high], [, , low]] = show(mark(0, 20, -5), mark(0, -20, -5));
    expect(high).toBeGreaterThanOrEqual(20);
    expect(low).toBeLessThan(75);
  });

  it('make way for the bar of the shift, and for one another', () => {
    const at = (node: Element, x: number, y: number, width: number, height: number) => {
      node.getBoundingClientRect = () => new DOMRect(x, y, width, height);
    };
    show(mark(-1, 0, 5), mark(-2, 0, 5), mark(1, 0, 5));
    at(element('shift'), 10, 120, 200, 40);
    const [first, second, third] = marks();
    at(first, 20, 110, 150, 40);
    at(second, 40, 110, 110, 40);
    at(third, 300, 110, 110, 40);
    show(mark(-1, 0, 5), mark(-2, 0, 5), mark(1, 0, 5));
    // under the bar, which ends at 160, then under the first, and the last where it was
    expect(marks().map(({ style }) => style.getPropertyValue('--down'))).toEqual(['60.0px', '110.0px', '0.0px']);
  });
});

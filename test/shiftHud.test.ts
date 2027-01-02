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
const mark = (x: number, y: number, z: number, urgent = false): Mark => ({
  words: ['箱：お飲みもの', 'Crate: drinks', '箱子：飲料'],
  urgent,
  x,
  y,
  z,
});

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
  /** For each mark: which way it points, and where its left upper corner is. */
  const show = (...list: Mark[]): [way: string | undefined, x: number, y: number][] => {
    hud.update(new Shift(STORE_JOB, STORE_JOB.hours[0]), list, camera);
    return marks().map(({ dataset, style }) => {
      const [x, y] = style.transform.match(/-?[\d.]+/g)!.map(Number);
      return [dataset.way, x, y];
    });
  };

  it('are over what they stand for', () => {
    expect(show(mark(0, 0, -5), mark(1, 1, -5, true))).toEqual([
      ['here', innerWidth / 2, innerHeight / 2 - 9],
      ['here', expect.closeTo(innerWidth * 0.6732, 0), expect.closeTo(innerHeight * 0.3268 - 9, 0)],
    ]);
    expect(marks().map((node) => node.classList.contains('urgent'))).toEqual([false, true]);
    expect(marks()[0].textContent).toBe('Crate: drinks');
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
    expect(high).toBeGreaterThan(innerHeight * 0.15);
    expect(low).toBeLessThan(innerHeight * 0.75);
  });

  it('make way for the rest of the screen, and for one another', () => {
    // over the left edge, half way down
    element('plate').getBoundingClientRect = () => new DOMRect(0, innerHeight / 2 - 30, 200, 60);
    const [[, x1, y1], [, x2, y2]] = show(mark(-1, 0, 5), mark(-2, 0, 5));
    expect([y1, y2].every((y) => y <= innerHeight / 2 - 40)).toBe(true);
    expect(Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2))).toBeGreaterThanOrEqual(10);
  });
});

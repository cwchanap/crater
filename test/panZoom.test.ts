// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PanZoom } from '../src/panZoom';

const bounds = { minX: 0, maxX: 10000, minZ: 0, maxZ: 5000 };
let canvas: HTMLCanvasElement;
let hand: PanZoom;
let change: ReturnType<typeof vi.fn<() => void>>;
let tapped: ReturnType<typeof vi.fn<(x: number, y: number) => void>>;

const pointer = (type: string, id: number, x: number, y: number, button = 0): void => {
  canvas.dispatchEvent(Object.assign(new PointerEvent(type, { pointerId: id, button }), { offsetX: x, offsetY: y }));
};
/** Lifts a finger as a browser has it, which makes a click of it, also after a drag. */
const lift = (id: number, x: number, y: number): void => {
  pointer('pointerup', id, x, y);
  pointer('click', id, x, y);
};
const wheel = (deltaY: number, x: number, y: number, more: WheelEventInit = {}): WheelEvent => {
  const event = Object.assign(new WheelEvent('wheel', { deltaY, cancelable: true, ...more }), { offsetX: x, offsetY: y });
  canvas.dispatchEvent(event);
  return event;
};
/** What is at a point of the canvas. */
const under = (x: number, y: number): [number, number] => {
  const { view } = hand;
  return [view.x + (x - 400) / view.scale, view.z + (y - 200) / view.scale];
};
const close = ([x, z]: [number, number]): unknown[] => [expect.closeTo(x), expect.closeTo(z)];

beforeEach(() => {
  canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
  change = vi.fn();
  tapped = vi.fn();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  hand = new PanZoom(canvas, bounds, { change, tap: tapped });
  hand.jump({ x: 5000, z: 2500, scale: 0.5 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a map in the hand', () => {
  it('is dragged with what is under the finger staying there', () => {
    const at = under(300, 100);
    pointer('pointerdown', 1, 300, 100);
    pointer('pointermove', 1, 350, 160);
    lift(1, 350, 160);
    expect(under(350, 160)).toEqual(close(at));
    expect(tapped).not.toHaveBeenCalled();
    // let go
    const { view } = hand;
    pointer('pointermove', 1, 500, 160);
    expect(hand.view).toBe(view);
  });

  it('takes a press that hardly strays for a tap, but not one of the right button or one taken away', () => {
    const { view } = hand;
    pointer('pointerdown', 1, 300, 100);
    pointer('pointermove', 1, 302, 101);
    // a finger trembles
    for (let i = 0; i < 10; i++) pointer('pointermove', 1, 300 + (i % 2) * 5, 101);
    pointer('pointerup', 1, 302, 101);
    // what a tap puts under the finger must not get the click
    expect(tapped).not.toHaveBeenCalled();
    pointer('click', 1, 302, 101);
    expect(tapped.mock.calls).toEqual([[302, 101]]);
    expect(hand.view).toBe(view);
    pointer('pointerdown', 1, 300, 100, 2);
    pointer('pointerup', 1, 300, 100, 2);
    pointer('pointerdown', 1, 300, 100);
    pointer('pointercancel', 1, 300, 100);
    expect(tapped).toHaveBeenCalledTimes(1);
  });

  it('forgets a drag that the map is taken away from', () => {
    pointer('pointerdown', 1, 300, 100);
    pointer('pointermove', 1, 350, 160);
    hand.letGo();
    lift(1, 350, 160);
    // or this would be the second finger of a pinch
    pointer('pointerdown', 2, 300, 100);
    lift(2, 300, 100);
    expect(tapped).toHaveBeenCalledTimes(1);
  });

  it('is pinched about the middle of two fingers, and dragged on by the one that stays', () => {
    pointer('pointerdown', 1, 300, 200);
    pointer('pointerdown', 2, 500, 200);
    const at = under(400, 200);
    pointer('pointermove', 1, 200, 200);
    pointer('pointermove', 2, 600, 200);
    expect(hand.view.scale).toBeCloseTo(1);
    expect(under(400, 200)).toEqual(close(at));
    lift(2, 600, 200);
    const held = under(200, 200);
    pointer('pointermove', 1, 240, 210);
    expect(under(240, 210)).toEqual(close(held));
    lift(1, 240, 210);
    expect(tapped).not.toHaveBeenCalled();
  });

  it('is zoomed by the wheel about the pointer, as far as it goes', () => {
    const at = under(100, 300);
    expect(wheel(-100, 100, 300).defaultPrevented).toBe(true);
    expect(hand.view.scale).toBeGreaterThan(0.55);
    expect(under(100, 300)).toEqual(close(at));
    // lines instead of pixels, and a trackpad's pinch
    const { scale } = hand.view;
    wheel(-3, 100, 300, { deltaMode: 1 });
    wheel(-3, 100, 300, { ctrlKey: true });
    expect(hand.view.scale).toBeGreaterThan(scale * 1.2);
    for (let i = 0; i < 40; i++) wheel(-300, 100, 300);
    expect(hand.view.scale).toBe(1.6);
    expect(under(100, 300)).toEqual(close(at));
    for (let i = 0; i < 40; i++) wheel(300, 100, 300);
    expect(hand.view.scale).toBe(hand.furthest);
    // all of the city, with some room
    expect(hand.furthest * 10000).toBeLessThan(800);
  });

  it('keeps some of the city in the middle', () => {
    hand.pan(-1e6, 1e6);
    expect(hand.view).toEqual({ x: 0, z: 5000, scale: 0.5 });
  });
});

describe('a glide', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  it('goes there in a moment, and adds up the presses of a button', () => {
    hand.zoom(1);
    vi.advanceTimersByTime(100);
    const { scale } = hand.view;
    expect(scale).toBeGreaterThan(0.5);
    expect(scale).toBeLessThan(0.8);
    hand.zoom(-2);
    vi.advanceTimersByTime(1000);
    expect(hand.view.scale).toBeCloseTo(0.8 / 1.6 ** 2);
    const drawn = change.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(change).toHaveBeenCalledTimes(drawn);
  });

  it('is stopped by a hand on the map', () => {
    hand.glide({ x: 9000, z: 2500, scale: 0.5 });
    vi.advanceTimersByTime(50);
    pointer('pointerdown', 1, 300, 100);
    const { x } = hand.view;
    expect(x).toBeLessThan(9000);
    vi.advanceTimersByTime(1000);
    expect(hand.view.x).toBe(x);
  });

  it('is a jump for whoever wants less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    hand.glide({ x: 9000, z: 2500, scale: 0.5 });
    expect(hand.view.x).toBe(9000);
  });
});

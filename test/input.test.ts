// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input, onPress, type Action } from '../src/input';

let canvas: HTMLCanvasElement;
let stick: HTMLElement;
let input: Input;
let onAction: ReturnType<typeof vi.fn<(action: Action) => void>>;
let onTouch: ReturnType<typeof vi.fn<() => void>>;
let lock: ReturnType<typeof vi.fn<() => Promise<void>>>;

beforeEach(() => {
  document.body.innerHTML = '<canvas tabindex="0"></canvas><div id="stick" hidden><i></i></div><button></button>';
  canvas = document.querySelector('canvas')!;
  stick = document.getElementById('stick')!;
  Object.defineProperty(canvas, 'clientWidth', { value: 1000 });
  canvas.requestPointerLock = lock = vi.fn(() => Promise.resolve());
  canvas.setPointerCapture = vi.fn();
  onAction = vi.fn();
  onTouch = vi.fn();
  input = new Input(canvas, stick, onAction, onTouch);
  input.enabled = true;
});

afterEach(() => {
  // the earlier instances keep listening on window and document
  input.enabled = false;
  Reflect.deleteProperty(document, 'pointerLockElement');
});

function down(code: string, init: KeyboardEventInit = {}, target: EventTarget = window): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}
const up = (code: string): boolean => window.dispatchEvent(new KeyboardEvent('keyup', { code }));

type Kind = 'mouse' | 'touch';
function pointer(type: string, id: number, x: number, y: number, kind: Kind = 'mouse'): PointerEvent {
  const event = new PointerEvent(type, { pointerId: id, pointerType: kind, clientX: x, clientY: y, bubbles: true, cancelable: true });
  canvas.dispatchEvent(event);
  return event;
}
const finger = (type: string, id: number, x: number, y: number): PointerEvent => pointer(type, id, x, y, 'touch');

function mouseMove(movementX: number, movementY: number): void {
  document.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY }));
}
const lockPointer = (): void => void Object.defineProperty(document, 'pointerLockElement', { value: canvas, configurable: true });

describe('walking by keyboard', () => {
  it('goes by WASD or the arrows, opposite keys cancelling', () => {
    down('KeyW');
    down('KeyD');
    expect(input.movement()).toEqual({ x: 1, y: 1, run: false });
    down('KeyS');
    expect(input.movement()).toEqual({ x: 1, y: 0, run: false });
    up('KeyS');
    up('KeyW');
    up('KeyD');
    down('ArrowDown');
    down('ArrowLeft');
    // both keys for one direction are no faster
    down('KeyA');
    expect(input.movement()).toEqual({ x: -1, y: -1, run: false });
  });

  it('runs while either Shift is held, or with run latched', () => {
    for (const code of ['ShiftLeft', 'ShiftRight']) {
      down(code);
      expect(input.movement().run).toBe(true);
      up(code);
      expect(input.movement().run).toBe(false);
    }
    input.runLatched = true;
    expect(input.movement().run).toBe(true);
  });

  it('forgets the keys when the window loses focus', () => {
    down('KeyW');
    down('Space');
    window.dispatchEvent(new Event('blur'));
    expect(input.movement().y).toBe(0);
    expect(input.takeJump()).toBe(false);
  });

  it('is deaf while off, and to browser shortcuts', () => {
    down('KeyW', { ctrlKey: true });
    down('KeyW', { metaKey: true });
    down('KeyW', { altKey: true });
    input.enabled = false;
    down('KeyW');
    down('KeyV');
    expect(input.movement().y).toBe(0);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('keeps the page from scrolling on movement keys only', () => {
    expect(down('ArrowUp').defaultPrevented).toBe(true);
    expect(down('Space').defaultPrevented).toBe(true);
    expect(down('KeyQ').defaultPrevented).toBe(false);
  });

  it('asks for the view, its lock, the time and the map once a press', () => {
    for (const code of ['KeyV', 'KeyL', 'KeyN', 'KeyM']) {
      down(code);
      down(code, { repeat: true });
    }
    expect(onAction.mock.calls).toEqual([['view'], ['lock'], ['time'], ['map']]);
  });

  it('hops once a press of Space, or of the button', () => {
    down('Space');
    expect(input.takeJump()).toBe(true);
    down('Space', { repeat: true });
    expect(input.takeJump()).toBe(false);
    input.jump();
    expect(input.takeJump()).toBe(true);
  });

  it('leaves Space and Enter to a focused button', () => {
    const button = document.querySelector('button')!;
    expect(down('Space', {}, button).defaultPrevented).toBe(false);
    down('Enter', {}, button);
    expect(input.takeJump()).toBe(false);
    // other keys still walk from there
    down('KeyW', {}, button);
    expect(input.movement().y).toBe(1);
  });
});

describe('looking with the mouse', () => {
  it('turns by dragging, once for each movement', () => {
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 110, 90);
    pointer('pointermove', 2, 500, 500);
    expect(input.takeLook()).toEqual([expect.closeTo(0.045), expect.closeTo(-0.035)]);
    expect(input.takeLook()).toEqual([0, 0]);
    // only as far as it has moved since
    pointer('pointermove', 1, 130, 70);
    expect(input.takeLook()).toEqual([expect.closeTo(0.09), expect.closeTo(-0.07)]);
    pointer('pointerup', 1, 130, 70);
    pointer('pointermove', 1, 200, 200);
    expect(input.takeLook()).toEqual([0, 0]);
    // a drag is not a click
    expect(lock).not.toHaveBeenCalled();
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1);
  });

  it('locks the pointer on a click that did not drag, unless it was cancelled', () => {
    pointer('pointerdown', 1, 100, 100);
    pointer('pointercancel', 1, 100, 100);
    expect(lock).not.toHaveBeenCalled();
    // and is over: no more looking, and a thumb's stick goes away
    pointer('pointermove', 1, 150, 100);
    expect(input.takeLook()).toEqual([0, 0]);
    finger('pointerdown', 2, 200, 500);
    finger('pointercancel', 2, 200, 500);
    expect(stick.hidden).toBe(true);
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 102, 101);
    pointer('pointerup', 1, 102, 101);
    expect(lock).toHaveBeenCalledOnce();
  });

  it('carries on when the browser refuses the lock, either way it can', async () => {
    const click = (): void => {
      pointer('pointerdown', 1, 100, 100);
      pointer('pointerup', 1, 100, 100);
    };
    let asked = 0;
    // plain functions: a mock would handle the rejection itself
    canvas.requestPointerLock = () => {
      asked++;
      return Promise.reject(new Error('sandboxed'));
    };
    click();
    // time for a rejection that nothing handles to be reported
    await new Promise((resolve) => setTimeout(resolve));
    canvas.requestPointerLock = () => {
      asked++;
      throw new Error('refused');
    };
    expect(click).not.toThrow();
    expect(asked).toBe(2);
  });

  it('follows the mouse once locked, and only then', () => {
    mouseMove(10, 10);
    expect(input.takeLook()).toEqual([0, 0]);
    lockPointer();
    mouseMove(10, -5);
    expect(input.takeLook()).toEqual([expect.closeTo(-0.024, 4), expect.closeTo(0.011, 4)]);
    // a press does not start a drag then
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 200, 100);
    expect(input.takeLook()).toEqual([0, 0]);
    input.enabled = false;
    mouseMove(10, 10);
    expect(input.takeLook()).toEqual([0, 0]);
  });

  it('ignores presses while off, and keeps the context menu away', () => {
    input.enabled = false;
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 150, 100);
    expect(input.takeLook()).toEqual([0, 0]);
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });
});

describe('Escape', () => {
  /** What the browser tells of the mouse being held by the page, or let go of. */
  const held = (by: Element | null): void => {
    Object.defineProperty(document, 'pointerLockElement', { value: by, configurable: true });
    document.dispatchEvent(new Event('pointerlockchange'));
  };

  it('opens the settings, and does not go on to close them', () => {
    expect(down('Escape').defaultPrevented).toBe(true);
    expect(onAction.mock.calls).toEqual([['settings']]);
  });

  it('does not close them either when it is held a little long', () => {
    down('Escape');
    input.enabled = false;
    expect(down('Escape', { repeat: true }).defaultPrevented).toBe(true);
    expect(down('Escape').defaultPrevented).toBe(false);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('opens them too when all the page is told is that the mouse is free again', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    held(canvas);
    expect(onAction).not.toHaveBeenCalled();
    held(null);
    held(null);
    expect(onAction.mock.calls).toEqual([['settings']]);
  });

  it('is not what freed the mouse for a dialog, or as the window was left', () => {
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    held(canvas);
    held(null);
    focus.mockReturnValue(true);
    held(canvas);
    input.enabled = false;
    held(null);
    expect(onAction).not.toHaveBeenCalled();
    focus.mockRestore();
  });
});

describe('zooming with the wheel', () => {
  const wheel = (deltaY: number, deltaMode = 0): WheelEvent => {
    const event = new WheelEvent('wheel', { deltaY, deltaMode, cancelable: true });
    canvas.dispatchEvent(event);
    return event;
  };

  it('counts pixels and lines alike, and caps a wild one', () => {
    expect(wheel(100).defaultPrevented).toBe(true);
    expect(input.takeZoom()).toBeCloseTo(1);
    wheel(-5, 1);
    expect(input.takeZoom()).toBeCloseTo(-1.5);
    wheel(100000);
    expect(input.takeZoom()).toBe(3);
    expect(input.takeZoom()).toBe(0);
  });

  it('does nothing while off', () => {
    input.enabled = false;
    wheel(100);
    expect(input.takeZoom()).toBe(0);
  });
});

describe('the thumbs on a touch screen', () => {
  /** How far the knob sits from the middle of the stick. */
  const knob = (): number[] => (stick.firstElementChild as HTMLElement).style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number);

  it('puts a stick where the left thumb lands, and walks as far as it is pushed', () => {
    finger('pointerdown', 1, 200, 500);
    expect(onTouch).toHaveBeenCalled();
    expect([stick.hidden, stick.style.left, stick.style.top]).toEqual([false, '200px', '500px']);
    finger('pointermove', 1, 228, 500);
    expect(input.movement()).toEqual({ x: 0.5, y: 0, run: false });
    finger('pointermove', 1, 200, 444);
    expect(input.movement()).toEqual({ x: 0, y: 1, run: false });
    expect(knob()).toEqual([0, expect.closeTo(-56)]);
    finger('pointerup', 1, 200, 444);
    expect(stick.hidden).toBe(true);
    expect(input.movement()).toEqual({ x: 0, y: 0, run: false });
  });

  it('runs when pushed well past the ring, the knob staying on it', () => {
    finger('pointerdown', 1, 200, 500);
    finger('pointermove', 1, 200, 600);
    expect(input.movement()).toEqual({ x: 0, y: -1, run: true });
    expect(knob()).toEqual([0, expect.closeTo(56)]);
    expect(stick.classList.contains('running')).toBe(true);
  });

  it('ignores a thumb that barely moves', () => {
    finger('pointerdown', 1, 200, 500);
    finger('pointermove', 1, 205, 498);
    expect(input.movement()).toEqual({ x: 0, y: 0, run: false });
  });

  it('looks with the right thumb, turning the way it moves, where a mouse drag pulls the view along', () => {
    finger('pointerdown', 2, 800, 300);
    expect(stick.hidden).toBe(true);
    finger('pointermove', 2, 810, 320);
    expect(input.takeLook()).toEqual([expect.closeTo(-0.065), expect.closeTo(-0.1)]);
    finger('pointerup', 2, 810, 320);
    finger('pointermove', 2, 900, 300);
    expect(input.takeLook()).toEqual([0, 0]);
  });

  it('zooms with two fingers that look: apart for closer, together for further', () => {
    finger('pointerdown', 1, 200, 500);
    // the stick is taken, so a second finger on the left looks
    finger('pointerdown', 2, 300, 300);
    finger('pointerdown', 3, 700, 300);
    finger('pointermove', 3, 800, 300);
    expect(input.takeZoom()).toBeCloseTo(-4);
    finger('pointermove', 3, 750, 300);
    expect(input.takeZoom()).toBeCloseTo(2);
    expect(input.takeLook()).toEqual([0, 0]);
    expect(stick.style.left).toBe('200px');
  });

  it('lets go of everything on release', () => {
    finger('pointerdown', 1, 200, 500);
    finger('pointermove', 1, 200, 400);
    pointer('pointerdown', 9, 600, 100);
    pointer('pointermove', 9, 640, 100);
    // a pinch, leaving zoom queued
    finger('pointerdown', 2, 700, 300);
    finger('pointerdown', 3, 800, 300);
    finger('pointermove', 3, 900, 300);
    input.jump();
    input.release();
    expect(stick.hidden).toBe(true);
    expect(input.movement()).toEqual({ x: 0, y: 0, run: false });
    expect([input.takeJump(), input.takeZoom(), input.takeLook()]).toEqual([false, 0, [0, 0]]);
    pointer('pointermove', 9, 700, 100);
    finger('pointermove', 3, 950, 300);
    expect([input.takeZoom(), input.takeLook()]).toEqual([0, [0, 0]]);
  });
});

describe('a button on screen', () => {
  let button: HTMLElement;
  let act: ReturnType<typeof vi.fn<(button: HTMLElement) => void>>;

  beforeEach(() => {
    button = document.querySelector('button')!;
    act = vi.fn();
    onPress(button, act);
  });

  it('acts as the finger lands, and not again on the click that follows', () => {
    button.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    expect(act.mock.calls).toEqual([[button]]);
    button.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('acts on Enter and Space, which reach it as a click with no pointer behind it', () => {
    button.dispatchEvent(new MouseEvent('click', { detail: 0 }));
    expect(act.mock.calls).toEqual([[button]]);
  });

  it('leaves the other buttons of a mouse alone', () => {
    button.dispatchEvent(new PointerEvent('pointerdown', { button: 2 }));
    expect(act).not.toHaveBeenCalled();
  });
});

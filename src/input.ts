/** Keyboard, mouse and touch, reduced to movement, look, zoom and a few actions. */
import { clamp } from './math';

export type Action = 'view' | 'lock' | 'time' | 'map' | 'use' | 'bag' | 'phone' | 'settings';

const MOVE_KEYS: Record<string, [x: number, y: number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const ACTION_KEYS: Record<string, Action> = {
  KeyV: 'view',
  KeyL: 'lock',
  KeyN: 'time',
  KeyM: 'map',
  KeyE: 'use',
  KeyB: 'bag',
  KeyP: 'phone',
  Escape: 'settings',
};
const STICK_RADIUS = 56;
/** Pushing the stick past its ring runs. */
const STICK_RUN = 1.45;

/** Acts as the finger lands: a second finger is sent no click while the first one holds the stick. */
export function onPress(button: HTMLElement, act: (button: HTMLElement) => void): void {
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // the browser would go on to focus what was pressed, or nothing, and take the focus from a dialog this opens
    e.preventDefault();
    act(button);
  });
  // a click with no pointer behind it is Enter or Space on the focused button
  button.addEventListener('click', (e) => {
    if (e.detail === 0) act(button);
  });
}

interface TouchPoint {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

export class Input {
  /** Off while the title screen or a panel is up. */
  enabled = false;
  runLatched = false;
  private readonly keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private zoomSteps = 0;
  private jumpQueued = false;
  private drag: { id: number; x: number; y: number; travelled: number } | null = null;
  private stick: ({ id: number } & TouchPoint) | null = null;
  private readonly lookTouches = new Map<number, TouchPoint>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly stickElement: HTMLElement,
    onAction: (action: Action) => void,
    onTouch: () => void,
  ) {
    window.addEventListener('keydown', (e) => {
      // held a little long it would close the settings that it has just opened
      if (e.code === 'Escape' && e.repeat) e.preventDefault();
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      // leave Space and Enter to a focused button
      if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLButtonElement) return;
      // Escape would go on to close the dialog it has just opened
      if (e.code in MOVE_KEYS || e.code === 'Space' || e.code === 'Escape') e.preventDefault();
      if (e.code in ACTION_KEYS && !e.repeat) onAction(ACTION_KEYS[e.code]);
      if (e.code === 'Space' && !e.repeat) this.jumpQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());
    // While the mouse is held Escape only frees it, and the page is not told of the key. Leaving the window frees it too.
    let held = false;
    document.addEventListener('pointerlockchange', () => {
      const freed = held && !document.pointerLockElement;
      held = document.pointerLockElement === canvas;
      if (freed && this.enabled && document.hasFocus()) onAction('settings');
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      if (e.pointerType === 'mouse') {
        if (document.pointerLockElement === canvas) return;
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travelled: 0 };
      } else {
        onTouch();
        const point = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
        if (e.clientX < canvas.clientWidth * 0.45 && !this.stick) this.stick = { id: e.pointerId, ...point };
        else this.lookTouches.set(e.pointerId, point);
        this.showStick();
      }
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => this.pointerMove(e));
    const end = (e: PointerEvent): void => {
      if (this.drag?.id === e.pointerId) {
        // a click that did not drag asks for mouse look
        if (e.type === 'pointerup' && this.drag.travelled < 5) this.lockPointer();
        this.drag = null;
      }
      if (this.stick?.id === e.pointerId) this.stick = null;
      this.lookTouches.delete(e.pointerId);
      this.showStick();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || !this.enabled) return;
      this.lookX -= e.movementX * 0.0024;
      this.lookY -= e.movementY * 0.0022;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.enabled) this.zoomSteps += clamp(e.deltaY * (e.deltaMode === 1 ? 0.3 : 0.01), -3, 3);
      },
      { passive: false },
    );
  }

  private lockPointer(): void {
    // sandboxed frames may refuse; drag-to-look keeps working either way
    try {
      const request: unknown = this.canvas.requestPointerLock();
      if (request instanceof Promise) request.catch(() => undefined);
    } catch {
      /* refused synchronously */
    }
  }

  private pointerMove(e: PointerEvent): void {
    if (this.drag?.id === e.pointerId) {
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.drag.travelled += Math.abs(dx) + Math.abs(dy);
      this.lookX += dx * 0.0045;
      this.lookY += dy * 0.0035;
    } else if (this.stick?.id === e.pointerId) {
      this.stick.x = e.clientX;
      this.stick.y = e.clientY;
      this.showStick();
    } else {
      const touch = this.lookTouches.get(e.pointerId);
      if (!touch) return;
      const other = [...this.lookTouches].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(touch.x - other.x, touch.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        this.zoomSteps += (before - after) * 0.04;
      } else {
        this.lookX -= (e.clientX - touch.x) * 0.0065;
        this.lookY -= (e.clientY - touch.y) * 0.005;
      }
      touch.x = e.clientX;
      touch.y = e.clientY;
    }
  }

  private showStick(): void {
    const s = this.stick;
    this.stickElement.hidden = !s;
    if (!s) return;
    this.stickElement.style.left = `${s.startX}px`;
    this.stickElement.style.top = `${s.startY}px`;
    const length = Math.hypot(s.x - s.startX, s.y - s.startY);
    const k = length > STICK_RADIUS ? STICK_RADIUS / length : 1;
    const knob = this.stickElement.firstElementChild as HTMLElement;
    knob.style.transform = `translate(${(s.x - s.startX) * k}px, ${(s.y - s.startY) * k}px)`;
    this.stickElement.classList.toggle('running', length > STICK_RADIUS * STICK_RUN);
  }

  release(): void {
    this.keys.clear();
    this.drag = null;
    this.stick = null;
    this.lookTouches.clear();
    this.jumpQueued = false;
    this.lookX = this.lookY = this.zoomSteps = 0;
    this.showStick();
  }

  movement(): { x: number; y: number; run: boolean } {
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      const k = MOVE_KEYS[code];
      if (k) {
        x += k[0];
        y += k[1];
      }
    }
    let run = this.runLatched || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (this.stick) {
      const sx = (this.stick.x - this.stick.startX) / STICK_RADIUS;
      const sy = (this.stick.startY - this.stick.y) / STICK_RADIUS;
      const length = Math.hypot(sx, sy);
      if (length > 0.12) {
        x += sx / Math.max(1, length);
        y += sy / Math.max(1, length);
        run ||= length > STICK_RUN;
      }
    }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), run };
  }

  jump(): void {
    this.jumpQueued = true;
  }

  takeJump(): boolean {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  takeLook(): [yaw: number, pitch: number] {
    const look: [number, number] = [this.lookX, this.lookY];
    this.lookX = this.lookY = 0;
    return look;
  }

  takeZoom(): number {
    const zoom = this.zoomSteps;
    this.zoomSteps = 0;
    return zoom;
  }
}

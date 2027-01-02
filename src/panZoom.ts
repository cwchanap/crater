/** Moves and zooms a north-up map by mouse, wheel, fingers and buttons. What is on the map is not its business. */
import type { Bounds } from './collision';
import { clamp, lerp } from './math';

/** The point in the middle of a map, and its scale in CSS pixels per metre. */
export interface View {
  x: number;
  z: number;
  scale: number;
}

/** The closest one gets: closer, the map's picture (half a pixel per metre) is a blur. */
const CLOSEST = 1.6;
/** Room left round the whole city, the furthest one gets. */
const ROOM = 0.6;
/** How much closer a press of the zoom button gets. */
const STEP = 1.6;
/** Pixels a finger or the mouse may stray for a press to be a tap. */
const TAP = 8;
/** ms */
const GLIDE = 320;

export class PanZoom {
  view: View = { x: 0, z: 0, scale: 0.3 };
  /** Where the glide under way ends. */
  private target: View | null = null;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  /** Where the press that may yet be a tap landed; null once it is a drag or a pinch. */
  private press: { x: number; y: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** What the map is of. After a change the view has to be set anew. */
    public bounds: Bounds,
    private readonly on: { change(): void; tap(x: number, y: number): void },
  ) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.stop();
      const at = { x: e.offsetX, y: e.offsetY };
      this.press = this.fingers.size ? null : { ...at };
      this.fingers.set(e.pointerId, at);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => this.drag(e));
    const lift = (e: PointerEvent): void => void this.fingers.delete(e.pointerId);
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    // Not as the finger lifts: the click comes after that, and would land on whatever a tap has put under the finger.
    canvas.addEventListener('click', (e) => {
      if (this.press) on.tap(e.offsetX, e.offsetY);
      this.press = null;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.stop();
        // a trackpad's pinch comes as small steps with Ctrl
        const pixels = e.deltaY * (e.deltaMode === 1 ? 30 : 1) * (e.ctrlKey ? 6 : 1);
        this.zoomAt(e.offsetX, e.offsetY, Math.exp(clamp(-pixels, -300, 300) * 0.002));
        on.change();
      },
      { passive: false },
    );
  }

  /** The view there is once a glide under way has ended. A new object whenever the map is moved. */
  get aim(): View {
    return this.target ?? this.view;
  }

  /** The scale at which the whole city is on the map. */
  get furthest(): number {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    return Math.min(CLOSEST, ROOM * Math.min(width / (maxX - minX), height / (maxZ - minZ)));
  }

  /** The nearest view to this one that is allowed: neither too close nor too far off, with some of the city in the middle. */
  allowed({ x, z, scale }: View): View {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    return { x: clamp(x, minX, maxX), z: clamp(z, minZ, maxZ), scale: clamp(scale, this.furthest, CLOSEST) };
  }

  /** Shows this view at once, or the present one again when the canvas has another size. */
  jump(view: View = this.view): void {
    this.stop();
    this.view = this.allowed(view);
    this.on.change();
  }

  glide(view: View): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return this.jump(view);
    const from = this.view;
    const to = this.allowed(view);
    const start = performance.now();
    this.target = to;
    const move = (): void => {
      // another glide, or a hand on the map, has taken over
      if (this.target !== to) return;
      const t = clamp((performance.now() - start) / GLIDE, 0, 1);
      const eased = 1 - (1 - t) ** 3;
      if (t === 1) this.target = null;
      this.view =
        t === 1
          ? to
          : {
              x: lerp(from.x, to.x, eased),
              z: lerp(from.z, to.z, eased),
              scale: from.scale * (to.scale / from.scale) ** eased,
            };
      this.on.change();
      if (t < 1) requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  }

  /** A press of a zoom button: `steps` closer, or further off if negative. */
  zoom(steps: number): void {
    const from = this.aim;
    this.glide({ ...from, scale: from.scale * STEP ** steps });
  }

  /** Moves the view by pixels. */
  pan(right: number, down: number): void {
    const { x, z, scale } = this.view;
    this.jump({ x: x + right / scale, z: z + down / scale, scale });
  }

  stop(): void {
    this.target = null;
  }

  /** Forgets the fingers too: once the map is gone they lift without it being told. */
  letGo(): void {
    this.stop();
    this.fingers.clear();
    this.press = null;
  }

  /** Zooms with what is at a point of the canvas staying there. */
  private zoomAt(x: number, y: number, factor: number): void {
    const { view, canvas } = this;
    const scale = clamp(view.scale * factor, this.furthest, CLOSEST);
    const k = 1 / view.scale - 1 / scale;
    this.view = this.allowed({ x: view.x + (x - canvas.clientWidth / 2) * k, z: view.z + (y - canvas.clientHeight / 2) * k, scale });
  }

  /** The middle of the fingers, and how far apart they are. */
  private grip(): { x: number; y: number; apart: number } {
    const [a, b = a] = this.fingers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  private drag(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (!finger) return;
    if (this.press && Math.hypot(e.offsetX - this.press.x, e.offsetY - this.press.y) <= TAP) return;
    this.press = null;
    const before = this.grip();
    finger.x = e.offsetX;
    finger.y = e.offsetY;
    const now = this.grip();
    const { x, z, scale } = this.view;
    this.view = this.allowed({ x: x - (now.x - before.x) / scale, z: z - (now.y - before.y) / scale, scale });
    if (before.apart > 0 && now.apart > 0) this.zoomAt(now.x, now.y, now.apart / before.apart);
    this.on.change();
  }
}

/** happy-dom has no 2D canvas: this stands in, recording what is drawn and where on the canvas it lands. */
import { readFileSync } from 'node:fs';
import { Matrix3, Vector2 } from 'three';
import { vi } from 'vitest';

export interface Call {
  op: string;
  args: unknown[];
  /** The canvas pixel of the call's own (x, y), after the transform; (0, 0) for calls without one. */
  at: [number, number];
  fillStyle: string;
  font: string;
  alpha: number;
  /** Of an image, the part that is drawn, if not all of it. */
  from?: number[];
}

/** Where among its arguments each call has its x. */
const POINT: Record<string, number> = {
  moveTo: 0,
  lineTo: 0,
  arc: 0,
  rect: 0,
  fillRect: 0,
  roundRect: 0,
  strokeRect: 0,
  fillText: 1,
  strokeText: 1,
  drawImage: 1,
};

export class FakeContext {
  readonly calls: Call[] = [];
  fillStyle = '#000';
  strokeStyle = '#000';
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  globalAlpha = 1;
  lineWidth = 1;
  lineJoin = 'miter';
  lineCap = 'butt';
  private matrix = new Matrix3();
  private readonly stack: { matrix: Matrix3; fillStyle: string; font: string; globalAlpha: number }[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {}

  /** The calls of one kind, in order. */
  of(op: string): Call[] {
    return this.calls.filter((c) => c.op === op);
  }

  private record(op: string, ...args: unknown[]): void {
    let at: [number, number] = [0, 0];
    const i = POINT[op];
    if (i !== undefined) {
      const point = new Vector2(args[i] as number, args[i + 1] as number).applyMatrix3(this.matrix);
      at = [point.x, point.y];
    }
    this.calls.push({ op, args, at, fillStyle: this.fillStyle, font: this.font, alpha: this.globalAlpha });
  }

  save(): void {
    const { matrix, fillStyle, font, globalAlpha } = this;
    this.stack.push({ matrix: matrix.clone(), fillStyle, font, globalAlpha });
  }
  restore(): void {
    Object.assign(this, this.stack.pop());
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.matrix.set(a, c, e, b, d, f, 0, 0, 1);
  }
  translate(x: number, y: number): void {
    this.matrix.multiply(new Matrix3().set(1, 0, x, 0, 1, y, 0, 0, 1));
  }
  rotate(angle: number): void {
    this.record('rotate', angle);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    this.matrix.multiply(new Matrix3().set(cos, -sin, 0, sin, cos, 0, 0, 0, 1));
  }
  scale(x: number, y: number): void {
    this.matrix.multiply(new Matrix3().set(x, 0, 0, 0, y, 0, 0, 0, 1));
  }
  beginPath(): void {
    this.record('beginPath');
  }
  closePath(): void {
    this.record('closePath');
  }
  clip(): void {
    this.record('clip');
  }
  fill(): void {
    this.record('fill');
  }
  stroke(): void {
    this.record('stroke');
  }
  moveTo(x: number, y: number): void {
    this.record('moveTo', x, y);
  }
  lineTo(x: number, y: number): void {
    this.record('lineTo', x, y);
  }
  arc(x: number, y: number, r: number, from: number, to: number): void {
    this.record('arc', x, y, r, from, to);
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.record('rect', x, y, w, h);
  }
  roundRect(x: number, y: number, w: number, h: number, r: number): void {
    this.record('roundRect', x, y, w, h, r);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.record('quadraticCurveTo', cx, cy, x, y);
  }
  clearRect(x: number, y: number, w: number, h: number): void {
    this.record('clearRect', x, y, w, h);
  }
  createLinearGradient(): { addColorStop(): void } {
    return { addColorStop: () => {} };
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.record('fillRect', x, y, w, h);
  }
  strokeRect(x: number, y: number, w: number, h: number): void {
    this.record('strokeRect', x, y, w, h);
  }
  drawImage(image: unknown, ...numbers: number[]): void {
    this.record('drawImage', image, ...numbers.slice(-4));
    this.calls.at(-1)!.from = numbers.slice(0, -4);
  }
  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    this.record('fillText', text, x, y, maxWidth);
  }
  strokeText(text: string, x: number, y: number): void {
    this.record('strokeText', text, x, y);
  }
  /** Latin letters 0.6 em wide, everything else 1 em. */
  measureText(text: string): { width: number } {
    const size = Number(/([\d.]+)px/.exec(this.font)?.[1]);
    return { width: [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 128 ? 0.6 : 1), 0) * size };
  }
  /** Not the drawing: each pixel's red is its number modulo 251, so that a test can tell what was read. */
  getImageData(_x: number, _y: number, width: number, height: number): { data: Uint8ClampedArray } {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) data[i * 4] = i % 251;
    return { data };
  }
}

/**
 * Gives every canvas a FakeContext until vi.restoreAllMocks(). Returns them all in the order they were asked for, and
 * the one of a canvas.
 */
export function fakeCanvas(): { all: FakeContext[]; of: (canvas: HTMLCanvasElement) => FakeContext } {
  const all: FakeContext[] = [];
  const of = (canvas: HTMLCanvasElement): FakeContext => {
    let context = all.find((c) => c.canvas === canvas);
    if (!context) all.push((context = new FakeContext(canvas)));
    return context;
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return of(this) as unknown as ReturnType<HTMLCanvasElement['getContext']>;
  });
  return { all, of };
}

/** The game's own page from index.html, without the script that would start it: what goes into document.body. */
export function pageBody(): string {
  const html = readFileSync('index.html', 'utf8');
  return html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
}

/** What a game on the phone is to the Games app and what the app gives it (docs/games.md), and what the games share. */
import type { Words } from '../notices';

/** One figure over the board. */
export type Stat = readonly [label: string, value: string];

export interface Result {
  readonly won: boolean;
  readonly words: Words;
  /** What came of it, in a line. */
  readonly line: string;
}

/** What a running game may use of the page round it. */
export interface Stage {
  /** Where the board goes. It has a size of its own, and changes it when the phone turns. */
  readonly field: HTMLElement;
  /** Under the board, or beside it with the phone on its side. Empty takes no room. */
  readonly controls: HTMLElement;
  stats(...stats: Stat[]): void;
  /** A line over the board for a moment. */
  tell(words: Words): void;
  /** What the player has come to so far, for the best. Told as it comes, it is kept even if the game is never finished. */
  score(score: number): void;
  over(result: Result): void;
}

/** A game being played. The app stops calling it while the phone is away. */
export interface Play {
  frame?(ms: number): void;
  /** Whether the key was one of the game's. `held` is for one that repeats, being held down. */
  key?(code: string, held: boolean): boolean;
}

export interface Choice {
  readonly label: string;
  readonly small?: string;
  readonly locked?: boolean;
}

export interface MiniGame {
  readonly id: string;
  readonly names: Words;
  readonly colour: string;
  /** An SVG picture, 160 by 104. */
  readonly cover: string;
  /** How it is played, by touch and with keys. */
  readonly how: string;
  readonly keys: string;
  /** What the best is called and how it is written. `lower` is for times, `each` for a best of each choice. */
  readonly record: { readonly label: string; show(best: number): string; readonly lower?: boolean; readonly each?: boolean };
  /** What there is to choose from before it starts. `best` gives what is on record, for one choice where each has its own. */
  choices?(best: (choice: number) => number | undefined): Choice[];
  /** Where the choices are levels, one after the other: what the button for the next one says. */
  readonly next?: Words;
  play(stage: Stage, choice: number): Play;
}

/** So many of a thing, in words. */
export const count = (n: number, thing: string): string => `${n} ${thing}${n === 1 ? '' : 's'}`;

export type Random = () => number;
export const pick = <T>(from: readonly T[], random: Random): T => from[Math.floor(random() * from.length)];
export function shuffled<T>(from: readonly T[], random: Random): T[] {
  const list = [...from];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export type Way = 'left' | 'right' | 'up' | 'down';
export const STEP: Record<Way, readonly [x: number, y: number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const WAYS: Record<string, Way> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
};
export const wayOf = (code: string): Way | undefined => WAYS[code];

/** Calls `swiped` each time a finger or the mouse has gone `far` px one way, or only `once` until it is lifted. */
export function onSwipe(node: HTMLElement, far: number, swiped: (way: Way) => void, once = false): void {
  let from: { x: number; y: number } | null = null;
  node.addEventListener('pointerdown', (e) => {
    from = { x: e.clientX, y: e.clientY };
    node.setPointerCapture(e.pointerId);
  });
  node.addEventListener('pointermove', (e) => {
    if (!from) return;
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    if (Math.max(Math.abs(x), Math.abs(y)) < far) return;
    from = once ? null : { x: e.clientX, y: e.clientY };
    swiped(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
  });
  for (const end of ['pointerup', 'pointercancel']) node.addEventListener(end, () => (from = null));
}

/** A canvas in `parent`; `begin` clears it at its present size and gives that in CSS px. */
export function canvasIn(parent: HTMLElement): { node: HTMLCanvasElement; begin(): { g: CanvasRenderingContext2D; w: number; h: number } } {
  const node = document.createElement('canvas');
  parent.append(node);
  const g = node.getContext('2d')!;
  return {
    node,
    begin() {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const [w, h] = [node.clientWidth, node.clientHeight];
      if (node.width !== Math.round(w * scale) || node.height !== Math.round(h * scale)) {
        node.width = Math.round(w * scale);
        node.height = Math.round(h * scale);
      }
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, w, h);
      return { g, w, h };
    },
  };
}

/** A match-three board on the screen: its pieces, how they move, and the finger or keys that swap them. */
import { make } from '../dom';
import type { Cleared, MatchBoard, Piece } from './matchThree';
import { STEP, wayOf, type Way } from './miniGame';

const MS = { swap: 170, clear: 210, fall: 300 };
/** ms without a move until one is shown. */
const HINT = 6000;

export class MatchView {
  readonly node: HTMLElement;
  private readonly tiles = new Map<number, HTMLElement>();
  private readonly cursor = make('i', { className: 'cursor' });
  private phase: 'idle' | 'swap' | 'back' | 'clear' | 'fall' = 'idle';
  private wait = 0;
  private idle = 0;
  private swapped: number[] = [];
  private chain = 0;
  private picked: Piece | null = null;
  private at = 0;
  private done = false;

  constructor(
    private readonly board: MatchBoard,
    private readonly art: (piece: Piece) => string,
    private readonly on: { swapped?(): void; cleared(cleared: Cleared, chain: number): void; settled?(): void },
  ) {
    this.node = make('div', { className: 'match' }, this.cursor);
    this.node.style.setProperty('--columns', String(board.columns));
    this.node.style.setProperty('--rows', String(board.rows));
    this.at = Math.floor(board.rows / 2) * board.columns + Math.floor(board.columns / 2);
    this.place();
  }

  get busy(): boolean {
    return this.phase !== 'idle';
  }

  stop(): void {
    this.done = true;
  }

  frame(ms: number): void {
    if (this.phase === 'idle') {
      if (this.done) return;
      this.idle += ms;
      if (this.idle > HINT) {
        this.idle = -HINT;
        for (const cell of this.board.move() ?? []) this.wiggle(cell);
      }
      return;
    }
    this.wait -= ms;
    if (this.wait > 0) return;
    if (this.phase === 'back') {
      this.board.exchange(this.swapped[0], this.swapped[1]);
      this.place();
      this.phase = 'idle';
    } else if (this.phase === 'swap' || (this.phase === 'fall' && this.board.matched)) {
      const cleared = this.board.clear(this.phase === 'swap' ? this.swapped : []);
      for (const { piece } of cleared.gone) this.tiles.get(piece.id)?.classList.add('gone');
      this.place();
      this.on.cleared(cleared, ++this.chain);
      this.turn('clear');
    } else if (this.phase === 'clear') {
      for (const [id, tile] of this.tiles)
        if (tile.classList.contains('gone')) {
          tile.remove();
          this.tiles.delete(id);
        }
      this.place(this.board.fall());
      this.turn('fall');
    } else {
      if (!this.board.move()) {
        this.board.shuffle();
        this.place();
      }
      this.phase = 'idle';
      this.chain = 0;
      this.on.settled?.();
    }
  }

  key(code: string, held: boolean): boolean {
    const way = wayOf(code);
    if (way) {
      this.node.classList.add('keys');
      const { pickedAt } = this;
      const to = this.beside(pickedAt ?? this.at, way);
      if (to === null) return true;
      if (pickedAt === null) this.at = to;
      else this.try(pickedAt, (this.at = to));
    } else if (code !== 'Enter' && code !== 'Space') return false;
    else if (!held) this.pick(this.pickedAt === null ? this.at : null);
    this.point();
    return true;
  }

  private beside(cell: number, way: Way): number | null {
    const [x, y] = [(cell % this.board.columns) + STEP[way][0], Math.floor(cell / this.board.columns) + STEP[way][1]];
    return x < 0 || y < 0 || x >= this.board.columns || y >= this.board.rows ? null : y * this.board.columns + x;
  }

  private point(): void {
    this.cursor.style.transform = this.spot(this.at);
    this.cursor.classList.toggle('on', this.pickedAt !== null);
  }

  /** Where the picked piece is now: it may have fallen since, or gone. */
  private get pickedAt(): number | null {
    const cell = this.picked ? this.board.cells.indexOf(this.picked) : -1;
    return cell < 0 ? null : cell;
  }

  private pick(cell: number | null): void {
    this.picked = cell === null ? null : this.board.cells[cell];
    for (const [id, node] of this.tiles) node.classList.toggle('picked', id === this.picked?.id);
  }

  private try(a: number, b: number): void {
    this.pick(null);
    if (this.busy || this.done || !this.board.next(a, b)) return;
    this.idle = 0;
    this.board.exchange(a, b);
    this.swapped = [b, a];
    this.place();
    const good = this.board.matched;
    if (good) this.on.swapped?.();
    this.turn(good ? 'swap' : 'back');
  }

  private turn(phase: 'swap' | 'back' | 'clear' | 'fall'): void {
    this.phase = phase;
    this.wait = MS[phase === 'back' ? 'swap' : phase];
  }

  private spot = (cell: number, row = Math.floor(cell / this.board.columns)): string =>
    `translate(${(cell % this.board.columns) * 100}%, ${row * 100}%)`;

  private wiggle(cell: number): void {
    const tile = this.tiles.get(this.board.cells[cell]!.id)!;
    tile.classList.remove('hint');
    void tile.offsetWidth;
    tile.classList.add('hint');
  }

  /** Puts each piece where it belongs; those in `from` come down from that row. */
  private place(from?: Map<number, number>): void {
    const fresh: [HTMLElement, number][] = [];
    this.board.cells.forEach((piece, cell) => {
      if (!piece) return;
      let tile = this.tiles.get(piece.id);
      if (!tile) {
        tile = make('div', { className: `tile${piece.power ? ' made' : ''}`, innerHTML: `<span>${this.art(piece)}</span>` });
        this.tiles.set(piece.id, tile);
        this.node.append(tile);
        this.listen(tile, piece.id);
        const row = from?.get(piece.id);
        if (row !== undefined) {
          tile.style.transform = this.spot(cell, row);
          fresh.push([tile, cell]);
          return;
        }
      }
      tile.style.transform = this.spot(cell);
    });
    if (fresh.length) void this.node.offsetWidth;
    for (const [tile, cell] of fresh) tile.style.transform = this.spot(cell);
    this.at = this.pickedAt ?? this.at;
    this.point();
  }

  private listen(tile: HTMLElement, id: number): void {
    const cellOf = () => this.board.cells.findIndex((piece) => piece?.id === id);
    let from: { x: number; y: number } | null = null;
    tile.addEventListener('pointerdown', (e) => {
      this.node.classList.remove('keys');
      from = { x: e.clientX, y: e.clientY };
      tile.setPointerCapture(e.pointerId);
    });
    tile.addEventListener('pointermove', (e) => {
      if (!from) return;
      const [x, y] = [e.clientX - from.x, e.clientY - from.y];
      if (Math.max(Math.abs(x), Math.abs(y)) < tile.clientWidth * 0.4) return;
      from = null;
      const cell = cellOf();
      const to = this.beside(cell, Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
      if (to !== null) this.try(cell, to);
    });
    tile.addEventListener('pointerup', () => {
      if (!from) return;
      from = null;
      const cell = cellOf();
      if (cell < 0) return;
      this.at = cell;
      const { pickedAt } = this;
      if (pickedAt !== null && this.board.next(pickedAt, cell)) this.try(pickedAt, cell);
      else this.pick(pickedAt === cell ? null : cell);
      this.point();
    });
  }
}

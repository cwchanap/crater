/** The rules that Bento Box and Fireworks share: swap two neighbours, three or more alike go, the rest falls. */
import type { Random } from './miniGame';
import { shuffled } from './miniGame';

export type Power = 'row' | 'column' | 'square';
export interface Piece {
  readonly id: number;
  readonly kind: number;
  readonly power?: Power;
}
export interface Cleared {
  readonly gone: { piece: Piece; at: number }[];
  /** The longest line of each group that went. */
  readonly lines: number[];
}

export class MatchBoard {
  cells: (Piece | null)[] = [];
  private nextId = 1;

  /** With `powers`, four in a line leave a piece that clears a line, and five or a corner one that clears a square. */
  constructor(
    readonly columns: number,
    readonly rows: number,
    private readonly kinds: number,
    private readonly random: Random,
    private readonly powers = false,
  ) {
    do {
      this.cells = [];
      for (let i = 0; i < columns * rows; i++) {
        let piece: Piece;
        do piece = this.piece();
        while (this.alike(i, -1, piece.kind) || this.alike(i, -columns, piece.kind));
        this.cells.push(piece);
      }
    } while (!this.move());
  }

  next(a: number, b: number): boolean {
    const { columns } = this;
    return Math.abs(a - b) === columns || (Math.abs(a - b) === 1 && Math.floor(a / columns) === Math.floor(b / columns));
  }

  exchange(a: number, b: number): void {
    [this.cells[a], this.cells[b]] = [this.cells[b], this.cells[a]];
  }

  get matched(): boolean {
    return this.lines().length > 0;
  }

  /** Takes away all that is in a line. `swapped` are the cells just moved, where a new power appears. */
  clear(swapped: readonly number[] = []): Cleared {
    const groups: number[][][] = [];
    for (const line of this.lines()) {
      const touching = groups.filter((group) => group.some((other) => other.some((cell) => line.includes(cell))));
      for (const group of touching) groups.splice(groups.indexOf(group), 1);
      groups.push([...touching.flat(), line]);
    }
    const gone = new Set(groups.flat(2));
    for (const cell of gone) for (const hit of this.blast(cell)) gone.add(hit);
    const result = {
      gone: [...gone].map((at) => ({ piece: this.cells[at]!, at })),
      lines: groups.map((group) => Math.max(...group.map((line) => line.length))),
    };
    const made = groups.flatMap((group) => {
      const longest = group.reduce((a, b) => (b.length > a.length ? b : a));
      const power: Power | null =
        longest.length > 4 || group.length > 1
          ? 'square'
          : longest.length === 4
            ? longest[1] - longest[0] === 1
              ? 'row'
              : 'column'
            : null;
      if (!this.powers || !power) return [];
      const at = swapped.find((cell) => group.some((line) => line.includes(cell))) ?? longest[longest.length >> 1];
      return [{ at, piece: { id: this.nextId++, kind: this.cells[at]!.kind, power } }];
    });
    for (const cell of gone) this.cells[cell] = null;
    for (const { at, piece } of made) this.cells[at] = piece;
    return result;
  }

  /** Lets everything fall and fills up from above. Gives the row, over the board, that each new piece comes from. */
  fall(): Map<number, number> {
    const from = new Map<number, number>();
    for (let x = 0; x < this.columns; x++) {
      const kept: Piece[] = [];
      for (let y = 0; y < this.rows; y++) {
        const piece = this.cells[y * this.columns + x];
        if (piece) kept.push(piece);
      }
      const missing = this.rows - kept.length;
      for (let y = missing - 1; y >= 0; y--) {
        const piece = this.piece();
        from.set(piece.id, y - missing);
        kept.unshift(piece);
      }
      kept.forEach((piece, y) => (this.cells[y * this.columns + x] = piece));
    }
    return from;
  }

  /** A swap that would match, if there is one. */
  move(): [number, number] | null {
    for (let i = 0; i < this.cells.length; i++)
      for (const j of [i + 1, i + this.columns]) {
        if (j >= this.cells.length || !this.next(i, j)) continue;
        this.exchange(i, j);
        const found = this.matched;
        this.exchange(i, j);
        if (found) return [i, j];
      }
    return null;
  }

  /** The same pieces in another order, for when there is no move left. */
  shuffle(): void {
    do this.cells = shuffled(this.cells, this.random);
    while (this.matched || !this.move());
  }

  private piece(): Piece {
    return { id: this.nextId++, kind: Math.floor(this.random() * this.kinds) };
  }

  /** Whether the two cells before `i`, `step` apart, are both of this kind. */
  private alike(i: number, step: number, kind: number): boolean {
    if (step === -1 && i % this.columns < 2) return false;
    return this.cells[i + step]?.kind === kind && this.cells[i + 2 * step]?.kind === kind;
  }

  private lines(): number[][] {
    const { columns, rows, cells } = this;
    const found: number[][] = [];
    const scan = (starts: number, length: number, at: (start: number, i: number) => number): void => {
      for (let s = 0; s < starts; s++) {
        let line: number[] = [];
        for (let i = 0; i <= length; i++) {
          const cell = i < length ? at(s, i) : -1;
          if (cell >= 0 && line.length && cells[cell]?.kind === cells[line[0]]?.kind) line.push(cell);
          else {
            if (line.length > 2) found.push(line);
            line = cell >= 0 && cells[cell] ? [cell] : [];
          }
        }
      }
    };
    scan(rows, columns, (y, x) => y * columns + x);
    scan(columns, rows, (x, y) => y * columns + x);
    return found;
  }

  private blast(cell: number): number[] {
    const power = this.cells[cell]?.power;
    if (!power) return [];
    const [cx, cy] = [cell % this.columns, Math.floor(cell / this.columns)];
    return this.cells.flatMap((_, i) => {
      const [x, y] = [i % this.columns, Math.floor(i / this.columns)];
      const hit = power === 'row' ? y === cy : power === 'column' ? x === cx : Math.max(Math.abs(x - cx), Math.abs(y - cy)) < 2;
      return hit ? [i] : [];
    });
  }
}

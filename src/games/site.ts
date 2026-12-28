/** The rules of High-Rise: the parts, and the site that they are set down on. */
import { shuffled, type Random } from './miniGame';

export const COLUMNS = 8;
export const ROWS = 12;
type Rooms = readonly (readonly [x: number, y: number])[];
const part = (colour: string, ...plan: string[]): { size: number; rooms: Rooms; colour: string } => ({
  colour,
  size: plan.length,
  rooms: plan.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x, y] as const] : []))),
});
/** The parts, one to five rooms each, in the square that they turn in. */
export const PARTS = [
  part('#e0a63c', '..', '##'),
  part('#4c8f8a', '...', '###', '...'),
  part('#c4573a', '#.', '##'),
  part('#5f8fc0', '##', '##'),
  part('#8a5f86', '##.', '###', '...'),
  part('#8d9a56', '.##', '###', '...'),
  part('#d9d3c3', '#'),
];
/** How often each part comes. */
const BAG = [0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 6];
interface Room {
  part: number;
  id: number;
  lit: boolean;
}
interface Part {
  kind: number;
  id: number;
  x: number;
  y: number;
  rooms: Rooms;
}

export class Site {
  readonly rooms: (Room | null)[] = Array(COLUMNS * ROWS).fill(null);
  part!: Part;
  next: number;
  private bag: number[] = [];
  private id = 0;

  constructor(private readonly random: Random) {
    this.next = this.draw();
    this.hang();
  }

  /** Hangs the next part on the crane. False when there is no room for it. */
  hang(): boolean {
    const kind = this.next;
    this.next = this.draw();
    const { size, rooms } = PARTS[kind];
    this.part = { kind, id: ++this.id, x: Math.floor((COLUMNS - size) / 2), y: -Math.min(...rooms.map(([, y]) => y)), rooms };
    return this.fits();
  }

  move(x: number, y: number): boolean {
    if (!this.fits(x, y)) return false;
    this.part.x += x;
    this.part.y += y;
    return true;
  }

  /** Turns the part to the right, or a cell aside, up or down where it does not fit. */
  turn(): boolean {
    const { size } = PARTS[this.part.kind];
    const rooms = this.part.rooms.map(([x, y]) => [size - 1 - y, x] as const);
    for (const [x, y] of [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [-1, -1],
      [1, -1],
      // off the crane, where there is no room over it
      [0, 1],
    ])
      if (this.fits(x, y, rooms)) {
        this.part.rooms = rooms;
        this.part.x += x;
        this.part.y += y;
        return true;
      }
    return false;
  }

  /** How far down there is room. */
  get drop(): number {
    let y = 0;
    while (this.fits(0, y + 1)) y++;
    return y;
  }

  /** Sets the part down where it is. Gives the floors that are full. */
  land(): number[] {
    const { kind, id, x, y, rooms } = this.part;
    for (const [i, j] of rooms) this.rooms[(y + j) * COLUMNS + x + i] = { part: kind, id, lit: this.random() < 0.3 };
    return Array.from({ length: ROWS }, (_, floor) => floor).filter((floor) => this.floor(floor).every(Boolean));
  }

  light(floors: readonly number[]): void {
    for (const floor of floors) for (const room of this.floor(floor)) room!.lit = true;
  }

  handOver(floors: readonly number[]): void {
    for (const floor of floors) {
      this.rooms.splice(floor * COLUMNS, COLUMNS);
      this.rooms.unshift(...Array<null>(COLUMNS).fill(null));
    }
  }

  fits(dx = 0, dy = 0, rooms = this.part.rooms): boolean {
    return rooms.every(([i, j]) => {
      const [x, y] = [this.part.x + dx + i, this.part.y + dy + j];
      return x >= 0 && x < COLUMNS && y >= 0 && y < ROWS && !this.rooms[y * COLUMNS + x];
    });
  }

  private floor(floor: number): (Room | null)[] {
    return this.rooms.slice(floor * COLUMNS, (floor + 1) * COLUMNS);
  }

  private draw(): number {
    if (!this.bag.length) this.bag = shuffled(BAG, this.random);
    return this.bag.pop()!;
  }
}

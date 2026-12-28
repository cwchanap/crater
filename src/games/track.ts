/** The rules of Long Train: the town, the train in it and the next passenger. */
import { pick, STEP, type Random, type Way } from './miniGame';

export const COLUMNS = 13;
export const ROWS = 14;
/** Passengers from one station to the next. */
export const PER_STATION = 5;

export interface Cell {
  x: number;
  y: number;
}
const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

export class Track {
  /** The front car first. */
  cars: Cell[] = [4, 3, 2].map((x) => ({ x, y: 7 }));
  way: Way = 'right';
  buildings: Cell[] = [];
  /** None once the town is full. */
  passenger: Cell | undefined;
  boarded = 0;
  private readonly turns: Way[] = [];

  constructor(private readonly random: Random) {
    this.passenger = this.free();
  }

  turn(way: Way): void {
    const last = this.turns.at(-1) ?? this.way;
    const back = STEP[way][0] === -STEP[last][0] && STEP[way][1] === -STEP[last][1];
    if (this.turns.length < 2 && way !== last && !back) this.turns.push(way);
  }

  /** ms from one cell to the next. */
  get pace(): number {
    return Math.max(95, 210 * 0.93 ** Math.floor(this.boarded / PER_STATION));
  }

  get blocked(): boolean {
    const to = this.ahead(this.turns[0] ?? this.way);
    return (
      to.x < 0 || to.y < 0 || to.x >= COLUMNS || to.y >= ROWS || [...this.cars.slice(0, -1), ...this.buildings].some((c) => same(c, to))
    );
  }

  /** One cell on. What came of it: a passenger may have boarded, the last one there is room for too, or there was something in the way. */
  go(): 'on' | 'boarded' | 'full' | 'crash' {
    if (this.blocked) return 'crash';
    this.way = this.turns.shift() ?? this.way;
    const to = this.ahead(this.way);
    this.cars.unshift(to);
    if (!this.passenger || !same(to, this.passenger)) {
      this.cars.pop();
      return 'on';
    }
    this.boarded++;
    if (this.boarded % PER_STATION === 0) this.build();
    this.passenger = this.free();
    return this.passenger ? 'boarded' : 'full';
  }

  private ahead(way: Way): Cell {
    return { x: this.cars[0].x + STEP[way][0], y: this.cars[0].y + STEP[way][1] };
  }

  private open(): Cell[] {
    const cells = Array.from({ length: COLUMNS * ROWS }, (_, i) => ({ x: i % COLUMNS, y: Math.floor(i / COLUMNS) }));
    return cells.filter(
      (cell) => ![...this.cars, ...this.buildings, ...(this.passenger ? [this.passenger] : [])].some((c) => same(c, cell)),
    );
  }

  private free(): Cell | undefined {
    return pick<Cell | undefined>(this.open(), this.random);
  }

  /** One more building, never at the edge, beside another or right before the train: so nothing is ever closed off. */
  private build(): void {
    const near = (a: Cell, b: Cell, by: number) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= by;
    const sites = this.open().filter(
      (c) =>
        c.x > 0 &&
        c.y > 0 &&
        c.x < COLUMNS - 1 &&
        c.y < ROWS - 1 &&
        !near(c, this.cars[0], 3) &&
        !this.buildings.some((b) => near(b, c, 1)),
    );
    if (sites.length) this.buildings.push(pick(sites, this.random));
  }
}

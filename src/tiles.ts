/**
 * Which tiles of the city are there: those around the player are downloaded, handed to the scene a part per frame and
 * dropped again far behind. The skyline stands in for the rest.
 */
import { distanceToBounds, type Bounds } from './collision';
import type { WorldData } from './world';

/** The squares the city is cut into: `i` counts east from minX, `j` south from minZ, and a tile is named `i_j`. */
export interface TileGrid {
  minX: number;
  minZ: number;
  size: number;
  columns: number;
  rows: number;
  names: readonly string[];
  strips?: WorldData['tiles']['strips'];
  /** The names of the strips by the squares of `size` they touch: everyone in the streets asks for theirs in every frame. */
  touching?: ReadonlyMap<string, readonly string[]>;
  /** What lies under the city, and is not any tile's ground. */
  under?: WorldData['tiles']['under'];
}

/** m from the player: tiles nearer than `near` are loaded, those further than `far` dropped. */
export interface TileRange {
  near: number;
  far: number;
}

export const TILE_RANGE: Record<'desktop' | 'phone', TileRange> = { desktop: { near: 700, far: 900 }, phone: { near: 450, far: 650 } };

/** What a tile is made of, to whoever puts it up. */
export interface TileHost<T> {
  load(name: string): Promise<T>;
  /** Puts an arrived tile up a part at a time: each step of the iterator is what one frame can take. */
  show(name: string, tile: T): Iterator<unknown>;
  /** Takes down whatever `show` has put up, all at once, finished or not. */
  hide(name: string): void;
}

export const tileGrid = ({ bounds, tiles }: Pick<WorldData, 'bounds' | 'tiles'>): TileGrid => ({
  minX: bounds.minX,
  minZ: bounds.minZ,
  columns: Math.ceil((bounds.maxX - bounds.minX) / tiles.size),
  rows: Math.ceil((bounds.maxZ - bounds.minZ) / tiles.size),
  ...tiles,
  touching: touching(tiles),
});

const square = (x: number, z: number, size: number): string => `${Math.floor(x / size)}_${Math.floor(z / size)}`;

function touching({ size, strips = {} }: WorldData['tiles']): Map<string, string[]> {
  const squares = new Map<string, string[]>();
  for (const [name, b] of Object.entries(strips)) {
    for (let x = Math.floor(b.minX / size) * size; x <= b.maxX; x += size) {
      for (let z = Math.floor(b.minZ / size) * size; z <= b.maxZ; z += size) {
        const key = square(x, z, size);
        squares.set(key, [...(squares.get(key) ?? []), name]);
      }
    }
  }
  return squares;
}

const cell = (metres: number, size: number, count: number): number => Math.min(Math.max(Math.floor(metres / size), 0), count - 1);

/** The name of the square (x, z) is in, or of the nearest one for a point on the far edge or outside, as in tools/tiling.py. */
export function tileAt(grid: TileGrid, x: number, z: number): string {
  for (const name of grid.touching?.get(square(x, z, grid.size)) ?? []) {
    const b = tileBounds(grid, name);
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return name;
  }
  return `${cell(x - grid.minX, grid.size, grid.columns)}_${cell(z - grid.minZ, grid.size, grid.rows)}`;
}

/** The strips east of Shinjuku have their own extents outside the regular grid. */
export function tileBounds(grid: TileGrid, name: string): Bounds {
  const own = grid.strips?.[name] ?? grid.under?.[name];
  if (own) return own;
  const [i, j] = name.split('_').map(Number);
  const minX = grid.minX + i * grid.size;
  const minZ = grid.minZ + j * grid.size;
  return { minX, minZ, maxX: minX + grid.size, maxZ: minZ + grid.size };
}

export function tileDistance(grid: TileGrid, name: string, x: number, z: number): number {
  return distanceToBounds(tileBounds(grid, name), x, z);
}

/** The tiles whose square is within `radius` metres of (x, z), nearest first. */
export function tilesWithin(grid: TileGrid, x: number, z: number, radius: number): string[] {
  return grid.names
    .map((name) => ({ name, distance: tileDistance(grid, name, x, z) }))
    .filter((tile) => tile.distance <= radius)
    .sort((a, b) => a.distance - b.distance)
    .map((tile) => tile.name);
}

const DOWNLOADS = 3;
/** ms before a failed download is tried again, twice as long each time, up to the most. */
const RETRY = 2000;
const RETRY_MOST = 60_000;

type State<T> = { is: 'out' } | { is: 'loading' } | { is: 'arrived'; tile: T } | { is: 'showing'; steps: Iterator<unknown> } | { is: 'in' };

interface Square<T> {
  name: string;
  state: State<T>;
  /** Downloads that have failed since the last one that did not. */
  failures: number;
  retryAt: number;
}

export class Tiles<T> {
  private readonly squares: Square<T>[];
  private x = 0;
  private z = 0;

  constructor(
    private readonly grid: TileGrid,
    private readonly range: TileRange,
    private readonly host: TileHost<T>,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.squares = grid.names.map((name) => ({ name, state: { is: 'out' }, failures: 0, retryAt: 0 }));
  }

  /** The tiles that are all there. */
  get names(): string[] {
    return this.squares.filter((s) => s.state.is === 'in').map((s) => s.name);
  }

  /** True while a tile is on its way. */
  get busy(): boolean {
    return this.squares.some((s) => s.state.is !== 'out' && s.state.is !== 'in');
  }

  /** True when every tile within `radius` metres of (x, z) is in. One whose download has failed is not waited for. */
  isIn(x: number, z: number, radius: number): boolean {
    const wanted = Math.min(radius, this.range.near);
    return this.squares.every((s) => s.state.is === 'in' || s.failures > 0 || tileDistance(this.grid, s.name, x, z) > wanted);
  }

  /**
   * For every frame: drops what is far from (x, z), puts up one more part and starts what downloads are due. With a
   * `budget` of ms it goes on to further parts until that is spent or there are none to put up. True if it put up any.
   */
  update(x: number, z: number, budget = 0): boolean {
    this.x = x;
    this.z = z;
    for (const square of this.squares) if (this.distance(square) > this.range.far) this.drop(square);
    const until = this.now() + budget;
    const put = this.handOver();
    while (put && this.now() < until && this.handOver());
    this.download();
    return put;
  }

  private distance(square: Square<T>): number {
    return tileDistance(this.grid, square.name, this.x, this.z);
  }

  private drop(square: Square<T>): void {
    // a download under way is left to finish, and thrown away if the tile is still far then
    if (square.state.is === 'loading') return;
    if (square.state.is === 'showing' || square.state.is === 'in') this.host.hide(square.name);
    square.state = { is: 'out' };
  }

  private nearest(squares: Square<T>[]): Square<T>[] {
    return squares.sort((a, b) => this.distance(a) - this.distance(b));
  }

  /** Puts up one part of one tile, a tile that is begun being finished first. False if there was none. */
  private handOver(): boolean {
    const square =
      this.squares.find((s) => s.state.is === 'showing') ?? this.nearest(this.squares.filter((s) => s.state.is === 'arrived'))[0];
    if (!square) return false;
    if (square.state.is === 'arrived') square.state = { is: 'showing', steps: this.host.show(square.name, square.state.tile) };
    if (square.state.is === 'showing' && square.state.steps.next().done) square.state = { is: 'in' };
    return true;
  }

  private download(): void {
    const loading = this.squares.filter((s) => s.state.is === 'loading' && this.distance(s) <= this.range.far).length;
    const due = this.squares.filter((s) => s.state.is === 'out' && s.retryAt <= this.now() && this.distance(s) <= this.range.near);
    for (const square of this.nearest(due).slice(0, Math.max(0, DOWNLOADS - loading))) this.fetch(square);
  }

  private fetch(square: Square<T>): void {
    square.state = { is: 'loading' };
    this.host.load(square.name).then(
      (tile) => {
        square.failures = 0;
        square.state = this.distance(square) > this.range.far ? { is: 'out' } : { is: 'arrived', tile };
        this.download();
      },
      (error: unknown) => {
        square.retryAt = this.now() + Math.min(RETRY_MOST, RETRY * 2 ** square.failures);
        square.failures++;
        square.state = { is: 'out' };
        console.warn(error);
        this.download();
      },
    );
  }
}

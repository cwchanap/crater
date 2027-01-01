/**
 * How the shops of a mall are fitted out: one design for each kind, made to the size of the unit, with colours that go by
 * the shop's name. Heights are from the floor; everything else is in the mall's frame (mallPlan.ts).
 */
import { mulberry32 } from './math';
import { FACING, fromUnit, type MallShop, type Rect, type ShopKind, type Unit } from './mallPlan';
import type { StoreLabel } from './world';

/** A box to draw. */
export type Piece = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number, glow: boolean];
/** What is in the way of whoever walks, and how high it is. */
export type Obstacle = readonly [...Rect, height: number];
/** Someone who stands there; `yaw` is the way they face, 0 towards +z. `staff` wears black. */
export interface Figure {
  x: number;
  z: number;
  yaw: number;
  staff: boolean;
}

export interface Fitting {
  pieces: Piece[];
  obstacles: Obstacle[];
  people: Figure[];
  labels: StoreLabel[];
  /** Before its till, where one pays. */
  till: readonly [x: number, z: number];
}

interface Look {
  wall: number;
  floor: number;
  fixture: number;
  accent: number;
  /** What its goods come in. */
  goods: readonly number[];
}

const WHITE = 0xf4f2ec;
const INK = 0x23252a;
const STEEL = 0xb9bdc0;
const WOOD = 0xb98e5f;
const LAMP = 0xfff3dc;
const CLOTHES = [
  [0x22242b, 0x3b4252, 0x8f8d88, 0xe9e4d8, 0x6b7a8f, 0xbfae94],
  [0xe7c9cf, 0xf2ece1, 0xc9b2d6, 0xa9c4d9, 0xf0d9a8, 0xd98c94],
  [0x2f4a3c, 0xb5442f, 0xd7a13a, 0x28344f, 0xe6dfcf, 0x6d4a34],
  [0x17181c, 0x2b2d33, 0x5a5d66, 0xc2c4c9, 0xf0f0ee, 0x7c1f2b],
] as const;
const PACKS = [0xd9434f, 0x3f7fc4, 0xf2c641, 0x4fa36a, 0xf4f1e8, 0xe8835a, 0x7a5fb0, 0x58b6d8] as const;
const WALLS = [0xf1eee6, 0xe6e1d6, 0xd9dcdc, 0xe9d8cf, 0x3a3d43, 0xcfd8d2, 0x6b4a3a, 0xf4f4f2] as const;
const FLOORS = [0xc9a77c, 0xded9cf, 0xa88561, 0xbfc0be, 0x8f6d4e, 0xe9e6df] as const;
const ACCENTS = [0xb23a48, 0x2f5f8f, 0x2f7a62, 0xd08a2e, 0x6a4c93, 0x2b2d33, 0xc2607c, 0x3d8b9c] as const;

const hash = (text: string): number => [...text].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7);

/** m: what shops have their name on, over the front, and how thick the walls between them are. */
export const FASCIA = { low: 2.6, high: 3.2 } as const;
const PARTITION = 0.08;
/** m: how high the partitions of a department store are. */
const LOW = 1.35;

/** A strip along a wall: `a` runs along it, `b` comes out of it. */
type Put = (a0: number, a1: number, y0: number, y1: number, b0: number, b1: number, colour: number, glow?: boolean) => void;

/** m: how far into a shop its counter is at least, so that a shallow one has room before it. */
const ROOM = 1.25;

class Kit {
  readonly fitting: Fitting = { pieces: [], obstacles: [], people: [], labels: [], till: [0, 0] };
  readonly random: () => number;
  readonly look: Look;
  readonly w: number;
  readonly d: number;

  constructor(
    private readonly unit: Unit,
    readonly name: string,
    readonly high: number,
    readonly open: boolean,
    seed: number,
  ) {
    this.random = mulberry32(seed);
    this.w = unit.width;
    this.d = unit.depth;
    this.look = {
      wall: this.pick(WALLS),
      floor: this.pick(FLOORS),
      fixture: this.pick([WHITE, WOOD, INK, 0xe2ddd2]),
      accent: this.pick(ACCENTS),
      goods: this.pick(CLOTHES),
    };
  }

  pick<T>(of: readonly T[]): T {
    return of[Math.floor(this.random() * of.length)];
  }

  private rect(u0: number, u1: number, v0: number, v1: number): Rect {
    const [ax, az] = fromUnit(this.unit, u0, v0);
    const [bx, bz] = fromUnit(this.unit, u1, v1);
    return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  }

  /** A box from u0 to u1 along the front, y0 to y1 up and v0 to v1 back from it. */
  box(u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, colour: number, glow = false): void {
    const [x0, z0, x1, z1] = this.rect(u0, u1, v0, v1);
    this.fitting.pieces.push([x0, y0, z0, x1, y1, z1, colour, glow]);
  }

  block(u0: number, u1: number, v0: number, v1: number, height: number): void {
    this.fitting.obstacles.push([...this.rect(u0, u1, v0, v1), height]);
  }

  /** Someone at (u, v) who looks out of the shop, or `turn` radians to the left of that. */
  person(u: number, v: number, turn = 0, staff = false): void {
    const [x, z] = fromUnit(this.unit, u, v);
    this.fitting.people.push({ x, z, yaw: (FACING[this.unit.front] * Math.PI) / 180 + turn, staff });
  }

  label(t: string, u: number, y: number, v: number, w: number, h: number, bg: string, fg: string): void {
    const [x, z] = fromUnit(this.unit, u, v);
    this.fitting.labels.push({ t, x, y, z, yaw: FACING[this.unit.front], w, h, bg, fg });
  }

  setTill(u: number, v: number): void {
    this.fitting.till = fromUnit(this.unit, u, v);
  }

  /** The back wall, then the left and the right one, as strips: how long each is, and how to put things on it. */
  walls(): { long: number; put: Put }[] {
    const { w, d } = this;
    return [
      { long: w, put: (a0, a1, y0, y1, b0, b1, colour, glow) => this.box(a0, a1, y0, y1, d - b1, d - b0, colour, glow) },
      { long: d - 0.6, put: (a0, a1, y0, y1, b0, b1, colour, glow) => this.box(b0, b1, y0, y1, d - a1, d - a0, colour, glow) },
      { long: d - 0.6, put: (a0, a1, y0, y1, b0, b1, colour, glow) => this.box(w - b1, w - b0, y0, y1, d - a1, d - a0, colour, glow) },
    ];
  }

  /** Where to stand things on the floor: a grid of spots of `w` by `d`, `aisle` apart, clear of the walls by `side` and of the front. */
  grid(w: number, d: number, aisle: number, front: number, back: number, side: number): [u: number, v: number][] {
    const across = this.w - 2 * side;
    const deep = this.d - front - back;
    const [columns, rows] = [Math.floor((across + aisle) / (w + aisle)), Math.floor((deep + aisle) / (d + aisle))];
    const spots: [number, number][] = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) spots.push([side + (across * (i + 0.5)) / columns, front + (deep * (j + 0.5)) / rows]);
    }
    return spots;
  }
}

/** Clothes on a rail, close together. */
function garments(kit: Kit, put: Put, from: number, to: number, hook: number, b: number): void {
  for (let a = from; a < to - 0.06; a += 0.13) {
    const long = 0.62 + kit.random() * 0.3;
    put(a, a + 0.07, hook - long, hook, b - 0.2, b + 0.2, kit.pick(kit.look.goods));
  }
}

/** Rows of packs, pairs, bottles or spines along a shelf. */
function row(
  kit: Kit,
  put: Put,
  from: number,
  to: number,
  y: number,
  b: number,
  [w, h, d]: readonly number[],
  of: readonly number[],
): void {
  for (let a = from; a + w < to;) {
    const colour = kit.pick(of);
    const many = 1 + Math.floor(kit.random() * 3);
    for (let i = 0; i < many && a + w < to; i++, a += w * 1.25) put(a, a + w, y, y + h * (0.8 + kit.random() * 0.2), b, b + d, colour);
  }
}

/** What stands on the shelves of each kind: how large it is and its colours; null where clothes hang instead. */
const STOCK: Record<ShopKind, { size: readonly number[]; colours?: readonly number[] } | null> = {
  fashion: null,
  sports: null,
  shoes: { size: [0.2, 0.13, 0.28] },
  accessories: { size: [0.32, 0.27, 0.16] },
  jewelry: { size: [0.14, 0.16, 0.12], colours: [0xf1e6cf, 0x2b2d33, 0xd8c08a] },
  cosmetics: { size: [0.07, 0.16, 0.07], colours: [0xf3d3dc, 0xffffff, 0xd9a7b6, 0x2b2d33, 0xe9c98f, 0xa8cfd0] },
  goods: { size: [0.18, 0.24, 0.16], colours: PACKS },
  books: { size: [0.05, 0.25, 0.18], colours: PACKS },
  gadgets: { size: [0.2, 0.16, 0.1], colours: [0xffffff, 0x2b2d33, 0xcfd3d8, 0x3f7fc4] },
  sweets: { size: [0.24, 0.1, 0.18], colours: [0xe9c98f, 0xb5442f, 0xf4f1e8, 0x5a2a1c, 0xd98c94, 0x6d8f4e] },
  cafe: { size: [0.1, 0.12, 0.1], colours: [0xffffff, 0x6b4226, 0xd9b25a] },
  restaurant: { size: [0.12, 0.3, 0.12], colours: [0x7a4318, 0x2f4a3c, 0xd9b25a] },
  gallery: { size: [0.3, 0.3, 0.2] },
};

/** The walls of a shop: rails or lit shelves all round, as high as its partitions let it. */
function wallDisplays(kit: Kit, kind: ShopKind, skipBack = 0): void {
  const stock = STOCK[kind];
  const { look } = kit;
  for (const [i, { long, put }] of kit.walls().entries()) {
    // low partitions carry nothing, and behind the till stays free
    if (kit.open && i > 0) continue;
    const from = i === 0 ? 0.5 : 0.7;
    const to = long - (i === 0 ? 0.5 + skipBack : 0.4);
    if (to - from < 0.8) continue;
    if (!stock) {
      for (const hook of [1.0, 2.05]) {
        put(from, to, hook + 0.04, hook + 0.07, 0.28, 0.31, STEEL);
        garments(kit, put, from + 0.1, to, hook + 0.04, 0.3);
      }
    } else {
      put(from, to, 0, 0.4, PARTITION, 0.42, look.fixture);
      for (const y of [0.85, 1.28, 1.71, 2.14]) {
        put(from, to, y - 0.03, y, PARTITION, 0.36, look.fixture);
        put(from, to, y - 0.05, y - 0.03, 0.3, 0.34, LAMP, true);
      }
      for (const y of [0.4, 0.85, 1.28, 1.71]) row(kit, put, from + 0.05, to, y, 0.12, stock.size, stock.colours ?? look.goods);
    }
    const out = 0.55;
    if (i === 0) kit.block(from, to, kit.d - out, kit.d, 2.2);
    else if (i === 1) kit.block(0, out, kit.d - to, kit.d - from, 2.2);
    else kit.block(kit.w - out, kit.w, kit.d - to, kit.d - from, 2.2);
  }
}

/** The counter with the till and whoever is behind it, at the back on the right. */
function counter(kit: Kit, width = 1.8): number {
  const u1 = kit.w - 0.9;
  const u0 = Math.max(0.9, u1 - width);
  const v = Math.max(kit.d - 1.75, ROOM);
  kit.box(u0, u1, 0, 0.96, v, v + 0.55, kit.look.accent);
  kit.box(u0 - 0.04, u1 + 0.04, 0.96, 1, v - 0.04, v + 0.59, WHITE);
  const till = (u0 + u1) / 2 + 0.3;
  kit.box(till, till + 0.34, 1, 1.26, v + 0.2, v + 0.3, INK);
  kit.box(till + 0.02, till + 0.32, 1.03, 1.24, v + 0.3, v + 0.31, 0x9cc4e8, true);
  kit.block(u0 - 0.04, u1 + 0.04, v - 0.04, v + 0.59, 1);
  // halfway to the wall where that is close
  kit.person((u0 + u1) / 2, Math.min(v + 0.95, (v + 0.59 + kit.d - PARTITION) / 2), 0, true);
  kit.setTill((u0 + u1) / 2, v - 0.6);
  return width + 0.6;
}

function rack(kit: Kit, u: number, v: number): void {
  const long = 0.75;
  for (const at of [u - long, u + long]) {
    kit.box(at - 0.015, at + 0.015, 0, 1.45, v - 0.015, v + 0.015, STEEL);
    kit.box(at - 0.02, at + 0.02, 0, 0.03, v - 0.25, v + 0.25, STEEL);
  }
  kit.box(u - long, u + long, 1.43, 1.46, v - 0.015, v + 0.015, STEEL);
  garments(kit, (a0, a1, y0, y1, b0, b1, colour) => kit.box(a0, a1, y0, y1, b0, b1, colour), u - long + 0.06, u + long, 1.43, v);
  kit.block(u - long, u + long, v - 0.24, v + 0.24, 1.4);
}

/** A table with things laid out on it. */
function table(kit: Kit, u: number, v: number, kind: ShopKind): void {
  const [w, d] = [0.72, 0.42];
  kit.box(u - w, u + w, 0.76, 0.8, v - d, v + d, kit.look.fixture);
  for (const a of [-w + 0.05, w - 0.1])
    for (const b of [-d + 0.05, d - 0.1]) kit.box(u + a, u + a + 0.05, 0, 0.76, v + b, v + b + 0.05, INK);
  kit.box(u - w + 0.05, u + w - 0.05, 0.25, 0.28, v - d + 0.05, v + d - 0.05, kit.look.fixture);
  const stock = STOCK[kind];
  if (!stock) {
    // folded, in piles
    for (const a of [-0.5, -0.12, 0.26]) {
      for (const b of [-0.36, 0.04]) {
        const high = 2 + Math.floor(kit.random() * 4);
        for (let i = 0; i < high; i++)
          kit.box(u + a, u + a + 0.27, 0.8 + i * 0.045, 0.8 + i * 0.045 + 0.04, v + b, v + b + 0.32, kit.pick(kit.look.goods));
      }
    }
  } else {
    const put: Put = (a0, a1, y0, y1, b0, b1, colour) => kit.box(u - w + a0, u - w + a1, y0, y1, v + b0, v + b1, colour);
    for (const b of [-0.34, 0.06]) row(kit, put, 0.1, 2 * w - 0.05, 0.8, b, stock.size, stock.colours ?? kit.look.goods);
  }
  kit.block(u - w, u + w, v - d, v + d, 0.95);
}

/** A free-standing shelf with two sides. */
function gondola(kit: Kit, u: number, v: number, kind: ShopKind): void {
  const long = 1;
  const { size, colours } = STOCK[kind]!;
  kit.box(u - long, u + long, 0, 1.5, v - 0.02, v + 0.02, kit.look.fixture);
  kit.box(u - long, u + long, 0, 0.12, v - 0.34, v + 0.34, kit.look.fixture);
  for (const y of [0.55, 0.98]) kit.box(u - long, u + long, y - 0.03, y, v - 0.3, v + 0.3, kit.look.fixture);
  for (const side of [-1, 1]) {
    const put: Put = (a0, a1, y0, y1, b0, b1, colour) =>
      kit.box(u - long + a0, u - long + a1, y0, y1, side < 0 ? v - b1 : v + b0, side < 0 ? v - b0 : v + b1, colour);
    for (const y of [0.12, 0.55, 0.98]) row(kit, put, 0.03, 2 * long, y, 0.06, size, colours ?? kit.look.goods);
  }
  kit.box(u - 0.4, u + 0.4, 1.5, 1.72, v - 0.02, v + 0.02, kit.look.accent);
  kit.block(u - long, u + long, v - 0.34, v + 0.34, 1.6);
}

/** A counter of glass, lit inside. */
function showcase(kit: Kit, u: number, v: number, w: number, kind: ShopKind): void {
  kit.box(u - w, u + w, 0, 0.5, v - 0.28, v + 0.28, kit.look.fixture);
  kit.box(u - w + 0.02, u + w - 0.02, 0.5, 0.52, v - 0.26, v + 0.26, LAMP, true);
  const { size, colours } = STOCK[kind]!;
  const put: Put = (a0, a1, y0, y1, b0, b1, colour) => kit.box(u - w + a0, u - w + a1, y0, y1, v + b0, v + b1, colour);
  for (const b of [-0.22, 0.02]) row(kit, put, 0.06, 2 * w - 0.04, 0.52, b, size, colours ?? kit.look.goods);
  for (const at of [u - w, u + w - 0.02]) for (const b of [-0.28, 0.26]) kit.box(at, at + 0.02, 0.5, 0.94, v + b, v + b + 0.02, STEEL);
  kit.box(u - w, u + w, 0.94, 0.97, v - 0.28, v - 0.18, STEEL);
  kit.box(u - w, u + w, 0.94, 0.97, v + 0.04, v + 0.28, WHITE);
  kit.block(u - w, u + w, v - 0.28, v + 0.28, 1);
}

/** A table for two or four with its chairs, and now and then someone at it. */
function diningTable(kit: Kit, u: number, v: number): void {
  const wood = kit.look.fixture === INK ? WOOD : kit.look.fixture;
  kit.box(u - 0.36, u + 0.36, 0.7, 0.74, v - 0.36, v + 0.36, wood);
  kit.box(u - 0.04, u + 0.04, 0, 0.7, v - 0.04, v + 0.04, INK);
  kit.box(u - 0.07, u + 0.07, 0.74, 0.77, v - 0.07, v + 0.07, WHITE);
  for (const side of [-1, 1]) {
    const c = u + side * 0.68;
    kit.box(c - 0.2, c + 0.2, 0.42, 0.47, v - 0.2, v + 0.2, kit.look.accent);
    const back = c + side * 0.18;
    kit.box(back - 0.02, back + 0.02, 0.47, 0.88, v - 0.2, v + 0.2, kit.look.accent);
    for (const a of [-0.17, 0.14]) for (const b of [-0.17, 0.14]) kit.box(c + a, c + a + 0.03, 0, 0.42, v + b, v + b + 0.03, INK);
  }
  const lamp = Math.min(kit.high - 0.5, 2.2);
  kit.box(u - 0.01, u + 0.01, lamp, kit.high, v - 0.01, v + 0.01, INK);
  kit.box(u - 0.14, u + 0.14, lamp - 0.16, lamp, v - 0.14, v + 0.14, kit.look.accent);
  kit.box(u - 0.11, u + 0.11, lamp - 0.17, lamp - 0.16, v - 0.11, v + 0.11, LAMP, true);
  kit.block(u - 0.88, u + 0.88, v - 0.36, v + 0.36, 0.8);
}

/** A kitchen or bar along the back, with the menu lit over it. */
function bar(kit: Kit): void {
  const { w, d } = kit;
  const v = Math.max(d - 1.9, ROOM);
  // the shelf behind leaves room for whoever works there
  const shelf = Math.min(0.6, d - v - 1.2);
  kit.box(0.6, w - 0.6, 0, 1.02, v, v + 0.6, kit.look.accent);
  kit.box(0.55, w - 0.55, 1.02, 1.06, v - 0.06, v + 0.62, WOOD);
  kit.box(0.5, w - 0.5, 0, 0.9, d - shelf, d - PARTITION, STEEL);
  if (!kit.open) {
    const menus = Math.max(1, Math.floor((w - 1.2) / 1.5));
    for (let i = 0; i < menus; i++) {
      const u = (w * (i + 0.5)) / menus;
      kit.box(u - 0.6, u + 0.6, 1.75, 2.4, d - 0.14, d - PARTITION, INK);
      for (let line = 0; line < 4; line++)
        kit.box(u - 0.5, u + 0.1 + kit.random() * 0.4, 1.85 + line * 0.13, 1.89 + line * 0.13, d - 0.15, d - 0.14, LAMP, true);
    }
  }
  const put: Put = (a0, a1, y0, y1, b0, b1, colour) => kit.box(0.7 + a0, 0.7 + a1, y0, y1, v + b0, v + b1, colour);
  row(kit, put, w * 0.55, w - 1.5, 1.06, 0.25, [0.1, 0.16, 0.1], STOCK.cafe!.colours!);
  kit.block(0.55, w - 0.55, v - 0.06, v + 0.62, 1.1);
  for (let u = Math.min(1.6, w / 2); u < w - 0.8; u += 4) kit.person(u, v + 0.95, 0, true);
  kit.setTill(Math.min(1.6, w / 2), v - 0.65);
}

/** Pictures on all three walls, a desk for those who buy one, and a bench to look at them from. */
function gallery(kit: Kit): void {
  counter(kit);
  for (const { long, put } of kit.walls()) {
    for (let a = 1; a + 1.2 < long; a += 2.1) {
      const high = kit.open ? 0 : 0.5;
      put(a, a + 1.2, 1.1, 1.7 + high, PARTITION, 0.12, kit.pick([INK, WOOD, WHITE]));
      put(a + 0.06, a + 1.14, 1.16, 1.64 + high, 0.12, 0.13, kit.pick(PACKS));
      put(a + 0.3, a + 0.8, 1.25, 1.5 + high, 0.13, 0.135, kit.pick(CLOTHES[2]));
    }
  }
  for (const [u, v] of kit.grid(1.6, 0.5, 2.4, 2, 2.6, 1.5)) {
    kit.box(u - 0.8, u + 0.8, 0.36, 0.44, v - 0.22, v + 0.22, WOOD);
    for (const a of [-0.7, 0.62]) kit.box(u + a, u + a + 0.08, 0, 0.36, v - 0.18, v + 0.18, INK);
    kit.block(u - 0.8, u + 0.8, v - 0.22, v + 0.22, 0.45);
  }
}

function clothesShop(kit: Kit, kind: ShopKind): void {
  wallDisplays(kit, kind, counter(kit));
  for (const [i, [u, v]] of kit.grid(1.5, 0.8, 1.15, 1.3, 2.6, 1.55).entries()) {
    if (i % 3 === 1) table(kit, u, v, kind);
    else rack(kit, u, v);
  }
}

function shelvesShop(kit: Kit, kind: ShopKind): void {
  wallDisplays(kit, kind, counter(kit));
  for (const [u, v] of kit.grid(2, 0.7, 1.2, 1.2, 2.6, 1.6)) gondola(kit, u, v, kind);
}

function casesShop(kit: Kit, kind: ShopKind): void {
  wallDisplays(kit, kind, counter(kit));
  for (const [u, v] of kit.grid(1.8, 0.6, 1.3, 1, 2.6, 1.5)) showcase(kit, u, v, 0.9, kind);
}

function tablesShop(kit: Kit, kind: ShopKind): void {
  wallDisplays(kit, kind, counter(kit));
  for (const [u, v] of kit.grid(1.5, 0.84, 1.2, 1.2, 2.6, 1.55)) table(kit, u, v, kind);
}

function eatery(kit: Kit): void {
  bar(kit);
  for (const [u, v] of kit.grid(1.9, 0.8, 0.95, 1.5, 2.7, 0.7)) {
    diningTable(kit, u, v);
  }
}

const DESIGNS: Record<ShopKind, (kit: Kit, kind: ShopKind) => void> = {
  fashion: clothesShop,
  sports: clothesShop,
  shoes: tablesShop,
  accessories: tablesShop,
  gadgets: tablesShop,
  jewelry: casesShop,
  cosmetics: casesShop,
  sweets: casesShop,
  goods: shelvesShop,
  books: shelvesShop,
  cafe: eatery,
  restaurant(kit) {
    // a low wall with the dishes shown on it beside the way in
    const gap = Math.min(1.9, kit.w * 0.4);
    const [u0, u1] = [kit.w / 2 - gap / 2, kit.w / 2 + gap / 2];
    for (const [from, to] of [
      [PARTITION, u0],
      [u1, kit.w - PARTITION],
    ]) {
      if (to - from < 0.4) continue;
      kit.box(from, to, 0, 0.95, 0.05, 0.4, 0x6b4a34);
      kit.box(from, to, 0.95, 0.98, 0.05, 0.42, WOOD);
      for (let u = from + 0.2; u + 0.3 < to; u += 0.45) {
        kit.box(u, u + 0.28, 0.98, 1.02, 0.1, 0.36, WHITE);
        kit.box(u + 0.05, u + 0.23, 1.02, 1.08, 0.15, 0.31, kit.pick(STOCK.sweets!.colours!));
      }
      kit.block(from, to, 0.05, 0.42, 1);
    }
    // the cloth over the way in, under which everyone goes
    for (let u = u0; u < u1 - 0.1; u += 0.48) kit.box(u + 0.01, Math.min(u + 0.47, u1), 2, FASCIA.low, 0.1, 0.12, kit.look.accent);
    eatery(kit);
  },
  gallery,
};

const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/** m a character of a name takes up at a height of 1 m, about. */
const reading = (text: string): number => [...text].reduce((sum, c) => sum + (c.codePointAt(0)! > 0x2e00 ? 1 : 0.62), 0);

/** Fits a unit out as the shop it is. `high` is from the floor to the ceiling, `open` whether it is a counter in a department store. */
export function fitOut(unit: Unit, [name, kind]: MallShop, high: number, open: boolean): Fitting {
  const kit = new Kit(unit, name, high, open, hash(name));
  const { w, d, look } = kit;
  if (kind === 'sweets' || kind === 'cosmetics' || kind === 'jewelry') look.wall = WHITE;
  const tall = open ? LOW : high;
  kit.box(0, w, 0, 0.012, 0, d, look.floor);
  // the walls between shops: each has its own half
  kit.box(0, PARTITION, 0, tall, 0, d, look.wall);
  kit.box(w - PARTITION, w, 0, tall, 0, d, look.wall);
  kit.box(0, w, 0, open ? 2.4 : high, d - PARTITION, d, look.wall);
  kit.block(0, PARTITION, 0, d, tall);
  kit.block(w - PARTITION, w, 0, d, tall);
  kit.block(0, w, d - PARTITION, d, open ? 2.4 : high);
  const band = high - FASCIA.low;
  // as large as the band over the front has room for; in a department store it hangs
  const sign = open
    ? { high: FASCIA.high - FASCIA.low - 0.12, y: (FASCIA.low + FASCIA.high) / 2 }
    : { high: Math.min(0.9, band * 0.5), y: FASCIA.low + band * 0.47 };
  const wide = Math.min(w - 0.5, Math.max(1.2, reading(name) * sign.high * 0.95));
  const dark = look.accent === ACCENTS[3] || look.accent === ACCENTS[7];
  if (open) {
    for (const u of [w / 2 - wide / 2 + 0.1, w / 2 + wide / 2 - 0.1])
      kit.box(u - 0.01, u + 0.01, FASCIA.high - 0.06, high, 0.29, 0.31, STEEL);
  } else {
    // the band over the front that has the name on it, and the wall on up to the ceiling
    kit.box(0, w, FASCIA.low, high, 0, 0.16, look.accent);
    kit.box(0.1, w - 0.1, FASCIA.low - 0.02, FASCIA.low, 0.03, 0.13, LAMP, true);
  }
  const signs = open ? 1 : Math.max(1, Math.floor(w / 13));
  for (let i = 0; i < signs; i++)
    kit.label(name, (w * (i + 0.5)) / signs, sign.y, open ? 0.3 : -0.03, wide, sign.high, css(look.accent), dark ? '#1b1d22' : '#ffffff');
  // lamps in the ceiling
  for (const [u, v] of kit.grid(0.3, 0.3, 1.9, 0.8, 0.8, 0.8))
    kit.box(u - 0.15, u + 0.15, high - 0.03, high - 0.01, v - 0.15, v + 0.15, LAMP, true);
  DESIGNS[kind](kit, kind);
  // a few who look around, where nothing stands
  const wanted = Math.min(3, Math.round((w * d) / 32));
  for (let tries = 0, found = 0; tries < 40 && found < wanted; tries++) {
    const [u, v] = [0.9 + kit.random() * (w - 1.8), 0.9 + kit.random() * (d - 3.2)];
    const [x, z] = fromUnit(unit, u, v);
    if (kit.fitting.obstacles.some(([x0, z0, x1, z1]) => x > x0 - 0.9 && x < x1 + 0.9 && z > z0 - 0.9 && z < z1 + 0.9)) continue;
    kit.person(u, v, kit.random() * Math.PI * 2);
    found++;
  }
  return kit.fitting;
}

/**
 * What stands in an apartment, built of plain solids: each kind is described in its own frame, from its front to its
 * back, and turned to stand where the layout (apartments.ts) has it.
 */
import type { Colours, Facing, Furniture, FurnitureKind } from './apartments';

export type Vec3 = [x: number, y: number, z: number];

/** A box, or what fits in it: an upright drum or a ball. */
export interface Solid {
  shape: 'box' | 'drum' | 'ball';
  min: Vec3;
  max: Vec3;
  colour: number;
  /** How much light it gives off by itself: 0 for most. */
  glow: number;
}

/** Adds a solid from u0 to u1 across the front, y0 to y1 up and v0 to v1 back from the front. */
type Put = (
  u: readonly [number, number],
  y: readonly [number, number],
  v: readonly [number, number],
  colour: number,
  more?: Partial<Pick<Solid, 'shape' | 'glow'>>,
) => void;

/** What a kind is made to: its width and depth, the room's height and colours, and a number of its own to vary by. */
interface Make {
  w: number;
  d: number;
  ceiling: number;
  colours: Colours;
  seed: number;
}

const WHITE = 0xf2efe8;
const STEEL = 0xaeb4b8;
const DARK = 0x24262a;
const SEAM = 0x8d8578;
const LAMPLIGHT = 0xffd9a0;
const GREENS = [0x4f7a45, 0x3f6a3e, 0x679152] as const;
const BOOKS = [0x9b3d32, 0x2f5573, 0xd9b65b, 0x4d6b4f, 0xe8e2d3, 0x6d4a72, 0x33383f] as const;

/** Four legs under a top of w by d, `inset` from its edges. */
function legs(put: Put, { w, d }: Make, top: number, colour: number, thick = 0.05, inset = 0.03): void {
  for (const u of [inset, w - inset - thick])
    for (const v of [inset, d - inset - thick]) put([u, u + thick], [0, top], [v, v + thick], colour);
}

/** Upright seams on the front that make doors of it, each with a handle. */
function doors(put: Put, w: number, y: readonly [number, number], count: number, handleAt: number): void {
  for (let i = 0; i < count; i++) {
    const u = (w * i) / count;
    if (i > 0) put([u - 0.005, u + 0.005], y, [-0.003, 0.02], SEAM);
    const handle = i % 2 === 0 ? (w * (i + 1)) / count - 0.06 : u + 0.045;
    put([handle, handle + 0.015], [handleAt - 0.08, handleAt + 0.08], [-0.025, 0], STEEL);
  }
}

const KINDS: Record<FurnitureKind, (put: Put, make: Make) => void> = {
  // the bathroom is a room of its own, whose door stays shut
  bath(put, { w, d, ceiling, colours }) {
    put([0, w], [0, ceiling], [0, d], colours.wall);
    const u = w - 0.95;
    put([u - 0.06, u + 0.81], [0, 2.06], [-0.02, 0], colours.wood);
    put([u, u + 0.75], [0.01, 2], [-0.03, 0], WHITE);
    put([u + 0.08, u + 0.1], [0.92, 1.04], [-0.07, -0.03], STEEL);
    put([u + 0.3, u + 0.45], [1.55, 1.72], [-0.034, -0.03], LAMPLIGHT, { glow: 0.5 });
  },
  bed(put, { w, d, colours }) {
    put([0, w], [0.06, 0.26], [0, d], colours.wood);
    put([0, w], [0.06, 0.92], [d - 0.05, d], colours.wood);
    put([0.03, w - 0.03], [0.26, 0.46], [0.03, d - 0.06], WHITE);
    put([0.01, w - 0.01], [0.32, 0.54], [0.01, d * 0.66], colours.cloth);
    put([0.01, w - 0.01], [0.46, 0.56], [d * 0.62, d * 0.72], WHITE);
    const pillows = w > 1.3 ? 2 : 1;
    for (let i = 0; i < pillows; i++) {
      const u = (w * i) / pillows;
      put([u + 0.12, u + w / pillows - 0.12], [0.46, 0.6], [d - 0.48, d - 0.1], WHITE);
    }
    put([0.01, w - 0.01], [0.54, 0.56], [d * 0.08, d * 0.26], colours.accent);
  },
  chair(put, make) {
    const { w, d, colours } = make;
    legs(put, make, 0.42, colours.wood, 0.035, 0.02);
    put([0, w], [0.42, 0.46], [0, d], colours.cloth);
    for (const u of [0.02, w - 0.055]) put([u, u + 0.035], [0.46, 0.86], [d - 0.05, d - 0.015], colours.wood);
    put([0.02, w - 0.02], [0.66, 0.86], [d - 0.045, d - 0.02], colours.wood);
  },
  counter(put, { w, d, colours }) {
    put([0, w], [0, 0.08], [0.06, d], DARK);
    put([0, w], [0.08, 0.86], [0.02, d], WHITE);
    doors(put, w, [0.08, 0.86], Math.round(w / 0.45), 0.76);
    put([0, w], [0.86, 0.9], [0, d], colours.wood);
    // the sink with its tap, and the hob
    put([0.12, 0.62], [0.9, 0.903], [0.1, d - 0.14], STEEL);
    put([0.17, 0.57], [0.903, 0.905], [0.14, d - 0.18], 0x6f7679);
    put([0.36, 0.38], [0.9, 1.14], [d - 0.1, d - 0.08], STEEL);
    put([0.36, 0.38], [1.12, 1.14], [d - 0.28, d - 0.08], STEEL);
    put([w - 0.6, w - 0.08], [0.9, 0.912], [0.1, d - 0.08], DARK);
    put([w - 0.5, w - 0.24], [0.912, 1.04], [0.2, 0.46], colours.accent, { shape: 'drum' });
    // cupboards on the wall, lit from below
    put([0, w], [1.5, 2.2], [d - 0.36, d], WHITE);
    put([0.1, w - 0.1], [1.485, 1.5], [d - 0.3, d - 0.24], LAMPLIGHT, { glow: 1.3 });
    put([0, w], [0.9, 1.5], [d - 0.012, d], 0xdfe3df);
  },
  desk(put, { w, d, colours }) {
    put([0, w], [0.7, 0.74], [0, d], colours.wood);
    put([0, 0.03], [0, 0.7], [0.02, d], colours.wood);
    put([w - 0.03, w], [0, 0.7], [0.02, d], colours.wood);
    const u = w / 2 - 0.17;
    put([u, u + 0.34], [0.74, 0.755], [0.14, 0.37], STEEL);
    put([u, u + 0.34], [0.755, 0.98], [0.37, 0.385], DARK);
    put([u + 0.015, u + 0.325], [0.77, 0.97], [0.366, 0.37], 0x9cc4e8, { glow: 0.7 });
    put([0.08, 0.24], [0.74, 0.76], [d - 0.24, d - 0.08], DARK, { shape: 'drum' });
    put([0.15, 0.17], [0.76, 1.1], [d - 0.17, d - 0.15], DARK);
    put([0.08, 0.24], [1.08, 1.2], [d - 0.24, d - 0.08], LAMPLIGHT, { shape: 'drum', glow: 1.4 });
    put([w - 0.24, w - 0.06], [0.74, 0.86], [d - 0.3, d - 0.06], colours.accent);
  },
  dining(put, make) {
    const { w, d, colours } = make;
    legs(put, make, 0.7, colours.wood, 0.06, 0.04);
    put([0, w], [0.7, 0.74], [0, d], colours.wood);
    put([w / 2 - 0.13, w / 2 + 0.13], [0.74, 0.81], [d / 2 - 0.13, d / 2 + 0.13], colours.accent, { shape: 'drum' });
    for (const u of [0.25, w - 0.25]) {
      put([u - 0.12, u + 0.12], [0.74, 0.752], [0.08, 0.32], WHITE, { shape: 'drum' });
      put([u + 0.15, u + 0.21], [0.74, 0.83], [0.14, 0.2], colours.cloth, { shape: 'drum' });
    }
  },
  fridge(put, { w, d }) {
    put([0, w], [0.02, 1.75], [0.03, d], 0xd5d8d8);
    put([0, w], [0.02, 0.7], [0, 0.03], 0xe3e6e6);
    put([0, w], [0.712, 1.75], [0, 0.03], 0xe3e6e6);
    for (const y of [0.42, 0.82]) put([0.04, 0.065], [y, y + 0.24], [-0.03, 0], STEEL);
  },
  island(put, { w, d, colours }) {
    put([0.05, w - 0.05], [0, 0.08], [0.3, d - 0.08], DARK);
    put([0.02, w - 0.02], [0.08, 0.87], [0.26, d - 0.02], colours.feature);
    put([0, w], [0.87, 0.92], [0, d], WHITE);
    put([w * 0.68, w * 0.68 + 0.32], [0.92, 1], [d / 2 - 0.16, d / 2 + 0.16], colours.wood, { shape: 'drum' });
    for (const [du, dv, colour] of [
      [0.05, -0.07, 0xd9843b],
      [0.15, 0.02, 0xc8493a],
      [0.04, 0.03, 0xd9b03b],
    ] as const) {
      const u = w * 0.68 + du;
      put([u, u + 0.1], [0.97, 1.07], [d / 2 + dv, d / 2 + dv + 0.1], colour, { shape: 'ball' });
    }
  },
  lamp(put, { w, d, colours }) {
    const [u, v] = [w / 2, d / 2];
    put([u - 0.13, u + 0.13], [0, 0.03], [v - 0.13, v + 0.13], colours.wood, { shape: 'drum' });
    put([u - 0.012, u + 0.012], [0.03, 1.25], [v - 0.012, v + 0.012], DARK);
    put([0, w], [1.22, 1.55], [0, d], LAMPLIGHT, { shape: 'drum', glow: 1.5 });
  },
  plant(put, { w, d, seed }) {
    const [u, v] = [w / 2, d / 2];
    put([u - 0.14, u + 0.14], [0, 0.32], [v - 0.14, v + 0.14], WHITE, { shape: 'drum' });
    put([u - 0.015, u + 0.015], [0.3, 0.8], [v - 0.015, v + 0.015], 0x6b4d33);
    for (let i = 0; i < 7; i++) {
      const turn = i * 2.4 + seed;
      const r = 0.13 + (i % 3) * 0.025;
      const [cu, cv] = [u + Math.cos(turn) * (w / 2 - r), v + Math.sin(turn) * (d / 2 - r)];
      const y = 0.55 + i * 0.09;
      put([cu - r, cu + r], [y, y + r * 1.7], [cv - r, cv + r], GREENS[i % GREENS.length], { shape: 'ball' });
    }
  },
  rug(put, { w, d, colours }) {
    put([0, w], [0, 0.012], [0, d], colours.accent);
    put([0.08, w - 0.08], [0.012, 0.016], [0.08, d - 0.08], WHITE);
    put([0.14, w - 0.14], [0.016, 0.02], [0.14, d - 0.14], colours.cloth);
  },
  // slats from floor to ceiling, which part the bed from the living room
  screen(put, { w, d, ceiling, colours }) {
    put([0, w], [0, 0.06], [0, d], colours.wood);
    put([0, w], [ceiling - 0.06, ceiling], [0, d], colours.wood);
    const count = Math.round(w / 0.13);
    for (let i = 0; i <= count; i++) {
      const u = ((w - 0.04) * i) / count;
      put([u, u + 0.04], [0.06, ceiling - 0.06], [0.01, d - 0.01], colours.wood);
    }
  },
  shelf(put, { w, d, seed, colours }) {
    const height = 1.9;
    put([0, w], [0, height], [d - 0.015, d], colours.wood);
    for (const u of [0, w - 0.03]) put([u, u + 0.03], [0, height], [0, d - 0.015], colours.wood);
    const step = 0.37;
    for (let i = 0; i <= 5; i++) {
      const y = 0.02 + i * step;
      put([0.03, w - 0.03], [y, y + 0.025], [0, d - 0.015], colours.wood);
      if (i === 5) break;
      // books from the left, and now and then a gap or a box
      let u = 0.05;
      for (let k = i * 7 + seed * 3; u < w - 0.16; k++) {
        const thick = 0.026 + (k % 4) * 0.009;
        if (k % 9 === 4) {
          put([u + 0.02, u + 0.12], [y + 0.025, y + 0.15], [0.05, 0.17], colours.accent);
          u += 0.15;
          continue;
        }
        put([u, u + thick], [y + 0.025, y + 0.22 + (k % 5) * 0.018], [0.05 + (k % 3) * 0.012, d - 0.03], BOOKS[k % BOOKS.length]);
        u += thick + 0.002;
      }
    }
  },
  sofa(put, { w, d, colours }) {
    put([0.04, w - 0.04], [0, 0.1], [0.06, d - 0.04], DARK);
    put([0, w], [0.1, 0.28], [0, d], colours.cloth);
    put([0.14, w - 0.14], [0.28, 0.8], [d - 0.22, d], colours.cloth);
    for (const u of [0, w - 0.14]) put([u, u + 0.14], [0.28, 0.58], [0, d], colours.cloth);
    const seats = 2;
    const seat = (w - 0.28) / seats;
    for (let i = 0; i < seats; i++) {
      const u = 0.14 + i * seat;
      put([u + 0.008, u + seat - 0.008], [0.28, 0.43], [0.01, d - 0.22], colours.cloth);
      put([u + 0.02, u + seat - 0.02], [0.43, 0.76], [d - 0.34, d - 0.22], colours.cloth);
    }
    put([0.17, 0.5], [0.43, 0.73], [d - 0.46, d - 0.35], colours.accent);
  },
  table(put, make) {
    const { w, d, colours } = make;
    legs(put, make, 0.34, colours.wood, 0.045);
    put([0, w], [0.34, 0.38], [0, d], colours.wood);
    put([w * 0.2, w * 0.2 + 0.24], [0.38, 0.39], [d * 0.3, d * 0.3 + 0.18], colours.accent);
    put([w * 0.7, w * 0.7 + 0.08], [0.38, 0.47], [d * 0.55, d * 0.55 + 0.08], WHITE, { shape: 'drum' });
  },
  tv(put, { w, d, colours }) {
    put([0, w], [0.06, 0.42], [0, d], colours.wood);
    doors(put, w, [0.08, 0.4], 3, 0.24);
    const [u, v] = [w / 2, d - 0.16];
    put([u - 0.2, u + 0.2], [0.42, 0.435], [v - 0.1, v + 0.1], DARK);
    put([u - 0.03, u + 0.03], [0.435, 0.52], [v, v + 0.03], DARK);
    put([u - 0.62, u + 0.62], [0.5, 1.22], [v, v + 0.04], DARK);
    // something on: a sea under an evening sky
    const bands = [0x1d3d63, 0x2c6a94, 0xe58a5b, 0xb9607a, 0x5a4c86] as const;
    for (const [i, colour] of bands.entries()) {
      put([u - 0.6, u + 0.6], [0.52 + i * 0.136, 0.52 + (i + 1) * 0.136], [v - 0.004, v], colour, { glow: 0.9 });
    }
  },
  wardrobe(put, { w, d, colours }) {
    put([0, w], [0, 2.2], [0.02, d], colours.wood);
    put([0.01, w - 0.01], [0.05, 2.19], [0, 0.02], WHITE);
    doors(put, w, [0.05, 2.19], Math.max(2, Math.round(w / 0.5)), 1.05);
  },
};

/** Turns a point of a piece's frame into the room's. */
function turned([x0, x1, z0, z1]: Furniture['at'], front: Facing, u: number, y: number, v: number): Vec3 {
  if (front === '+z') return [x0 + u, y, z1 - v];
  if (front === '-z') return [x1 - u, y, z0 + v];
  if (front === '+x') return [x1 - v, y, z1 - u];
  return [x0 + v, y, z0 + u];
}

/** The solids one piece is made of, in the room's frame. */
export function furnish({ kind, at, front }: Furniture, colours: Colours, ceiling: number, seed = 0): Solid[] {
  const solids: Solid[] = [];
  const [width, depth] = [at[1] - at[0], at[3] - at[2]];
  const sideways = front === '+x' || front === '-x';
  const put: Put = (u, y, v, colour, { shape = 'box', glow = 0 } = {}) => {
    const a = turned(at, front, u[0], y[0], v[0]);
    const b = turned(at, front, u[1], y[1], v[1]);
    const min = a.map((value, i) => Math.min(value, b[i])) as Vec3;
    const max = a.map((value, i) => Math.max(value, b[i])) as Vec3;
    solids.push({ shape, min, max, colour, glow });
  };
  KINDS[kind](put, { w: sideways ? depth : width, d: sideways ? width : depth, ceiling, colours, seed });
  return solids;
}

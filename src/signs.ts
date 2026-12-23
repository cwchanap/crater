/**
 * Shop signs. Lettering is rasterised to single-channel atlas pages (a mask, coloured in the shader,
 * so 4x more pixels fit the same memory) and merged into one mesh per page, a few ms per frame.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  RedFormat,
  UnsignedByteType,
} from 'three';
import { patchMaterial, type SharedUniforms } from './shading';
import { layoutHorizontal, layoutVertical, type Measure } from './signLayout';
import type { Sign } from './world';

export const FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans JP","Noto Sans CJK JP",IPAGothic,sans-serif';

const PALETTE = [0xe8342a, 0xff7a14, 0xffc60a, 0x12a45c, 0x0ea5c6, 0x2a55d4, 0xdd2f86, 0xf1ede2];

interface Look {
  fg: Color;
  bg: Color;
  fgGlow: number;
  bgGlow: number;
  frame: boolean;
}

interface Entry {
  sign: Sign;
  look: Look;
  w: number;
  h: number;
  x: number;
  y: number;
  /** Every board showing this artwork. */
  boards: { sign: Sign; brightness: number }[];
}

const hashString = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

function lookFor(sign: Sign): Look {
  const c = ((sign.c % PALETTE.length) + PALETTE.length) % PALETTE.length;
  const color = new Color(PALETTE[c]);
  const pale = c === 2 || c === 7;
  const kind = hashString(sign.t) % 8;
  if (kind <= 2) {
    // lightbox: white lettering on colour
    return { fg: new Color(pale ? 0x1b130d : 0xfffdf6), bg: color, fgGlow: pale ? 0.3 : 1.5, bgGlow: pale ? 0.85 : 0.8, frame: kind === 0 };
  }
  if (kind === 3) {
    // white box with coloured lettering
    const ink = c === 7 ? new Color(0x22232a) : c === 2 ? new Color(0x8a5a00) : color;
    return { fg: ink, bg: new Color(0xf4f0e4), fgGlow: 0.7, bgGlow: 0.85, frame: false };
  }
  if (kind <= 5) {
    // neon tubes on a black board
    return { fg: c === 7 ? new Color(0xfff0d0) : color, bg: new Color(0x0a0a10), fgGlow: 2.2, bgGlow: 0.1, frame: kind === 4 };
  }
  // dark board, warm lettering
  return { fg: new Color(c === 2 ? 0xfff6e0 : 0xffe7a8), bg: color.clone().multiplyScalar(0.22), fgGlow: 1.8, bgGlow: 0.7, frame: true };
}

/** Shelf-packs tallest first; returns the entries that did not fit. */
function pack(entries: Entry[], size: number, gap: number): { placed: Entry[]; rest: Entry[] } {
  const placed: Entry[] = [];
  const rest: Entry[] = [];
  const shelves: { y: number; h: number; x: number }[] = [];
  let top = 0;
  for (const e of [...entries].sort((a, b) => b.h - a.h || b.w - a.w)) {
    let shelf = shelves.find((s) => s.x + e.w + gap <= size && e.h <= s.h);
    if (!shelf && top + e.h + gap <= size) {
      shelf = { y: top, h: e.h, x: 0 };
      top += e.h + gap;
      shelves.push(shelf);
    }
    if (!shelf) {
      rest.push(e);
      continue;
    }
    e.x = shelf.x + gap / 2;
    e.y = shelf.y + gap / 2;
    shelf.x += e.w + gap;
    placed.push(e);
  }
  return { placed, rest };
}

type Page = Entry[];

/** Metres from (x, z) to the closest board drawn from this page. */
function nearestBoard(page: Page, x: number, z: number): number {
  let best = Infinity;
  for (const entry of page) for (const { sign } of entry.boards) best = Math.min(best, Math.hypot(sign.x - x, sign.z - z));
  return best;
}

export interface SignOptions {
  pageSize: number;
  maxPages: number;
  anisotropy: number;
}

const GAP = 6;

export class Signs {
  readonly group = new Group();
  private readonly pending: Page[] = [];
  private current: { page: Page; next: number } | null = null;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly widths = new Map<string, number>();
  readonly total: number;

  constructor(
    signs: readonly Sign[],
    private readonly uniforms: SharedUniforms,
    private readonly options: SignOptions,
    focusX: number,
    focusZ: number,
  ) {
    this.total = signs.length;
    this.canvas.width = this.canvas.height = options.pageSize;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is unavailable');
    this.ctx = ctx;
    this.plan(signs, focusX, focusZ);
  }

  get done(): boolean {
    return !this.current && this.pending.length === 0;
  }

  /** True while a board within `radius` metres of (x, z) has still to be put up. */
  pendingWithin(x: number, z: number, radius: number): boolean {
    const pages = this.current ? [this.current.page, ...this.pending] : this.pending;
    return pages.some((page) => nearestBoard(page, x, z) < radius);
  }

  private plan(signs: readonly Sign[], focusX: number, focusZ: number): void {
    if (signs.length === 0) return;
    const { pageSize, maxPages } = this.options;
    const area = signs.reduce((s, b) => s + b.w * b.h, 0);
    // pixels per metre: sharp when there are few signs, shrinking to stay within the page budget
    let density = Math.min(150, Math.sqrt((pageSize * pageSize * maxPages * 0.72) / area));
    const limit = pageSize / 2;

    for (;;) {
      const entries = new Map<string, Entry>();
      const distance = (s: Sign): number => Math.hypot(s.x - focusX, s.z - focusZ);
      for (const sign of [...signs].sort((a, b) => distance(a) - distance(b))) {
        const fit = Math.min(1, limit / (Math.max(sign.w, sign.h) * density));
        const w = Math.max(16, Math.round(sign.w * density * fit));
        const h = Math.max(16, Math.round(sign.h * density * fit));
        const key = `${sign.t}\u0000${w}x${h}:${sign.v}:${sign.c}`;
        let entry = entries.get(key);
        if (!entry) {
          entry = { sign, look: lookFor(sign), w, h, x: 0, y: 0, boards: [] };
          entries.set(key, entry);
        }
        entry.boards.push({ sign, brightness: 0.8 + (hashString(`${sign.t}${sign.x}${sign.y}`) % 100) / 220 });
      }

      let queue = [...entries.values()];
      const pages: Page[] = [];
      while (queue.length) {
        let used = 0;
        let count = 0;
        while (count < queue.length && used < pageSize * pageSize * 0.86) {
          used += (queue[count].w + GAP) * (queue[count].h + GAP);
          count++;
        }
        const { placed, rest } = pack(queue.slice(0, count), pageSize, GAP);
        if (!placed.length) break;
        queue = [...rest, ...queue.slice(count)];
        pages.push(placed);
      }
      if (pages.length <= maxPages || density < 16) {
        this.pending.push(...pages);
        return;
      }
      density *= 0.9;
    }
  }

  private readonly measure: Measure = (text) => {
    let width = this.widths.get(text);
    if (width === undefined) {
      this.ctx.font = `700 100px ${FONT}`;
      width = this.ctx.measureText(text).width / 100;
      this.widths.set(text, width);
    }
    return width;
  };

  private draw(entry: Entry): void {
    const { ctx } = this;
    const { sign, w, h, x, y, look } = entry;
    const layout = sign.v === 1 ? layoutVertical(sign.t, w, h, this.measure) : layoutHorizontal(sign.t, w, h, this.measure);
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    if (look.frame) {
      const line = Math.max(1.5, Math.min(w, h) * 0.035);
      ctx.lineWidth = line;
      ctx.strokeRect(line * 1.6, line * 1.6, w - line * 3.2, h - line * 3.2);
    }
    ctx.font = `700 ${Math.max(6, layout.fontPx * 0.94)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const item of layout.items) {
      ctx.save();
      ctx.translate(item.x, item.y);
      if (item.rotate) ctx.rotate(Math.PI / 2);
      ctx.scale(item.squeeze, 1);
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Works on atlas pages for roughly `budgetMs`, nearest to (x, z) first. */
  update(budgetMs: number, x: number, z: number): void {
    const start = performance.now();
    while (performance.now() - start < budgetMs) {
      if (!this.current) {
        if (!this.pending.length) return;
        this.pending.sort((a, b) => nearestBoard(a, x, z) - nearestBoard(b, x, z));
        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(0, 0, this.options.pageSize, this.options.pageSize);
        this.current = { page: this.pending.shift() as Page, next: 0 };
      }
      const job = this.current;
      if (job.next < job.page.length) this.draw(job.page[job.next++]);
      else {
        this.publish(job.page);
        this.current = null;
        if (!this.pending.length) this.canvas.width = this.canvas.height = 1;
      }
    }
  }

  private publish(page: Page): void {
    const size = this.options.pageSize;
    const rgba = this.ctx.getImageData(0, 0, size, size).data;
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4];
    const texture = new DataTexture(mask, size, size, RedFormat, UnsignedByteType);
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = this.options.anisotropy;
    texture.needsUpdate = true;

    const material = new MeshLambertMaterial();
    patchMaterial(
      material,
      { ...this.uniforms, uAtlas: { value: texture } },
      {
        key: 'sign',
        vertexPars: /* glsl */ `
        attribute vec2 aAtlas;
        attribute vec3 aFg;
        attribute vec3 aBg;
        attribute vec2 aGlow;
        varying vec2 vAtlas;
        varying vec3 vFg;
        varying vec3 vBg;
        varying vec2 vGlow;
      `,
        vertex: 'vAtlas = aAtlas; vFg = aFg; vBg = aBg; vGlow = aGlow;',
        fragmentPars: /* glsl */ `
        uniform sampler2D uAtlas;
        varying vec2 vAtlas;
        varying vec3 vFg;
        varying vec3 vBg;
        varying vec2 vGlow;
      `,
        after: {
          color_fragment: /* glsl */ `
          float ink = texture2D(uAtlas, vAtlas, -0.4).r;
          diffuseColor.rgb = mix(vBg, vFg, ink) * mix(0.95, 0.1, uNight);
        `,
          emissivemap_fragment: 'totalEmissiveRadiance += mix(vBg * vGlow.x, vFg * vGlow.y, ink) * uNight;',
        },
      },
    );

    const mesh = new Mesh(this.geometry(page), material);
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }

  private geometry(page: Page): BufferGeometry {
    const size = this.options.pageSize;
    const position: number[] = [];
    const normal: number[] = [];
    const atlas: number[] = [];
    const fg: number[] = [];
    const bg: number[] = [];
    const glow: number[] = [];
    const index: number[] = [];
    const edge = new Color(0x26272d);

    for (const entry of page) {
      const u0 = entry.x / size;
      const v0 = entry.y / size;
      const u1 = (entry.x + entry.w) / size;
      const v1 = (entry.y + entry.h) / size;
      for (const { sign, brightness } of entry.boards) {
        /** A rectangle facing `n`: centre, half extents along the unit vectors `r` (rightwards) and `up`. */
        const quad = (c: number[], r: number[], up: number[], hw: number, hh: number, n: number[], art: boolean): void => {
          const base = position.length / 3;
          const look = entry.look;
          const corners = [
            [-1, -1, u0, v1],
            [1, -1, u1, v1],
            [1, 1, u1, v0],
            [-1, 1, u0, v0],
          ];
          for (const [a, b, u, v] of corners) {
            position.push(
              c[0] + r[0] * a * hw + up[0] * b * hh,
              c[1] + r[1] * a * hw + up[1] * b * hh,
              c[2] + r[2] * a * hw + up[2] * b * hh,
            );
            normal.push(n[0], n[1], n[2]);
            atlas.push(art ? u : 0, art ? v : 0);
            const f = art ? look.fg : edge;
            const g = art ? look.bg : edge;
            fg.push(f.r, f.g, f.b);
            bg.push(g.r, g.g, g.b);
            glow.push(art ? look.bgGlow * brightness : 0, art ? look.fgGlow * brightness : 0);
          }
          index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };

        const len = Math.hypot(sign.nx, sign.nz) || 1;
        const n = [sign.nx / len, 0, sign.nz / len];
        const t = [n[2], 0, -n[0]];
        const up = [0, 1, 0];
        const at = (along: number, out: number, rise: number): number[] => [
          sign.x + t[0] * along + n[0] * out,
          sign.y + rise,
          sign.z + t[2] * along + n[2] * out,
        ];
        const hw = sign.w / 2;
        const hh = sign.h / 2;
        const back = [-t[0], 0, -t[2]];
        const inward = [-n[0], 0, -n[2]];
        if (sign.v === 1) {
          // blade sign: two faces looking up and down the street, board sticking out along n
          const half = 0.09;
          quad(at(half, 0, 0), inward, up, hw, hh, t, true);
          quad(at(-half, 0, 0), n, up, hw, hh, back, true);
          quad(at(0, hw, 0), t, up, half, hh, n, false);
          quad(at(0, 0, hh), n, t, hw, half, up, false);
          quad(at(0, 0, -hh), n, back, hw, half, [0, -1, 0], false);
        } else {
          const front = 0.14;
          const rear = 0.02;
          const mid = (front + rear) / 2;
          const depth = (front - rear) / 2;
          quad(at(0, front, 0), t, up, hw, hh, n, true);
          quad(at(hw, mid, 0), inward, up, depth, hh, t, false);
          quad(at(-hw, mid, 0), n, up, depth, hh, back, false);
          quad(at(0, mid, hh), t, inward, hw, depth, up, false);
          quad(at(0, mid, -hh), t, n, hw, depth, [0, -1, 0], false);
        }
      }
    }

    const geometry = new BufferGeometry();
    const set = (name: string, data: number[], n: number): void => {
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), n));
    };
    set('position', position, 3);
    set('normal', normal, 3);
    set('aAtlas', atlas, 2);
    set('aFg', fg, 3);
    set('aBg', bg, 3);
    set('aGlow', glow, 2);
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

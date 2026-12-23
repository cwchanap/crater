/** The station's direction signs: hung panels lettered on canvas, readable from both sides. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { FONT } from './signs';
import type { StationSign } from './world';

interface Look {
  back: string;
  ink: string;
  sub: string;
  arrow: string;
  /** A line in the colour of the operator or mall, along the foot. */
  band: string | null;
}

const LOOKS: Record<StationSign['style'], Look> = {
  jr: { back: '#15171b', ink: '#ffffff', sub: '#d9dbe0', arrow: '#ffd400', band: '#3a9b35' },
  metro: { back: '#f2f2ee', ink: '#111318', sub: '#44474e', arrow: '#111318', band: '#d7000f' },
  subnade: { back: '#2b1a10', ink: '#fff2dc', sub: '#ffc878', arrow: '#ffc878', band: '#e8740c' },
  exit: { back: '#ffd400', ink: '#141519', sub: '#141519', arrow: '#141519', band: null },
  entrance: { back: '#16233f', ink: '#ffffff', sub: '#ffffff', arrow: '#ffd400', band: '#3a9b35' },
};

const PAGE = 2048;
/** Pixels per metre, lowered for very wide boards. */
const DENSITY = 200;
const GAP = 8;
/** How far apart the two faces of a panel are. */
const HALF_DEPTH = 0.035;

/** The other side of a panel points the other way along the same corridor. */
export function mirrored(arrow: StationSign['arrow']): StationSign['arrow'] {
  return arrow === 'left' ? 'right' : arrow === 'right' ? 'left' : arrow;
}

interface Art {
  sign: StationSign;
  arrow: StationSign['arrow'];
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

function draw(ctx: CanvasRenderingContext2D, art: Art): void {
  const { sign, arrow, x, y, w, h } = art;
  const look = LOOKS[sign.style];
  ctx.save();
  ctx.translate(x, y);
  // a margin of the same colour, so that mipmaps do not bleed the neighbours in
  ctx.fillStyle = look.back;
  ctx.fillRect(-GAP / 2, -GAP / 2, w + GAP, h + GAP);
  if (look.band) {
    ctx.fillStyle = look.band;
    ctx.fillRect(0, h * 0.89, w, h * 0.11 + GAP / 2);
  }

  let left = h * 0.18;
  let right = w - h * 0.18;
  if (arrow) {
    const size = h * 0.62;
    const at = arrow === 'right' ? right - size / 2 : left + size / 2;
    if (arrow === 'right') right -= size + h * 0.12;
    else left += size + h * 0.12;
    ctx.save();
    ctx.translate(at, h * 0.45);
    ctx.rotate(arrow === 'up' ? 0 : arrow === 'left' ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillStyle = look.arrow;
    ctx.beginPath();
    for (const [px, py] of [
      [0, -0.5],
      [0.45, -0.02],
      [0.14, -0.02],
      [0.14, 0.48],
      [-0.14, 0.48],
      [-0.14, -0.02],
      [-0.45, -0.02],
    ])
      ctx.lineTo(px * size, py * size);
    ctx.fill();
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const centre = (left + right) / 2;
  ctx.fillStyle = look.ink;
  ctx.font = `700 ${h * 0.42}px ${FONT}`;
  ctx.fillText(sign.ja, centre, h * 0.33, right - left);
  ctx.fillStyle = look.sub;
  ctx.font = `700 ${h * 0.21}px ${FONT}`;
  ctx.fillText(sign.en, centre, h * 0.69, right - left);
  ctx.restore();
}

/** Places the artworks on as many pages as they need, tallest first. Returns the number of pages. */
export function shelve(art: { x: number; y: number; w: number; h: number; page: number }[]): number {
  let page = 0;
  let x = GAP / 2;
  let y = GAP / 2;
  let shelf = 0;
  for (const a of [...art].sort((p, q) => q.h - p.h)) {
    if (x + a.w + GAP > PAGE) {
      x = GAP / 2;
      y += shelf + GAP;
      shelf = 0;
    }
    if (y + a.h + GAP > PAGE) {
      page++;
      x = y = GAP / 2;
      shelf = 0;
    }
    Object.assign(a, { x, y, page });
    x += a.w + GAP;
    shelf = Math.max(shelf, a.h);
  }
  return art.length ? page + 1 : 0;
}

/** Signs marked `entrance` stand in the street and go with the city; the rest are inside. */
export function buildStationSigns(signs: readonly StationSign[], anisotropy: number): { inside: Group; street: Group } {
  const inside = new Group();
  const street = new Group();
  const arts = new Map<string, Art>();
  const artFor = (sign: StationSign, arrow: StationSign['arrow']): Art => {
    const key = [sign.ja, sign.en, sign.style, arrow, sign.w, sign.h].join('|');
    let art = arts.get(key);
    if (!art) {
      const density = Math.min(DENSITY, (PAGE - GAP) / 2 / sign.w);
      art = { sign, arrow, x: 0, y: 0, w: Math.round(sign.w * density), h: Math.round(sign.h * density), page: 0 };
      arts.set(key, art);
    }
    return art;
  };
  const faces = signs.map((sign) => ({ sign, front: artFor(sign, sign.arrow), rear: artFor(sign, mirrored(sign.arrow)) }));
  const pages = shelve([...arts.values()]);

  for (let page = 0; page < pages; page++) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PAGE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    for (const art of arts.values()) if (art.page === page) draw(ctx, art);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = anisotropy;

    for (const [group, isStreet] of [
      [inside, false],
      [street, true],
    ] as const) {
      const position: number[] = [];
      const uv: number[] = [];
      const color: number[] = [];
      const index: number[] = [];
      /** A quad from its corners, counter-clockwise seen from the front. */
      const quad = (corners: number[][], uvs: number[][], shade: number): void => {
        const base = position.length / 3;
        corners.forEach((c, i) => {
          position.push(...c);
          uv.push(...uvs[i]);
          color.push(shade, shade, shade);
        });
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      for (const { sign, front, rear } of faces) {
        if ((sign.style === 'entrance') !== isStreet) continue;
        const length = Math.hypot(sign.nx, sign.nz) || 1;
        const nx = sign.nx / length;
        const nz = sign.nz / length;
        for (const [art, side] of [
          [front, 1],
          [rear, -1],
        ] as const) {
          if (art.page !== page) continue;
          // rightwards to whoever faces this side
          const tx = nz * side;
          const tz = -nx * side;
          const at = (across: number, up: number): number[] => [
            sign.x + tx * across + nx * side * HALF_DEPTH,
            sign.y + up,
            sign.z + tz * across + nz * side * HALF_DEPTH,
          ];
          const [u0, u1] = [art.x / PAGE, (art.x + art.w) / PAGE];
          const [v0, v1] = [1 - (art.y + art.h) / PAGE, 1 - art.y / PAGE];
          const hw = sign.w / 2;
          const hh = sign.h / 2;
          quad(
            [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)],
            [
              [u0, v0],
              [u1, v0],
              [u1, v1],
              [u0, v1],
            ],
            0.92,
          );
          // the hangers: two dark rods, taking their colour from black
          if (!isStreet) {
            for (const across of [-hw * 0.7, hw * 0.7]) {
              quad(
                [at(across - 0.015, hh), at(across + 0.015, hh), at(across + 0.015, hh + 0.3), at(across - 0.015, hh + 0.3)],
                [
                  [u0, v0],
                  [u0, v0],
                  [u0, v0],
                  [u0, v0],
                ],
                0.03,
              );
            }
          }
        }
      }
      if (!index.length) continue;
      const geometry = new BufferGeometry()
        .setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
        .setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
        .setAttribute('color', new BufferAttribute(new Float32Array(color), 3))
        .setIndex(index);
      geometry.computeBoundingSphere();
      group.add(new Mesh(geometry, new MeshBasicMaterial({ map, vertexColors: true, fog: isStreet })));
    }
  }
  return { inside, street };
}

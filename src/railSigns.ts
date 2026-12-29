/**
 * The signs of the line's stations (docs/railway.md): the name boards with the stations either side, the numbers of
 * the platforms, the gates and the ways, lettered once on canvas; and the departure boards, each on a canvas of its own
 * that is drawn again only when what it says changes. Those of a station hang there only while the player is near: the
 * canvases of all of them together are more than a phone has room for.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, type Texture } from 'three';
import { boxAround, within, type Bounds } from './collision';
import { ARRIVING, trackOf, type Line } from './railway';
import { FONT } from './signs';
import { shelve } from './stationSigns';
import type { RailSign, RailwayData } from './world';

/** Pixels per metre, the size of a page of the standing signs, and how far behind its face the other side of one is. */
const DENSITY = 200;
const PAGE = 2048;
const BACK = 0.02;
/** m from a station's signs at which they are hung, and further off, at which they are taken down. */
const NEAR = 400;
const GONE = 500;
const DARK = '#15171b';
const WHITE = '#f4f4ef';
const INK = '#17181c';
const GREY = '#9aa0aa';
const YELLOW = '#ffd400';

/** What stands in place of where the trains go where they end: they take nobody on there. */
export const ARRIVALS_ONLY = ['降車専用', 'Arrivals only'] as const;

type Station = RailwayData['stations'][number];

/** How long until a train that is `eta` s off, as a departure board puts it: at its `last` stop it goes nowhere else. */
export function until(eta: number, last = false): [ja: string, en: string] {
  // it stands a while with its doors shut, so not "Boarding"
  if (eta <= 0) return last ? ['到着', 'Arrived'] : ['停車中', 'Stopped'];
  if (eta <= ARRIVING) return ['まもなく', 'Arriving'];
  const minutes = Math.ceil(eta / 60);
  return [`${minutes}分`, `${minutes} min`];
}

/** The sign as it is to be read: at the platform where a track ends, arrivals only in place of where its trains go. */
function told(data: RailwayData, sign: RailSign): RailSign {
  const track = data.tracks.find(({ stops }, i) => {
    const { station, platform } = stops[stops.length - 1];
    return station === sign.station && platform === sign.platform && !data.tracks.some(({ after }) => after === i);
  });
  if (!track) return sign;
  const [ja, en] = ARRIVALS_ONLY;
  return { ...sign, ja: sign.ja?.replace(track.nameJa, ja), en: sign.en?.replace(track.name, en) };
}

/**
 * The stations next to `station` on the line, to the left and to the right of whoever reads a board there whose
 * rightwards is (tx, tz). Follow one service so the end of one section never points to the start of another: that on which
 * the station's number is `code`.
 */
export function neighbours(
  data: RailwayData,
  station: number,
  tx: number,
  tz: number,
  code = data.stations[station].code,
): [left: Station | null, right: Station | null] {
  for (const line of data.tracks) {
    const { stops } = line;
    const index = stops.findIndex((s) => s.station === station && (s.code ?? data.stations[station].code) === code);
    if (index < 0) continue;
    const track = trackOf(data, line);
    const [x, z] = track.at(stops[index].s);
    const beside = [stops[index - 1], stops[index + 1]].flatMap((stop) => {
      if (!stop) return [];
      const [nextX, nextZ] = track.at(stop.s);
      return [{ next: data.stations[stop.station], along: (nextX - x) * tx + (nextZ - z) * tz }];
    });
    if (!beside.length) return [null, null];
    if (beside.length === 1) return beside[0].along < 0 ? [beside[0].next, null] : [null, beside[0].next];
    // the line may turn at the station, with both of them on one side of it
    const [left, right] = beside.sort((a, b) => a.along - b.along);
    return [left.next, right.next];
  }
  return [null, null];
}

/** Writes `words` with their middle at (x, y), squeezed into `width` if need be. */
function write(
  ctx: CanvasRenderingContext2D,
  words: string,
  x: number,
  y: number,
  size: number,
  colour: string,
  width: number,
  align: CanvasTextAlign = 'center',
): void {
  ctx.fillStyle = colour;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(words, x, y, width);
}

/** What is written in on a ground of `colour`, "#rrggbb": dark, or light where that would not be read. */
export function inkOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 110 ? WHITE : INK;
}

/** The square of a station's number, "JY" over "18", in the colour of its line. */
function badge(ctx: CanvasRenderingContext2D, colour: string, code: string, x: number, y: number, size: number): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = colour;
  ctx.lineWidth = size * 0.1;
  ctx.strokeRect(x + size * 0.05, y + size * 0.05, size * 0.9, size * 0.9);
  const [, letters, number] = /^([A-Z]*)(.*)$/.exec(code)!;
  write(ctx, letters, x + size / 2, y + size * 0.3, size * 0.26, INK, size * 0.8);
  write(ctx, number, x + size / 2, y + size * 0.67, size * 0.42, INK, size * 0.8);
}

function arrow(ctx: CanvasRenderingContext2D, way: 'up' | 'left' | 'right', x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(way === 'up' ? 0 : way === 'left' ? -Math.PI / 2 : Math.PI / 2);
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

/** The face of a standing sign, drawn over (0, 0) .. (w, h). */
function face(ctx: CanvasRenderingContext2D, data: RailwayData, sign: RailSign, w: number, h: number): void {
  const { name, nameJa, line = data.line, ...station } = data.stations[sign.station];
  const { code = station.code, color = line.color } = sign;
  const fill = (colour: string, x = 0, y = 0, width = w, height = h): void => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, width, height);
  };
  if (sign.kind === 'name') {
    fill(WHITE);
    badge(ctx, color, code, h * 0.1, h * 0.1, h * 0.46);
    write(ctx, nameJa, w / 2, h * 0.25, h * 0.32, INK, w - h * 1.4);
    write(ctx, name, w / 2, h * 0.51, h * 0.16, INK, w - h * 1.4);
    fill(color, 0, h * 0.64, w, h * 0.09);
    const [before, after] = neighbours(data, sign.station, ...rightOf(sign), code);
    const left = sign.left ?? (before && `${before.nameJa} ${before.name}`);
    const right = sign.right ?? (after && `${after.name} ${after.nameJa}`);
    if (left) write(ctx, `◀ ${left}`, h * 0.1, h * 0.86, h * 0.14, INK, w * 0.44, 'left');
    if (right) write(ctx, `${right} ▶`, w - h * 0.1, h * 0.86, h * 0.14, INK, w * 0.44, 'right');
  } else if (sign.kind === 'platform') {
    // the number in the line's colour, then where its trains go
    const platform = sign.platform ?? '';
    const said = (words: string | undefined): string => words?.replace(new RegExp(`^${platform}(番線)?\\s*`), '') ?? '';
    fill(DARK);
    fill(color, 0, 0, h * 1.2, h);
    write(ctx, platform, h * 0.6, h * 0.53, h * 0.72, inkOn(color), h);
    write(ctx, said(sign.ja) || '番線', h * 1.4, h * 0.36, h * 0.4, '#ffffff', w - h * 1.6, 'left');
    write(ctx, said(sign.en) || `Platform ${platform}`, h * 1.4, h * 0.76, h * 0.25, GREY, w - h * 1.6, 'left');
  } else {
    const ja = sign.ja ?? nameJa;
    const en = sign.en ?? name;
    const out = sign.kind === 'way' && ja.includes('出口');
    fill(out ? YELLOW : DARK);
    if (!out) fill(color, 0, h * 0.89, w, h * 0.11);
    let [from, to] = [h * 0.18, w - h * 0.18];
    const way = sign.arrow;
    if (way) {
      const size = h * 0.62;
      ctx.fillStyle = out ? INK : YELLOW;
      arrow(ctx, way, way === 'right' ? to - size / 2 : from + size / 2, h * 0.45, size);
      if (way === 'right') to -= size + h * 0.12;
      else from += size + h * 0.12;
    }
    write(ctx, ja, (from + to) / 2, h * 0.33, h * 0.42, out ? INK : '#ffffff', to - from);
    write(ctx, en, (from + to) / 2, h * 0.7, h * 0.21, out ? INK : GREY, to - from);
  }
}

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  return [canvas, ctx];
}

function textureOf(canvas: HTMLCanvasElement, anisotropy: number): CanvasTexture {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = anisotropy;
  return map;
}

/** Quads gathered into one mesh. */
class Quads {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  /** Corners counter-clockwise seen from the front, from the bottom left. */
  add(corners: number[][], [u0, v0, u1, v1]: number[], shade: number): void {
    const base = this.position.length / 3;
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    corners.forEach((corner, i) => {
      this.position.push(...corner);
      this.uv.push(...uvs[i]);
      this.color.push(shade, shade, shade);
    });
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3))
      .setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
      .setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3))
      .setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }

  mesh(map: Texture): Mesh<BufferGeometry, MeshBasicMaterial> {
    return new Mesh(this.geometry(), new MeshBasicMaterial({ map, vertexColors: true }));
  }
}

/** Rightwards to whoever reads a sign. */
function rightOf({ nx, nz }: RailSign): [number, number] {
  const length = Math.hypot(nx, nz) || 1;
  return [nz / length, -nx / length];
}

/**
 * Hangs a sign, with `uv` of its picture, to be read from either side: but a way only from the side it faces, as its
 * arrow would point the wrong way from behind, where it is plain black. A board that is given as two signs a
 * few centimetres apart shows each its own face.
 */
function hang(quads: Quads, sign: RailSign, uv: number[]): void {
  const [tx, tz] = rightOf(sign);
  const [nx, nz] = [-tz, tx];
  const [hw, hh] = [sign.w / 2, sign.h / 2];
  for (const side of [1, -1]) {
    const shade = side < 0 && sign.kind === 'way' ? 0 : 0.94;
    const behind = side > 0 ? 0 : -BACK;
    const at = (across: number, up: number): number[] => [
      sign.x + tx * across * side + nx * behind,
      sign.y + up,
      sign.z + tz * across * side + nz * behind,
    ];
    quads.add([at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)], uv, shade);
  }
}

/** The DVC poster sheet: four rows of three wide ads above one row of six upright ones.
 * Stay inside each picture so the neighbouring colours don't bleed across its edges. */
function posterUV(x: number, y: number, w: number, h: number): number[] {
  return [(x + 2) / 1536, 1 - (y + h - 2) / 880, (x + w - 2) / 1536, 1 - (y + 2) / 880];
}

/** The window panels of the Yamanote model (tools/train.py, _boards), just inside its painted faces.
 * The cab takes the place of the last window. Reverse the order of the corners across the aisle. */
export function carPosters(cab: boolean): BufferGeometry {
  const quads = new Quads();
  // Cover the painted edges even when looking along the wall.
  const margin = 0.01;
  let i = 0;
  for (const side of [-1, 1]) {
    const x = side * 1.37;
    for (const z of [-9.27, -6.38, -5.33, -1.44, -0.39, 3.5, 4.55, 8.44]) {
      if (cab && z > 8) continue;
      const end = z + (Math.abs(z) > 8 ? 0.83 : 0.9);
      const [a, b] = side > 0 ? [z - margin, end + margin] : [end + margin, z - margin];
      quads.add(
        [
          [x, 3.15 - margin, a],
          [x, 3.15 - margin, b],
          [x, 3.39 + margin, b],
          [x, 3.39 + margin, a],
        ],
        posterUV((i % 3) * 512, Math.floor(i / 3) * 136, 512, 136),
        1,
      );
      i = (i + 1) % 12;
    }
  }
  return quads.geometry();
}

/** Does the width of one board extend to both sides of the other's plane? */
function straddles(board: RailSign, plane: RailSign): boolean {
  const [tx, tz] = rightOf(board);
  const distance = (board.x - plane.x) * plane.nx + (board.z - plane.z) * plane.nz;
  return Math.abs(distance) < (board.w / 2) * Math.abs(tx * plane.nx + tz * plane.nz);
}

/** A two-sided print fixed to the right edge of each Yamanote name board, clear of the walkway below. */
function platformPosters(data: RailwayData, map: Texture): Mesh {
  const quads = new Quads();
  let i = 0;
  for (const sign of data.signs) {
    if (sign.kind !== 'name' || !(sign.code ?? data.stations[sign.station].code).startsWith('JY')) continue;
    const [tx, tz] = rightOf(sign);
    const w = 0.64;
    const h = 0.84;
    const offset = (sign.w + w) / 2;
    const print = { ...sign, w, h, x: sign.x + tx * offset, z: sign.z + tz * offset, y: sign.y + (h - sign.h) / 2 };
    // At Kanda a departure board runs across the end of a name board.
    const blocked = data.signs.some(
      (other) =>
        other.station === sign.station &&
        Math.abs(other.y - print.y) < (other.h + h) / 2 &&
        straddles(print, other) &&
        straddles(other, print),
    );
    if (blocked) continue;
    hang(quads, print, posterUV(i * 256, 544, 256, 336));
    i = (i + 1) % 6;
  }
  return quads.mesh(map);
}

/** A departure board, and what it says now. */
interface Board {
  line: number;
  stop: number;
  /** Whether the trains end there. */
  last: boolean;
  ctx: CanvasRenderingContext2D;
  map: CanvasTexture;
  says: string;
}

/** The signs of a station, and what hangs there while they are up. */
interface StationSigns {
  signs: RailSign[];
  box: Bounds;
  lettered: { meshes: Mesh<BufferGeometry, MeshBasicMaterial>[]; boards: Board[] } | null;
}

export class RailSigns {
  readonly group = new Group();
  private readonly stations: StationSigns[];

  constructor(
    private readonly data: RailwayData,
    private readonly anisotropy: number,
    posters?: Texture,
  ) {
    if (posters) this.group.add(platformPosters(data, posters));
    this.stations = data.stations.flatMap((_, station) => {
      const signs = data.signs.filter((sign) => sign.station === station);
      return signs.length ? [{ signs, box: boxAround(signs.flatMap(({ x, z }) => [x, z])), lettered: null }] : [];
    });
  }

  /**
   * Hangs the signs of the stations near (x, z), with what their departure boards say at `clock`, and takes down those far
   * away. True if it hung any.
   */
  hang(x: number, z: number, lines: readonly Line[], clock: number): boolean {
    let hung = false;
    for (const station of this.stations) {
      if (!within(station.box, x, z, GONE)) this.takeDown(station);
      else if (!station.lettered && within(station.box, x, z, NEAR)) {
        station.lettered = this.letter(station.signs);
        hung = true;
      }
    }
    if (hung) this.update(lines, clock);
    return hung;
  }

  /** Brings the departure boards up to `clock`. */
  update(lines: readonly Line[], clock: number): void {
    for (const { lettered } of this.stations) {
      for (const board of lettered?.boards ?? []) {
        const next = lines[board.line].timetable.arrivals(board.stop, clock, 2).map((eta) => until(eta, board.last));
        const says = next.join();
        if (says === board.says) continue;
        board.says = says;
        this.draw(board, next);
        board.map.needsUpdate = true;
      }
    }
  }

  private letter(signs: readonly RailSign[]): StationSigns['lettered'] {
    const { data, anisotropy } = this;
    const meshes: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
    const boards: Board[] = [];
    const standing = signs
      .filter((sign) => sign.kind !== 'departures')
      .map((sign) => ({ sign: told(data, sign), x: 0, y: 0, w: Math.round(sign.w * DENSITY), h: Math.round(sign.h * DENSITY), page: 0 }));
    const pages = shelve(standing);
    for (let page = 0; page < pages; page++) {
      const arts = standing.filter((art) => art.page === page);
      // no taller than what is on it
      const height = Math.max(...arts.map(({ y, h }) => y + h));
      const [canvas, ctx] = canvasOf(PAGE, height);
      const quads = new Quads();
      for (const { sign, x, y, w, h } of arts) {
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        face(ctx, data, sign, w, h);
        ctx.restore();
        hang(quads, sign, [x / PAGE, 1 - (y + h) / height, (x + w) / PAGE, 1 - y / height]);
      }
      meshes.push(quads.mesh(textureOf(canvas, anisotropy)));
    }

    for (const sign of signs) {
      if (sign.kind !== 'departures') continue;
      const found = data.tracks.flatMap((track, line) =>
        track.stops.map(({ station, platform }, stop) => ({ line, stop, station, platform, last: stop === track.stops.length - 1 })),
      );
      const at = found.filter((s) => s.station === sign.station && (!sign.platform || s.platform === sign.platform));
      // where trains go back, when they leave
      const here = at.find(({ last }) => !last) ?? at[0];
      if (!here) continue;
      const [canvas, ctx] = canvasOf(Math.round(sign.w * DENSITY), Math.round(sign.h * DENSITY));
      const map = textureOf(canvas, anisotropy);
      const quads = new Quads();
      hang(quads, sign, [0, 0, 1, 1]);
      meshes.push(quads.mesh(map));
      boards.push({ line: here.line, stop: here.stop, last: here.last, ctx, map, says: '' });
    }
    if (meshes.length) this.group.add(...meshes);
    return { meshes, boards };
  }

  private takeDown(station: StationSigns): void {
    for (const mesh of station.lettered?.meshes ?? []) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    station.lettered = null;
  }

  private draw({ line, stop, last, ctx }: Board, next: readonly [string, string][]): void {
    const track = this.data.tracks[line];
    const { width: w, height: h } = ctx.canvas;
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = (track.line ?? this.data.line).color;
    ctx.fillRect(0, 0, w, h * 0.06);
    const [ja, en] = last ? ARRIVALS_ONLY : [track.nameJa, track.name];
    write(ctx, `${track.stops[stop].platform}番線 ${ja}`, h * 0.12, h * 0.23, h * 0.2, '#ffffff', w * 0.55, 'left');
    write(ctx, en, w - h * 0.12, h * 0.23, h * 0.13, GREY, w * 0.4, 'right');
    next.forEach(([when, soon], i) => {
      const y = h * (0.52 + i * 0.3);
      write(ctx, ['先発', '次発'][i], h * 0.12, y, h * 0.18, GREY, w * 0.16, 'left');
      write(ctx, when, w * 0.22, y, h * 0.23, '#ffb52e', w * 0.34, 'left');
      write(ctx, soon, w - h * 0.12, y, h * 0.19, '#ffb52e', w * 0.34, 'right');
    });
  }
}

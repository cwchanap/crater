/**
 * The city on the Places panel: what is drawn at which scale, and what a tap on it finds. It shows one kind of thing at a time,
 * its layer. From afar it names the districts, and closer in the neighbourhoods and the things themselves.
 */
import { cityAt } from './cities';
import type { Bounds } from './collision';
import type { CityMap } from './cityMap';
import { nameOf } from './cityNames';
import { reading, signed } from './language';
import { PanZoom, type View } from './panZoom';
import type { MapLine, MapStation, MapStop, Platform, RailMap } from './railMap';
import { SERVICES } from './rental';
import { drawArrow, drawDiamond, drawHouse, drawRing, locate, mapView } from './wayfinding';
import type { Area, BikeStation, District, WorldData } from './world';

/** The kinds of things there are to see, one at a time. */
export type Layer = 'landmark' | 'station' | 'bikes' | 'home' | 'store';

/** Something on the map that one can go to. */
export interface Spot {
  kind: Layer;
  x: number;
  z: number;
  nameJa: string;
  /** The reading of its name, or what it is. */
  about: string;
  /** Of a bike station or a store. */
  colour?: string;
  service?: BikeStation['service'];
  rented?: boolean;
  /** Of a station, or of some of its lines there alone: which those are, and the same for fewer of them. */
  station?: MapStation;
  stops?: readonly MapStop[];
  part?(stops: readonly MapStop[]): Spot;
  go(): void;
}

interface Player {
  x: number;
  z: number;
  facing: number;
  bike: { service: keyof typeof SERVICES; x: number; z: number; ridden: boolean } | null;
}

/** Pixels at the edges of the map that lie under its buttons and the credits. */
export interface Covered {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The landmarks of the chosen district with their labels in the list. */
export type Chosen = ReadonlyMap<Spot, string>;

interface Pixel {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** m across the shorter side of the map when it opens. */
const AROUND = 1800;
/** The same, at the least, for the railways: enough to see where a line goes. */
const RAILWAYS = 5500;
/** Pixels per metre from which there are the landmarks and the neighbourhoods rather than the districts, and the names of things. */
const PLACES = 0.12;
const NAMES = 0.3;
/** The same for the stores, which stand close together, and how small a mark for one is from afar. */
const STORE_NAMES = 0.8;
const STORE_DOT = 2.5;
/** How dark the city is under the railways. */
const DIM = 'rgb(11 14 26 / 0.55)';

const BADGE_RADIUS = 9.5;
/** Pixels between the places of a tab and what they must stay clear of, and between that and the middle of a number. */
const CLEAR = 24;
const EDGE = BADGE_RADIUS + 2;
/** The furthest a number may move from its place to clear the other numbers. */
const SPREAD = 128;
/** How far (CSS pixels) the middle of a number stays from that of the player's arrow. */
const OFF_PLAYER = 24;
/** How far to each side of its middle that arrow is kept clear of names. */
const ARROW = 12;
/** How far off its middle a mark may be tapped. */
const REACH = 22;
/** Pixels the arrow keys move the map by, and how far from its middle Enter finds something: all is in reach of some step. */
const PAN = 80;
const KEY_REACH = 60;
const PAPER = '#f6f4ee';
const INK = '#16181d';
const YELLOW = '#ffd400';
const NIGHT = '#0b0e1a';

/**
 * The closest free spot for each number, in list order, clear of the player's arrow. It goes by where things are to each other
 * only, so that no number moves about while the map is dragged.
 */
function badges(pins: Pixel[], arrow: Pixel, room?: Box): Pixel[] {
  const placed: Pixel[] = [];
  function place({ x, y }: Pixel): Pixel {
    for (let radius = 0; radius <= SPREAD; radius += 2) {
      // Farther out, sample more directions so a gap between numbers cannot fall between two rays.
      const steps = radius ? Math.max(16, radius) : 1;
      for (let i = 0; i < steps; i++) {
        const angle = (i * 2 * Math.PI) / steps;
        const u = x + radius * Math.sin(angle);
        const v = y - radius * Math.cos(angle);
        if (room && (u < room.left || u > room.right || v < room.top || v > room.bottom)) continue;
        if (Math.hypot(u - arrow.x, v - arrow.y) < OFF_PLAYER) continue;
        if (placed.every((p) => Math.hypot(u - p.x, v - p.y) >= 22)) return { x: u, y: v };
      }
    }
    return { x, y };
  }
  for (const pin of pins) placed.push(place(pin));
  return placed;
}

type Line = readonly [text: string, size: number, weight: number];
/** Where on the canvas a point of the ground is. */
type At = (place: { x: number; z: number }) => Pixel;
/** Draws a spot, if it is in view, and minds where. */
type Mark = (spot: Spot, size: number, paint: (x: number, y: number) => void, place?: Pixel) => void;

const font = (size: number, weight: number): string => `${weight} ${size}px system-ui, sans-serif`;

/** Writes names where there is room for them, the first come first. */
class Labels {
  private readonly boxes: Box[] = [];

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly room: Box,
  ) {}

  /** Keeps a square round a mark free. */
  keep(x: number, y: number, size: number): void {
    this.boxes.push({ left: x - size, top: y - size, right: x + size, bottom: y + size });
  }

  measure(lines: readonly Line[]): { wide: number; high: number } {
    const { ctx } = this;
    const written = lines.filter(([text]) => text);
    const widths = written.map(([text, size, weight]) => {
      ctx.font = font(size, weight);
      return ctx.measureText(text).width;
    });
    return { wide: Math.max(...widths), high: written.reduce((sum, [, size]) => sum + size * 1.25, 0) };
  }

  /** The lines one below the other, those that are not empty, the first with its top at `y`. Returns where they are, or null for want of room. */
  write(x: number, y: number, lines: readonly Line[], colour: string): Box | null {
    const { ctx } = this;
    const { wide, high } = this.measure(lines);
    const box = { left: x - wide / 2 - 3, top: y, right: x + wide / 2 + 3, bottom: y + high };
    const { left, top, right, bottom } = this.room;
    if (box.left < left || box.top < top || box.right > right || box.bottom > bottom) return null;
    if (this.boxes.some((b) => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top)) return null;
    this.boxes.push(box);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#0b0e1acc';
    ctx.fillStyle = colour;
    let line = y;
    for (const [text, size, weight] of lines) {
      if (!text) continue;
      ctx.font = font(size, weight);
      ctx.strokeText(text, x, line + size * 0.62);
      ctx.fillText(text, x, line + size * 0.62);
      line += size * 1.25;
    }
    return box;
  }
}

export class BigMap {
  private readonly hand: PanZoom;
  private readonly areaLabels: Area[][];
  private spots: readonly Spot[] = [];
  private chosen: Chosen = new Map();
  private layer: Layer = 'landmark';
  /** How close the map gets again once it no longer shows the railways, for which it backed off. */
  private before = 0;
  /** The line that stands out among the railways. */
  private line: MapLine | null = null;
  private player: Player = { x: 0, z: 0, facing: 0, bike: null };
  /** The one tapped last, with a ring round it. */
  private picked: Spot | null = null;
  /** The view of the chosen district, whether or not it is the present one. */
  private fitted: View = { x: 0, z: 0, scale: 1 };
  /** What the map was last moved to show whole, and the view that does. */
  private held: { places: readonly { x: number; z: number }[]; view: View } | null = null;
  /** What was drawn where, the topmost last. */
  private marks: (Pixel & { size: number; tap(): void })[] = [];
  /** The names that lead somewhere. */
  private names: (Box & { tap(): void })[] = [];

  /**
   * `pick` is told what was tapped, or null for a tap beside everything; `choose` the number of a district.
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly map: CityMap,
    private readonly data: Pick<WorldData, 'bounds' | 'districts' | 'areas' | 'landmarks'>,
    private readonly rail: RailMap,
    private readonly on: { pick(spot: Spot | null): void; choose(district: number): void; covered(): Covered },
  ) {
    this.hand = new PanZoom(canvas, data.bounds, { change: () => this.draw(), tap: (x, y) => this.tap(x, y) });
    // One address can be split across several sections. Try its widest part first, then the others if crowded or off screen.
    const groups = new Map<string, Area[]>();
    for (const area of data.areas) {
      // A fallback circle can have its centre inside a newer, more precise neighbourhood.
      if (!area.rings && locate(data, area.x, area.z).area !== area) continue;
      const parts = groups.get(area.nameJa) ?? [];
      parts.push(area);
      groups.set(area.nameJa, parts);
    }
    this.areaLabels = [...groups.values()].map((parts) => parts.sort((a, b) => b.r - a.r));
    // the canvas changes its shape with the screen
    new ResizeObserver(() => this.resize()).observe(canvas);
    // Zooming out can bring in dozens of sheets together. Draw them in one pass per frame.
    let queued = false;
    map.onLoad(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        this.draw();
      });
    });
    canvas.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && !e.repeat) return this.nearest(canvas.clientWidth / 2, canvas.clientHeight / 2, KEY_REACH)?.tap();
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
      if (!way) return;
      e.preventDefault();
      this.hand.pan(way[0] * PAN, way[1] * PAN);
    });
  }

  /** Opens on the streets round the player. */
  open(player: Player, spots: readonly Spot[]): void {
    this.line = null;
    this.player = player;
    this.spots = spots;
    this.picked = null;
    this.chosen = new Map();
    this.hand.jump(this.around());
    this.before = this.streets;
  }

  /** Turns to another city, all of it. */
  enter(bounds: Bounds): void {
    this.hand.bounds = bounds;
    this.hand.jump(this.holding(this.corners));
  }

  close(): void {
    this.hand.letGo();
    this.map.hide('places');
  }

  /** Shows things of this kind alone. The map stays where it is, unless there would be nothing to see. */
  show(layer: Layer): void {
    if (layer === this.layer) return;
    const back = this.layer === 'station';
    this.layer = layer;
    this.line = null;
    this.picked = null;
    const { x, z, scale: present } = this.hand.aim;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (layer === 'station') {
      this.before = present;
      return this.hand.glide({ x, z, scale: Math.min(present, Math.min(width, height) / RAILWAYS) });
    }
    const scale = back ? Math.max(present, this.before) : present;
    const own = this.spots.filter((spot) => spot.kind === layer);
    const inView = (spot: Spot): boolean => Math.abs(spot.x - x) * scale < width / 2 && Math.abs(spot.z - z) * scale < height / 2;
    if (!own.length || own.some(inView)) return scale === present ? this.draw() : this.hand.glide({ x, z, scale });
    const away = (spot: Spot): number => Math.hypot(spot.x - x, spot.z - z);
    const nearest = own.reduce((a, b) => (away(b) < away(a) ? b : a));
    this.hold([{ x, z }, nearest]);
  }

  /** Has one line stand out and all of it in view, or none. */
  follow(line: MapLine | null): void {
    this.line = line;
    if (line) this.hold(line.stations.map(({ stops }) => stops.find((stop) => stop.line === line)!));
    else this.draw();
  }

  /** Numbers the landmarks of a district, and goes there if asked to. */
  choose(chosen: Chosen, go: boolean): void {
    this.chosen = chosen;
    this.fitted = this.fit();
    if (!go) return this.draw();
    this.hand.glide(this.fitted);
    this.fitted = this.hand.aim;
  }

  /** Goes where all of these are in view. */
  private hold(places: readonly { x: number; z: number }[]): void {
    this.hand.glide(this.holding(places));
    this.held = { places, view: this.hand.aim };
  }

  /** With another size what was shown whole is fitted anew, until the map is moved by hand. Any other view stays as it is. */
  private resize(): void {
    const { held } = this;
    if (held && this.hand.aim === held.view) {
      this.hand.jump(this.holding(held.places));
      held.view = this.hand.aim;
      return;
    }
    if (this.hand.aim !== this.fitted) return this.hand.jump();
    this.fitted = this.fit();
    this.hand.jump(this.fitted);
    this.fitted = this.hand.aim;
  }

  pick(spot: Spot | null): void {
    if (spot === this.picked) return;
    this.picked = spot;
    this.draw();
  }

  zoom(steps: number): void {
    this.hand.zoom(steps);
  }

  toPlayer(): void {
    this.before = this.streets;
    this.hand.glide(this.around());
  }

  toCity(): void {
    this.before = 0;
    this.hold(this.corners);
  }

  /** Whether a place is in the city on the map: zoomed out on a wide screen it would reach as far as the other. */
  private shows(place: { x: number }): boolean {
    return cityAt(place) === cityAt({ x: this.hand.bounds.minX });
  }

  private get corners(): { x: number; z: number }[] {
    const { minX, maxX, minZ, maxZ } = this.hand.bounds;
    return [
      { x: minX, z: minZ },
      { x: maxX, z: maxZ },
    ];
  }

  /** The scale that shows the streets round the player. */
  private get streets(): number {
    return Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / AROUND;
  }

  private around(): { x: number; z: number; scale: number } {
    const { x, z } = this.player;
    return { x, z, scale: this.layer === 'station' ? (this.streets * AROUND) / RAILWAYS : this.streets };
  }

  /** The view that holds all of the chosen district. */
  private fit(): View {
    return this.holding(this.chosen.size ? [...this.chosen.keys()] : [this.player]);
  }

  /** The view that holds all of these, clear of what lies on the map. */
  private holding(places: readonly { x: number; z: number }[]): View {
    const { clientWidth, clientHeight } = this.canvas;
    const { left, top, right, bottom } = this.on.covered();
    const [width, height] = [clientWidth - left - right, clientHeight - top - bottom];
    // On a small phone, centre the walk so the numbers can spread to both sides, even at the edge of the city.
    const bounds = Math.min(width, height) < 2 * SPREAD ? undefined : this.hand.bounds;
    const { x, z, scale } = mapView(places, Math.max(width - 2 * CLEAR, 1), Math.max(height - 2 * CLEAR, 1), bounds);
    // A jump can draw immediately. Lay out the numbers against the same centre it will use.
    return this.hand.allowed({ x: x + (right - left) / 2 / scale, z: z + (bottom - top) / 2 / scale, scale });
  }

  /** Reserve the space under the controls at the district's fitted scale. Move the box with the pins on a drag. */
  private numberRoom(at: At): Box | undefined {
    if (this.hand.view.scale !== this.fitted.scale) return;
    const { clientWidth, clientHeight } = this.canvas;
    const { left, top, right, bottom } = this.on.covered();
    const middle = at(this.fitted);
    const x = middle.x - clientWidth / 2;
    const y = middle.y - clientHeight / 2;
    return { left: x + left + EDGE, top: y + top + EDGE, right: x + clientWidth - right - EDGE, bottom: y + clientHeight - bottom - EDGE };
  }

  /** Prefer the visible mark under the finger. In the gap between marks, take the nearest within reach. */
  private nearest(x: number, y: number, reach: number): BigMap['marks'][number] | null {
    let nearest: BigMap['marks'][number] | null = null;
    let closest = Infinity;
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mark = this.marks[i];
      const distance = Math.hypot(mark.x - x, mark.y - y);
      if (distance <= mark.size) return mark;
      if (distance < closest) {
        nearest = mark;
        closest = distance;
      }
    }
    return closest <= reach ? nearest : null;
  }

  private tap(x: number, y: number): void {
    // names keep clear of the marks themselves, but not of all the room round them that a finger has
    const name = this.names.find((n) => x >= n.left && x <= n.right && y >= n.top && y <= n.bottom);
    const hit = name ?? this.nearest(x, y, REACH);
    if (hit) hit.tap();
    else this.on.pick(null);
  }

  private draw(): void {
    const { canvas } = this;
    const { clientWidth: width, clientHeight: height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    const ratio = window.devicePixelRatio;
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, width, height);

    const { view } = this.hand;
    const { scale } = view;
    const px = (x: number): number => width / 2 + (x - view.x) * scale;
    const pz = (z: number): number => height / 2 + (z - view.z) * scale;
    const at = ({ x, z }: { x: number; z: number }): Pixel => ({ x: px(x), y: pz(z) });
    /** On the canvas, or so little beside it that part of it shows. */
    const seen = ({ x, y }: Pixel): boolean => x > -REACH && y > -REACH && x < width + REACH && y < height + REACH;
    // from afar many pixels of the picture make one here, which would be noise without this
    ctx.imageSmoothingQuality = scale < PLACES ? 'high' : 'low';
    const { layer, picked, player } = this;
    const reach = Math.max(width, height) / 2 / scale;
    const { minX, minZ, maxX, maxZ } = this.hand.bounds;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(minX), pz(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale);
    ctx.clip();
    ctx.translate(width / 2, height / 2);
    this.map.draw(ctx, view.x, view.z, scale, reach, 'places');
    if (layer === 'landmark') this.map.drawRoutes(ctx, view.x, view.z, scale, reach, 2);
    ctx.restore();

    this.marks = [];
    this.names = [];
    const { left, top, right, bottom } = this.on.covered();
    const labels = new Labels(ctx, { left, top, right: width - right, bottom: height - bottom });
    const spots = this.spots.filter((spot) => spot.kind === layer && this.shows(spot));
    const mark: Mark = (spot, size, paint, place = at(spot)) => {
      if (!seen(place)) return;
      paint(place.x, place.y);
      // the marks of a station part and join as the map is zoomed, so there it goes by the lines
      if (spot === picked || spot.stops?.some((stop) => picked?.stops?.includes(stop))) {
        ctx.beginPath();
        ctx.arc(place.x, place.y, size + 5, 0, Math.PI * 2);
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      labels.keep(place.x, place.y, size);
      this.marks.push({ ...place, size, tap: () => this.on.pick(spot) });
    };

    const me = at(player);
    labels.keep(me.x, me.y, ARROW);
    if (layer === 'station') {
      ctx.fillStyle = DIM;
      ctx.fillRect(0, 0, width, height);
      this.drawStations(labels, spots, this.rail.draw(ctx, at, scale, this.line), me, mark);
    } else if (layer === 'landmark') this.drawLandmarks(ctx, spots, at, mark);
    else for (const spot of spots) mark(spot, ...this.markOf(ctx, spot, scale));

    if (layer === 'bikes' && player.bike && !player.bike.ridden) {
      const bike = at(player.bike);
      drawRing(ctx, bike.x, bike.y, 6, SERVICES[player.bike.service].colour);
    }
    // white, to stand out from the pins
    if (this.shows(player)) drawArrow(ctx, me.x, me.y, -player.facing, 1.3, '#fff');

    // the stations are names enough
    if (layer === 'station') return;
    if (scale < PLACES) return this.drawDistricts(labels, at);
    const named = new Map<string, Spot>();
    if (scale >= (layer === 'store' ? STORE_NAMES : NAMES)) {
      const first = (spot: Spot): number => Number(this.chosen.has(spot));
      for (const spot of [...spots].sort((a, b) => first(b) - first(a))) {
        const place = at(spot);
        const name = (layer === 'landmark' && spot.about) || spot.nameJa;
        const box = seen(place) && labels.write(place.x, place.y + 12, [[name, 12, 700]], YELLOW);
        if (box) {
          this.names.push({ ...box, tap: () => this.on.pick(spot) });
          named.set(spot.nameJa, spot);
        }
      }
    }
    for (const parts of this.areaLabels) {
      // A landmark may share its name with a separate address, as at Akihabara Station.
      const pin = named.get(parts[0].nameJa);
      if (pin && parts.some((area) => Math.hypot(area.x - pin.x, area.z - pin.z) < area.r)) continue;
      for (const area of parts) {
        const { x, y } = at(area);
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const lines = [
          [area.nameJa, 13, 700],
          [reading(nameOf(area)), 10, 600],
        ] as const;
        if (labels.write(x, y - 14, lines, '#c9cede')) break;
      }
    }
  }

  /** How large the mark of a bike station, an apartment or a store is, and how it is drawn. */
  private markOf(ctx: CanvasRenderingContext2D, spot: Spot, scale: number): [size: number, paint: (x: number, y: number) => void] {
    if (spot.kind === 'bikes') return [7, (x, y) => drawDiamond(ctx, x, y, scale < PLACES ? 6 : 8, spot.colour!, 1.5)];
    if (spot.kind === 'home') return [10, (x, y) => drawHouse(ctx, x, y, 9.5, Boolean(spot.rented))];
    const half = scale < PLACES ? STORE_DOT : scale < NAMES ? 4 : 5.5;
    return [
      half + 1,
      (x, y) => {
        ctx.beginPath();
        ctx.rect(x - half, y - half, 2 * half, 2 * half);
        ctx.fillStyle = spot.colour!;
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = half > STORE_DOT ? 1.5 : 0.5;
        ctx.fill();
        ctx.stroke();
      },
    ];
  }

  /** The chosen district's by their numbers, and the others as dots. */
  private drawLandmarks(ctx: CanvasRenderingContext2D, spots: readonly Spot[], at: At, mark: Mark): void {
    const { scale } = this.hand.view;
    const dot = (x: number, y: number): void => {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = YELLOW;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    };
    if (scale >= PLACES) for (const spot of spots) if (!this.chosen.has(spot)) mark(spot, 6, dot);
    // a district too long for its places to be this far apart still has them all on the view it is chosen with
    if (scale >= Math.min(PLACES, this.fitted.scale * 0.98)) this.drawNumbers(ctx, at, mark);
  }

  /** The stations' names beside their marks, which are there already: first the ends of the lines, then where one changes. */
  private drawStations(labels: Labels, spots: readonly Spot[], marks: Map<MapStation, Platform[][]>, me: Pixel, mark: Mark): void {
    const shown = spots.filter(({ station }) => marks.has(station!));
    /** What a mark stands for: its station, or only the lines there that it covers. */
    const own = (spot: Spot, platforms: readonly Platform[]): Spot => {
      const stops = spot.stops!.filter((stop) => platforms.some((platform) => platform.stop === stop));
      return stops.length === spot.stops!.length ? spot : spot.part!(stops);
    };
    for (const spot of shown) {
      for (const platforms of marks.get(spot.station!)!) for (const place of platforms) mark(own(spot, platforms), 6, () => {}, place);
    }
    const ends = (station: MapStation): boolean =>
      station.stops.some(({ line: { stations } }) => station === stations[0] || station === stations[stations.length - 1]);
    const weight = ({ station }: Spot): number => station!.stops.length + (ends(station!) ? 10 : 0);
    for (const spot of shown.sort((a, b) => weight(b) - weight(a))) {
      const [name, under] = signed(nameOf(spot.station!));
      const close = this.hand.view.scale >= NAMES;
      const all = marks.get(spot.station!)!;
      for (const platforms of all) {
        // from afar one name is for all its marks
        const named = close || all.length === 1 ? own(spot, platforms) : spot;
        const text: Line[] = [
          [name, 13, 700],
          [under, 10, 600],
        ];
        if (close) text.push([named.stops!.map(({ code }) => code).join(' · '), 10, 700]);
        const { wide, high } = labels.measure(text);
        const [xs, ys] = [platforms.map((p) => p.x), platforms.map((p) => p.y)];
        const [middleX, middleY] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
        // a name goes round the player who stands at its mark
        const gap = platforms.some(({ x, y }) => Math.hypot(x - me.x, y - me.y) < 2 * ARROW) ? ARROW + 2 : 0;
        const [besideX, besideY] = [wide / 2 + 10 + gap, middleY - high / 2];
        const box = [
          [Math.max(...xs) + besideX, besideY],
          [Math.min(...xs) - besideX, besideY],
          [middleX, Math.max(...ys) + 9 + gap],
          [middleX, Math.min(...ys) - 9 - gap - high],
        ].reduce<Box | null>((found, [x, y]) => found ?? labels.write(x, y, text, PAPER), null);
        if (!box) continue;
        this.names.push({ ...box, tap: () => this.on.pick(named) });
        if (!close) break;
      }
    }
  }

  /** The numbers of the list, moved apart where they crowd, with a line to where each belongs. */
  private drawNumbers(ctx: CanvasRenderingContext2D, at: At, mark: Mark): void {
    const spots = [...this.chosen.keys()];
    const pins = spots.map(at);
    const numbers = badges(pins, at(this.player), this.numberRoom(at));
    // the lines first, so that they never cross a number
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    numbers.forEach(({ x, y }, i) => {
      if (Math.hypot(pins[i].x - x, pins[i].y - y) <= BADGE_RADIUS) return;
      ctx.moveTo(pins[i].x, pins[i].y);
      ctx.lineTo(x, y);
    });
    ctx.stroke();
    numbers.forEach((number, i) => {
      const paint = (x: number, y: number): void => {
        ctx.fillStyle = YELLOW;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, BADGE_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.chosen.get(spots[i])!, x, y + 0.5);
      };
      mark(spots[i], BADGE_RADIUS, paint, number);
    });
  }

  /** From afar each district is its name, which leads there. */
  private drawDistricts(labels: Labels, at: At): void {
    this.data.districts.forEach((district, i) => {
      const place = this.middleOf(district);
      if (!this.shows(place)) return;
      const middle = at(place);
      const lines = [
        [district.nameJa, 14, 700],
        [reading(nameOf(district)), 10, 600],
      ] as const;
      // over or under its place where the player or another name is on it
      for (const down of [-14, 12, -44]) {
        const box = labels.write(middle.x, middle.y + down, lines, PAPER);
        if (!box) continue;
        this.names.push({ ...box, tap: () => this.on.choose(i) });
        break;
      }
    });
  }

  /** The landmark in the midst of a district's: the middle of its box may lie outside the streets there are. */
  private middleOf({ id, box }: District): { x: number; z: number } {
    const own = this.data.landmarks.filter((l) => l.district === id);
    if (!own.length) return { x: (box[0] + box[2]) / 2, z: (box[1] + box[3]) / 2 };
    const x = own.reduce((sum, l) => sum + l.x, 0) / own.length;
    const z = own.reduce((sum, l) => sum + l.z, 0) / own.length;
    const away = (l: { x: number; z: number }): number => Math.hypot(l.x - x, l.z - z);
    return own.reduce((a, b) => (away(b) < away(a) ? b : a));
  }
}

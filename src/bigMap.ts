/**
 * The city on the Places panel: what is drawn at which scale, and what a tap on it finds. From afar it names the districts;
 * closer in come the places, bike stations and apartments; closest the stores and the names of it all.
 */
import type { CityMap } from './cityMap';
import { PanZoom, type View } from './panZoom';
import { SERVICES } from './rental';
import { drawArrow, drawDiamond, drawHouse, drawRing, locate, mapView } from './wayfinding';
import type { Area, District, WorldData } from './world';

/** Something on the map that one can go to. */
export interface Spot {
  kind: 'landmark' | 'home' | 'bikes' | 'store';
  x: number;
  z: number;
  nameJa: string;
  /** Its English name, or what it is. */
  about: string;
  /** Of a bike station or a store. */
  colour?: string;
  rented?: boolean;
  go(): void;
}

interface Player {
  x: number;
  z: number;
  facing: number;
  bike: { service: keyof typeof SERVICES; x: number; z: number; ridden: boolean } | null;
}

/** What the chosen tab has: its places with their labels in the list, and the bike station that leads it. */
export interface Chosen {
  labels: ReadonlyMap<Spot, string>;
  homes: readonly Spot[];
  station: Spot | null;
  /** All that its view takes in. */
  all: readonly { x: number; z: number }[];
}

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
/** Pixels per metre from which each kind of thing is there. */
const PLACES = 0.12;
const NAMES = 0.3;
const STORES = 0.5;
/** Closer than this the route painted on the map's own picture is wide enough to see. */
const ROUTES = 0.4;

const BADGE_RADIUS = 9.5;
/** Pixels between the places of a tab and what they must stay clear of, and between that and the middle of a number. */
const CLEAR = 24;
const EDGE = BADGE_RADIUS + 2;
/** The furthest a number may move from its place to clear the other numbers. */
const SPREAD = 128;
/** How far (CSS pixels) the middle of a number stays from that of the player's arrow, and of a house. */
const OFF_PLAYER = 24;
const OFF_HOUSE = 20;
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
 * The closest free spot for each number, in list order. The arrow and the houses are fixed: `taken`, each with the room it
 * needs. It goes by where things are to each other only, so that no number moves about while the map is dragged.
 */
function badges(pins: Pixel[], taken: (Pixel & { room: number })[], room?: Box): Pixel[] {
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
        if (taken.some((t) => Math.hypot(u - t.x, v - t.y) < t.room)) continue;
        if (placed.every((p) => Math.hypot(u - p.x, v - p.y) >= 22)) return { x: u, y: v };
      }
    }
    return { x, y };
  }
  for (const pin of pins) placed.push(place(pin));
  return placed;
}

/** Writes names where there is room for them, the first come first. */
class Labels {
  private readonly boxes: Box[] = [];

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** Keeps a square round a mark free. */
  keep(x: number, y: number, size: number): void {
    this.boxes.push({ left: x - size, top: y - size, right: x + size, bottom: y + size });
  }

  /** The lines one below the other, the first with its top at `y`. Returns where they are, or null for want of room. */
  write(
    x: number,
    y: number,
    lines: readonly (readonly [text: string, size: number, weight: number])[],
    colour: string,
    bounds?: { width: number; height: number },
  ): Box | null {
    const { ctx } = this;
    const font = (size: number, weight: number): string => `${weight} ${size}px system-ui, sans-serif`;
    const wide = Math.max(
      ...lines.map(([text, size, weight]) => {
        ctx.font = font(size, weight);
        return ctx.measureText(text).width;
      }),
    );
    const high = lines.reduce((sum, [, size]) => sum + size * 1.25, 0);
    const box = { left: x - wide / 2 - 3, top: y, right: x + wide / 2 + 3, bottom: y + high };
    if (bounds && (box.left < 0 || box.top < 0 || box.right > bounds.width || box.bottom > bounds.height)) return null;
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
  private chosen: Chosen = { labels: new Map(), homes: [], station: null, all: [{ x: 0, z: 0 }] };
  private player: Player = { x: 0, z: 0, facing: 0, bike: null };
  /** The one tapped last, with a ring round it. */
  private picked: Spot | null = null;
  /** The view of the chosen tab, whether or not it is the present one. */
  private fitted: View = { x: 0, z: 0, scale: 1 };
  /** What was drawn where, the topmost last. */
  private marks: (Pixel & { size: number; tap(): void })[] = [];
  /** The names that lead somewhere. */
  private names: (Box & { tap(): void })[] = [];

  /**
   * `pick` is told what was tapped, or null for a tap beside everything; `choose` the number of a district. `covered` says how
   * many pixels at the right and at the bottom of the map lie under its buttons and the credits.
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly map: CityMap,
    private readonly data: Pick<WorldData, 'bounds' | 'districts' | 'areas' | 'landmarks'>,
    private readonly on: { pick(spot: Spot | null): void; choose(district: number): void; covered(): { right: number; bottom: number } },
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
    map.onLoad(() => this.draw());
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
    this.player = player;
    this.spots = spots;
    this.picked = null;
    this.chosen = { labels: new Map(), homes: [], station: null, all: [player] };
    this.hand.jump(this.around());
  }

  close(): void {
    this.hand.letGo();
  }

  /** Numbers the places of a tab, and goes there if asked to. */
  choose(chosen: Chosen, go: boolean): void {
    this.chosen = chosen;
    this.fitted = this.fit();
    if (!go) return this.draw();
    this.hand.glide(this.fitted);
    this.fitted = this.hand.aim;
  }

  /** With another size the view of a tab is fitted anew, and any other stays as it is. */
  private resize(): void {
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
    this.hand.glide(this.around());
  }

  toCity(): void {
    const { minX, maxX, minZ, maxZ } = this.data.bounds;
    this.hand.glide({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, scale: 0 });
  }

  private around(): { x: number; z: number; scale: number } {
    const { x, z } = this.player;
    return { x, z, scale: Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / AROUND };
  }

  /** The view that holds all of the chosen tab, clear of what lies on the map. */
  private fit(): View {
    const { clientWidth, clientHeight } = this.canvas;
    const { right, bottom } = this.on.covered();
    const [width, height] = [clientWidth - right, clientHeight - bottom];
    // On a small phone, centre the walk so the numbers can spread to both sides, even at the edge of the city.
    const bounds = Math.min(width, height) < 2 * SPREAD ? undefined : this.data.bounds;
    const { x, z, scale } = mapView(this.chosen.all, Math.max(width - 2 * CLEAR, 1), Math.max(height - 2 * CLEAR, 1), bounds);
    // A jump can draw immediately. Lay out the numbers against the same centre it will use.
    return this.hand.allowed({ x: x + right / 2 / scale, z: z + bottom / 2 / scale, scale });
  }

  /** Reserve the space under the controls at the tab's fitted scale. Move the box with the pins on a drag. */
  private numberRoom(at: (place: { x: number; z: number }) => Pixel): Box | undefined {
    if (this.hand.view.scale !== this.fitted.scale) return;
    const { clientWidth, clientHeight } = this.canvas;
    const { right, bottom } = this.on.covered();
    const middle = at(this.fitted);
    const x = middle.x - clientWidth / 2;
    const y = middle.y - clientHeight / 2;
    return { left: x + EDGE, top: y + EDGE, right: x + clientWidth - right - EDGE, bottom: y + clientHeight - bottom - EDGE };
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
    ctx.save();
    ctx.translate(width / 2, height / 2);
    this.map.draw(ctx, view.x, view.z, scale, Math.max(width, height) / 2 / scale);
    ctx.restore();

    if (scale < ROUTES) {
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      for (const { route } of this.data.districts) {
        if (!route) continue;
        ctx.beginPath();
        for (let i = 0; i < route.points.length; i += 2) ctx.lineTo(px(route.points[i]), pz(route.points[i + 1]));
        ctx.stroke();
      }
    }

    this.marks = [];
    this.names = [];
    const labels = new Labels(ctx);
    const { chosen, picked, player } = this;
    // a district too long for its places to be this far apart still has them all on the view its tab goes to
    const near = scale >= Math.min(PLACES, this.fitted.scale * 0.98);
    const pins = scale >= PLACES;
    const ring = ({ x, y }: Pixel, radius: number): void => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 3;
      ctx.stroke();
    };
    /** Draws one, if it is in view, and minds where. */
    const mark = (spot: Spot, size: number, paint: (x: number, y: number) => void, place = at(spot)): void => {
      if (!seen(place)) return;
      paint(place.x, place.y);
      if (spot === picked) ring(place, size + 5);
      labels.keep(place.x, place.y, size);
      this.marks.push({ ...place, size, tap: () => this.on.pick(spot) });
    };
    const dot = (radius: number) => (x: number, y: number) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = YELLOW;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    };
    const all = (kind: Spot['kind']): Spot[] => this.spots.filter((spot) => spot.kind === kind);

    if (scale >= STORES) {
      for (const store of all('store')) {
        mark(store, 5, (x, y) => {
          ctx.beginPath();
          ctx.rect(x - 4.5, y - 4.5, 9, 9);
          ctx.fillStyle = store.colour!;
          ctx.strokeStyle = PAPER;
          ctx.lineWidth = 1.5;
          ctx.fill();
          ctx.stroke();
        });
      }
    }
    for (const station of all('bikes')) {
      const first = station === chosen.station;
      // the one in the list stands out
      if (pins || (first && near)) mark(station, 7, (x, y) => drawDiamond(ctx, x, y, first ? 8 : 5.5, station.colour!, first ? 2 : 1));
    }
    const landmarks = all('landmark');
    if (pins) for (const place of landmarks) if (!chosen.labels.has(place)) mark(place, 6, dot(4.5));
    for (const home of all('home')) {
      // one's own is worth finding from afar
      if (pins || home.rented || (near && chosen.homes.includes(home)))
        mark(home, 9, (x, y) => drawHouse(ctx, x, y, 8.5, Boolean(home.rented)));
    }
    if (near) this.drawNumbers(ctx, at, mark);

    if (player.bike && !player.bike.ridden) {
      const bike = at(player.bike);
      drawRing(ctx, bike.x, bike.y, 6, SERVICES[player.bike.service].colour);
    }
    const me = at(player);
    // white, to stand out from the pins
    drawArrow(ctx, me.x, me.y, -player.facing, 1.3, '#fff');
    labels.keep(me.x, me.y, 12);

    if (scale < PLACES) return this.drawDistricts(labels, at);
    const named = new Map<string, Spot>();
    if (scale >= NAMES) {
      const first = (spot: Spot): number => Number(chosen.labels.has(spot));
      for (const spot of [...landmarks].sort((a, b) => first(b) - first(a))) {
        const place = at(spot);
        const box = seen(place) && labels.write(place.x, place.y + 12, [[spot.about, 12, 700]], YELLOW);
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
          [area.name, 10, 600],
        ] as const;
        if (labels.write(x, y - 14, lines, '#c9cede', { width, height })) break;
      }
    }
  }

  /** The numbers of the list, moved apart where they crowd, with a line to where each belongs. */
  private drawNumbers(
    ctx: CanvasRenderingContext2D,
    at: (place: { x: number; z: number }) => Pixel,
    mark: (spot: Spot, size: number, paint: (x: number, y: number) => void, place?: Pixel) => void,
  ): void {
    const spots = [...this.chosen.labels.keys()];
    const pins = spots.map(at);
    const taken = this.chosen.homes.map((home) => ({ ...at(home), room: OFF_HOUSE }));
    taken.push({ ...at(this.player), room: OFF_PLAYER });
    const numbers = badges(pins, taken, this.numberRoom(at));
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
        ctx.fillText(this.chosen.labels.get(spots[i])!, x, y + 0.5);
      };
      mark(spots[i], BADGE_RADIUS, paint, number);
    });
  }

  /** From afar each district is its name, which leads there. */
  private drawDistricts(labels: Labels, at: (place: { x: number; z: number }) => Pixel): void {
    this.data.districts.forEach((district, i) => {
      const middle = at(this.middleOf(district));
      const lines = [
        [district.nameJa, 14, 700],
        [district.name, 10, 600],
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

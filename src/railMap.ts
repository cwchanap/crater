/**
 * The railways as the large map shows them: a line in its colour through every station its trains stop at. Lines that share
 * their way run a few metres apart, which is nothing from afar: there each is drawn in a lane of its own beside the others.
 */
import { Track } from './consist';
import { clamp, lerp, smooth } from './math';
import type { RailLine, RailwayData } from './world';

/** A station of the map: all that go by one name and lie close by, whichever line they are on. */
export interface MapStation {
  name: string;
  nameJa: string;
  x: number;
  z: number;
  /** One for each of its lines, in the order of the lines. */
  stops: MapStop[];
}

/** Where a line stops at a station, and the station's number on it, "JY17". */
export interface MapStop {
  code: string;
  line: MapLine;
  x: number;
  z: number;
}

export interface MapLine extends RailLine {
  stations: MapStation[];
}

interface Pixel {
  x: number;
  y: number;
}

/** Where on the canvas a stop is drawn. */
export interface Platform extends Pixel {
  stop: MapStop;
}

/** A stretch of track that a line's trains run along, from its first stop to its last. */
interface Way {
  line: MapLine;
  track: Track;
  from: number;
  to: number;
  /** Points along it: where the track is, where it is drawn from afar, and the unit vector to its left. */
  points: { s: number; x: number; z: number; farX: number; farZ: number; leftX: number; leftZ: number }[];
  stops: { s: number; station: MapStation }[];
}

/** m between the points a line is drawn through. */
const STEP = 25;
/** m within which stations of one name are one: the Marunouchi Line's Shinjuku is 250 m from JR's. */
const SAME = 600;
/** m: a line this close beside another is drawn from afar as if on the same track, and one further than that where it is. */
const BESIDE = 30;
const APART = 60;
/** How nearly the same way two lines must go for that, as the cosine between them. */
const PARALLEL = 0.9;
/** Pixels from the middle of one lane to the next, and how many lanes to the left of its way each line keeps that shares some. */
const LANE = 6;
const LANES: Record<string, number> = { JC: 1, JB: 2, KK: 1, M: 1, G: 2 };
/** Pixels per metre from which lines begin to leave their lanes, and at which they are where their tracks are. */
const FAR = 0.4;
const NEAR = 1;
/** The same from which lines and stations are drawn in full: from further off, as on a small phone, they would hide each other. */
const FULL = 0.025;

/** Pixels that the platforms of a station may be apart for one mark over them all: a tap anywhere on it is then near one of them. */
const JOINED = 36;

const INK = '#16181d';
const PAPER = '#f6f4ee';

export class RailMap {
  readonly lines: MapLine[] = [];
  readonly stations: MapStation[] = [];
  private readonly ways: Way[] = [];

  constructor(railway: RailwayData) {
    for (const { line: own, points, stops } of railway.tracks) {
      const { code, name, nameJa, color } = own ?? railway.line;
      let line = this.lines.find((l) => l.code === code);
      if (!line) this.lines.push((line = { code, name, nameJa, color, stations: [] }));
      const track = new Track(points);
      const calls = stops.map((stop) => {
        const [x, z] = track.at(stop.s);
        const station = railway.stations[stop.station];
        return { s: stop.s, x, z, station: this.station(station.name, station.nameJa, x, z), code: stop.code ?? station.code };
      });
      // the way back is the same line on the map
      if (calls.every(({ station }) => line.stations.includes(station))) continue;
      for (const { station, code: number, x, z } of calls) {
        if (line.stations.includes(station)) continue;
        line.stations.push(station);
        station.stops.push({ code: number, line, x, z });
      }
      this.ways.push(this.lay(line, track, calls));
    }
  }

  private station(name: string, nameJa: string, x: number, z: number): MapStation {
    let station = this.stations.find((s) => s.nameJa === nameJa && Math.hypot(s.x - x, s.z - z) < SAME);
    if (!station) this.stations.push((station = { name, nameJa, x, z, stops: [] }));
    return station;
  }

  private lay(line: MapLine, track: Track, stops: Way['stops']): Way {
    const [from, to] = [stops[0].s, stops[stops.length - 1].s];
    const points: Way['points'] = [];
    const steps = Math.max(1, Math.ceil((to - from) / STEP));
    for (let i = 0; i <= steps; i++) {
      const s = lerp(from, to, i / steps);
      const [x, z] = track.at(s);
      const [ax, az] = track.at(s - STEP);
      const [bx, bz] = track.at(s + STEP);
      const way = Math.hypot(bx - ax, bz - az) || 1;
      const [leftX, leftZ] = [(bz - az) / way, (ax - bx) / way];
      points.push({ s, x, z, ...this.beside(line, x, z, leftX, leftZ), leftX, leftZ });
    }
    return { line, track, from, to, points, stops };
  }

  /** Where from afar a point of a line is drawn: on the track of another line that runs beside it, laid before it. */
  private beside(line: MapLine, x: number, z: number, leftX: number, leftZ: number): { farX: number; farZ: number } {
    let best = { farX: x, farZ: z };
    let most = 0;
    for (const way of this.ways) {
      if (way.line === line) continue;
      const s = way.track.passing(x, z, APART);
      if (s === null || s < way.from || s > way.to) continue;
      const other = this.pointAt(way, s);
      if (Math.abs(other.leftX * leftX + other.leftZ * leftZ) < PARALLEL) continue;
      const share = 1 - smooth(BESIDE, APART, Math.hypot(other.x - x, other.z - z));
      if (share <= most) continue;
      most = share;
      best = { farX: lerp(x, other.farX, share), farZ: lerp(z, other.farZ, share) };
    }
    return best;
  }

  private pointAt({ points, from, to }: Way, s: number): Way['points'][number] {
    const at = clamp((s - from) / (to - from), 0, 1) * (points.length - 1);
    const i = Math.min(Math.floor(at), points.length - 2);
    const [a, b, t] = [points[i], points[i + 1], at - i];
    return {
      s,
      x: lerp(a.x, b.x, t),
      z: lerp(a.z, b.z, t),
      farX: lerp(a.farX, b.farX, t),
      farZ: lerp(a.farZ, b.farZ, t),
      leftX: a.leftX,
      leftZ: a.leftZ,
    };
  }

  /**
   * Draws the lines, those but `only` faint, and gives back the marks of each station, each as the stops it covers. `at` says where on the
   * canvas a point of the ground is, at `scale` pixels to the metre.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    at: (place: { x: number; z: number }) => Pixel,
    scale: number,
    only: MapLine | null,
  ): Map<MapStation, Platform[][]> {
    const near = smooth(FAR, NEAR, scale);
    const size = clamp(scale / FULL, 0.4, 1);
    const place = ({ line }: Way, p: Way['points'][number]): Pixel => {
      const { x, y } = at({ x: lerp(p.farX, p.x, near), z: lerp(p.farZ, p.z, near) });
      const aside = (LANES[line.code] ?? 0) * LANE * size * (1 - near);
      return { x: x + p.leftX * aside, y: y + p.leftZ * aside };
    };
    ctx.lineJoin = ctx.lineCap = 'round';
    // the one asked for is drawn last, over the others
    const ways = [...this.ways].sort((a, b) => Number(a.line === only) - Number(b.line === only));
    for (const way of ways) {
      ctx.globalAlpha = only && way.line !== only ? 0.25 : 1;
      ctx.beginPath();
      for (const point of way.points) {
        const { x, y } = place(way, point);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8 * size;
      ctx.stroke();
      ctx.strokeStyle = way.line.color;
      ctx.lineWidth = 5 * size;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const marks = new Map<MapStation, Platform[][]>();
    for (const way of ways) {
      // the others' tracks may be 250 m off: a mark over those too would lie across what is faint
      if (only && way.line !== only) continue;
      for (const { s, station } of way.stops) {
        const pixel = { ...place(way, this.pointAt(way, s)), stop: station.stops.find(({ line }) => line === way.line)! };
        const own = marks.get(station) ?? [];
        const mark = own.find((pixels) => pixels.every(({ x, y }) => Math.hypot(x - pixel.x, y - pixel.y) <= JOINED));
        if (mark) mark.push(pixel);
        else own.push([pixel]);
        marks.set(station, own);
      }
    }
    // white, and where one changes between lines close by one long mark over all of them
    for (const [colour, wider] of [
      [INK, 2],
      [PAPER, 0],
    ] as const) {
      for (const pixels of [...marks.values()].flat()) {
        const radius = ((pixels.length > 1 ? 5 : 4) + wider) * size;
        ctx.fillStyle = ctx.strokeStyle = colour;
        ctx.beginPath();
        for (const { x, y } of pixels) {
          ctx.moveTo(x, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        }
        ctx.fill();
        if (pixels.length === 1) continue;
        ctx.lineWidth = 2 * radius;
        ctx.beginPath();
        for (const { x, y } of pixels) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    return marks;
  }
}

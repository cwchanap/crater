/**
 * The roads as the cars need them: the lanes of world.json and what can be worked out about them once, at load.
 * traffic.ts drives the cars over those around the player.
 */
import type { Point } from './collision';
import { cellKey, clamp } from './math';
import type { Car } from './traffic';
import type { LightGroup, TrafficData } from './world';

/** Two turn lanes from one approach are clear of each other once this far apart (m). */
const APART = 2.4;
/** m within which two ways across a junction are in each other's way, a little over the pipeline's own figure. */
const TOUCH = 2.8;
const CELL = 10;
/** m: the cells for finding the lanes of a whole neighbourhood. */
const BLOCK = 250;

/** The stretches of `walk` from `from` to `to` metres along it, as straight pieces. */
function stretch(walk: readonly number[], from: number, to: number): [ax: number, az: number, bx: number, bz: number][] {
  const pieces: [number, number, number, number][] = [];
  let along = 0;
  for (let i = 0; i + 3 < walk.length; i += 2) {
    const dx = walk[i + 2] - walk[i];
    const dz = walk[i + 3] - walk[i + 1];
    const length = Math.hypot(dx, dz);
    const t0 = clamp((from - along) / (length || 1), 0, 1);
    const t1 = clamp((to - along) / (length || 1), 0, 1);
    along += length;
    if (t1 > t0) pieces.push([walk[i] + dx * t0, walk[i + 1] + dz * t0, walk[i] + dx * t1, walk[i + 1] + dz * t1]);
  }
  return pieces;
}

/** The square of the metres from (x, z) to the straight piece from (ax, az) to (bx, bz). */
function squaredTo(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  // not Math.hypot: working out which lanes come near each other is most of the time loading takes
  const u = x - ax - dx * t;
  const v = z - az - dz * t;
  return u * u + v * v;
}

export class Lane {
  /** Metres along the lane at each of its points. */
  readonly at: number[] = [0];
  readonly length: number;
  readonly v: number;
  readonly isTurn: boolean;
  readonly turn: -1 | 0 | 1;
  /** Turning radius, Infinity when straight. */
  readonly radius: number;
  readonly group: LightGroup | null;
  /** In use: near enough to the player to have cars. */
  active = false;
  /** The last search that found it. */
  found = 0;
  readonly next: Lane[] = [];
  readonly prev: Lane[] = [];
  /** Turn lanes across this one's way: not both in use at once. */
  readonly cross: Lane[] = [];
  /** Turn lanes into the same lane as this one: their cars take turns, one behind the other. */
  readonly merges: Lane[] = [];
  readonly yields: Lane[] = [];
  /** On a lane after a junction: the cars with leave to come into it, the first to arrive first. */
  readonly queue: Car[] = [];
  /** Those whose nose is on this lane, the front one first. */
  readonly cars: Car[] = [];
  /** The cars on their way through or on it: a turn lane held keeps those that cross it out. */
  readonly holders: Car[] = [];
  /** For each of `cross`: how far along that one reaches into this one's way. */
  readonly until = new Map<Lane, number>();
  /** Metres at the start of this lane spoken for by cars crossing a junction towards it. */
  reserved = 0;
  /** The last few cars whose noses left it, the latest first. */
  readonly gone: (Car | null)[] = [null, null, null];
  /** On a turn lane: how far along it runs beside each of the others from its approach, and the furthest of those. */
  readonly beside = new Map<Lane, number>();
  fork = 0;
  /** The car that has waited longest to use this turn lane. */
  claim: Car | null = null;
  /** People on or beside the lane this step: metres along, metres to the side, ... */
  readonly people: number[] = [];

  constructor(
    readonly index: number,
    readonly p: readonly number[],
    speed: number,
    turn: -1 | 0 | 1 | undefined,
    group: LightGroup | null,
  ) {
    let bend = 0;
    let heading = NaN;
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2];
      const dz = p[i + 1] - p[i - 1];
      const step = Math.hypot(dx, dz);
      this.at.push(this.at[this.at.length - 1] + step);
      if (step < 1e-3) continue;
      const to = Math.atan2(dz, dx);
      if (!Number.isNaN(heading)) bend += Math.abs(Math.atan2(Math.sin(to - heading), Math.cos(to - heading)));
      heading = to;
    }
    this.length = this.at[this.at.length - 1];
    this.isTurn = turn !== undefined;
    this.turn = turn ?? 0;
    this.radius = this.turn && bend > 0.2 ? this.length / bend : Infinity;
    // no more than about 2.5 m/s^2 sideways
    this.v = Math.max(3, Math.min(speed, Math.sqrt(2.5 * this.radius)));
    this.group = group;
  }

  /** Metres from (x, z) to the nearest point of the lane. */
  distance(x: number, z: number): number {
    const p = this.p;
    let least = Infinity;
    for (let i = 0; i + 3 < p.length; i += 2) least = Math.min(least, squaredTo(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]));
    return Math.sqrt(least);
  }

  /** The point `s` metres along, carried on straight beyond either end, written into `out`. */
  point(s: number, out: Point): Point {
    const { p, at } = this;
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const span = at[i] - at[i - 1] || 1;
    const t = (s - at[i - 1]) / span;
    out.x = p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * t;
    out.z = p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * t;
    return out;
  }
}

const scratch: Point = { x: 0, z: 0 };

/** Whether `lane` is within `reach` metres of `other` at `s` metres along. */
function near(lane: Lane, s: number, other: Lane, reach: number): boolean {
  const { x, z } = lane.point(s, scratch);
  const p = other.p;
  for (let i = 0; i + 3 < p.length; i += 2) if (squaredTo(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]) < reach * reach) return true;
  return false;
}

/** Metres along `lane` up to where it has left `other`, which starts at the same point. */
function runsBeside(lane: Lane, other: Lane): number {
  let s = 0;
  while (s <= lane.length && near(lane, s, other, APART)) s++;
  return s;
}

/** For `lane` that joins `other`: metres along it to where it last touches it apart from that, or 0. */
function meetsBefore(lane: Lane, other: Lane): number {
  let s = lane.length;
  while (s > 0 && near(lane, s, other, TOUCH)) s--;
  while (s > 0 && !near(lane, s, other, TOUCH)) s--;
  return s > 0 ? s + 1 : 0;
}

/** Metres along `lane` to the last place it touches `other`. */
function reachesInto(lane: Lane, other: Lane, reach = TOUCH): number {
  for (let s = lane.length; s >= 0; s--) if (near(lane, s, other, reach)) return Math.min(s + 1, lane.length);
  return lane.length;
}

export interface Hit {
  lane: Lane;
  s: number;
}

export class Network {
  readonly lanes: Lane[];
  /** Where each pedestrian crossing runs over the lanes. */
  readonly hits: Hit[][] = [];
  /**
   * For a crossing of a scramble: every way across its junction, all of which the walkers want empty of cars. Empty for
   * any other crossing.
   */
  readonly boxes: (readonly Lane[])[] = [];
  /** Lane segments by ground cell, as (lane, point index) pairs. */
  private readonly grid = new Map<number, number[]>();
  private readonly blocks = new Map<number, Lane[]>();
  private searches = 0;

  private readonly groups: readonly LightGroup[];

  constructor(data: TrafficData, walks: readonly (readonly number[])[]) {
    this.groups = data.groups;
    this.lanes = data.lanes.map(
      (l, i) => new Lane(i, l.p, l.v, l.turn, l.group === undefined || l.group < 0 ? null : data.groups[l.group]),
    );
    data.lanes.forEach((l, i) => {
      const lane = this.lanes[i];
      for (const n of l.next) {
        lane.next.push(this.lanes[n]);
        this.lanes[n].prev.push(lane);
      }
      for (const c of l.cross ?? []) lane.cross.push(this.lanes[c]);
      for (const y of l.yield ?? []) lane.yields.push(this.lanes[y]);
    });
    for (const lane of this.lanes) {
      for (const a of lane.prev) {
        for (const b of lane.prev) {
          if (a === b || !a.isTurn || !b.isTurn) continue;
          a.merges.push(b);
          // taking turns sorts out where they join, but not a place where they cross before that
          const i = a.cross.indexOf(b);
          if (i >= 0 && !(meetsBefore(a, b) && meetsBefore(b, a))) a.cross.splice(i, 1);
        }
      }
      for (const a of lane.next) {
        for (const b of lane.next) {
          if (a === b || !a.isTurn) continue;
          const along = runsBeside(a, b);
          a.beside.set(b, along);
          a.fork = Math.max(a.fork, along);
          // some come together again further on, and are then in each other's way like any two
          if (b.isTurn && reachesInto(a, b, APART) > along + 1 && !a.cross.includes(b)) {
            a.cross.push(b);
            b.cross.push(a);
          }
        }
      }
    }
    for (const lane of this.lanes) {
      for (const c of lane.cross) {
        lane.until.set(c, c.merges.includes(lane) ? meetsBefore(c, lane) : reachesInto(c, lane));
      }
    }
    this.index();
    this.findCrossings(data.crossings, walks);
    this.findBoxes(data.crossings);
  }

  /** The lane segments passing near (x, z), as (lane, point index) pairs. */
  segments(x: number, z: number): readonly number[] | undefined {
    return this.grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
  }

  /** The lanes with some part within `radius` metres of (x, z). */
  within(x: number, z: number, radius: number): Lane[] {
    const search = ++this.searches;
    const found: Lane[] = [];
    for (let i = Math.floor((x - radius) / BLOCK); i <= Math.floor((x + radius) / BLOCK); i++) {
      for (let j = Math.floor((z - radius) / BLOCK); j <= Math.floor((z + radius) / BLOCK); j++) {
        for (const lane of this.blocks.get(cellKey(i, j)) ?? []) {
          if (lane.found === search) continue;
          lane.found = search;
          if (lane.distance(x, z) <= radius) found.push(lane);
        }
      }
    }
    return found;
  }

  /** Files every lane segment under the ground cells near it. */
  private index(): void {
    for (const lane of this.lanes) {
      const p = lane.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        for (let x = Math.floor((Math.min(p[i], p[i + 2]) - 2) / CELL); x <= Math.floor((Math.max(p[i], p[i + 2]) + 2) / CELL); x++) {
          for (
            let z = Math.floor((Math.min(p[i + 1], p[i + 3]) - 2) / CELL);
            z <= Math.floor((Math.max(p[i + 1], p[i + 3]) + 2) / CELL);
            z++
          ) {
            const cell = this.grid.get(cellKey(x, z));
            if (cell) cell.push(lane.index, i);
            else this.grid.set(cellKey(x, z), [lane.index, i]);
          }
        }
        for (let x = Math.floor(Math.min(p[i], p[i + 2]) / BLOCK); x <= Math.floor(Math.max(p[i], p[i + 2]) / BLOCK); x++) {
          for (let z = Math.floor(Math.min(p[i + 1], p[i + 3]) / BLOCK); z <= Math.floor(Math.max(p[i + 1], p[i + 3]) / BLOCK); z++) {
            const block = this.blocks.get(cellKey(x, z));
            if (!block) this.blocks.set(cellKey(x, z), [lane]);
            else if (block[block.length - 1] !== lane) block.push(lane);
          }
        }
      }
    }
  }

  /** At a scramble the walks obey a group of their own, which no lane has: their crossings share one junction. */
  private findBoxes(c: readonly number[]): void {
    const cars = new Set(this.lanes.map((lane) => lane.group));
    const boxes = new Map<number, Set<Lane>>();
    for (let k = 0; k + 3 < c.length; k += 4) {
      const group = c[k + 3];
      if (group < 0 || cars.has(this.groups[group])) continue;
      const box = boxes.get(group) ?? new Set<Lane>();
      for (const { lane } of this.hits[k / 4]) if (lane.isTurn) box.add(lane);
      boxes.set(group, box);
    }
    const lists = new Map([...boxes].map(([group, box]) => [group, [...box]]));
    for (let k = 0; k + 3 < c.length; k += 4) this.boxes.push(lists.get(c[k + 3]) ?? []);
  }

  /** Where each pedestrian crossing runs over the lanes. */
  private findCrossings(c: readonly number[], walks: readonly (readonly number[])[]): void {
    for (let k = 0; k + 3 < c.length; k += 4) {
      const hits: Hit[] = [];
      for (const [ax, az, bx, bz] of stretch(walks[c[k]] ?? [], c[k + 1], c[k + 2])) {
        const rx = bx - ax;
        const rz = bz - az;
        for (let x = Math.floor(Math.min(ax, ax + rx) / CELL); x <= Math.floor(Math.max(ax, ax + rx) / CELL); x++) {
          for (let z = Math.floor(Math.min(az, az + rz) / CELL); z <= Math.floor(Math.max(az, az + rz) / CELL); z++) {
            const cell = this.grid.get(cellKey(x, z)) ?? [];
            for (let n = 0; n < cell.length; n += 2) {
              const lane = this.lanes[cell[n]];
              const j = cell[n + 1];
              const qx = lane.p[j];
              const qz = lane.p[j + 1];
              const sx = lane.p[j + 2] - qx;
              const sz = lane.p[j + 3] - qz;
              const det = rx * sz - rz * sx;
              if (Math.abs(det) < 1e-9) continue;
              const t = ((qx - ax) * sz - (qz - az) * sx) / det;
              const u = ((qx - ax) * rz - (qz - az) * rx) / det;
              if (t < 0 || t > 1 || u < 0 || u > 1) continue;
              const s = lane.at[j / 2] + u * Math.hypot(sx, sz);
              if (!hits.some((h) => h.lane === lane && Math.abs(h.s - s) < 1)) hits.push({ lane, s });
            }
          }
        }
      }
      this.hits.push(hits);
    }
  }
}

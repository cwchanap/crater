/**
 * The city's cars as plain numbers: they follow the lanes of world.json, stop for the lights, give way and spare
 * people. The whole fleet moves all the time, wherever the player is. vehicles.ts draws it.
 */
import type { Point } from './collision';
import { AMBER, GREEN, RED, redFor, signalState, untilGreen } from './lights';
import { clamp, mulberry32, yawFromDirection } from './math';
import type { TrafficData } from './world';

export interface CarKind {
  name: string;
  length: number;
  width: number;
  /** Of all the cars. */
  share: number;
}

/** Sizes are those of the usual Japanese vehicle; main.ts puts the models' own in their place. */
export const KINDS: readonly CarKind[] = [
  { name: 'taxi', length: 4.4, width: 1.72, share: 0.35 },
  { name: 'sedan', length: 4.5, width: 1.77, share: 0.25 },
  { name: 'kei', length: 3.4, width: 1.5, share: 0.19 },
  { name: 'van', length: 4.7, width: 1.72, share: 0.13 },
  { name: 'truck', length: 6.2, width: 2.01, share: 0.04 },
  { name: 'bus', length: 10.5, width: 2.47, share: 0.04 },
];

/** m/s^2: picking up speed, braking comfortably, going through on amber rather than braking harder, and at worst. */
const ACCEL = 2.2;
const BRAKE = 2.2;
const AMBER_BRAKE = 3;
const HARD = 8;
/** Gap to the car ahead at a standstill (m) and following time (s). */
const GAP = 1.8;
const HEADWAY = 0.9;
/** m short of the stop line and of a person. */
const STOP_SHORT = 0.5;
const PERSON_SHORT = 1.3;
/** Two turn lanes from one approach are clear of each other once this far apart (m). */
const APART = 2.4;
/** m within which two ways across a junction are in each other's way, a little over the pipeline's own figure. */
const TOUCH = 2.8;
/** s of waiting after which a car no longer yields, and the others let it in. */
const PATIENCE = 8;
/** s within which a car with priority is "about to arrive". */
const SOON = 4;
/** m over which cars fade in and out at the edge of the map. */
const FADE = 12;
/** m from the player within which cars look out for people. */
const PEOPLE_RANGE = 140;
/** s after which a car that cannot move, far from the player, is sent round again: a last resort against gridlock. */
const STUCK = 150;
/** Buses and trucks keep out of turns tighter than this radius, where they have the choice. */
const WIDE_TURN = 9;
const LONG = 5.5;
const CELL = 10;
/** Room for this many lanes ahead of a car, and behind its nose. */
const AHEAD = 6;
const BEHIND = 6;

const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

export class Lane {
  /** Metres along the lane at each of its points. */
  readonly at: number[] = [0];
  readonly length: number;
  readonly v: number;
  readonly isTurn: boolean;
  readonly turn: -1 | 0 | 1;
  /** Turning radius, Infinity when straight. */
  readonly radius: number;
  readonly group: [offset: number, phase: number] | null;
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
    group: [number, number] | null,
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

export class Car {
  lane!: Lane;
  /** Metres along the lane of the front bumper. */
  s = 0;
  speed = 0;
  /** The lanes it will take, the next one first. */
  readonly route: (Lane | null)[] = new Array<Lane | null>(AHEAD).fill(null);
  /** The lanes its nose has left, the latest first. */
  readonly behind: (Lane | null)[] = new Array<Lane | null>(BEHIND).fill(null);
  /** Turn lanes it has leave to use and has not yet cleared. */
  readonly held: Lane[] = [];
  /** False while waiting at the edge to come back in. */
  on = true;
  x = 0;
  z = 0;
  /** Unit heading, and the same as a yaw. */
  dx = 0;
  dz = -1;
  yaw = 0;
  braking = false;
  indicator: -1 | 0 | 1 = 0;
  /** 0 .. 1: faded out at the edge of the map. */
  shown = 1;
  /** Metres driven since it came in. */
  travelled = 1000;
  accel = 0;
  /** It may not move further than this in the step, whatever it meant to do. */
  limit = Infinity;
  /** s it has been refused the way across a junction, and when it last was. */
  waited = 0;
  refused = -1;
  yielding = false;
  stuck = 0;

  constructor(
    readonly kind: number,
    readonly length: number,
    readonly width: number,
    /** Some drive a little faster than others. */
    readonly pace: number,
  ) {}
}

/** How far the tail of `car` is past the end of `lane`: negative while still on it, Infinity once long gone. */
function tailPast(car: Car, lane: Lane): number {
  let past = car.s - car.length;
  if (car.on) {
    for (let k = 0; k < BEHIND; k++) {
      const l = car.behind[k];
      if (!l) break;
      if (l === lane) return past;
      past += l.length;
    }
  }
  return Infinity;
}

/** The lane `car` took on leaving `lane`. */
function took(car: Car, lane: Lane): Lane {
  let after = car.lane;
  for (let k = 0; k < BEHIND && car.behind[k] && car.behind[k] !== lane; k++) after = car.behind[k]!;
  return after;
}

/** How far the tail of `car` has got along `lane`, which it holds: -Infinity before its nose is there. */
function tailAlong(car: Car, lane: Lane): number {
  if (car.lane === lane) return car.s - car.length;
  const past = tailPast(car, lane);
  return past === Infinity ? -Infinity : lane.length + past;
}

/** Whether `lane` is within `reach` metres of `other` at `s` metres along. */
function near(lane: Lane, s: number, other: Lane, reach: number): boolean {
  const at = lane.point(s, { x: 0, z: 0 });
  const p = other.p;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i];
    const dz = p[i + 3] - p[i + 1];
    const t = clamp(((at.x - p[i]) * dx + (at.z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (Math.hypot(at.x - p[i] - dx * t, at.z - p[i + 1] - dz * t) < reach) return true;
  }
  return false;
}

/** Metres along `lane` up to where it has left `other`, which starts at the same point. */
function runsBeside(lane: Lane, other: Lane): number {
  let s = 0;
  while (s <= lane.length && near(lane, s, other, APART)) s++;
  return s;
}

/** Metres along `lane` to the last place it touches `other`. */
function reachesInto(lane: Lane, other: Lane, reach = TOUCH): number {
  for (let s = lane.length; s >= 0; s--) if (near(lane, s, other, reach)) return Math.min(s + 1, lane.length);
  return lane.length;
}

/** Metres from the nose of `car` to the start of `lane`, on its way there or past it. */
function toStart(car: Car, lane: Lane): number {
  if (car.lane === lane) return -car.s;
  let ahead = car.lane.length - car.s;
  for (let k = 0; k < AHEAD; k++) {
    const l = car.route[k];
    if (l === lane) return ahead;
    if (!l) break;
    ahead += l.length;
  }
  let past = car.s;
  for (let k = 0; k < BEHIND && car.behind[k]; k++) {
    past += car.behind[k]!.length;
    if (car.behind[k] === lane) return -past;
  }
  return -Infinity;
}

/** The gap a car at speed `v` needs behind one at `lead` to fall in without braking hard. */
function room(v: number, lead: number): number {
  return 0.8 * (GAP + Math.max(0, v * HEADWAY + (v * (v - lead)) / (2 * Math.sqrt(ACCEL * BRAKE))));
}

/** Acceleration on an open road with `v0` as the speed wanted. */
function cruise(v: number, v0: number): number {
  return v <= v0 ? ACCEL * (1 - (v / v0) ** 4) : Math.max(-BRAKE, v0 - v);
}

/** The intelligent driver model's share of braking for a car `gap` metres ahead moving at `lead`. */
function follow(free: number, v: number, gap: number, lead: number): number {
  const wanted = GAP + Math.max(0, v * HEADWAY + (v * (v - lead)) / (2 * Math.sqrt(ACCEL * BRAKE)));
  return Math.max(-HARD, free - ACCEL * (wanted / Math.max(gap, 0.3)) ** 2);
}

/** Acceleration to come to rest `gap` metres ahead. */
function stop(v: number, gap: number): number {
  const need = (v * v) / (2 * Math.max(gap, 0.1));
  return need > BRAKE ? Math.max(-HARD, -need) : (Math.sqrt(2 * BRAKE * Math.max(gap, 0)) - v) / 0.6;
}

interface Hit {
  lane: Lane;
  s: number;
}

export class Traffic {
  readonly lanes: Lane[];
  readonly cars: Car[] = [];
  /** Cars sent round again because they could not move: should stay 0. */
  rescued = 0;
  private time = 0;
  private readonly random: () => number;
  /** Lane segments by ground cell, as (lane, point index) pairs. */
  private readonly grid = new Map<number, number[]>();
  private readonly entries: Lane[] = [];
  private readonly waiting: Car[] = [];
  private readonly persons: number[] = [];
  private readonly peopled: Lane[] = [];
  private readonly groups: TrafficData['groups'];
  readonly crossings: readonly number[];
  private readonly hits: Hit[][] = [];
  private readonly front: Point = { x: 0, z: 0 };
  private readonly rear: Point = { x: 0, z: 0 };
  private readonly push: Point = { x: 0, z: 0 };

  constructor(
    data: TrafficData,
    count: number,
    walks: readonly (readonly number[])[] = [],
    private readonly kinds: readonly CarKind[] = KINDS,
    seed = 77,
  ) {
    this.random = mulberry32(seed);
    this.groups = data.groups;
    this.crossings = data.crossings;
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
          const i = a.cross.indexOf(b);
          if (i >= 0) a.cross.splice(i, 1);
        }
      }
      if (!lane.prev.length && !lane.isTurn) this.entries.push(lane);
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
    for (const lane of this.lanes) for (const c of lane.cross) lane.until.set(c, reachesInto(c, lane));
    this.index();
    this.findCrossings(walks);
    this.populate(count);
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
            const cell = this.grid.get(key(x, z));
            if (cell) cell.push(lane.index, i);
            else this.grid.set(key(x, z), [lane.index, i]);
          }
        }
      }
    }
  }

  /** Where each pedestrian crossing runs over the lanes. */
  private findCrossings(walks: readonly (readonly number[])[]): void {
    const c = this.crossings;
    for (let k = 0; k + 3 < c.length; k += 4) {
      const walk = walks[c[k]] ?? [];
      const from = c[k + 1];
      const to = c[k + 2];
      const hits: Hit[] = [];
      let along = 0;
      for (let i = 0; i + 3 < walk.length; i += 2) {
        const length = Math.hypot(walk[i + 2] - walk[i], walk[i + 3] - walk[i + 1]);
        const t0 = clamp((from - along) / (length || 1), 0, 1);
        const t1 = clamp((to - along) / (length || 1), 0, 1);
        along += length;
        if (t1 <= t0) continue;
        const ax = walk[i] + (walk[i + 2] - walk[i]) * t0;
        const az = walk[i + 1] + (walk[i + 3] - walk[i + 1]) * t0;
        const rx = (walk[i + 2] - walk[i]) * (t1 - t0);
        const rz = (walk[i + 3] - walk[i + 1]) * (t1 - t0);
        for (let x = Math.floor(Math.min(ax, ax + rx) / CELL); x <= Math.floor(Math.max(ax, ax + rx) / CELL); x++) {
          for (let z = Math.floor(Math.min(az, az + rz) / CELL); z <= Math.floor(Math.max(az, az + rz) / CELL); z++) {
            const cell = this.grid.get(key(x, z)) ?? [];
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

  private pickKind(): number {
    let left = this.random() * this.kinds.reduce((sum, k) => sum + k.share, 0);
    const found = this.kinds.findIndex((k) => (left -= k.share) < 0);
    return Math.max(found, 0);
  }

  private create(kind: number): Car {
    const { length, width } = this.kinds[kind];
    return new Car(kind, length, width, 0.92 + this.random() * 0.16);
  }

  /** Spreads the fleet over the lanes by their length, spaced out and already moving. */
  private populate(count: number): void {
    const lanes = this.lanes.filter((l) => !l.isTurn);
    const total = lanes.reduce((sum, l) => sum + l.length, 0);
    if (!total || !count) return;
    const stride = total / count;
    let pending: Car | null = null;
    for (let tries = 0, made = 0; made < count && tries < count * 12; tries++) {
      // evenly spread first, then wherever there is still room
      let at = tries < count ? (tries + 0.2 + this.random() * 0.6) * stride : this.random() * total;
      const lane = lanes.find((l) => (at -= l.length) < 0) ?? lanes[lanes.length - 1];
      at += lane.length;
      const car: Car = pending ?? this.create(this.pickKind());
      pending = car;
      // off the junction behind it, and short of the stop line ahead
      const s = Math.max(at, car.length + 0.3);
      if (s > lane.length - STOP_SHORT || !this.fits(car, lane)) continue;
      if (lane.cars.some((o) => s > o.s - o.length - 5 && o.s > s - car.length - 5)) continue;
      car.lane = lane;
      car.s = s;
      const behind = lane.cars.findIndex((o) => o.s < s);
      lane.cars.splice(behind < 0 ? lane.cars.length : behind, 0, car);
      this.plan(car);
      this.cars.push(car);
      pending = null;
      made++;
    }
    for (const lane of lanes) {
      lane.cars.forEach((car, i) => {
        const ahead = lane.cars[i - 1];
        // slow enough to stop for whatever is in front
        const room = Math.min(lane.length - car.s, ahead ? ahead.s - ahead.length - car.s - GAP : Infinity);
        car.speed = Math.min(0.7 * lane.v, Math.sqrt(2 * BRAKE * Math.max(0, room - STOP_SHORT)));
      });
    }
    for (const car of this.cars) this.place(car);
  }

  /** Puts a car of `kind` with its nose `s` metres along a lane, going on by way of `next`. */
  add(lane: number, s: number, speed = 0, kind = 1, next?: number): Car {
    const car = this.create(kind);
    const on = this.lanes[lane];
    car.lane = on;
    car.s = s;
    car.speed = speed;
    const behind = on.cars.findIndex((o) => o.s < s);
    on.cars.splice(behind < 0 ? on.cars.length : behind, 0, car);
    this.plan(car, next === undefined ? undefined : this.lanes[next]);
    this.cars.push(car);
    this.place(car);
    return car;
  }

  /** False where a long vehicle would have to take a turn it swings badly through. */
  private fits(car: Car, lane: Lane): boolean {
    return car.length < LONG || lane.radius >= WIDE_TURN || !lane.turn;
  }

  private choose(car: Car, from: Lane): Lane | null {
    const next = from.next;
    if (next.length < 2) return next[0] ?? null;
    let total = 0;
    // mostly straight on, and rather not into a road that is already full
    const weight = (l: Lane): number => {
      const exit = l.next[0] ?? l;
      const full = (exit.cars.length * 7) / exit.length;
      return (this.fits(car, l) ? (l.turn ? 1 : 3) : 0.001) / (1 + 40 * full * full);
    };
    for (const l of next) total += weight(l);
    let left = this.random() * total;
    for (const l of next) if ((left -= weight(l)) < 0) return l;
    return next[next.length - 1];
  }

  /** Fills the route from the first gap onwards. */
  private plan(car: Car, first?: Lane): void {
    let from = car.lane;
    for (let i = 0; i < AHEAD; i++) {
      let lane = car.route[i];
      if (!lane) {
        lane = i === 0 && first ? first : this.choose(car, from);
        car.route[i] = lane;
      }
      if (!lane) break;
      from = lane;
    }
  }

  /** A person standing or walking at (x, z) on a road, for the next update. */
  person(x: number, z: number): void {
    this.persons.push(x, z);
  }

  /** Records each person on the lanes passing by them. */
  private placePeople(): void {
    for (const lane of this.peopled) lane.people.length = 0;
    this.peopled.length = 0;
    const persons = this.persons;
    for (let k = 0; k < persons.length; k += 2) {
      const x = persons[k];
      const z = persons[k + 1];
      const cell = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!cell) continue;
      for (let n = 0; n < cell.length; n += 2) {
        const lane = this.lanes[cell[n]];
        const i = cell[n + 1];
        const ax = lane.p[i];
        const az = lane.p[i + 1];
        const dx = lane.p[i + 2] - ax;
        const dz = lane.p[i + 3] - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const off = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (off > 1.8) continue;
        if (!lane.people.length) this.peopled.push(lane);
        lane.people.push(lane.at[i / 2] + t * Math.hypot(dx, dz), off);
      }
    }
    persons.length = 0;
  }

  update(dt: number, time: number, focus: Point): void {
    this.placePeople();
    const steps = Math.ceil(dt / 0.05 - 1e-6);
    const h = dt / steps;
    for (let i = 1; i <= steps; i++) {
      this.time = time - dt + i * h;
      for (const car of this.cars) if (car.on) this.drive(car, h, focus);
      for (const car of this.cars) if (car.on) this.advance(car, h, focus);
    }
    this.enter();
    for (const car of this.cars) if (car.on) this.place(car);
  }

  private state(lane: Lane): number {
    return lane.group ? signalState(this.time, lane.group[0], lane.group[1]) : GREEN;
  }

  /** Decides how hard a car accelerates, and takes what junctions it can. */
  private drive(car: Car, dt: number, focus: Point): void {
    const { lane, route } = car;
    const v = car.speed;
    const reach = (v * v) / (2 * BRAKE) + v * HEADWAY + 14;
    car.limit = Infinity;

    // no faster than lets it slow down in time for what comes next
    let v0 = lane.v * car.pace;
    let d = lane.length - car.s;
    for (let i = 0; i < AHEAD && d < reach; i++) {
      const next = route[i];
      if (!next) break;
      v0 = Math.min(v0, Math.sqrt(next.v * next.v + 2 * BRAKE * 0.7 * Math.max(d, 0)));
      d += next.length;
    }
    const free = cruise(v, v0);
    let a = free;

    // the car ahead, on this lane or the lanes to come
    const place = lane.cars.indexOf(car);
    if (place > 0) {
      const lead = lane.cars[place - 1];
      const gap = lead.s - lead.length - car.s;
      a = Math.min(a, follow(free, v, gap, lead.speed));
      car.limit = Math.max(0, gap - 0.2);
    } else {
      // metres from the nose to the start of the lane looked at
      let start = -car.s;
      let on: Lane | null = lane;
      for (let i = 0; on && start < reach; i++) {
        let gap = Infinity;
        let lead = 0;
        const last = i > 0 ? on.cars[on.cars.length - 1] : undefined;
        if (last && last !== car) {
          gap = start + last.s - last.length;
          lead = last.speed;
        }
        for (const gone of on.gone) {
          if (!gone || gone === car) continue;
          // its tail is still on this lane, or has gone another way but not yet got out of ours
          const past = tailPast(gone, on);
          const mine = route[i];
          if (past === Infinity || start + on.length + past >= gap) continue;
          if (past >= 0 && !(mine && past < (mine.beside.get(took(gone, on)) ?? 0))) continue;
          gap = start + on.length + past;
          lead = gone.speed;
        }
        if (gap < Infinity) {
          // well behind the nose means the two have already parted ways
          if (gap > -1) {
            a = Math.min(a, follow(free, v, gap, lead));
            car.limit = Math.min(car.limit, Math.max(0, gap - 0.2));
          }
          break;
        }
        start += on.length;
        on = i < AHEAD ? route[i] : null;
      }
    }

    // just through the fork: whoever went before and another way may still be alongside
    const fork = car.behind[0];
    if (fork && car.s < lane.fork) {
      const own = fork.gone.indexOf(car);
      for (let i = own + 1; own >= 0 && i < fork.gone.length; i++) {
        const other = fork.gone[i];
        if (!other || other === car) continue;
        const past = tailPast(other, fork);
        const gap = past - car.s;
        if (past < (lane.beside.get(took(other, fork)) ?? 0) && gap > -1) {
          a = Math.min(a, follow(free, v, gap, other.speed));
          car.limit = Math.min(car.limit, Math.max(0, gap - 0.2));
        }
      }
    }

    // the one before it into the same lane, which may still be coming from the other side
    for (const way of car.held) {
      const exit = way.next[0];
      const before = exit && exit.queue[exit.queue.indexOf(car) - 1];
      if (!exit || !before) continue;
      const gap = toStart(car, exit) - toStart(before, exit) - before.length;
      if (gap > -1) {
        a = Math.min(a, follow(free, v, gap, before.speed));
        car.limit = Math.min(car.limit, Math.max(0, gap - 0.2));
      }
    }

    // the stop lines ahead
    d = lane.length - car.s;
    let from = lane;
    car.yielding &&= v < 1;
    for (let i = 0; i < AHEAD && d < reach; i++) {
      const next = route[i];
      if (!next) break;
      if (next.isTurn && !car.held.includes(next)) {
        const last = this.through(car, i);
        if (!this.permit(car, from, i, last, d, dt)) {
          a = Math.min(a, stop(v, d - STOP_SHORT));
          car.limit = Math.min(car.limit, Math.max(0, d - 0.05));
          break;
        }
        if (d > (v * v) / (2 * BRAKE) + 3) break;
        this.commit(car, i, last, d);
      }
      d += next.length;
      from = next;
    }

    // people in the way; on a turn only those close ahead and well inside the lane
    if (Math.abs(car.x - focus.x) < PEOPLE_RANGE && Math.abs(car.z - focus.z) < PEOPLE_RANGE) {
      let start = -car.s;
      let on: Lane | null = lane;
      for (let i = 0; on && start < reach; i++) {
        const people = on.people;
        if (people.length) {
          const side = car.width / 2 + (on.turn ? 0.15 : 0.35);
          const far = on.turn ? Math.min(reach, 9) : reach;
          for (let k = 0; k < people.length; k += 2) {
            const ahead = start + people[k];
            if (people[k + 1] < side && ahead > -0.2 && ahead < far) a = Math.min(a, stop(v, ahead - PERSON_SHORT));
          }
        }
        start += on.length;
        on = i < AHEAD ? route[i] : null;
      }
    }

    car.accel = Math.max(a, -HARD);
    if (car.accel < -0.7 || v < 0.3) car.braking = true;
    else if (car.accel > -0.2 && v > 0.6) car.braking = false;
    const turning = lane.turn || (route[0] && lane.length - car.s < 35 ? route[0].turn : 0);
    car.indicator = turning;
  }

  /**
   * Junctions can be closer together than a car is long. It must not stop in such a link with its tail in the way
   * across behind it, so it goes through both or waits: this is the route index of the last turn lane in one go.
   */
  private through(car: Car, i: number): number {
    const { route } = car;
    while (i + 2 < AHEAD && route[i + 2]?.isTurn && route[i + 1]!.length < car.length + 1) i += 2;
    return i;
  }

  /**
   * Whether `car`, `d` metres from the stop line at the end of `from`, may go by the turn lanes of its route from
   * `first` to `last`. Only the lights it arrives at count: those within are passed already.
   */
  private permit(car: Car, from: Lane, first: number, last: number, d: number, dt: number): boolean {
    const v = car.speed;
    const light = this.state(from);
    if (light !== GREEN) {
      const cannotStop = light === AMBER && (v * v) / (2 * AMBER_BRAKE) > d;
      // one who has waited at the line for the oncoming traffic clears the junction as the lights change
      const [offset, phase] = from.group as [number, number];
      if (!cannotStop && !(car.yielding && redFor(this.time, offset, phase) < 2.5)) return false;
    }
    for (let i = first; i <= last; i += 2) {
      const way = car.route[i]!;
      const conflict = this.conflicts(car, i === first ? from : car.route[i - 1]!, way, d);
      // never block the box
      if (!this.hasRoom(car, way)) return false;
      if (conflict) {
        // only the front car of a queue can claim a way
        if (from === car.lane && car.lane.cars[0] === car) {
          if (v < 0.5) car.waited += dt;
          car.refused = this.time;
          const claim = way.claim;
          if (!claim || !claim.route.includes(way) || car.waited >= claim.waited || this.time - claim.refused > 0.2) {
            way.claim = car;
          }
        }
        return false;
      }
      d += way.length + (car.route[i + 1]?.length ?? 0);
    }
    return true;
  }

  /** Whether someone else is in the way of the turn lane `way`, `d` metres ahead of `car`, or goes first. */
  private conflicts(car: Car, from: Lane, way: Lane, d: number): boolean {
    for (const c of way.cross) {
      const claim = c.claim;
      if (c.holders.some((o) => o !== car && tailAlong(o, c) < way.until.get(c)!)) return true;
      // the long wait is let in, but someone in the box must not wait for those outside it
      if (
        car.held.length === 0 &&
        claim !== null &&
        claim !== car &&
        claim.route.includes(c) &&
        claim.waited > PATIENCE &&
        claim.waited > car.waited &&
        this.time - claim.refused < 0.2
      ) {
        return true;
      }
    }
    // where lanes merge, one that has waited a moment goes first
    for (const c of way.merges) {
      const claim = c.claim;
      if (
        car.held.length === 0 &&
        claim !== null &&
        claim !== car &&
        claim.route.includes(c) &&
        claim.waited > 1 &&
        claim.waited > car.waited &&
        this.time - claim.refused < 0.2
      ) {
        return true;
      }
    }
    const exit = way.next[0];
    if (exit && this.slot(car, exit, d + way.length) < 0) return true;
    let first = false;
    if (car.waited < PATIENCE) {
      for (const y of way.yields) {
        // lanes of one approach that merge do not yield, they take turns
        if (from.group && y.prev[0]?.group === from.group && way.merges.includes(y)) continue;
        for (const a of y.prev) {
          if (this.coming(car, a, y, 0, 0)) {
            first = true;
            car.yielding = car.speed < 1;
          }
        }
      }
    }
    return first;
  }

  private hasRoom(car: Car, way: Lane): boolean {
    const exit = way.next[0];
    // a lane too short for the car need only be empty: it stands there with its tail in the junction
    return !exit || this.room(exit, 2) >= Math.min(car.length + 1, exit.length - 0.1);
  }

  /** Where in the order into `lane` a car fits that is `ahead` metres from it, or -1: it would cut someone up. */
  private slot(car: Car, lane: Lane, ahead: number): number {
    const queue = lane.queue;
    let i = queue.length;
    while (i > 0 && toStart(queue[i - 1], lane) > ahead) i--;
    const before = queue[i - 1];
    if (before && ahead - toStart(before, lane) - before.length < room(car.speed, before.speed)) return -1;
    const after = queue[i];
    if (after && toStart(after, lane) - ahead - car.length < room(after.speed, car.speed)) return -1;
    return i;
  }

  /** Metres free from the start of `lane` to the rearmost car, less what is spoken for. */
  private room(lane: Lane, depth: number): number {
    const last = lane.cars[lane.cars.length - 1];
    let free: number;
    if (last) {
      // one on the move will have made more room by the time we are across
      free = last.s - last.length + (last.speed > 3 ? last.speed : 0);
    } else {
      const past = lane.gone[0] ? tailPast(lane.gone[0], lane) : Infinity;
      if (past < 0) free = lane.length + past;
      else if (!lane.next.length) free = Infinity;
      else if (depth > 0 && lane.next.length === 1 && !lane.next[0].isTurn) free = lane.length + this.room(lane.next[0], depth - 1);
      else free = lane.length;
    }
    return free - lane.reserved;
  }

  /** Whether someone with priority is about to use the turn lane `way`, looking back along `lane` and before. */
  private coming(self: Car, lane: Lane, way: Lane, beyond: number, depth: number): boolean {
    const cars = lane.cars;
    for (let i = 0; i < cars.length && i < 3; i++) {
      const car = cars[i];
      if (car === self || car.route[depth] !== way || car.held.includes(way)) continue;
      const dist = lane.length - car.s + beyond;
      // the lights over its stop line, which is at the end of the lane that leads on to `way`
      const at = depth === 0 ? lane : (car.route[depth - 1] as Lane);
      const light = this.state(at);
      if (light === RED || (light === AMBER && (car.speed * car.speed) / (2 * AMBER_BRAKE) <= dist)) continue;
      // standing traffic only counts if it is about to start
      if (dist / Math.max(car.speed, 4) < SOON && (car.speed > 1 || this.hasRoom(car, way))) return true;
    }
    if (depth < 2 && lane.length + beyond < SOON * 14) {
      for (const before of lane.prev) if (this.coming(self, before, way, beyond + lane.length, depth + 1)) return true;
    }
    return false;
  }

  private commit(car: Car, first: number, last: number, d: number): void {
    for (let i = first; i <= last; i += 2) {
      const way = car.route[i]!;
      const exit = way.next[0];
      if (exit) {
        exit.queue.splice(this.slot(car, exit, d + way.length), 0, car);
        exit.reserved += car.length + GAP;
      }
      way.holders.push(car);
      car.held.push(way);
      d += way.length + (car.route[i + 1]?.length ?? 0);
    }
    car.waited = 0;
    car.yielding = false;
  }

  private advance(car: Car, dt: number, focus: Point): void {
    const speed = Math.max(0, car.speed + car.accel * dt);
    let move = ((car.speed + speed) / 2) * dt;
    car.speed = speed;
    if (move > car.limit) {
      move = car.limit;
      car.speed = move / dt;
    }
    car.s += move;
    car.travelled += move;

    while (car.s > car.lane.length) {
      const next = car.route[0];
      if (!next) break;
      const lane = car.lane;
      if (next.isTurn && !car.held.includes(next)) {
        car.s = lane.length;
        car.speed = 0;
        break;
      }
      car.s -= lane.length;
      lane.cars.splice(lane.cars.indexOf(car), 1);
      for (let i = lane.gone.length - 1; i > 0; i--) lane.gone[i] = lane.gone[i - 1];
      lane.gone[0] = car;
      for (let i = BEHIND - 1; i > 0; i--) car.behind[i] = car.behind[i - 1];
      car.behind[0] = lane;
      for (let i = 0; i < AHEAD - 1; i++) car.route[i] = car.route[i + 1];
      car.route[AHEAD - 1] = null;
      car.lane = next;
      next.cars.push(car);
      // across the junction: it takes up its own room now
      if (lane.isTurn && car.held.includes(lane)) next.reserved = Math.max(0, next.reserved - car.length - GAP);
      this.plan(car);
    }

    if (car.held.length) this.release(car);

    const lane = car.lane;
    car.shown = clamp(Math.min(car.travelled / FADE, lane.next.length ? 1 : (lane.length - car.s + car.length / 2) / FADE), 0, 1);

    if (car.speed < 0.2) car.stuck += dt;
    else if (car.speed > 1) car.stuck = 0;
    const lost = car.stuck > STUCK && Math.hypot(car.x - focus.x, car.z - focus.z) > 150;
    if (lost) this.rescued++;
    if (lost || (!lane.next.length && car.s - car.length / 2 >= lane.length)) this.remove(car);
  }

  /** Gives up the turn lanes its tail has cleared. */
  private release(car: Car): void {
    for (let k = car.held.length - 1; k >= 0; k--) {
      const way = car.held[k];
      if (way === car.lane || car.route.includes(way)) continue;
      const past = tailPast(car, way);
      if (past > 0.3) {
        way.holders.splice(way.holders.indexOf(car), 1);
        const queue = way.next[0]?.queue;
        if (queue) queue.splice(queue.indexOf(car), 1);
        car.held.splice(k, 1);
      }
    }
  }

  private remove(car: Car): void {
    for (const way of car.held) {
      way.holders.splice(way.holders.indexOf(car), 1);
      const exit = way.next[0];
      if (exit) exit.queue.splice(exit.queue.indexOf(car), 1);
      // room spoken for that the nose never got to
      if (exit && (car.lane === way || car.route.includes(way))) exit.reserved = Math.max(0, exit.reserved - car.length - GAP);
    }
    car.held.length = 0;
    car.lane.cars.splice(car.lane.cars.indexOf(car), 1);
    car.route.fill(null);
    car.behind.fill(null);
    car.on = false;
    car.shown = 0;
    this.waiting.push(car);
  }

  /** Brings one car back in where the road from the edge has room for it. */
  private enter(): void {
    const car = this.waiting[0];
    if (!car || !this.entries.length) return;
    const lane = this.entries[Math.floor(this.random() * this.entries.length)];
    const last = lane.cars[lane.cars.length - 1];
    const s = Math.min(car.length, lane.length);
    const gone = lane.gone[0];
    if (!this.fits(car, lane) || (last && last.s - last.length < s + GAP + 4) || (gone && tailPast(gone, lane) < 0)) return;
    this.waiting.shift();
    car.on = true;
    car.lane = lane;
    car.s = s;
    car.speed = Math.min(0.6 * lane.v, last ? last.speed : lane.v);
    car.travelled = car.stuck = car.waited = car.shown = 0;
    car.refused = -1;
    car.yielding = car.braking = false;
    car.indicator = 0;
    lane.cars.push(car);
    this.plan(car);
  }

  /** The point `back` metres behind a car's nose, on the way it has come. */
  private trace(car: Car, back: number, out: Point): Point {
    let lane = car.lane;
    let s = car.s - back;
    for (let k = 0; s < 0 && k < BEHIND; k++) {
      const before = car.behind[k];
      if (!before) break;
      lane = before;
      s += lane.length;
    }
    return lane.point(s, out);
  }

  /** Sets a car's position and heading from two points of its path a wheelbase apart, so that it steers through bends. */
  private place(car: Car): void {
    const front = this.trace(car, car.length * 0.18, this.front);
    const rear = this.trace(car, car.length * 0.78, this.rear);
    const x = front.x - rear.x;
    const z = front.z - rear.z;
    const length = Math.hypot(x, z);
    if (length > 1e-3) {
      car.dx = x / length;
      car.dz = z / length;
      car.yaw = yawFromDirection(x, z);
    }
    car.x = (front.x + rear.x) / 2;
    car.z = (front.z + rear.z) / 2;
  }

  /**
   * How far a circle of radius r at (x, z) has to move to be clear of every car, or null if it is. The returned
   * point is reused by the next call.
   */
  pushOut(x: number, z: number, r: number): Point | null {
    let px = x;
    let pz = z;
    // a few passes, for one caught between two cars
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const car of this.cars) {
        const rx = px - car.x;
        const rz = pz - car.z;
        if (!car.on || car.shown < 0.3 || Math.abs(rx) > 8 || Math.abs(rz) > 8) continue;
        // in the car's frame: along its heading and to its right
        const along = rx * car.dx + rz * car.dz;
        const across = rz * car.dx - rx * car.dz;
        const long = car.length / 2;
        const wide = car.width / 2;
        let na = along - clamp(along, -long, long);
        let nc = across - clamp(across, -wide, wide);
        const gap = Math.hypot(na, nc);
        if (gap >= r - 1e-4) continue;
        let by = r - gap;
        if (gap > 1e-6) {
          na /= gap;
          nc /= gap;
        } else if (wide - Math.abs(across) < long - Math.abs(along)) {
          // inside: out by the nearest face
          na = 0;
          nc = across < 0 ? -1 : 1;
          by = r + wide - Math.abs(across);
        } else {
          nc = 0;
          na = along < 0 ? -1 : 1;
          by = r + long - Math.abs(along);
        }
        px += (na * car.dx - nc * car.dz) * by;
        pz += (na * car.dz + nc * car.dx) * by;
        moved = true;
      }
      if (!moved) break;
    }
    if (px === x && pz === z) return null;
    this.push.x = px - x;
    this.push.z = pz - z;
    return this.push;
  }

  /** Whether someone stepping to (x, z) would walk into a car, or out in front of one too close to stop. */
  inWay(x: number, z: number): boolean {
    for (const car of this.cars) {
      const rx = x - car.x;
      const rz = z - car.z;
      if (!car.on || Math.abs(rx) > 30 || Math.abs(rz) > 30) continue;
      const along = rx * car.dx + rz * car.dz;
      const half = car.length / 2 + 0.3;
      if (Math.abs(rz * car.dx - rx * car.dz) > car.width / 2 + 0.5 || along < -half) continue;
      if (along < half + (car.speed * car.speed) / 8) return true;
    }
    return false;
  }

  /** Whether someone who needs `duration` seconds to cross may set off over crossing number `crossing`. */
  mayCross(crossing: number, duration: number): boolean {
    const group = this.crossings[crossing * 4 + 3];
    const lit = group >= 0;
    if (lit) {
      const [offset, phase] = this.groups[group];
      if (redFor(this.time, offset, phase) < 1 || untilGreen(this.time, offset, phase) < duration + 0.5) return false;
    }
    // with lights, only one who can no longer stop matters; without, anyone who would get there before we are over
    const within = lit ? 0 : duration + 1.5;
    for (const { lane, s } of this.hits[crossing] ?? []) if (this.threatened(lane, s, within)) return false;
    return true;
  }

  private bearsDown(car: Car, distance: number, within: number): boolean {
    if (car.speed < 0.5) return false;
    return within ? distance / Math.max(car.speed, 4) < within : distance < (car.speed * car.speed) / 8 + 1.5;
  }

  /** Whether a car stands on the point `s` of `lane`, or is coming. */
  private threatened(lane: Lane, s: number, within: number): boolean {
    for (const car of lane.cars) {
      if (car.s > s - 1) {
        if (car.s - car.length < s + 1) return true;
      } else if (this.bearsDown(car, s - car.s, within)) return true;
    }
    const gone = lane.gone[0];
    if (gone && lane.length + tailPast(gone, lane) < s + 1) return true;
    for (const before of lane.prev) {
      for (const car of before.cars) {
        if (car.route[0] === lane && this.bearsDown(car, before.length - car.s + s, within)) return true;
      }
      for (const earlier of before.prev) {
        for (const car of earlier.cars) {
          if (car.route[1] === lane && this.bearsDown(car, earlier.length - car.s + before.length + s, within)) return true;
        }
      }
    }
    return false;
  }
}

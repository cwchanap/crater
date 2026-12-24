/**
 * The city's cars as plain numbers: they follow the lanes of world.json, stop for the lights, give way and spare
 * people. There are cars only on the lanes around the player, as dense on them everywhere. vehicles.ts draws them.
 */
import type { Point } from './collision';
import { AMBER, GREEN, pedState, RED, redFor, signalState, untilGreen, WALK } from './lights';
import { clamp, mulberry32, yawFromDirection } from './math';
import { Network, type Lane } from './network';
import type { TrafficData } from './world';

export interface CarKind {
  name: string;
  length: number;
  /** Without the mirrors. */
  width: number;
  height: number;
  /** Of all the cars. */
  share: number;
}

/** The sizes of the models in props.glb, which tools/check_world.py holds them to. */
export const KINDS: readonly CarKind[] = [
  { name: 'taxi', length: 4.4, width: 1.72, height: 1.75, share: 0.35 },
  { name: 'sedan', length: 4.5, width: 1.77, height: 1.45, share: 0.25 },
  { name: 'kei', length: 3.4, width: 1.5, height: 1.75, share: 0.19 },
  { name: 'van', length: 4.7, width: 1.72, height: 2, share: 0.13 },
  { name: 'truck', length: 6.2, width: 2.01, height: 2.9, share: 0.04 },
  { name: 'bus', length: 10.5, width: 2.47, height: 3, share: 0.04 },
];

/**
 * Cars for each metre of lane, those of the avenues counting three times: as many as keep them busy and still moving,
 * 950 on the 169 km so counted of Shinjuku. With many more they would average under 4 m/s at the Kabukicho gate.
 */
export const DENSITY = 950 / 169_400;
/** The most cars there are at once, well over what the densest neighbourhood asks for. */
export const CAPACITY = 800;
/** m from the player within which lanes have cars, and how far the player moves before that is looked at again. */
const RANGE = 700;
const STEP = 50;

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
/** s of waiting after which a car no longer yields, and the others let it in. */
const PATIENCE = 8;
/** s of waiting for a full road after which a car goes another way, if its lane leads to one. */
const DETOUR = 20;
/** s for which a car lets people cross ahead of it before those still on the pavement have to let it go. */
const COURTESY = 6;
/** s within which a car with priority is "about to arrive". */
const SOON = 4;
/** m over which cars fade in and out at the edge of the map. */
const FADE = 12;
/** m from the player within which cars look out for people. */
const PEOPLE_RANGE = 140;
/**
 * s after which a car that cannot move, far from the player, is sent round again: a last resort against gridlock, and
 * more than two rounds of the longest lights, through which a long queue may well stand.
 */
const STUCK = 210;
/** Buses and trucks keep out of turns tighter than this radius, where they have the choice. */
const WIDE_TURN = 9;
const LONG = 5.5;
/** m of road beyond a turn that a driver sizes up before taking it: lanes between crossings are short. */
const LOOK = 150;
/** Room for this many lanes ahead of a car, and behind its nose. */
const AHEAD = 6;
const BEHIND = 6;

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
  /** False once taken away: at the edge of the map, or out of sight of the player. */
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
  /** s it has stood waiting for people. */
  courteous = 0;

  constructor(
    readonly kind: number,
    readonly length: number,
    readonly width: number,
    /** Some drive a little faster than others. */
    readonly pace: number,
    /** 0 .. 1: which of the paints it has. */
    readonly hue: number,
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

/** Takes `car` off the list of those that have left `lane`; the earliest time, if it has come by more than once. */
function forget(lane: Lane | null, car: Car): void {
  const i = lane ? lane.gone.lastIndexOf(car) : -1;
  if (i < 0) return;
  lane!.gone.splice(i, 1);
  lane!.gone.push(null);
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

/** Whether the whole of `car` is on lanes out of use. */
function outside(car: Car): boolean {
  if (car.lane.active) return false;
  let left = car.length - car.s;
  for (let k = 0; left > 0 && k < BEHIND; k++) {
    const lane = car.behind[k];
    if (!lane) break;
    if (lane.active) return false;
    left -= lane.length;
  }
  return true;
}

/** Gives back the room spoken for at the start of `lane` for `car`. */
function unreserve(lane: Lane, car: Car): void {
  const left = lane.reserved - car.length - GAP;
  // adding and taking away lengths leaves crumbs, which must not count as anything
  lane.reserved = left > 0.01 ? left : 0;
}

/** Metres of a lane as they count for cars: traffic gathers on the avenues, so they are busier from the start. */
const carMetres = (lane: Lane): number => (lane.isTurn ? 0 : lane.length * (lane.v > 12 ? 3 : 1));

/** Metres a car at speed `v` takes to stop behind one that stands. */
const stopping = (v: number): number => GAP + v * HEADWAY + (v * v) / (2 * BRAKE);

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

/** Whether a car at `v` can still stop within `d` metres without braking hard, which decides what it does at amber. */
const canStop = (v: number, d: number): boolean => (v * v) / (2 * AMBER_BRAKE) <= d;

/** Acceleration to come to rest `gap` metres ahead. */
function stop(v: number, gap: number): number {
  const need = (v * v) / (2 * Math.max(gap, 0.1));
  return need > BRAKE ? Math.max(-HARD, -need) : (Math.sqrt(2 * BRAKE * Math.max(gap, 0)) - v) / 0.6;
}

export class Traffic {
  readonly lanes: Lane[];
  readonly cars: Car[] = [];
  /** Cars taken away because they could not move: should stay 0. */
  rescued = 0;
  private time = 0;
  private readonly random: () => number;
  private readonly network: Network;
  private readonly persons: number[] = [];
  private readonly peopled: Lane[] = [];
  private readonly groups: TrafficData['groups'];
  /** s within which every light has been green once; with no lights, as long as any claim holds. */
  private readonly round: number;
  readonly crossings: readonly number[];
  /** The lanes in use, where the player was when they were last picked, and how many cars they ask for. */
  private active: Lane[] = [];
  private readonly centre: Point = { x: NaN, z: NaN };
  private wanted = 0;
  /** Lanes into those in use from the others or from the edge of the map, the avenues among them three times. */
  private entries: Lane[] = [];
  private readonly front: Point = { x: 0, z: 0 };
  private readonly rear: Point = { x: 0, z: 0 };
  private readonly push: Point = { x: 0, z: 0 };

  constructor(
    data: TrafficData,
    walks: readonly (readonly number[])[] = [],
    private readonly density = DENSITY,
    seed = 77,
  ) {
    this.random = mulberry32(seed);
    this.groups = data.groups;
    this.crossings = data.crossings;
    this.round = Math.max(0.2, ...data.groups.map(([, , cycle]) => cycle));
    this.network = new Network(data, walks);
    this.lanes = this.network.lanes;
  }

  /** Forgets every car and fills the surroundings of `focus` with moving ones, as after fast travel. */
  reset(focus: Point): void {
    for (const car of this.cars) this.drop(car);
    this.sweep();
    for (const lane of this.active) lane.active = false;
    this.active = [];
    this.surround(focus);
  }

  private pickKind(): number {
    let left = this.random() * KINDS.reduce((sum, k) => sum + k.share, 0);
    const found = KINDS.findIndex((k) => (left -= k.share) < 0);
    return Math.max(found, 0);
  }

  private create(kind: number): Car {
    const { length, width } = KINDS[kind];
    return new Car(kind, length, width, 0.92 + this.random() * 0.16, this.random());
  }

  /** Takes into use the lanes around `focus`, with cars on those that were not, and empties those left behind. */
  private surround(focus: Point): void {
    this.centre.x = focus.x;
    this.centre.z = focus.z;
    const near = this.network.within(focus.x, focus.z, RANGE);
    const entering = near.filter((lane) => !lane.active && !lane.isTurn);
    for (const lane of this.active) lane.active = false;
    for (const lane of near) lane.active = true;
    this.active = near;
    for (const car of this.cars) if (outside(car)) this.drop(car);
    this.sweep();
    this.wanted = Math.min(CAPACITY, Math.round(this.density * near.reduce((sum, lane) => sum + carMetres(lane), 0)));
    this.fill(entering);
    // where a way in starts out of use, or comes from a road that is, nothing arrives by it
    this.entries = near
      .filter((lane) => !lane.isTurn && (!lane.prev.length || lane.prev.some((way) => !way.active || !way.prev[0]?.active)))
      .flatMap((lane) => (lane.v > 12 ? [lane, lane, lane] : [lane]));
  }

  /**
   * Puts cars on lanes that have just come into use, as dense as everywhere and already moving, leaving room for those
   * on their way into them. They are too far off for anyone to see it.
   */
  private fill(lanes: readonly Lane[]): void {
    const total = lanes.reduce((sum, lane) => sum + carMetres(lane), 0);
    const there = lanes.reduce((sum, lane) => sum + lane.cars.length, 0);
    const count = Math.min(Math.floor(total * this.density + this.random()) - there, CAPACITY - this.cars.length);
    const clear = new Map<Lane, number>();
    const made: Car[] = [];
    let car = this.create(this.pickKind());
    for (let tries = 0; made.length < count && tries < count * 12; tries++) {
      // evenly spread first, then wherever there is still room
      let at = tries < count ? ((tries + 0.2 + this.random() * 0.6) * total) / count : this.random() * total;
      const lane = lanes.find((l) => (at -= carMetres(l)) < 0) ?? lanes[lanes.length - 1];
      // off the junction behind it, and short of the stop line ahead
      const s = Math.max((at / carMetres(lane) + 1) * lane.length, car.length + 0.3);
      if (s > lane.length - STOP_SHORT || !this.fits(car.length, lane)) continue;
      let needed = clear.get(lane);
      if (needed === undefined) clear.set(lane, (needed = this.needed(lane)));
      const gone = lane.gone[0];
      if (s - car.length < needed || (gone && s > lane.length + tailPast(gone, lane) - GAP)) continue;
      if (lane.cars.some((o) => (o.s > s ? o.s - o.length - s < 5 : s - car.length - o.s < Math.max(5, stopping(o.speed))))) continue;
      this.put(car, lane, s);
      made.push(car);
      car = this.create(this.pickKind());
    }
    for (const car of made) {
      const { lane } = car;
      const ahead = lane.cars[lane.cars.indexOf(car) - 1];
      // slow enough to stop for whatever is in front
      const room = Math.min(lane.length - car.s, ahead ? ahead.s - ahead.length - car.s - GAP : Infinity);
      car.speed = Math.min(0.7 * lane.v, Math.sqrt(2 * BRAKE * Math.max(0, room - STOP_SHORT)));
      this.plan(car);
      this.place(car);
    }
  }

  /** Metres at the start of `lane` that those on their way into it need: what is spoken for, and room to stop in. */
  private needed(lane: Lane): number {
    let needed = lane.reserved;
    const look = (before: readonly Lane[], depth: number): void => {
      for (const from of before) {
        for (const car of from.cars) {
          const way = toStart(car, lane);
          if (way > -Infinity) needed = Math.max(needed, stopping(car.speed) - way);
        }
        if (depth < 3) look(from.prev, depth + 1);
      }
    };
    look(lane.prev, 0);
    return needed;
  }

  /** Puts a car with its nose `s` metres along a lane, among those there. */
  private put(car: Car, lane: Lane, s: number): void {
    car.lane = lane;
    car.s = s;
    const behind = lane.cars.findIndex((o) => o.s < s);
    lane.cars.splice(behind < 0 ? lane.cars.length : behind, 0, car);
    this.cars.push(car);
  }

  /** Puts a car of `kind` with its nose `s` metres along a lane, going on by way of `next`. */
  add(lane: number, s: number, speed = 0, kind = 1, next?: number): Car {
    const car = this.create(kind);
    car.speed = speed;
    this.put(car, this.lanes[lane], s);
    this.plan(car, next === undefined ? undefined : this.lanes[next]);
    this.place(car);
    return car;
  }

  /** False for a turn that a long vehicle swings badly through, and for a road that ends in nothing else. */
  private fits(length: number, lane: Lane): boolean {
    if (length < LONG) return true;
    if (lane.isTurn) return !lane.turn || lane.radius >= WIDE_TURN;
    return !lane.next.length || lane.next.some((n) => this.fits(length, n));
  }

  private choose(car: Car, from: Lane): Lane | null {
    const next = from.next;
    if (next.length < 2) return next[0] ?? null;
    let total = 0;
    // mostly straight on, and rather not into a road that is already full
    const weight = (l: Lane): number => {
      let cars = 0;
      let length = 0;
      // as far as the next fork
      for (let on: Lane | undefined = l; on && length < LOOK; on = on.next.length === 1 ? on.next[0] : undefined) {
        if (on.isTurn) continue;
        // one out of use is taken to be as full as any, or everyone would head out of town
        cars += on.active ? on.cars.length : carMetres(on) * this.density;
        length += on.length;
      }
      const full = (cars * 7) / (length || 1);
      return (this.fits(car.length, l) ? (l.turn ? 1 : 3) : 0.001) / (1 + 40 * full * full);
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
      const cell = this.network.segments(x, z);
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

  /** Moves the cars on to `time`, around the player at `focus`. */
  update(dt: number, time: number, focus: Point): void {
    // not yet anywhere, or too far from where the lanes in use were picked
    if (!(Math.hypot(focus.x - this.centre.x, focus.z - this.centre.z) <= STEP)) this.surround(focus);
    this.placePeople();
    const steps = Math.ceil(dt / 0.05 - 1e-6);
    const h = dt / steps;
    for (let i = 1; i <= steps; i++) {
      this.time = time - dt + i * h;
      for (const car of this.cars) this.drive(car, h, focus);
      for (const car of this.cars) this.advance(car, h, focus);
      this.sweep();
    }
    this.enter();
    for (const car of this.cars) this.place(car);
  }

  private state(lane: Lane): number {
    return lane.group ? signalState(this.time, lane.group) : GREEN;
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
    // one that was let in but is still short of the line, all of it, has to stop when its green ends, if it still can
    const letIn = !!route[0] && car.held[0] === route[0];
    if (letIn && canStop(v, d) && this.barred(car, lane, 0, this.through(car, 0), d)) this.withdraw(car);
    car.yielding &&= v < 1 || letIn;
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

    // people in the way; on a turn only those close ahead, but with a wider berth
    let waits = false;
    if (Math.abs(car.x - focus.x) < PEOPLE_RANGE && Math.abs(car.z - focus.z) < PEOPLE_RANGE) {
      let start = -car.s;
      let on: Lane | null = lane;
      for (let i = 0; on && start < reach; i++) {
        const people = on.people;
        if (people.length) {
          const side = car.width / 2 + (on.turn ? 0.6 : 0.35);
          const far = on.turn ? Math.min(reach, 9) : reach;
          for (let k = 0; k < people.length; k += 2) {
            const ahead = start + people[k];
            if (people[k + 1] >= side || ahead <= -0.2 || ahead >= far) continue;
            a = Math.min(a, stop(v, ahead - PERSON_SHORT));
            waits ||= ahead < 4;
          }
        }
        start += on.length;
        on = i < AHEAD ? route[i] : null;
      }
    }

    if (waits && v < 0.5) car.courteous += dt;
    else if (v > 2) car.courteous = 0;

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
   * Whether the lights keep `car`, `d` metres from the stop line at the end of `from`, from the turn lanes of its route
   * from `first` to `last`. Only the first lights it comes to count: those further in are passed already.
   */
  private barred(car: Car, from: Lane, first: number, last: number, d: number): boolean {
    let at = from;
    for (let i = first + 1; !at.group && i < last; i += 2) at = car.route[i]!;
    const light = this.state(at);
    if (light === GREEN || (light === AMBER && !canStop(car.speed, d))) return false;
    // one who has waited at the line for the oncoming traffic clears the junction as the lights change
    return !(car.yielding && redFor(this.time, at.group!) < 2.5);
  }

  /** Whether `car` may go by those turn lanes now, for the lights and for everyone else. */
  private permit(car: Car, from: Lane, first: number, last: number, d: number, dt: number): boolean {
    const v = car.speed;
    if (this.barred(car, from, first, last, d)) return false;
    for (let i = first; i <= last; i += 2) {
      const way = car.route[i]!;
      const conflict = this.conflicts(car, i === first ? from : car.route[i - 1]!, way, d);
      // never block the box: and a car held back by a full exit is waiting like any other, to be let in once there is room
      const full = !this.hasRoom(car, way);
      if (full && car.waited > DETOUR && from === car.lane && from.next.length > 1 && !car.held.length) {
        this.unclaim(car);
        car.route.fill(null);
        car.waited = 0;
        this.plan(car);
        return false;
      }
      if (conflict || full) {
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
        this.time - claim.refused < 0.2 &&
        // not while it could not go anyway
        this.hasRoom(claim, c)
      ) {
        return true;
      }
    }
    // where lanes merge, one that has waited a moment goes first; after a long wait also while its own light is red, or
    // shorter cars fill the way ahead of a bus again every time
    for (const c of way.merges) {
      const claim = c.claim;
      if (
        car.held.length === 0 &&
        claim !== null &&
        claim !== car &&
        claim.route.includes(c) &&
        claim.waited > 1 &&
        claim.waited > car.waited &&
        this.time - claim.refused < (claim.waited > PATIENCE ? this.round : 0.2)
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
            // it is the one at the line that may still clear the junction, not those behind it
            car.yielding = car.speed < 1 && car.lane.cars[0] === car && car.lane.length - car.s < STOP_SHORT + 2;
          }
        }
      }
    }
    return first;
  }

  private hasRoom(car: Car, way: Lane): boolean {
    const exit = way.next[0];
    // a lane too short for the car need only be empty: it stands there with its tail in the junction
    return !exit || this.room(exit) >= Math.min(car.length + 1, exit.length - 0.1);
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
  private room(lane: Lane): number {
    const last = lane.cars[lane.cars.length - 1];
    let free: number;
    if (last) {
      // one on the move will have made more room by the time we are across
      free = last.s - last.length + (last.speed > 3 ? last.speed : 0);
    } else {
      const past = lane.gone[0] ? tailPast(lane.gone[0], lane) : Infinity;
      if (past < 0) free = lane.length + past;
      else free = lane.next.length ? lane.length : Infinity;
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
      if (light === RED || (light === AMBER && canStop(car.speed, dist))) continue;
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
      if (way.claim === car) way.claim = null;
      d += way.length + (car.route[i + 1]?.length ?? 0);
    }
    car.waited = 0;
  }

  /** Gives up every way across a junction that `car` holds, and the room spoken for beyond. */
  private withdraw(car: Car): void {
    for (const way of car.held) {
      way.holders.splice(way.holders.indexOf(car), 1);
      const exit = way.next[0];
      if (exit) exit.queue.splice(exit.queue.indexOf(car), 1);
      // room spoken for that the nose never got to
      if (exit && (car.lane === way || car.route.includes(way))) unreserve(exit, car);
    }
    car.held.length = 0;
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
      forget(car.behind[BEHIND - 1], car);
      for (let i = lane.gone.length - 1; i > 0; i--) lane.gone[i] = lane.gone[i - 1];
      lane.gone[0] = car;
      for (let i = BEHIND - 1; i > 0; i--) car.behind[i] = car.behind[i - 1];
      car.behind[0] = lane;
      for (let i = 0; i < AHEAD - 1; i++) car.route[i] = car.route[i + 1];
      car.route[AHEAD - 1] = null;
      car.lane = next;
      car.yielding = false;
      next.cars.push(car);
      // across the junction: it takes up its own room now
      if (lane.isTurn && car.held.includes(lane)) unreserve(next, car);
      this.plan(car);
    }

    if (car.held.length) this.release(car);

    const lane = car.lane;
    car.shown = clamp(Math.min(car.travelled / FADE, lane.next.length ? 1 : (lane.length - car.s + car.length / 2) / FADE), 0, 1);

    if (car.speed < 0.2) car.stuck += dt;
    else if (car.speed > 1) car.stuck = 0;
    const lost = car.stuck > STUCK && Math.hypot(car.x - focus.x, car.z - focus.z) > 150;
    if (lost) this.rescued++;
    if (lost || (!lane.next.length && car.s - car.length / 2 >= lane.length) || outside(car)) this.drop(car);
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

  /** Takes a car away, giving back all that it held or had spoken for. sweep() then forgets it. */
  private drop(car: Car): void {
    this.withdraw(car);
    this.unclaim(car);
    car.lane.cars.splice(car.lane.cars.indexOf(car), 1);
    for (const lane of car.behind) forget(lane, car);
    car.on = false;
    car.shown = 0;
  }

  private unclaim(car: Car): void {
    for (const way of car.route) if (way && way.claim === car) way.claim = null;
  }

  private sweep(): void {
    let kept = 0;
    for (const car of this.cars) if (car.on) this.cars[kept++] = car;
    this.cars.length = kept;
  }

  /** Brings cars in by the roads from outside, one at a time where there is room, while there are too few. */
  private enter(): void {
    for (let tries = 0; tries < 3 && this.cars.length < this.wanted && this.entries.length; tries++) {
      const lane = this.entries[Math.floor(this.random() * this.entries.length)];
      const kind = this.pickKind();
      const { length } = KINDS[kind];
      const last = lane.cars[lane.cars.length - 1];
      const gone = lane.gone[0];
      // not onto a road too short for it, into those ahead or in the way of those on their way here
      if (length > lane.length - STOP_SHORT || !this.fits(length, lane)) continue;
      if ((last && last.s - last.length < length + GAP + 4) || (gone && tailPast(gone, lane) < 0) || this.needed(lane) > 0) continue;
      const car = this.create(kind);
      car.travelled = car.shown = 0;
      // no faster than the car ahead, or than it can stop from at the end of the road
      car.speed = Math.min(0.6 * lane.v, last ? last.speed : lane.v, Math.sqrt(2 * BRAKE * (lane.length - length - STOP_SHORT)));
      this.put(car, lane, length);
      this.plan(car);
    }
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
        if (car.shown < 0.3 || Math.abs(rx) > 8 || Math.abs(rz) > 8) continue;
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

  /**
   * Whether someone stepping to (x, z) would walk into a car, or out in front of one too close to stop. The way
   * ahead of a car that stands still, out of its path and round its nose, is written into `aside`.
   */
  inWay(x: number, z: number, aside?: Point): boolean {
    for (const car of this.cars) {
      const rx = x - car.x;
      const rz = z - car.z;
      if (Math.abs(rx) > 30 || Math.abs(rz) > 30) continue;
      const along = rx * car.dx + rz * car.dz;
      const half = car.length / 2 + 0.3;
      if (Math.abs(rz * car.dx - rx * car.dz) > car.width / 2 + 0.5 || along < -half) continue;
      if (along >= half + (car.speed * car.speed) / 8) continue;
      if (aside && car.speed < 0.5 && along > car.length / 2 - 0.5) {
        aside.x = car.dx;
        aside.z = car.dz;
      }
      return true;
    }
    return false;
  }

  /** Whether someone who needs `duration` seconds to cross may set off over crossing number `crossing`. */
  mayCross(crossing: number, duration: number): boolean {
    const group = this.crossings[crossing * 4 + 3];
    const lit = group >= 0;
    if (lit) {
      // only on the walking figure, and only with time to get across before the cars have green
      const lights = this.groups[group];
      if (pedState(this.time, lights) !== WALK || untilGreen(this.time, lights) < duration + 0.5) return false;
    }
    // at a scramble nobody sets off before the last car is out of the junction
    if (this.network.boxes[crossing]?.some((way) => way.holders.length)) return false;
    // with lights, only one who can no longer stop matters; without, anyone who would get there before we are over
    const within = lit ? 0 : duration + 1.5;
    for (const { lane, s } of this.network.hits[crossing] ?? []) if (this.threatened(lane, s, within)) return false;
    return true;
  }

  private bearsDown(car: Car, distance: number, within: number): boolean {
    // without lights to change, one that has let people pass for long enough gets its turn
    if (car.speed < 0.5) return within > 0 && car.courteous > COURTESY && distance < 6;
    return within ? distance / Math.max(car.speed, 4) < within : distance < (car.speed * car.speed) / 8 + 1.5;
  }

  /** Whether a car stands on the point `s` of `lane`, or is coming. */
  private threatened(lane: Lane, s: number, within: number): boolean {
    // where there are no lights one keeps off a waiting nose, at lights it may well be right at the line
    const nose = within ? 1 : 0;
    for (const car of lane.cars) {
      if (car.s > s - nose) {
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

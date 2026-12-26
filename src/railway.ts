/**
 * The Yamanote Line in the running game (docs/railway.md), as underground.ts is the station's wiring: the trains by the
 * clock, getting on and off, the seats, the end of the line, the gates, and what the plate and the camera need to know.
 */
import { Aboard, LEFT, PAST_DOOR, PASSABLE } from './aboard';
import type { Surroundings } from './camera';
import type { Bounds, Point } from './collision';
import { carYaw, Consist, fromCar, toCar, Track, type CarPose } from './consist';
import { goesOut, Ticket } from './fare';
import { forwardFromYaw, rightFromYaw, yawFromDirection } from './math';
import { yen, type Words } from './notices';
import { Sheet, type Places, type Raised } from './places';
import type { MoveIntent, Player } from './player';
import { Timetable, type Run } from './timetable';
import type { RailStop, RailTrack, RailwayData, SheetData, StationData } from './world';

/** m from the middle of a track to the edge of a platform, as the train's side and the gap make it. */
const GAP = 0.1;
/** m: how thick a platform's edge is as a wall, and how far beyond it floor is looked for. */
const EDGE_STEP = 1;
const BEYOND_EDGE = 0.45;
/** m: how far either way from where a train stops a platform may run. */
const PLATFORM_REACH = 300;
/** m past the side of the car within which a doorway can be stepped into. */
const STEP_IN = 0.65;
/** s before it starts at which whoever is still aboard at the last stop is walked off, and at which they are put off. */
const WALK_OFF = 9;
const PUT_OFF = 1.6;
/** s before arrival at which the next station is the one arriving at. */
export const ARRIVING = 25;
/** m from the middle of a gate within which the plate names it. */
const NEAR_GATE = 4;
/** s by which the outer loop's trains follow the inner's. */
const APART = 60;
/**
 * s for which the view takes to follow the player through a door, and how far beside it (m) the lines that keep the
 * camera's width clear may pass meanwhile.
 */
const LINGER = 1.2;
const BESIDE_DOOR = 0.4;
/** m from an open door from which the view starts to come in, and how far it trails aboard. */
const DOORSTEP = 2.2;
const CAR_REACH = 2.6;

export interface Line {
  data: RailTrack;
  track: Track;
  timetable: Timetable;
}

/** One train on the line now. */
export interface Train {
  line: number;
  run: Run;
  /** The stop it stands at or comes to, the last once it has left that, and the side of it: -1 left, 1 right. */
  stop: number;
  side: -1 | 1;
}

/** Where on the line the player is, for the plate. */
export type RailPlace =
  | { at: 'gate'; station: number; ja: string; en: string }
  | { at: 'platform'; line: number; station: number; platform: string }
  | {
      at: 'aboard';
      line: number;
      /** The station arrived at, stood at, or coming next. */
      station: number;
      state: 'next' | 'arriving' | 'now';
      /** How far along the line's stations the train is, 0 to 1. */
      done: number;
      side: -1 | 1;
    };

/** Metres along the track to the world, `off` metres to the right of it (negative: to the left). */
function beside(track: Track, s: number, off: number): [x: number, z: number] {
  const [x, z] = track.at(s);
  const [bx, bz] = track.at(s - 0.5);
  const [ax, az] = track.at(s + 0.5);
  const way = Math.hypot(ax - bx, az - bz);
  return [x - ((az - bz) / way) * off, z + ((ax - bx) / way) * off];
}

/**
 * The line's floors as sheets for places.ts: the platforms and their stairs, with a wall along every platform edge that a
 * train stops beside, which only an open door gets one through.
 */
export function platformSheets(railway: RailwayData, bounds: Bounds): SheetData[] {
  const height = railway.rail + railway.train.floor;
  const edge = railway.train.width / 2 + GAP;
  const sheets = railway.sheets.map((s) => ({ ...s, walls: [...s.walls], wallFloors: [...s.wallFloors] }));
  for (const line of railway.tracks) {
    const track = new Track(line.points);
    for (const stop of line.stops) {
      const sheet = sheets[stop.sheet];
      const floor = new Sheet(sheet, bounds);
      let wall: number[] = [];
      const close = (): void => {
        if (wall.length >= 4) {
          sheet.walls.push(wall);
          sheet.wallFloors.push(new Array<number>(wall.length / 2).fill(height));
        }
        wall = [];
      };
      for (let s = stop.s - PLATFORM_REACH; s <= stop.s + PLATFORM_REACH; s += EDGE_STEP) {
        const found = floor.floorAt(...beside(track, s, stop.doors * (edge + BEYOND_EDGE)));
        if (found !== null && Math.abs(found - height) < 0.5) wall.push(...beside(track, s, stop.doors * edge));
        else close();
      }
      close();
    }
  }
  return sheets;
}

/**
 * The walls of the line's floors that are there to be seen. Those along a track are only the edge of a platform, which
 * the camera looks over.
 */
function seenWalls(railway: RailwayData): Raised['seen'] {
  const near = railway.train.width / 2 + 0.6;
  const tracks = railway.tracks.map((line) => new Track(line.points));
  const clear = (x: number, z: number): boolean =>
    tracks.every((track) => {
      const [tx, tz] = track.at(track.nearest(x, z));
      return Math.hypot(tx - x, tz - z) > near;
    });
  return railway.sheets.map(({ walls, wallFloors, headroom }) => {
    const seen: number[][] = [];
    const floors: number[][] = [];
    walls.forEach((wall, n) => {
      for (let i = 0; i + 3 < wall.length; i += 2) {
        if (!clear((wall[i] + wall[i + 2]) / 2, (wall[i + 1] + wall[i + 3]) / 2)) continue;
        seen.push(wall.slice(i, i + 4));
        floors.push(wallFloors[n].slice(i / 2, i / 2 + 2));
      }
    });
    return { walls: seen, wallFloors: floors, headroom };
  });
}

/** What hangs over the platforms, as world.json gives boards: the ends of each and the height of its lower edge. */
function signBoards(railway: RailwayData): number[][] {
  return railway.signs.map(({ x, y, z, nx, nz, w, h }) => {
    const [tx, tz] = [(-nz * w) / 2, (nx * w) / 2];
    return [x - tx, z - tz, x + tx, z + tz, y - h / 2];
  });
}

/** The station's data with the line's floors after its own, and what else Places needs to know of the line. */
export function withRailway(station: StationData, railway: RailwayData, bounds: Bounds): { station: StationData; raised: Raised } {
  return {
    station: { ...station, sheets: [...station.sheets, ...platformSheets(railway, bounds)] },
    raised: { from: station.sheets.length, feet: railway.feet, seen: seenWalls(railway), boards: signBoards(railway) },
  };
}

export class Railway {
  readonly consist: Consist;
  readonly lines: Line[];
  aboard: Aboard | null = null;
  readonly ticket: Ticket;
  /** s on the line's clock. */
  clock = 0;
  /** 1 as the player comes through a door, on or off, down to 0 as the view follows them. */
  doorway = 0;
  /** Whether the player is being walked off at the end of the line. */
  private walkingOff = false;
  /** Where the player was at the last look, for the gates. */
  private last: Point | null = null;
  /** The middle of each gate line, and what its sign calls it. */
  private readonly gates: { x: number; z: number; station: number; ja: string; en: string }[];

  constructor(
    readonly data: RailwayData,
    private readonly places: Places,
    /** Index of the line's first sheet among places'. */
    private readonly base: number,
    private readonly player: Player,
    private readonly says: { pay(amount: number): boolean; tell(words: Words): void },
    /** s that the line's clock is ahead of the game's: where the timetable is when the walk starts. */
    private phase = 0,
  ) {
    this.consist = new Consist(data.train);
    this.lines = data.tracks.map((line, i) => {
      const track = new Track(line.points);
      const stops = line.stops.map((stop) => stop.s);
      return { data: line, track, timetable: new Timetable(track.length, stops, i * APART) };
    });
    this.ticket = new Ticket(data.fares);
    this.gates = data.gates.map(({ station, line: [x0, z0, x1, z1] }) => {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
      const sign = data.signs.find((s) => s.kind === 'gate' && s.station === station && Math.hypot(s.x - x, s.z - z) < 8);
      return { x, z, station, ja: sign?.ja ?? '改札', en: sign?.en ?? 'Ticket gate' };
    });
  }

  /** y of the floor of the cars and platforms. */
  get floor(): number {
    return this.data.rail + this.data.train.floor;
  }

  /** The stop a run stands at, is coming to, or else its last. */
  private stopOf(line: number, run: Run): RailStop {
    const { stops } = this.lines[line].data;
    return stops[run.next ?? stops.length - 1];
  }

  /** Every train there is. */
  trains(): Train[] {
    return this.lines.flatMap(({ data, timetable }, line) =>
      timetable.runs(this.clock).map((run) => {
        const stop = run.next ?? data.stops.length - 1;
        return { line, run, stop, side: data.stops[stop].doors };
      }),
    );
  }

  /** Takes the trains to where they are now, and the player along. Returns how far the player's view has to turn. */
  update(dt: number, elapsed: number): number {
    this.clock = elapsed + this.phase;
    this.doorway = Math.max(0, this.doorway - dt / LINGER);
    this.last = { x: this.player.position.x, z: this.player.position.z };
    const { aboard } = this;
    if (!aboard) return 0;
    const { timetable, data } = this.lines[aboard.line];
    const run = timetable.run(aboard.run, this.clock);
    const stop = run && this.stopOf(aboard.line, run);
    const atEnd = !run || run.next === null || (run.at === data.stops.length - 1 && run.leaves <= WALK_OFF);
    const turned = run && stop ? aboard.follow(dt, run.s, stop.doors, run.doors) : 0;
    if (atEnd) {
      if (!this.walkingOff) {
        this.walkingOff = true;
        this.says.tell(['終点です。ホームに降ります', 'End of the line: stepping off onto the platform']);
      }
      if (!run || run.next === null || run.leaves < PUT_OFF) this.putOff(data.stops[data.stops.length - 1]);
    }
    return turned;
  }

  /** Puts the player on the platform beside the nearest door, however they came to still be aboard. */
  private putOff(stop: RailStop): void {
    const { aboard, consist } = this;
    if (!aboard) return;
    const doors = consist.doors.filter((door) => door.car === aboard.car);
    const door = doors.reduce((a, b) => (Math.abs(b.z - aboard.at.z) < Math.abs(a.z - aboard.at.z) ? b : a));
    aboard.at.x = stop.doors * (consist.spec.width / 2 + LEFT + 0.1);
    aboard.at.z = door.z;
    const run = this.lines[aboard.line].timetable.run(aboard.run, this.clock);
    if (run) aboard.follow(0, run.s, stop.doors, run.doors);
    this.off(this.base + stop.sheet);
  }

  private off(sheet: number): void {
    this.player.stand();
    this.player.alight(sheet);
    this.aboard = null;
    this.doorway = 1;
    this.walkingOff = false;
  }

  /** What the player does this frame, given what the keys say: a seat, or the way off, has its say. */
  steer(intent: MoveIntent, heading: number, locked: boolean): { intent: MoveIntent; heading: number; locked: boolean } {
    const { aboard } = this;
    const still = { x: 0, y: 0, run: false, jump: false };
    if (!aboard) return { intent, heading, locked };
    if (aboard.seat !== null) {
      if (!this.walkingOff && !intent.x && !intent.y && !intent.jump) return { intent: still, heading, locked };
      this.rise();
    }
    if (aboard.shifting) return { intent: still, heading, locked };
    if (!this.walkingOff) return { intent, heading, locked };
    const run = this.lines[aboard.line].timetable.run(aboard.run, this.clock);
    // until its doors are open there is nowhere to go
    if (!run || run.doors < PASSABLE) return { intent: still, heading, locked };
    const { stops } = this.lines[aboard.line].data;
    return { ...aboard.wayOut(stops[stops.length - 1].doors), locked: false };
  }

  private rise(): void {
    this.aboard?.stand();
    this.player.stand();
  }

  /**
   * After the player has walked: on or off a train through a doorway, and out through a gate. `intent` and `heading`
   * say which way they are trying to go.
   */
  walked(intent: MoveIntent, heading: number): void {
    const { player, aboard } = this;
    const { x, z } = player.position;
    if (aboard) {
      const run = this.lines[aboard.line].timetable.run(aboard.run, this.clock);
      if (!run || run.at === null || !aboard.open) return;
      const stop = this.lines[aboard.line].data.stops[run.at];
      const sheet = this.base + stop.sheet;
      const out = aboard.at.x * stop.doors > this.consist.spec.width / 2 + LEFT;
      if (out && this.places.sheets[sheet].floorAt(x, z, 0.5) !== null) this.off(sheet);
      return;
    }
    if (player.sheet !== null && player.sheet >= this.base && !player.ride) this.board(intent, heading);
    if (this.aboard) return;
    const from = this.last;
    if (!from) return;
    for (const gate of this.data.gates) {
      if (!goesOut(gate, from, { x, z })) continue;
      const due = this.ticket.leave(gate.station);
      if (!due) continue;
      const names = this.data.stations;
      if (this.says.pay(due.yen)) {
        this.says.tell([`${yen(due.yen)} いただきました`, `Paid ${yen(due.yen)}, ${names[due.from].name} to ${names[gate.station].name}`]);
      } else this.says.tell(['残高が足りません。今回はこのままどうぞ', 'Not enough in your purse: go on through this time']);
    }
  }

  /** Steps into a train, if the player walks at an open door of one standing at their platform. */
  private board(intent: MoveIntent, heading: number): void {
    const { player, consist } = this;
    const [fx, fz] = forwardFromYaw(heading);
    const [rx, rz] = rightFromYaw(heading);
    const want = { x: fx * intent.y + rx * intent.x, z: fz * intent.y + rz * intent.x };
    if (Math.hypot(want.x, want.z) < 0.2) return;
    const sheet = (player.sheet ?? 0) - this.base;
    for (const [line, { data, track, timetable }] of this.lines.entries()) {
      for (const run of timetable.runs(this.clock)) {
        // whoever got on at the last stop would be put off again at once
        if (run.at === null || run.doors < PASSABLE || run.at === data.stops.length - 1) continue;
        const stop = data.stops[run.at];
        if (stop.sheet !== sheet) continue;
        for (let car = 0; car < consist.cars; car++) {
          const middle = consist.middle(car);
          const pose = track.car(run.s + middle);
          const [a, b] = toCar(pose, middle, player.position.x, player.position.z);
          const from = a * stop.doors;
          if (from <= 0 || from >= consist.spec.width / 2 + STEP_IN) continue;
          const door = consist.doors.find((d) => d.car === car && Math.abs(d.z - b) < consist.spec.doorWidth / 2 - 0.15);
          if (!door) continue;
          // heading in: the car's right in the world, against the side the platform is on
          const [ix, iz] = rightFromYaw(carYaw(pose)).map((v) => -v * stop.doors);
          if (want.x * ix + want.z * iz < 0.3) continue;
          this.embark(line, run, { x: a, z: b });
          this.ticket.board(stop.station);
          return;
        }
      }
    }
  }

  private embark(line: number, run: Run, at: Point): void {
    const aboard = new Aboard(this.consist, this.lines[line].track, line, run.n, this.floor, at);
    aboard.follow(0, run.s, this.stopOf(line, run).doors, run.doors);
    this.aboard = aboard;
    this.walkingOff = false;
    this.doorway = 1;
    this.player.board(aboard);
  }

  /** What E does here, if it is the line's. */
  get prompt(): Words | null {
    const { aboard } = this;
    if (!aboard || this.walkingOff) return null;
    if (aboard.seat !== null) return ['立つ', 'Stand up'];
    return aboard.seatInReach() === null ? null : ['座る', 'Sit down'];
  }

  /** Sits down or stands up. False if neither is to be done. */
  use(): boolean {
    const { aboard } = this;
    if (!aboard || this.walkingOff) return false;
    if (aboard.seat !== null) {
      this.rise();
      return true;
    }
    const seat = aboard.seatInReach();
    if (seat !== null) this.player.sit(aboard.sit(seat).yaw);
    return seat !== null;
  }

  /** The player is taken away from wherever they are: off any train, and no ride to pay for. */
  leave(): void {
    this.rise();
    this.aboard = null;
    this.walkingOff = false;
    this.doorway = 0;
    this.last = null;
    this.ticket.drop();
  }

  /** Where on the line the player is, or null. */
  place(): RailPlace | null {
    const { aboard, player } = this;
    if (aboard) {
      const { data, timetable } = this.lines[aboard.line];
      const run = timetable.run(aboard.run, this.clock);
      if (!run) return null;
      const stop = this.stopOf(aboard.line, run);
      const { stops } = data;
      const next = run.next ?? stops.length - 1;
      const before = stops[next - 1]?.s ?? stop.s;
      const part = next === 0 || run.at !== null ? 1 : Math.min(1, Math.max(0, (run.s - before) / (stop.s - before)));
      return {
        at: 'aboard',
        line: aboard.line,
        station: stop.station,
        state: run.at !== null ? 'now' : run.eta <= ARRIVING ? 'arriving' : 'next',
        done: Math.max(0, next - 1 + part) / Math.max(1, stops.length - 1),
        side: stop.doors,
      };
    }
    const { x, z } = player.position;
    const gate = this.gates.find((g) => Math.hypot(g.x - x, g.z - z) < NEAR_GATE);
    if (gate && (player.sheet === null || player.sheet >= this.base)) {
      return { at: 'gate', station: gate.station, ja: gate.ja, en: gate.en };
    }
    if (player.sheet === null || player.sheet < this.base) return null;
    let best: RailPlace | null = null;
    let nearest = Infinity;
    for (const [line, { data, track }] of this.lines.entries()) {
      for (const stop of data.stops) {
        if (stop.sheet !== player.sheet - this.base) continue;
        const [tx, tz] = track.at(track.nearest(x, z));
        const far = Math.hypot(tx - x, tz - z);
        if (far < nearest) [best, nearest] = [{ at: 'platform', line, station: stop.station, platform: stop.platform }, far];
      }
    }
    return best;
  }

  /**
   * The camera's limits on a platform, given what the platform itself asks: no train is seen through, and from near an
   * open door the view comes in behind the player, to be where it is aboard by the time they are through.
   */
  platformView(around: Surroundings): Surroundings {
    const { x, z } = this.player.position;
    const near = Math.min(1, this.doorDistance(x, z) / DOORSTEP);
    return {
      ...around,
      raycast: (...ray) => Math.min(around.raycast(...ray), this.raycast(...ray)),
      reach: CAR_REACH + Math.max(0, around.reach - CAR_REACH) * near * near,
      shoulder: around.shoulder * near,
      // while it still looks in after someone, it is among the straps and poles of the car
      tight: this.doorway > 0,
    };
  }

  /** m to the nearest open doorway of a train standing by, or Infinity. */
  private doorDistance(x: number, z: number): number {
    const { consist } = this;
    let nearest = Infinity;
    for (const { line, run, side } of this.trains()) {
      if (run.doors < PASSABLE) continue;
      const { track } = this.lines[line];
      for (const door of consist.doors) {
        const middle = consist.middle(door.car);
        const [a, b] = toCar(track.car(run.s + middle), middle, x, z);
        nearest = Math.min(nearest, Math.hypot(a - (side * consist.spec.width) / 2, b - door.z));
      }
    }
    return nearest;
  }

  /**
   * Fraction of the segment a->b that no train is in the way of. Whoever has just stepped out of one is still looked at
   * from inside, through the doorway.
   */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const { consist } = this;
    const { rail } = this.data;
    const { width, height, length } = consist.spec;
    let free = 1;
    for (const { line, run, side } of this.trains()) {
      const { track } = this.lines[line];
      const [mx, mz] = track.at(run.s);
      if (Math.hypot(mx - ax, mz - az) > consist.half + Math.hypot(bx - ax, bz - az) + 10) continue;
      for (let car = 0; car < consist.cars; car++) {
        const middle = consist.middle(car);
        const pose: CarPose = track.car(run.s + middle);
        const [x0, z0] = toCar(pose, middle, ax, az);
        const [x1, z1] = toCar(pose, middle, bx, bz);
        let [enter, leave] = [0, free];
        for (const [from, to, low, high] of [
          [x0, x1, -width / 2, width / 2],
          [z0, z1, -middle - length / 2, -middle + length / 2],
          [ay, by, rail, rail + height],
        ]) {
          const d = to - from;
          if (Math.abs(d) < 1e-9) {
            if (from < low || from > high) leave = -1;
            continue;
          }
          const [a, b] = [(low - from) / d, (high - from) / d];
          enter = Math.max(enter, Math.min(a, b));
          leave = Math.min(leave, Math.max(a, b));
        }
        if (enter >= leave) continue;
        // come in by the side of the platform at a doorway? A little beside it will do: this is not a thing that is seen
        const [x, z] = [x0 + (x1 - x0) * enter, z0 + (z1 - z0) * enter];
        const half = consist.spec.doorWidth / 2 + BESIDE_DOOR;
        const through =
          this.doorway > 0 &&
          run.doors > 0 &&
          Math.abs(x - (side * width) / 2) < 0.01 &&
          consist.doors.some((door) => door.car === car && Math.abs(door.z - z) < half);
        // on in as far as the view still lags, but not out through the far side
        const depth = Math.min(PAST_DOOR * this.doorway, width - 0.5);
        const stop = through ? (side * (width / 2 - depth) - x0) / (x1 - x0) : enter;
        free = Math.min(free, stop);
      }
    }
    return free;
  }

  /**
   * For tests: sets the line's clock to `seconds` after a train of `line` arrives at its stop `stop`, and returns where
   * to stand on the platform by a door of its middle car, facing it.
   */
  seek(line: number, stop: number, seconds: number, elapsed: number): { x: number; z: number; yaw: number; sheet: number } {
    const { timetable, data, track } = this.lines[line];
    // a run well into the day, so that the clock never goes before its start
    this.clock = timetable.when(stop, 20) + seconds;
    this.phase = this.clock - elapsed;
    const { sheet, s, doors } = data.stops[stop];
    const { consist } = this;
    const car = Math.floor(consist.cars / 2);
    const door = consist.doors.filter((d) => d.car === car)[1];
    const middle = consist.middle(car);
    const pose = track.car(s + middle);
    const [x, z] = fromCar(pose, middle, doors * (consist.spec.width / 2 + 1.4), door.z);
    const [ix, iz] = rightFromYaw(carYaw(pose)).map((v) => -v * doors);
    return { x, z, yaw: yawFromDirection(ix, iz), sheet: this.base + sheet };
  }

  /** For tests: puts the player in at that door of the train that is standing there. */
  enter(line: number, stop: number): boolean {
    const { timetable, data } = this.lines[line];
    const run = timetable.runs(this.clock).find((r) => r.at === stop);
    if (!run) return false;
    const car = Math.floor(this.consist.cars / 2);
    const door = this.consist.doors.filter((d) => d.car === car)[1];
    this.embark(line, run, { x: data.stops[stop].doors * (this.consist.side - 0.5), z: door.z });
    this.ticket.board(data.stops[stop].station);
    return true;
  }

  stats(): Record<string, unknown> {
    const { aboard, player } = this;
    return {
      place: this.place(),
      from: this.ticket.from,
      aboard: aboard && {
        line: aboard.line,
        run: aboard.run,
        car: aboard.car,
        x: aboard.at.x,
        z: aboard.at.z,
        seat: aboard.seat,
        open: aboard.open,
        seated: player.seated,
      },
      clock: this.clock,
    };
  }
}

/**
 * The railway in the running game (docs/railway.md), as underground.ts is the station's wiring: the trains by the
 * clock, getting on and off, the seats, the end of the line, the gates, and what the plate and the camera need to know.
 */
import { Aboard, LEFT, PAST_DOOR, PASSABLE } from './aboard';
import type { Surroundings } from './camera';
import type { Way } from './collection';
import type { Point } from './collision';
import { nameOf } from './cityNames';
import type { Words } from './language';
import { carYaw, Consist, fromCar, railsAt, toCar, Track, type CarPose } from './consist';
import { goesOut, Ticket } from './fare';
import { forwardFromYaw, rightFromYaw, segmentDistance, smooth, yawFromDirection } from './math';
import { yen } from './notices';
import type { Places, Raised } from './places';
import { PLAYER_RADIUS, type MoveIntent, type Player } from './player';
import { Timetable, type Run } from './timetable';
import type { Gate, OtherPlatform, RailStop, RailTrack, RailwayData, StationData } from './world';

/** s before it starts at which whoever is still aboard at the last stop is walked off, and at which they are put off. */
const WALK_OFF = 9;
const PUT_OFF = 1.6;
/** s before arrival at which the next station is the one arriving at. */
export const ARRIVING = 25;
/** m from a row of gates within which the plate names it. */
const NEAR_GATE = 4;
/** s by which the outer loop's trains follow the inner's. */
const APART = 60;
/**
 * s for which the view takes to follow the player through a door, and how far beside it (m) the lines that keep the
 * camera's width clear may pass meanwhile.
 */
const LINGER = 1.2;
const BESIDE_DOOR = 0.4;
/** m from an open door from which the view starts to come in, from how far behind, and how far it trails aboard. */
const DOORSTEP = 2.2;
const NEARBY = 5.5;
const CAR_REACH = 2.6;
/** m: a wall this far over or under a track is not one along it. */
const OTHER_LEVEL = 4;

export interface Line {
  data: RailTrack;
  track: Track;
  timetable: Timetable;
  /** The train that runs on it. */
  consist: Consist;
  /** Whether its trains go back from its last stop, on another track. */
  turns: boolean;
}

/** One train on the line now. */
export interface Train {
  line: number;
  run: Run;
  /** The stop it stands at or comes to, the last once it has left that, and the side of it: -1 left, 1 right. */
  stop: number;
  side: -1 | 1;
}

/** Somewhere to stand on a platform, whose `sheet` is its number among places'. */
export interface PlatformSpot extends Point {
  yaw: number;
  sheet: number;
}

/** Where on the line the player is, for the plate. */
export type RailPlace =
  | { at: 'gate'; station: number; nameJa: string; name: string }
  | { at: 'platform'; line: number; station: number; platform: string }
  /** Beside another line, by where its trains would go. */
  | ({ at: 'other' } & Pick<OtherPlatform, 'station' | 'platform' | 'name' | 'nameJa' | 'code' | 'color'>)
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

/** A track as its trains run on it. */
export const trackOf = ({ rail, train }: RailwayData, track: RailTrack): Track =>
  new Track(track.points, track.heights ?? rail, (track.train ?? train).bogie);

/**
 * The walls of the line's floors that are there to be seen. Those along a track are only the edge of a platform, and those of
 * a way in the open its railings, which the camera looks over.
 */
function seenWalls(railway: RailwayData): Raised['seen'] {
  const near = railway.train.width / 2 + 0.6;
  const others = railway.others.map((other) => new Track(other.points, other.heights ?? railway.rail));
  const tracks = [...railway.tracks.map((track) => trackOf(railway, track)), ...others];
  const clear = (x: number, y: number, z: number): boolean =>
    tracks.every((track) => {
      const s = track.passing(x, z, near);
      return s === null || Math.abs(track.height(s) - y) > OTHER_LEVEL;
    });
  return railway.sheets.map(({ walls, wallFloors, headroom, open }) => {
    const seen: number[][] = [];
    const floors: number[][] = [];
    if (open) return { walls: seen, wallFloors: floors, headroom };
    walls.forEach((wall, n) => {
      for (let i = 0; i + 3 < wall.length; i += 2) {
        const level = (wallFloors[n][i / 2] + wallFloors[n][i / 2 + 1]) / 2;
        if (!clear((wall[i] + wall[i + 2]) / 2, level, (wall[i + 1] + wall[i + 3]) / 2)) continue;
        seen.push(wall.slice(i, i + 4));
        floors.push(wallFloors[n].slice(i / 2, i / 2 + 2));
      }
    });
    return { walls: seen, wallFloors: floors, headroom };
  });
}

/** The station's data with the line's floors after its own, and what else Places needs to know of the line. */
export function withRailway(station: StationData, railway: RailwayData): { station: StationData; raised: Raised } {
  return {
    station: { ...station, sheets: [...station.sheets, ...railway.sheets] },
    raised: { from: station.sheets.length, feet: railway.feet, doors: railway.doors, seen: seenWalls(railway) },
  };
}

export class Railway {
  readonly lines: Line[];
  aboard: Aboard | null = null;
  readonly ticket: Ticket;
  /** s on the line's clock. */
  clock = 0;
  /** 1 as the player comes through a door, on or off, down to 0 as the view follows them. */
  doorway = 0;
  /** Whether the player is being walked off at the end of the line. */
  private walkingOff = false;
  /** The train the player was last told takes nobody on. */
  private refused = '';
  /** Where the player was at the last look, for the gates. */
  private last: Point | null = null;
  /** The platforms of the other lines. */
  private readonly others: (RailwayData['others'][number] & { track: Track })[];

  constructor(
    readonly data: RailwayData,
    private readonly places: Places,
    /** Index of the line's first sheet among places'. */
    private readonly base: number,
    private readonly player: Player,
    private readonly says: {
      beep?(): void;
      pay(amount: number): boolean;
      tell(words: Words): void;
      passed?(station: number, way: Way): void;
    },
    /** s that the line's clock is ahead of the game's: where the timetable is when the walk starts. */
    private phase = 0,
  ) {
    // a line has one kind of train
    const consists = new Map<string | undefined, Consist>();
    this.lines = [];
    for (const [i, line] of data.tracks.entries()) {
      const track = trackOf(data, line);
      const stops = line.stops.map((stop) => stop.s);
      const consist = consists.get(line.line?.code) ?? new Consist(line.train ?? data.train);
      consists.set(line.line?.code, consist);
      const turns = data.tracks.some(({ after }) => after === i);
      const came = line.after === undefined ? null : this.lines[line.after];
      const timetable = new Timetable(track.length, stops, {
        offset: came ? came.timetable.departs(came.data.stops.length - 1, 0) : (line.offset ?? i * APART),
        top: consist.spec.top,
        begins: came ? line.dwell : undefined,
        ends: turns,
      });
      this.lines.push({ data: line, track, consist, timetable, turns });
    }
    this.others = data.others.map((other) => ({ ...other, track: new Track(other.points, other.heights ?? data.rail) }));
    this.ticket = new Ticket(data.fares);
  }

  /** Whether the player is on the level a gate is on: on its floor, in the underground station before it, or by the street and no higher. */
  private level({ below = false, sheet: floor }: Gate): boolean {
    const { ground, sheet } = this.player;
    if (floor !== undefined && (!below || sheet === this.base + floor)) return sheet === this.base + floor;
    return below === (sheet !== null && sheet < this.base) && ground < this.data.rail / 2;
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
        this.says.tell(['終点です。ホームに降ります', 'End of the line: stepping off onto the platform', '終點站到了，請下車']);
      }
      if (!run || run.next === null || run.leaves < PUT_OFF) this.putOff(data.stops[data.stops.length - 1]);
    }
    return turned;
  }

  /** Puts the player on the platform beside the nearest door, however they came to still be aboard. */
  private putOff(stop: RailStop): void {
    const { aboard } = this;
    if (!aboard) return;
    const { consist } = this.lines[aboard.line];
    const doors = consist.doors.filter((door) => door.car === aboard.car);
    const door = doors.reduce((a, b) => (Math.abs(b.z - aboard.at.z) < Math.abs(a.z - aboard.at.z) ? b : a));
    aboard.at.x = stop.doors * (consist.spec.width / 2 + LEFT + 0.1);
    aboard.at.z = door.z;
    // beside the platform, though the train itself may be gone, or on its way out
    aboard.follow(0, stop.s, stop.doors, 1);
    this.off(this.base + stop.sheet);
  }

  private off(sheet: number): void {
    const { player, places } = this;
    player.stand();
    player.alight(sheet);
    // where the wall of a flight of stairs stands right before a door, to the nearest place beside it with room
    const { x, z } = player.position;
    const level = places.floor(sheet, x, z);
    if (!places.sheets[sheet].collision.isClear(x, z, PLAYER_RADIUS, level)) player.teleport(x, z, player.yaw, places, sheet);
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
      const { timetable, data, consist } = this.lines[aboard.line];
      const run = timetable.run(aboard.run, this.clock);
      if (!run || run.at === null) return;
      const stop = data.stops[run.at];
      const sheet = this.base + stop.sheet;
      const out = aboard.at.x * stop.doors > consist.spec.width / 2 + LEFT;
      if (out && this.places.sheets[sheet].floorAt(x, z, 0.5) !== null) this.off(sheet);
      return;
    }
    if (player.sheet !== null && player.sheet >= this.base && !player.ride) this.board(intent, heading);
    if (this.aboard) return;
    const from = this.last;
    if (!from) return;
    for (const gate of this.data.gates) {
      if (!this.level(gate)) continue;
      if (!goesOut(gate, from, { x, z })) {
        if (!goesOut(gate, { x, z }, from)) continue;
        this.says.beep?.();
        this.says.passed?.(gate.station, 'in');
        continue;
      }
      this.says.beep?.();
      this.says.passed?.(gate.station, 'out');
      const due = this.ticket.leave(gate.station);
      if (!due) continue;
      if (this.says.pay(due.yen)) {
        const fare = yen(due.yen);
        const [from, to] = [due.from, gate.station].map((station) => nameOf(this.data.stations[station]));
        this.says.tell([
          `${fare} いただきました。${from[0]}から${to[0]}まで`,
          `Paid ${fare}, ${from[1]} to ${to[1]}`,
          `已支付${fare}，${from[2]}到${to[2]}`,
        ]);
      } else {
        this.says.tell([
          '残高が足りません。今回はこのままどうぞ',
          'Not enough in your purse: go on through this time',
          '餘額不足，這次請直接通過',
        ]);
      }
    }
  }

  /** Steps into a train, if the player walks at an open door of one standing at their platform. */
  private board(intent: MoveIntent, heading: number): void {
    const { player } = this;
    const [fx, fz] = forwardFromYaw(heading);
    const [rx, rz] = rightFromYaw(heading);
    const want = { x: fx * intent.y + rx * intent.x, z: fz * intent.y + rz * intent.x };
    if (Math.hypot(want.x, want.z) < 0.2) return;
    const sheet = (player.sheet ?? 0) - this.base;
    for (const [line, { data, track, timetable, consist }] of this.lines.entries()) {
      for (const run of timetable.runs(this.clock)) {
        if (run.at === null || run.doors < PASSABLE) continue;
        const stop = data.stops[run.at];
        if (stop.sheet !== sheet) continue;
        for (let car = 0; car < consist.cars; car++) {
          const middle = consist.middle(car);
          const pose = track.car(run.s + middle);
          const [a, b] = toCar(pose, middle, player.position.x, player.position.z);
          const from = a * stop.doors;
          if (from <= 0 || from >= consist.spec.width / 2 + LEFT) continue;
          const door = consist.doors.find((d) => d.car === car && Math.abs(d.z - b) < consist.spec.doorWidth / 2 - 0.15);
          if (!door) continue;
          // heading in: the car's right in the world, against the side the platform is on
          const [ix, iz] = rightFromYaw(carYaw(pose)).map((v) => -v * stop.doors);
          if (want.x * ix + want.z * iz < 0.3) continue;
          // whoever got on at the last stop would be put off again at once
          if (run.at === data.stops.length - 1) return this.refuse(line, run.n, stop);
          this.embark(line, run, { x: a, z: b });
          this.ticket.board(stop.station);
          return;
        }
      }
    }
  }

  /** Tells whoever walks at the door of a train at its last stop where to go instead, once for each train. */
  private refuse(line: number, run: number, { station, platform }: RailStop): void {
    const train = `${line} ${run}`;
    if (this.refused === train) return;
    this.refused = train;
    const { data, turns } = this.lines[line];
    const back = turns && this.lines.find((other) => other.data.after === line);
    if (back) {
      const [ja, en, zh] = nameOf(back.data);
      this.says.tell([
        `折り返し${ja}行きです。少々お待ちください`,
        `This train goes back ${en}: get on in a moment`,
        `本列車折返開往${zh}，請稍候上車`,
      ]);
      return;
    }
    const other = this.lines
      .filter((l) => l.data.line?.code === data.line?.code)
      .flatMap((l) => l.data.stops.slice(0, -1))
      .find((stop) => stop.station === station);
    if (other) {
      this.says.tell([
        `${platform}番線は降車専用です。${other.platform}番線からご乗車ください`,
        `Platform ${platform} is for arrivals only: board at platform ${other.platform}`,
        `${platform}號月台僅供下車，請在${other.platform}號月台上車`,
      ]);
    }
  }

  private embark(line: number, run: Run, at: Point): void {
    const { consist, track } = this.lines[line];
    const aboard = new Aboard(consist, track, line, run.n, at);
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
    if (aboard.seat !== null) return ['立つ', 'Stand up', '起身'];
    return aboard.seatInReach() === null ? null : ['座る', 'Sit down', '坐下'];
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
    const gate = this.data.gates.find((gate) => this.level(gate) && segmentDistance(x, z, ...gate.line) < NEAR_GATE);
    if (gate) return { at: 'gate', station: gate.station, nameJa: gate.ja, name: gate.en };
    if (player.sheet === null || player.sheet < this.base) return null;
    const sheet = player.sheet - this.base;
    const far = (track: Track, [px, pz] = [x, z]): number => {
      const [tx, tz] = track.at(track.nearest(px, pz));
      return Math.hypot(tx - px, tz - pz);
    };
    // the side of the platform whose track is the nearer
    const [side] = [
      ...this.lines.flatMap(({ data, track, turns }, line) =>
        data.stops
          // where trains go back, they are those of the track they leave on
          .filter((stop, i) => stop.sheet === sheet && !(turns && i === data.stops.length - 1))
          .map(({ station, platform }) => ({ place: { at: 'platform' as const, line, station, platform }, track })),
      ),
      ...this.others
        .filter((other) => other.sheet === sheet)
        .map(({ station, platform, name, nameJa, code, color, track }) => ({
          place: { at: 'other' as const, station, platform, name, nameJa, code, color },
          track,
        })),
    ].sort((a, b) => far(a.track) - far(b.track));
    // all over a floor that has gates, but where trains stop at it too: there only further from their track than the gates
    const [here] = this.data.gates
      .filter((g) => g.sheet !== undefined && this.level(g))
      .sort((a, b) => segmentDistance(x, z, ...a.line) - segmentDistance(x, z, ...b.line));
    if (here) {
      const [ax, az, bx, bz] = here.line;
      if (!side || far(side.track) > far(side.track, [(ax + bx) / 2, (az + bz) / 2]))
        return { at: 'gate', station: here.station, nameJa: here.ja, name: here.en };
    }
    return side?.place ?? null;
  }

  /**
   * The camera's limits on a platform, given what the platform itself asks: no train is seen through, and from near an
   * open door the view comes in behind the player, to be where it is aboard by the time they are through.
   */
  platformView(around: Surroundings): Surroundings {
    const { x, z } = this.player.position;
    const near = this.doorstep(x, z);
    return {
      ...around,
      raycast: (...ray) => Math.min(around.raycast(...ray), this.raycast(...ray)),
      reach: near < 1 ? CAR_REACH + Math.max(0, Math.min(around.reach, NEARBY) - CAR_REACH) * near * near : around.reach,
      shoulder: around.shoulder * near,
      // while it still looks in after someone, it is among the straps and poles of the car
      tight: this.doorway > 0,
    };
  }

  /** 0 in an open doorway that the player faces, up to 1 from DOORSTEP away, before its doors open and facing along the train. */
  private doorstep(x: number, z: number): number {
    const [fx, fz] = forwardFromYaw(this.player.yaw);
    const sheet = (this.player.sheet ?? 0) - this.base;
    let near = 1;
    for (const { line, run, stop, side } of this.trains()) {
      const opened = (run.doors - PASSABLE) / (1 - PASSABLE);
      const { data, track, consist } = this.lines[line];
      // one that stands under this floor, or over it, has its doors open for others
      if (opened <= 0 || data.stops[stop].sheet !== sheet) continue;
      const [mx, mz] = track.at(run.s);
      if (Math.hypot(mx - x, mz - z) > consist.half + DOORSTEP + 10) continue;
      for (const door of consist.doors) {
        const middle = consist.middle(door.car);
        const pose = track.car(run.s + middle);
        const [a, b] = toCar(pose, middle, x, z);
        const far = Math.hypot(a - (side * consist.spec.width) / 2, b - door.z) / DOORSTEP;
        if (far >= 1) continue;
        const [rx, rz] = rightFromYaw(carYaw(pose));
        const facing = smooth(0.3, 0.7, -side * (fx * rx + fz * rz));
        near = Math.min(near, 1 - (1 - far) * opened * facing);
      }
    }
    return near;
  }

  /**
   * Fraction of the segment a->b that no train is in the way of. Whoever has just stepped out of one is still looked at
   * from inside, through the doorway.
   */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    let free = 1;
    for (const { line, run, side } of this.trains()) {
      const { track, consist } = this.lines[line];
      const { width, height, length } = consist.spec;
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
          [ay - railsAt(pose, middle, z0), by - railsAt(pose, middle, z1), 0, height],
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
  seek(line: number, stop: number, seconds: number, elapsed: number): PlatformSpot {
    const { timetable } = this.lines[line];
    // a run well into the day, so that the clock never goes before its start
    this.clock = timetable.when(stop, 20) + seconds;
    this.phase = this.clock - elapsed;
    return this.byDoor(line, stop);
  }

  /** The platform where the player gets off the train they are aboard: that of the stop it is at or comes to. */
  get nextPlatform(): PlatformSpot | null {
    const { aboard } = this;
    if (!aboard) return null;
    const { data, timetable } = this.lines[aboard.line];
    return this.byDoor(aboard.line, timetable.run(aboard.run, this.clock)?.next ?? data.stops.length - 1);
  }

  /** On the platform by a door of a train's middle car, facing it. */
  private byDoor(line: number, stop: number): PlatformSpot {
    const { data, track, consist } = this.lines[line];
    const { sheet, s, doors } = data.stops[stop];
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
    const { timetable, data, consist } = this.lines[line];
    const run = timetable.runs(this.clock).find((r) => r.at === stop);
    if (!run) return false;
    const car = Math.floor(consist.cars / 2);
    const door = consist.doors.filter((d) => d.car === car)[1];
    this.embark(line, run, { x: data.stops[stop].doors * (consist.side - 0.5), z: door.z });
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

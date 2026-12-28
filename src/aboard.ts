/**
 * The player in a train: kept in the frame of the whole train (consist.ts), so that whatever the train does, they stand
 * where they stood. Walking, seats, doors that shut on a doorway and the walk out at the end of the line are all worked
 * out there; only where that is in the world changes with the train.
 */
import type { Point } from './collision';
import { angleDelta, clamp, yawFromDirection } from './math';
import { riders } from './riders';
import type { Consist, Seat, Track } from './consist';
import type { Carrier, MoveIntent } from './player';

/** m: how much room someone takes up in a car, which is tighter than the street. */
const RADIUS = 0.25;
/** m that the view may be behind a doorway while it comes through after someone, at first. */
export const PAST_DOOR = 6;
/** m from the floor to the ceiling inside. */
export const CEILING = 2.3;
/** How far open a door has to be to get through it. */
export const PASSABLE = 0.6;
/** m/s: shifting on and off a seat, and being moved out of the way of a door. */
const SHIFT = 2;
/** m from a seat: from this near it can be taken. */
const REACH = 0.85;
/** m past the side of a car: from here on one is off it, and up to here a doorway can be stepped into; and at most how far out
 * one is still in it. */
export const LEFT = 0.8;
const DOORWAY = 0.4;

export class Aboard implements Carrier {
  readonly at: Point;
  readonly headroom = CEILING;
  yaw = 0;
  /** y of the floor under the player. */
  floor = 0;
  /** The seat taken, an index into the consist's. */
  seat: number | null = null;
  /** The side whose doors are open enough to pass: -1 left, 1 right, 0 neither. */
  open: -1 | 0 | 1 = 0;
  /** Where `at` is being moved to, past the walls: onto a seat, off it, out of a doorway. */
  private shift: Point | null = null;
  private s = 0;
  /** The seats taken by riders, by car. */
  private readonly taken = new Map<number, Set<number>>();

  constructor(
    private readonly consist: Consist,
    private readonly track: Track,
    /** Which of the tracks, and which run of it. */
    readonly line: number,
    readonly run: number,
    at: Point,
  ) {
    this.at = { x: at.x, z: at.z };
  }

  /**
   * Takes the train to where it is: `s` along the track, with the doors of `side` open by `doors`. Returns how far the
   * floor under the player has turned since.
   */
  follow(dt: number, s: number, side: -1 | 1, doors: number): number {
    const before = this.yaw;
    this.s = s;
    const { yaw, y } = this.consist.place(this.track, s, this.at.x, this.at.z);
    this.yaw = yaw;
    this.floor = y + this.consist.spec.floor;
    const passable = doors >= PASSABLE;
    this.open = passable ? side : 0;
    // nobody is shut into a doorway: in from it, or out if most of the way there
    const inner = this.consist.side - RADIUS - 0.05;
    const beyond = Math.abs(this.at.x) - inner;
    if ((this.beside || (!passable && beyond > 0)) && this.seat === null) {
      const out = this.beside || Math.abs(this.at.x) > this.consist.side + DOORWAY;
      this.at.x += Math.sign(this.at.x) * clamp(out ? SHIFT * dt : -beyond, -SHIFT * dt, SHIFT * dt);
    }
    if (this.shift) {
      const [dx, dz] = [this.shift.x - this.at.x, this.shift.z - this.at.z];
      const far = Math.hypot(dx, dz);
      const step = Math.min(1, (SHIFT * dt) / (far || 1));
      this.at.x += dx * step;
      this.at.z += dz * step;
      if (step === 1) this.shift = null;
    }
    return angleDelta(before, this.yaw);
  }

  walk(dx: number, dz: number): number {
    // a bench would push whoever is on their way off it back in
    if (this.shift) return 0;
    const { x, z } = this.at;
    // a doorway that is shutting lets one finish the step through it
    const within = Math.abs(x) <= this.consist.side - RADIUS;
    const world = this.consist.collision(this.open || (within ? 0 : x > 0 ? 1 : -1));
    const after = world.move(this.at, dx, dz, RADIUS);
    // from along the outside of the car one only goes on out, to the platform
    this.at.x = this.beside ? Math.sign(x) * Math.max(Math.abs(x), Math.abs(after.x)) : after.x;
    this.at.z = after.z;
    return Math.hypot(after.x - x, after.z - z);
  }

  where(): Point {
    return this.consist.place(this.track, this.s, this.at.x, this.at.z);
  }

  /** Which car the player is in, the leading one 0. */
  get car(): number {
    return this.consist.carAt(this.at.z);
  }

  private riding(car: number): Set<number> {
    let seats = this.taken.get(car);
    if (!seats) {
      seats = new Set(riders(this.consist, this.line, this.run, car).flatMap((r) => (r.seat === null ? [] : [r.seat])));
      this.taken.set(car, seats);
    }
    return seats;
  }

  /** The nearest free seat within reach, or null. */
  seatInReach(): number | null {
    let best: number | null = null;
    let nearest = REACH;
    const car = this.car;
    for (const [i, seat] of this.consist.seats.entries()) {
      if (seat.car !== car || this.riding(car).has(i)) continue;
      const far = Math.hypot(seat.x - this.at.x, seat.z - this.at.z);
      if (far < nearest) [best, nearest] = [i, far];
    }
    return best;
  }

  /** Takes a seat. */
  sit(index: number): Seat {
    const seat = this.consist.seats[index];
    this.seat = index;
    this.shift = { x: seat.x, z: seat.z };
    return seat;
  }

  /** Gets up, into the aisle in front of the seat. */
  stand(): void {
    if (this.seat === null) return;
    const { x, z } = this.consist.seats[this.seat];
    this.seat = null;
    this.shift = this.consist.collision(0).findFree(x * 0.4, z, RADIUS);
  }

  /** Whether they are outside, along the wall of the car rather than at a doorway. */
  private get beside(): boolean {
    const { doors, side, spec } = this.consist;
    return Math.abs(this.at.x) > side && !doors.some((door) => Math.abs(door.z - this.at.z) < spec.doorWidth / 2);
  }

  /** Being moved onto a seat or off it, during which the legs are not one's own. */
  get shifting(): boolean {
    return this.shift !== null;
  }

  /**
   * The way out through the nearest door of the `side` that opens, as the keys would walk it from where the camera
   * looks: into the middle of the aisle level with the door, then straight out.
   */
  wayOut(side: -1 | 1): { heading: number; intent: MoveIntent } {
    const car = this.car;
    const doors = this.consist.doors.filter((door) => door.car === car);
    const door = doors.reduce((a, b) => (Math.abs(b.z - this.at.z) < Math.abs(a.z - this.at.z) ? b : a));
    const level = Math.abs(door.z - this.at.z) < 0.25;
    const to = level ? { x: side * (this.consist.spec.width / 2 + LEFT + 0.3), z: door.z } : { x: 0, z: door.z };
    return { heading: this.yaw + yawFromDirection(to.x - this.at.x, to.z - this.at.z), intent: { x: 0, y: 1, run: false, jump: false } };
  }
}

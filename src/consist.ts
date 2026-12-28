/**
 * The shape of a train and where it is: the track it runs on, its cars on their bogies, and the frame that whoever is
 * aboard is kept in (docs/railway.md). That frame is the whole train's as it would be laid out straight: x to its right,
 * z back towards its tail, 0 in the middle of the middle car. It is the world's convention, so walking in it needs no
 * other sums; a car's own frame, as railway.json gives the train, has x to the left and z forward.
 */
import { boxAround, CollisionWorld, within, type Bounds } from './collision';
import { angleDelta, clamp, smooth } from './math';
import { wallWorld } from './places';
import type { TrainSpec } from './world';

/** m from the middle of a car to each bogie, which are on the track, unless its train says otherwise. */
const BOGIE = 7;
/** m either side of where two cars meet over which what is in the frame passes from the one to the other. */
const BLEND = 0.8;
/** m that the frame reaches past the sides of a car: the step between the doorway and the platform. */
const PORCH = 1.5;
/** How many pieces of a track make a stretch of it. */
const STRETCH = 32;

/**
 * A car on the track: the world x, z of its middle and the unit vector of the way it goes, the height of the rails under
 * its middle and how far they climb per metre ahead.
 */
export interface CarPose {
  x: number;
  z: number;
  fx: number;
  fz: number;
  y: number;
  climb: number;
}

export class Track {
  /** Metres along the track at each of its points. */
  private readonly along: number[] = [0];
  /** The track in stretches, each from one of its points to another, with the box round it. */
  private readonly stretches: ({ from: number; to: number } & Bounds)[] = [];
  readonly length: number;

  constructor(
    private readonly points: readonly number[],
    /** y of the rails, all along or at each of the points. */
    private readonly rails: number | readonly number[] = 0,
    private readonly bogie = BOGIE,
  ) {
    for (let i = 2; i < points.length; i += 2) {
      this.along.push(this.along[this.along.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
    }
    this.length = this.along[this.along.length - 1];
    for (let from = 0; from + 1 < this.along.length; from += STRETCH) {
      const to = Math.min(from + STRETCH, this.along.length - 1);
      this.stretches.push({ from, to, ...boxAround(points.slice(from * 2, to * 2 + 2)) });
    }
  }

  /** The points on either side of `s` metres along, and how far from the first to the second it is. */
  private between(s: number): [point: number, part: number] {
    let low = 0;
    let high = this.along.length - 2;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.along[middle] <= s) low = middle;
      else high = middle - 1;
    }
    return [low, (s - this.along[low]) / (this.along[low + 1] - this.along[low])];
  }

  /** The point `s` metres along; straight on beyond the ends. */
  at(s: number): [x: number, z: number] {
    const [low, t] = this.between(s);
    const [ax, az, bx, bz] = [this.points[low * 2], this.points[low * 2 + 1], this.points[low * 2 + 2], this.points[low * 2 + 3]];
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  }

  /** y of the rails `s` metres along; level beyond the ends. */
  height(s: number): number {
    if (typeof this.rails === 'number') return this.rails;
    const [low, t] = this.between(s);
    return this.rails[low] + (this.rails[low + 1] - this.rails[low]) * clamp(t, 0, 1);
  }

  /** Metres along at the point nearest to (x, z). */
  nearest(x: number, z: number): number {
    return this.passing(x, z, Infinity) ?? 0;
  }

  /** The same if the track passes within `reach` m of (x, z), else null: that is soon told of one far away. */
  passing(x: number, z: number, reach: number): number | null {
    let best = reach ** 2;
    let s: number | null = null;
    for (const stretch of this.stretches) {
      if (!within(stretch, x, z, reach)) continue;
      for (let i = stretch.from; i < stretch.to; i++) {
        const [ax, az] = [this.points[i * 2], this.points[i * 2 + 1]];
        const [dx, dz] = [this.points[i * 2 + 2] - ax, this.points[i * 2 + 3] - az];
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
        if (d < best) [best, s] = [d, this.along[i] + (this.along[i + 1] - this.along[i]) * t];
      }
    }
    return s;
  }

  /** A car whose middle is `s` metres along: it lies on the chord between its two bogies. */
  car(s: number): CarPose {
    const { bogie } = this;
    const [bx, bz] = this.at(s - bogie);
    const [ax, az] = this.at(s + bogie);
    const way = Math.hypot(ax - bx, az - bz);
    const [behind, ahead] = [this.height(s - bogie), this.height(s + bogie)];
    return {
      x: (ax + bx) / 2,
      z: (az + bz) / 2,
      fx: (ax - bx) / way,
      fz: (az - bz) / way,
      y: (ahead + behind) / 2,
      climb: (ahead - behind) / way,
    };
  }
}

/** The world x, z of the frame's (x, z) as a car at `pose`, whose middle is `middle` metres ahead of the train's, has it. */
export function fromCar(pose: CarPose, middle: number, x: number, z: number): [x: number, z: number] {
  const ahead = -z - middle;
  return [pose.x - pose.fz * x + pose.fx * ahead, pose.z + pose.fx * x + pose.fz * ahead];
}

/** The frame's (x, z) of a point of the world, as that car has it. */
export function toCar(pose: CarPose, middle: number, x: number, z: number): [x: number, z: number] {
  const [dx, dz] = [x - pose.x, z - pose.z];
  return [pose.fx * dz - pose.fz * dx, -(middle + pose.fx * dx + pose.fz * dz)];
}

/** y of the rails under (.., z) of the frame, as that car has it. */
export const railsAt = (pose: CarPose, middle: number, z: number): number => pose.y - pose.climb * (z + middle);

/** The game yaw of the way a car goes: what yaw 0 of the frame is in the world. */
export const carYaw = ({ fx, fz }: CarPose): number => Math.atan2(-fx, -fz);

export interface Seat {
  /** In the frame. */
  x: number;
  z: number;
  /** The way one sitting faces, a yaw of the frame. */
  yaw: number;
  car: number;
}

export interface Door {
  /** The middle of the doorway, along the frame. */
  z: number;
  car: number;
}

/** A thin wall along z, at x. */
const along = (x: number, z0: number, z1: number): number[] => [x, z0, x, z1];

export class Consist {
  readonly cars: number;
  /** m from the middle of the train to either end. */
  readonly half: number;
  /** m from the middle line to where the sides' walls stand. */
  readonly side: number;
  readonly seats: Seat[] = [];
  readonly doors: Door[] = [];
  /** What is solid with all doors shut, with those of the left side open and with those of the right. */
  private readonly walls: Record<-1 | 0 | 1, CollisionWorld>;

  constructor(readonly spec: TrainSpec) {
    const { cab } = spec;
    this.cars = spec.cars;
    this.half = (spec.cars * spec.length) / 2;
    this.side = Math.max(...spec.walls.flatMap((wall) => wall.filter((_, i) => i % 2 === 0).map(Math.abs)));
    const solid: number[][] = [];
    for (let car = 0; car < spec.cars; car++) {
      const middle = this.middle(car);
      // the last car is a leading one turned round
      const turn = car === spec.cars - 1 ? -1 : 1;
      const place = (x: number, z: number): [number, number] => [-turn * x, -(middle + turn * z)];
      for (const wall of spec.walls) {
        solid.push(wall.flatMap((v, i) => (i % 2 ? [] : place(v, wall[i + 1]))));
      }
      const leading = car === 0 || car === spec.cars - 1;
      for (const [x, z, yaw] of spec.seats) {
        // a seat behind the partition is the crew's
        if (leading && z > cab) continue;
        const [a, b] = place(x, z);
        // the car's frame looks back on the train's, so its yaws are half a turn off
        this.seats.push({ x: a, z: b, yaw: turn > 0 ? yaw + Math.PI : yaw, car });
      }
      for (const z of spec.doors) this.doors.push({ z: -(middle + turn * z), car });
    }
    // across both cabs
    for (const end of [1, -1]) {
      const z = -end * (this.middle(0) + cab);
      solid.push([-this.side, z, this.side, z]);
    }
    const reach = spec.width / 2 + PORCH;
    const bounds = { minX: -reach, maxX: reach, minZ: -this.half, maxZ: this.half };
    /** The walls with the doorways of `open` side left out. */
    const world = (open: -1 | 0 | 1): CollisionWorld => {
      const shut = [-1, 1].filter((side) => side !== open);
      const walls = [...solid];
      for (const side of shut) {
        for (const { z } of this.doors) walls.push(along(side * this.side, z - spec.doorWidth / 2, z + spec.doorWidth / 2));
      }
      const floors = walls.map((w) => new Array<number>(w.length / 2).fill(0));
      return wallWorld({ walls, wallFloors: floors, headroom: spec.height }, bounds, true);
    };
    this.walls = { [-1]: world(-1), 0: world(0), 1: world(1) };
  }

  /** What is solid for someone in the frame while the doors on the side `open` are, -1 left, 1 right, 0 none. */
  collision(open: -1 | 0 | 1): CollisionWorld {
    return this.walls[open];
  }

  /** Metres that the middle of a car is ahead of the train's. */
  middle(car: number): number {
    return ((this.cars - 1) / 2 - car) * this.spec.length;
  }

  /** The car that is at `z` of the frame, the leading one being 0. */
  carAt(z: number): number {
    return clamp(Math.floor((this.half + z) / this.spec.length), 0, this.cars - 1);
  }

  /**
   * Where (x, z) of the frame is in the world for a train whose middle is `s` along the track, with the height of the
   * rails and the yaw of the frame there. Each car is straight: between two, one passes from the line of the first to that of the next.
   */
  place(track: Track, s: number, x: number, z: number): { x: number; z: number; y: number; yaw: number } {
    const at = (car: number): { x: number; z: number; y: number; yaw: number } => {
      const middle = this.middle(car);
      const pose = track.car(s + middle);
      const [wx, wz] = fromCar(pose, middle, x, z);
      return { x: wx, z: wz, y: railsAt(pose, middle, z), yaw: carYaw(pose) };
    };
    const car = this.carAt(z);
    const here = at(car);
    /** m from the nearer end of this car, and which car is beyond it. */
    const into = z + this.half - car * this.spec.length;
    const [from, beyond] = into < this.spec.length / 2 ? [into, car - 1] : [this.spec.length - into, car + 1];
    if (from >= BLEND || beyond < 0 || beyond >= this.cars) return here;
    const there = at(beyond);
    const part = smooth(-BLEND, BLEND, from);
    return {
      x: there.x + (here.x - there.x) * part,
      z: there.z + (here.z - there.z) * part,
      y: there.y + (here.y - there.y) * part,
      yaw: there.yaw + angleDelta(there.yaw, here.yaw) * part,
    };
  }
}

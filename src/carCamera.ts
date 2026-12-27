/**
 * What the camera has to deal with inside a train: the drawn car itself, ray for ray, and the aisle it keeps to, so that
 * it trails between the seats and their ends instead of catching on them. Only coming in after someone is it outside.
 */
import { BufferGeometry, Object3D, Vector3 } from 'three';
import { CEILING, PAST_DOOR, type Aboard } from './aboard';
import type { Surroundings } from './camera';
import { fromCar, railsAt, toCar, type Consist, type Track } from './consist';
import { smooth } from './math';
import { trianglesOf } from './trains';

/** m: the slices along a car that its triangles are filed under. */
const SLICE = 0.5;
/** m from the middle of a car that the camera keeps within, and the point it looks at, short of the seats' ends. */
const AISLE = 0.8;
const MIDDLE = 0.5;
/** m from the middle of a car from where someone at an open door is on their way out, and the camera with them. */
const IN_DOORWAY = 1.15;
/** m short of the end of a car. */
const BEFORE_END = 0.4;
/** m below the ceiling. */
const OFF_CEILING = 0.18;
/** m: how far it may trail, the height above the floor it looks at, standing and seated, and to the side. */
const REACH = 2.6;
const PIVOT = 1.45;
const PIVOT_SEATED = 1.15;
/** m: how high the eyes are over the feet, seated, and standing: a little under the street's, to pass below the straps. */
const EYE_SEATED = 1.2;
const EYE_ABOARD = 1.52;
const SHOULDER = 0.1;

/** The triangles of one car model, filed along it. */
export class CarSolids {
  /** Nine numbers per triangle. */
  private readonly corners: number[] = [];
  private readonly slices = new Map<number, number[]>();
  private readonly seen: number[] = [];
  private stamp = 0;

  constructor(model: Object3D) {
    for (const [kind, geometry] of trianglesOf(model)) {
      if (kind !== 'glass') this.add(geometry);
    }
  }

  private add(geometry: BufferGeometry): void {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 3) {
      const at = this.corners.length;
      for (let k = i; k < i + 3; k++) this.corners.push(position.getX(k), position.getY(k), position.getZ(k));
      const z = [this.corners[at + 2], this.corners[at + 5], this.corners[at + 8]];
      for (let slice = Math.floor(Math.min(...z) / SLICE); slice <= Math.floor(Math.max(...z) / SLICE); slice++) {
        const list = this.slices.get(slice);
        if (list) list.push(at);
        else this.slices.set(slice, [at]);
      }
    }
  }

  /** Fraction of the segment a->b, in the model's frame, that nothing of the car is in the way of. */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
    const c = this.corners;
    const stamp = ++this.stamp;
    let best = 1;
    for (let slice = Math.floor(Math.min(az, bz) / SLICE); slice <= Math.floor(Math.max(az, bz) / SLICE); slice++) {
      for (const t of this.slices.get(slice) ?? []) {
        if (this.seen[t / 9] === stamp) continue;
        this.seen[t / 9] = stamp;
        // Möller and Trumbore's, either side of the face
        const [ex, ey, ez] = [c[t + 3] - c[t], c[t + 4] - c[t + 1], c[t + 5] - c[t + 2]];
        const [fx, fy, fz] = [c[t + 6] - c[t], c[t + 7] - c[t + 1], c[t + 8] - c[t + 2]];
        const [px, py, pz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx];
        const det = ex * px + ey * py + ez * pz;
        if (Math.abs(det) < 1e-10) continue;
        const [sx, sy, sz] = [ax - c[t], ay - c[t + 1], az - c[t + 2]];
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
        const v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const along = (fx * qx + fy * qy + fz * qz) / det;
        if (along >= 0 && along < best) best = along;
      }
    }
    return best;
  }
}

/** The inside of the train as drawn: of a middle car and of a leading one. */
export class CarCamera {
  private readonly car: CarSolids;
  private readonly cab: CarSolids;

  constructor(
    model: Object3D,
    private readonly length: number,
  ) {
    const node = (name: string): Object3D => {
      const found = model.getObjectByName(name);
      if (!found) throw new Error(`train.glb has no node "${name}"`);
      return found;
    };
    this.car = new CarSolids(node('car'));
    this.cab = new CarSolids(node('cab'));
  }

  /**
   * The camera's limits around someone aboard a train whose middle is `s` along the track, seated or not. `entering` is 1
   * as they come through a door, down to 0 once the view has had time to follow them in.
   */
  surroundings(consist: Consist, track: Track, s: number, aboard: Aboard, seated: boolean, entering: number): Surroundings {
    const floor = aboard.floor;
    const top = floor + CEILING - OFF_CEILING;
    const pose = (car: number) => track.car(s + consist.middle(car));
    /** How far the player is toward the open door, and how much of the way out. */
    const out = aboard.open * aboard.at.x;
    const leaving = smooth(IN_DOORWAY, consist.side, out);
    /** How far past its limit it may be to the side of x: with someone on their way in or out by the door there. */
    const past = (x: number): number => (Math.sign(x) === aboard.open ? Math.max(PAST_DOOR * entering, leaving * (out - MIDDLE)) : 0);
    const confine = (point: Vector3): void => {
      const middle = consist.middle(aboard.car);
      const here = pose(aboard.car);
      const [x, z] = toCar(here, middle, point.x, point.z);
      const limit = MIDDLE + past(x);
      if (Math.abs(x) > limit) [point.x, point.z] = fromCar(here, middle, Math.sign(x) * limit, z);
    };
    /** Fraction of the way from a to b that is within the aisle and under the ceiling. */
    const inside = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
      const middle = consist.middle(aboard.car);
      const here = pose(aboard.car);
      const [x0] = toCar(here, middle, ax, az);
      const [x1] = toCar(here, middle, bx, bz);
      const limit = AISLE + past(x1);
      let free = by > top && by > ay ? Math.max(0, (top - ay) / (by - ay)) : 1;
      if (Math.abs(x1) > limit && x1 !== x0) free = Math.min(free, Math.max(0, (Math.sign(x1) * limit - x0) / (x1 - x0)));
      // from a seat it stays this side of the car's ends: whoever sits does not walk through them
      if (seated) {
        const [from, to] = [ax, bx].map((x, i) => -toCar(here, middle, x, i ? bz : az)[1] - middle);
        const end = this.length / 2 - BEFORE_END;
        if (Math.abs(to) > end && to !== from) free = Math.min(free, Math.max(0, (Math.sign(to) * end - from) / (to - from)));
      }
      return free;
    };
    const raycast = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
      let free = inside(ax, ay, az, bx, by, bz);
      // every car the line passes is tried as it is drawn: straight, on its own bogies
      const at = aboard.car;
      for (let car = Math.max(0, at - 1); car <= Math.min(consist.cars - 1, at + 1); car++) {
        const middle = consist.middle(car);
        const here = pose(car);
        const [x0, z0] = toCar(here, middle, ax, az);
        const [x1, z1] = toCar(here, middle, bx, bz);
        const [from, to] = [-z0 - middle, -z1 - middle];
        const half = this.length / 2;
        if (Math.min(from, to) > half || Math.max(from, to) < -half) continue;
        // the model's x is to the left; the last car is turned round
        const turn = car === consist.cars - 1 ? -1 : 1;
        const solids = car === 0 || car === consist.cars - 1 ? this.cab : this.car;
        free = Math.min(
          free,
          solids.raycast(
            ...[-x0 * turn, ay - railsAt(here, middle, z0), from * turn],
            ...[-x1 * turn, by - railsAt(here, middle, z1), to * turn],
          ),
        );
      }
      return free;
    };
    return {
      raycast,
      confine,
      wallDistance: (_x, _z, reach) => reach,
      floor: () => floor,
      ceiling: () => top,
      under: () => Infinity,
      cap: top,
      reach: REACH,
      pivot: seated ? PIVOT_SEATED : PIVOT,
      shoulder: SHOULDER,
      eye: seated ? EYE_SEATED : EYE_ABOARD,
      tight: true,
    };
  }
}

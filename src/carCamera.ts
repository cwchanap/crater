/**
 * What the camera has to deal with inside a train: the drawn car itself, ray for ray, and the box of its inside, which it
 * leaves only by an open doorway, as far as the leaves have slid.
 */
import { BufferGeometry, Object3D } from 'three';
import { CEILING, type Aboard } from './aboard';
import type { Surroundings } from './camera';
import { toCar, type Consist, type Track } from './consist';
import { clamp } from './math';
import { EYE, EYE_SEATED } from './player';
import { trianglesOf } from './trains';

/** m: the slices along a car that its triangles are filed under. */
const SLICE = 0.5;
/** m from the walls, the floor and the ceiling that the camera keeps to. */
const OFF_SIDE = 0.28;
const OFF_CEILING = 0.18;
/** m past a side that the camera may be, behind someone in an open doorway. */
const BEHIND = 3;
/** m: how far it may trail, the height above the floor it looks at, standing and seated, and to the side. */
const REACH = 2.6;
const PIVOT = 1.45;
const PIVOT_SEATED = 1.15;
const SHOULDER = 0.2;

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

  /** The camera's limits around someone aboard a train whose middle is `s` along the track, seated or not. */
  surroundings(consist: Consist, track: Track, s: number, rail: number, aboard: Aboard, doors: number, seated: boolean): Surroundings {
    const floor = aboard.floor;
    const { doorWidth } = consist.spec;
    const open = aboard.open;
    const pose = (car: number) => track.car(s + consist.middle(car));
    const limit = consist.side - OFF_SIDE;
    /**
     * As far as the box lets a line go: from inside it, out through the sides only by a doorway as wide as it is open,
     * and never through the floor or ceiling.
     */
    const box = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
      const car = aboard.car;
      const here = pose(car);
      const [x0, z0] = toCar(here, consist.middle(car), ax, az);
      const [x1, z1] = toCar(here, consist.middle(car), bx, bz);
      // someone in a doorway or beyond it is looked at from wherever nothing drawn is in the way
      if (Math.abs(x0) > limit + 0.02) return 1;
      let free = 1;
      if (Math.abs(x1) > limit) {
        const side = Math.sign(x1);
        const t = Math.max(0, (side * limit - x0) / (x1 - x0));
        const z = z0 + (z1 - z0) * t;
        const half = (doorWidth / 2) * doors - 0.12;
        const through = side === open && consist.doors.some((door) => door.car === car && Math.abs(door.z - z) < half);
        // out through an open door only for someone who is by it, and less the further in they are: no jump either way
        const out = through ? limit + BEHIND * clamp((x0 * side - 0.15) / 0.8, 0, 1) : limit;
        if (Math.abs(x1) > out) free = Math.max(0, (side * out - x0) / (x1 - x0));
      }
      if (by > floor + CEILING - OFF_CEILING && by > ay)
        free = Math.min(free, Math.max(0, (floor + CEILING - OFF_CEILING - ay) / (by - ay)));
      return free;
    };
    const raycast = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
      let free = box(ax, ay, az, bx, by, bz);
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
        free = Math.min(free, solids.raycast(-x0 * turn, ay - rail, from * turn, -x1 * turn, by - rail, to * turn));
      }
      return free;
    };
    return {
      raycast,
      wallDistance: (_x, _z, reach) => reach,
      floor: () => floor,
      ceiling: () => floor + CEILING - OFF_CEILING,
      under: () => Infinity,
      cap: floor + CEILING - OFF_CEILING,
      reach: REACH,
      pivot: seated ? PIVOT_SEATED : PIVOT,
      shoulder: SHOULDER,
      eye: seated ? EYE_SEATED : EYE,
    };
  }
}

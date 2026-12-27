/** Third-person orbit camera with wall pull-in, and the first-person alternative. */
import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp, forwardFromYaw, rightFromYaw } from './math';

const MIN_PITCH = -1.25;
const MAX_PITCH = 1.3;
const MIN_DISTANCE = 2;
const MAX_DISTANCE = 18;
/**
 * How big the camera is: how far in front of whatever blocks the view it stays, how close to the head it may come all
 * the same, and how near to it things are still drawn. In a tight place, as a car is, it is smaller and may come right up.
 */
const ROOMY = { skin: 0.3, closest: 0.35, near: 0.2 };
const TIGHT = { skin: 0.12, closest: 0.05, near: 0.1 };
/**
 * collision.json knows nothing of the canopies, awnings and eaves of tools/relief.py: beside a wall the camera stays
 * below this height, so that they do not come between it and the player.
 */
const UNDER_EAVES = 3.1;
/** The player is beside a wall up to BESIDE from it and in the open from CLEAR, with a blend between. */
const BESIDE = 1.2;
const CLEAR = 1.8;
const LOWEST = 0.55;
/** Along the line from the player to the camera, where it must clear the floor and ceiling. */
const SAMPLES = [0.25, 0.5, 0.75, 1];
export const EYE_HEIGHT = 1.62;

/** What is around the camera, as the place the player is in sees it (places.ts). */
export interface Surroundings {
  /** Fraction (0..1) of the segment a->b that is unobstructed. */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
  /** Distance to the nearest wall that has something hanging from it, at most `reach`. */
  wallDistance(x: number, z: number, reach: number): number;
  floor(x: number, z: number): number;
  /** The highest the camera may be over (x, z). */
  ceiling(x: number, z: number): number;
  /** The highest it may be over (bx, bz) to see a point at height ay over (ax, az) under all that hangs in between. */
  under(ax: number, ay: number, az: number, bx: number, bz: number): number;
  /** The highest it may be at all, wherever it stands. */
  cap: number;
  /** The furthest it may trail, the height above the floor it looks at and how far it stands to the side. */
  reach: number;
  pivot: number;
  shoulder: number;
  /** The eye's height over the floor, for first person: standing unless said otherwise. */
  eye?: number;
  /** Walls, seats and people close on every side. */
  tight?: boolean;
  /** Moves the point looked at in from the sides of this place, so that the camera behind it is clear of them. */
  confine?(point: Vector3): void;
}

export class CameraRig {
  readonly camera = new PerspectiveCamera(60, 1, 0.2, 5000);
  yaw = 0;
  pitch = -0.06;
  distance = 5.5;
  firstPerson = false;
  /** Stay behind the player, who then faces where the camera looks, rather than circle them freely. */
  locked = true;
  /** Distance after pulling in for obstructions. */
  private reach = 5.5;
  private lift = 0;
  private eye = EYE_HEIGHT;
  /** 0 in the open to 1 beside a wall, eased; null takes the next value as it is. */
  private beside: number | null = null;
  /** The place's limits, eased from one place to the next; null likewise. */
  private tuning: { reach: number; pivot: number; shoulder: number; top: number } | null = null;

  look(dyaw: number, dpitch: number): void {
    this.yaw += dyaw;
    this.pitch = clamp(this.pitch + dpitch, MIN_PITCH, MAX_PITCH);
  }

  zoom(steps: number): void {
    this.distance = clamp(this.distance * Math.exp(steps * 0.12), MIN_DISTANCE, MAX_DISTANCE);
  }

  /** Jump straight to the target without easing, after a teleport. */
  snap(): void {
    this.reach = this.distance;
    this.lift = 0;
    this.eye = EYE_HEIGHT;
    this.beside = null;
    this.tuning = null;
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.aspect = aspect;
    // keep a usable horizontal view on tall phone screens
    this.camera.fov = aspect < 1 ? clamp(64 / Math.sqrt(aspect), 64, 80) : 60;
    this.camera.updateProjectionMatrix();
  }

  /** True when looking around turns the player too, as it always does in first person. */
  get turnsPlayer(): boolean {
    return this.firstPerson || this.locked;
  }

  /** True when the camera is so close that the character should not be drawn. */
  get hidesPlayer(): boolean {
    return this.firstPerson || this.reach < 0.85;
  }

  /** `hop` is how far the player's feet are above the floor. */
  update(dt: number, player: Vector3, hop: number, around: Surroundings): void {
    const size = around.tight ? TIGHT : ROOMY;
    if (this.camera.near !== size.near) {
      this.camera.near = size.near;
      this.camera.updateProjectionMatrix();
    }
    // follow hops only half way, so the view does not bounce
    this.lift = damp(this.lift, hop * 0.55, 14, dt);
    const [fx, fz] = forwardFromYaw(this.yaw);

    this.eye = damp(this.eye, around.eye ?? EYE_HEIGHT, 8, dt);

    if (this.firstPerson) {
      this.camera.position.set(player.x + fx * 0.08, player.y + this.eye, player.z + fz * 0.08);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }

    const ground = player.y - hop;
    const limit = Math.min(around.reach, MAX_DISTANCE);
    const tuning = (this.tuning ??= { reach: limit, pivot: around.pivot, shoulder: around.shoulder, top: MAX_DISTANCE * 2 });
    // closing in starts from where the camera is, not from how far it might have been
    tuning.reach = damp(Math.min(tuning.reach, Math.max(limit, this.distance)), limit, 3, dt);
    tuning.pivot = damp(tuning.pivot, around.pivot, 4, dt);
    // a place takes it back as the player nears what would be in its way, which does not wait
    tuning.shoulder = Math.min(around.shoulder, damp(tuning.shoulder, around.shoulder, 4, dt));

    const [rx, rz] = rightFromYaw(this.yaw);
    const eye = new Vector3(player.x, ground + tuning.pivot + this.lift, player.z);
    around.confine?.(eye);
    const shoulder = tuning.shoulder * clamp((11 - this.distance) / 7, 0, 1);
    // the shoulder offset gives way first, so the pivot keeps its margin from a wall on that side
    const probe = shoulder + size.skin;
    const side = around.raycast(eye.x, eye.y, eye.z, eye.x + rx * probe, eye.y, eye.z + rz * probe);
    const offset = Math.max(0, side * probe - size.skin);
    const pivot = new Vector3(eye.x + rx * offset, eye.y, eye.z + rz * offset);

    const flat = Math.cos(this.pitch);
    const back = new Vector3(-fx * flat, -Math.sin(this.pitch), -fz * flat);
    const wanted = Math.min(this.distance, tuning.reach);
    const to = pivot.clone().addScaledVector(back, wanted);
    // looking up keeps the camera above the floor and lets the character sink out of frame
    to.y = Math.max(to.y, around.floor(to.x, to.z) + LOWEST);
    /** The unobstructed fraction of the way from the pivot to a camera there, as wide as the camera is. */
    const sight = (x: number, y: number, z: number): number =>
      Math.min(...[-size.skin, 0, size.skin].map((o) => around.raycast(pivot.x, pivot.y, pivot.z, x + rx * o, y, z + rz * o)));
    const free = sight(to.x, to.y, to.z);
    // beside a wall, looking down brings the camera closer instead of lifting it over what hangs there
    const near = clamp((CLEAR - around.wallDistance(player.x, player.z, CLEAR)) / (CLEAR - BESIDE), 0, 1);
    this.beside = this.beside === null ? near : damp(this.beside, near, 3, dt);
    const rise = Math.sin(-this.pitch);
    const under = rise > 0 ? Math.max(MIN_DISTANCE, (UNDER_EAVES - tuning.pivot) / rise) : Infinity;
    const capped = wanted - Math.max(wanted - under, 0) * this.beside;
    let allowed = Math.min(capped, free >= 1 ? wanted : Math.max(size.closest, free * wanted - size.skin));

    /** The heights the camera may have `d` metres behind the pivot so that its view clears floor and ceiling. */
    const heights = (d: number): [lowest: number, highest: number] => {
      let lowest = -Infinity;
      let highest = around.cap;
      // the head, too, is to be seen: the shoulder may look past the end of what hides it
      for (const from of [pivot, eye]) {
        highest = Math.min(highest, around.under(from.x, from.y, from.z, pivot.x + back.x * d, pivot.z + back.z * d));
      }
      for (const f of SAMPLES) {
        const x = pivot.x + back.x * d * f;
        const z = pivot.z + back.z * d * f;
        lowest = Math.max(lowest, pivot.y + (around.floor(x, z) + (f < 1 ? 0.15 : LOWEST) - pivot.y) / f);
        highest = Math.min(highest, pivot.y + (around.ceiling(x, z) - pivot.y) / f);
      }
      return [lowest, highest];
    };
    /** Will any height do for a camera `d` metres behind the pivot that may be `top` above the ground at most? */
    const fits = (d: number, top: number): boolean => {
      const [lowest, highest] = heights(d);
      if (lowest > highest) return false;
      const y = Math.max(Math.min(pivot.y + back.y * d, highest, ground + top), lowest);
      // off the line looked along above, it may have a wall in its way that that one passes over
      if (Math.abs(y - pivot.y - ((to.y - pivot.y) * d) / wanted) < 1e-3) return true;
      const s = (d + size.skin) / d;
      return sight(pivot.x + back.x * d * s, pivot.y + (y - pivot.y) * s, pivot.z + back.z * d * s) >= 1;
    };
    /** `d`, or as much of it as fits. */
    const closest = (d: number, top: (d: number) => number): number => {
      if (fits(d, top(d))) return d;
      let short = size.closest;
      for (let i = 0; i < 7; i++) {
        const middle = (short + d) / 2;
        if (fits(middle, top(middle))) short = middle;
        else d = middle;
      }
      return short;
    };
    // no height will do where the floor behind rises above the ceiling in between, as on stairs, or where the one
    // that does is behind a wall: come closer
    allowed = closest(allowed, () => Infinity);
    // a ceiling that lifts, at the mouth of a stairwell or behind a board, is eased into, up to where the camera wants to be
    const easedTop = (d: number): number => {
      const top = Math.min(heights(d)[1] - ground, MAX_DISTANCE * 2);
      if (top < tuning.top) return top;
      const enough = pivot.y + back.y * d - ground;
      const eased = damp(tuning.top, Math.min(top, enough), 4, dt);
      return eased > enough - 0.02 ? top : eased;
    };
    // pull in at once so nothing ever clips, ease back out gently, and then only as far as there is no wall on the way
    this.reach = closest(allowed < this.reach ? allowed : damp(this.reach, allowed, 5, dt), easedTop);
    tuning.top = easedTop(this.reach);

    const position = pivot.clone().addScaledVector(back, this.reach);
    const wantedY = position.y;
    position.y = Math.max(Math.min(position.y, ground + tuning.top), heights(this.reach)[0]);
    let pitch = this.pitch;
    // looking up from the floor lets the player sink out of frame; being moved otherwise keeps them in it
    if (position.y < wantedY - 1e-3 || (position.y > wantedY + 1e-3 && position.y > pivot.y)) {
      pitch = Math.atan2(pivot.y - position.y, Math.hypot(position.x - pivot.x, position.z - pivot.z));
    }
    this.camera.position.copy(position);
    this.camera.rotation.set(pitch, this.yaw, 0, 'YXZ');
  }
}

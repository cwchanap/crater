/** Third-person orbit camera with wall pull-in, and the first-person alternative. */
import { PerspectiveCamera, Vector3 } from 'three';
import type { CollisionWorld, CoverMask } from './collision';
import { clamp, damp, forwardFromYaw, rightFromYaw } from './math';

const MIN_PITCH = -1.25;
const MAX_PITCH = 1.3;
const MIN_DISTANCE = 2;
const MAX_DISTANCE = 18;
/** Stay this far in front of whatever blocked the view. */
const SKIN = 0.3;
const LOW_CEILING = 4.45;
/**
 * collision.json knows nothing of the canopies, awnings and eaves of tools/relief.py: beside a wall the camera stays
 * below this height, so that they do not come between it and the player.
 */
const UNDER_EAVES = 3.1;
/** The player is beside a wall up to BESIDE from it and in the open from CLEAR, with a blend between. */
const BESIDE = 1.2;
const CLEAR = 1.8;
const PIVOT_HEIGHT = 1.6;
const LOWEST = 0.55;
const EYE_HEIGHT = 1.62;

export class CameraRig {
  readonly camera = new PerspectiveCamera(60, 1, 0.2, 5000);
  yaw = 0;
  pitch = -0.06;
  distance = 5.5;
  firstPerson = false;
  /** Distance after pulling in for obstructions. */
  private reach = 5.5;
  private lift = 0;
  /** 0 in the open to 1 beside a wall, eased; null takes the next value as it is. */
  private beside: number | null = null;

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
    this.beside = null;
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.aspect = aspect;
    // keep a usable horizontal view on tall phone screens
    this.camera.fov = aspect < 1 ? clamp(64 / Math.sqrt(aspect), 64, 80) : 60;
    this.camera.updateProjectionMatrix();
  }

  /** True when the camera is so close that the character should not be drawn. */
  get hidesPlayer(): boolean {
    return this.firstPerson || this.reach < 0.85;
  }

  update(dt: number, player: Vector3, collision: CollisionWorld, ceiling: CoverMask): void {
    // follow hops only half way, so the view does not bounce
    this.lift = damp(this.lift, player.y * 0.55, 14, dt);
    const [fx, fz] = forwardFromYaw(this.yaw);

    if (this.firstPerson) {
      this.camera.position.set(player.x + fx * 0.08, player.y + EYE_HEIGHT, player.z + fz * 0.08);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }

    const [rx, rz] = rightFromYaw(this.yaw);
    const eye = new Vector3(player.x, PIVOT_HEIGHT + this.lift, player.z);
    const shoulder = 0.55 * clamp((11 - this.distance) / 7, 0, 1);
    // the shoulder offset gives way first, so the pivot keeps its margin from a wall on that side
    const probe = shoulder + SKIN;
    const side = collision.raycast(eye.x, eye.y, eye.z, eye.x + rx * probe, eye.y, eye.z + rz * probe);
    const offset = Math.max(0, side * probe - SKIN);
    const pivot = new Vector3(eye.x + rx * offset, eye.y, eye.z + rz * offset);

    const flat = Math.cos(this.pitch);
    const back = new Vector3(-fx * flat, -Math.sin(this.pitch), -fz * flat);
    const wanted = this.distance;
    const to = pivot.clone().addScaledVector(back, wanted);
    // looking up keeps the camera above the pavement and lets the character sink out of frame
    to.y = Math.max(to.y, LOWEST);
    let free = 1;
    for (const offset of [-SKIN, 0, SKIN]) {
      free = Math.min(free, collision.raycast(pivot.x, pivot.y, pivot.z, to.x + rx * offset, to.y, to.z + rz * offset));
    }
    // beside a wall, looking down brings the camera closer instead of lifting it over what hangs there
    const near = clamp((CLEAR - collision.wallDistance(player.x, player.z, CLEAR)) / (CLEAR - BESIDE), 0, 1);
    this.beside = this.beside === null ? near : damp(this.beside, near, 3, dt);
    const rise = Math.sin(-this.pitch);
    const under = rise > 0 ? Math.max(MIN_DISTANCE, (UNDER_EAVES - PIVOT_HEIGHT) / rise) : Infinity;
    const capped = wanted - Math.max(wanted - under, 0) * this.beside;
    const allowed = Math.min(capped, free >= 1 ? wanted : Math.max(0.35, free * wanted - SKIN));
    // pull in at once so nothing ever clips, ease back out gently
    this.reach = allowed < this.reach ? allowed : damp(this.reach, allowed, 5, dt);

    const position = pivot.clone().addScaledVector(back, this.reach);
    position.y = Math.max(position.y, LOWEST);
    let pitch = this.pitch;
    const covered = [player, to, position].some((p) => ceiling.covers(p.x, p.z));
    if (covered && position.y > LOW_CEILING) {
      position.y = LOW_CEILING;
      pitch = Math.atan2(pivot.y - position.y, Math.hypot(position.x - pivot.x, position.z - pivot.z));
    }
    this.camera.position.copy(position);
    this.camera.rotation.set(pitch, this.yaw, 0, 'YXZ');
  }
}

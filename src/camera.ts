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
const UNDER_DECK_CEILING = 4.45;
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

  update(dt: number, player: Vector3, collision: CollisionWorld, deck: CoverMask): void {
    // follow hops only half way, so the view does not bounce
    this.lift = damp(this.lift, player.y * 0.55, 14, dt);
    const [fx, fz] = forwardFromYaw(this.yaw);

    if (this.firstPerson) {
      this.camera.position.set(player.x + fx * 0.08, player.y + EYE_HEIGHT, player.z + fz * 0.08);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }

    const [rx, rz] = rightFromYaw(this.yaw);
    const eye = new Vector3(player.x, 1.6 + this.lift, player.z);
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
    const under = deck.covers(player.x, player.z) || deck.covers(to.x, to.z);
    let free = 1;
    for (const offset of [-SKIN, 0, SKIN]) {
      free = Math.min(free, collision.raycast(pivot.x, pivot.y, pivot.z, to.x + rx * offset, to.y, to.z + rz * offset));
    }
    const allowed = free >= 1 ? wanted : Math.max(0.35, free * wanted - SKIN);
    // pull in at once so nothing ever clips, ease back out gently
    this.reach = allowed < this.reach ? allowed : damp(this.reach, allowed, 5, dt);

    const position = pivot.clone().addScaledVector(back, this.reach);
    position.y = Math.max(position.y, LOWEST);
    let pitch = this.pitch;
    if (under && position.y > UNDER_DECK_CEILING) {
      position.y = UNDER_DECK_CEILING;
      pitch = Math.atan2(pivot.y - position.y, Math.hypot(position.x - pivot.x, position.z - pivot.z));
    }
    this.camera.position.copy(position);
    this.camera.rotation.set(pitch, this.yaw, 0, 'YXZ');
  }
}

/** The walking character: movement against collision, hopping, and code-driven animation. */
import { Group, Mesh, MeshLambertMaterial, Object3D, Vector3 } from 'three';
import type { CollisionWorld } from './collision';
import { angleDelta, damp, forwardFromYaw, rightFromYaw, yawFromDirection } from './math';
import { patchMaterial, type SharedUniforms } from './shading';

export const PLAYER_RADIUS = 0.35;
const WALK_SPEED = 3.5;
const RUN_SPEED = 8;
const HOP_SPEED = 3.9;
const GRAVITY = 13;

export interface MoveIntent {
  /** -1 (left) .. 1 (right) */
  x: number;
  /** -1 (back) .. 1 (forward) */
  y: number;
  run: boolean;
  jump: boolean;
}

export class Player {
  readonly object = new Group();
  readonly position = new Vector3();
  /** Direction the character faces (0 = north). */
  yaw = 0;
  /** Ground speed actually achieved, which is lower than intended when pushing into a wall. */
  speed = 0;
  private vx = 0;
  private vz = 0;
  private vy = 0;
  private phase = 0;
  private idle = 0;
  private readonly parts: Record<'body' | 'head' | 'arm_l' | 'arm_r' | 'leg_l' | 'leg_r', Object3D>;
  private readonly rig = new Group();

  constructor(model: Object3D, uniforms: SharedUniforms) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    patchMaterial(material, uniforms, {
      key: 'character',
      after: {
        emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.4 + 0.16, 1.4) * uNight;
        `,
      },
    });
    model.traverse((child) => {
      if (child instanceof Mesh) {
        child.material = material;
        child.castShadow = true;
      }
    });
    const part = (name: string): Object3D => {
      const node = model.getObjectByName(name);
      if (!node) throw new Error(`character.glb has no node "${name}"`);
      return node;
    };
    this.parts = {
      body: part('body'),
      head: part('head'),
      arm_l: part('arm_l'),
      arm_r: part('arm_r'),
      leg_l: part('leg_l'),
      leg_r: part('leg_r'),
    };
    this.rig.add(model);
    this.object.add(this.rig);
  }

  teleport(x: number, z: number, yaw: number, collision: CollisionWorld): void {
    const at = collision.findFree(x, z, PLAYER_RADIUS);
    this.position.set(at.x, 0, at.z);
    this.yaw = yaw;
    this.vx = this.vz = this.vy = this.speed = 0;
    this.sync();
  }

  /**
   * `heading` is the camera yaw that input is relative to. `lockFacing` keeps the body pointing
   * that way (first person).
   */
  update(dt: number, intent: MoveIntent, heading: number, lockFacing: boolean, collision: CollisionWorld): void {
    const [fx, fz] = forwardFromYaw(heading);
    const [rx, rz] = rightFromYaw(heading);
    let dx = fx * intent.y + rx * intent.x;
    let dz = fz * intent.y + rz * intent.x;
    const length = Math.hypot(dx, dz);
    if (length > 1) {
      dx /= length;
      dz /= length;
    }
    const top = intent.run ? RUN_SPEED : WALK_SPEED;
    const rate = length > 0.01 ? 9 : 13;
    this.vx = damp(this.vx, dx * top, rate, dt);
    this.vz = damp(this.vz, dz * top, rate, dt);

    const before = { x: this.position.x, z: this.position.z };
    const after = collision.move(before, this.vx * dt, this.vz * dt, PLAYER_RADIUS);
    this.position.x = after.x;
    this.position.z = after.z;
    this.speed = dt > 0 ? Math.hypot(after.x - before.x, after.z - before.z) / dt : 0;

    if (intent.jump && this.position.y === 0) this.vy = HOP_SPEED;
    if (this.vy !== 0 || this.position.y > 0) {
      this.vy -= GRAVITY * dt;
      this.position.y += this.vy * dt;
      if (this.position.y <= 0) {
        this.position.y = 0;
        this.vy = 0;
      }
    }

    if (lockFacing) this.yaw = heading;
    else if (length > 0.01) this.yaw += angleDelta(this.yaw, yawFromDirection(dx, dz)) * (1 - Math.exp(-12 * dt));

    this.animate(dt);
    this.sync();
  }

  private animate(dt: number): void {
    const moving = Math.min(1, this.speed / WALK_SPEED);
    const running = Math.min(1, Math.max(0, (this.speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED)));
    // metres per full gait cycle
    const stride = 1.7 + running * 1.5;
    this.phase += (this.speed / stride) * Math.PI * 2 * dt;
    if (moving < 0.05) this.phase = damp(this.phase, Math.round(this.phase / Math.PI) * Math.PI, 10, dt);
    this.idle += dt;

    const swing = Math.sin(this.phase) * moving * (0.62 + running * 0.4);
    const air = Math.min(1, this.position.y / 0.3);
    const breathe = Math.sin(this.idle * 1.8) * 0.025 * (1 - moving);
    const { body, head, arm_l, arm_r, leg_l, leg_r } = this.parts;
    leg_l.rotation.x = swing * (1 - air) - air * 0.55;
    leg_r.rotation.x = -swing * (1 - air) + air * 0.2;
    arm_l.rotation.x = -swing * 0.85 - running * 0.25 - air * 0.9 + breathe;
    arm_r.rotation.x = swing * 0.85 - running * 0.25 - air * 0.9 - breathe;
    arm_l.rotation.z = 0.05 + air * 0.35;
    arm_r.rotation.z = -0.05 - air * 0.35;
    body.rotation.y = Math.sin(this.phase) * 0.07 * moving;
    head.rotation.x = breathe * 0.6 - running * 0.08;
    this.rig.rotation.x = running * 0.14;
    this.rig.position.y = Math.abs(Math.cos(this.phase)) * (0.035 + running * 0.05) * moving + breathe * 0.2;
  }

  private sync(): void {
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw + Math.PI;
  }
}

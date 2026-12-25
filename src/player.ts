/** The walking character: movement against collision, hopping, and code-driven animation. */
import { Color, Group, Mesh, MeshLambertMaterial, Object3D, Vector3, type BufferGeometry } from 'three';
import { angleDelta, clamp, damp, forwardFromYaw, rightFromYaw, yawFromDirection } from './math';
import type { Places } from './places';
import { patchMaterial, ROOM_GLSL, type SharedUniforms } from './shading';

export const PLAYER_RADIUS = 0.35;
const WALK_SPEED = 3.5;
export const RUN_SPEED = 8;
const HOP_SPEED = 3.9;
const GRAVITY = 13;
/** A shop's cool white, for its customers. */
const SHOP_LIGHT = new Color(0.9, 0.97, 1.06);
/** Knee and elbow, as heights below the hip and shoulder joints of character.glb. */
const KNEE = -0.42;
const ELBOW = -0.265;
/**
 * Going more than this far off to the side counts as backwards, and as forwards again below the second: past a right
 * angle, so that a sidestep stays one, and apart, so that a thumb trembling on the stick does not flip it.
 */
const BACKWARDS = 1.85;
const FORWARDS = 1.65;
/** How much of a sidestep the whole body turns into; the legs do the rest and the head keeps looking ahead. */
const BODY_TURN = 0.45;

export interface MoveIntent {
  /** -1 (left) .. 1 (right) */
  x: number;
  /** -1 (back) .. 1 (forward) */
  y: number;
  run: boolean;
  jump: boolean;
}

/**
 * Folds a limb below `joint` (a height relative to the mesh's origin): the knee or elbow that the model has no
 * node for. Positive angles swing the lower part backwards.
 */
export function hinge(geometry: BufferGeometry, joint: number): (angle: number) => void {
  const attributes = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  // y and z of every vertex and normal as modelled, to bend from
  const rest = attributes.map((a) => Float32Array.from({ length: a.count * 2 }, (_, i) => (i % 2 ? a.getZ(i >> 1) : a.getY(i >> 1))));
  // how much each vertex follows: all of it below the joint, none above, blended across it
  const weight = Float32Array.from({ length: attributes[0].count }, (_, i) => clamp((joint + 0.05 - attributes[0].getY(i)) / 0.1, 0, 1));
  let bent = 0;
  return (angle) => {
    if (Math.abs(angle - bent) < 0.002) return;
    bent = angle;
    attributes.forEach((attribute, k) => {
      // positions turn about the joint, normals only turn
      const pivot = k ? 0 : joint;
      for (let i = 0; i < attribute.count; i++) {
        const cos = Math.cos(angle * weight[i]);
        const sin = Math.sin(angle * weight[i]);
        const y = rest[k][i * 2] - pivot;
        const z = rest[k][i * 2 + 1];
        attribute.setY(i, pivot + y * cos - z * sin);
        attribute.setZ(i, y * sin + z * cos);
      }
      attribute.needsUpdate = true;
    });
  };
}

export class Player {
  readonly object = new Group();
  readonly position = new Vector3();
  /** Direction the character faces (0 = north). */
  yaw = 0;
  /** Ground speed actually achieved, which is lower than intended when pushing into a wall. */
  speed = 0;
  /** The sheet of the station the player is on, or null on the street. */
  sheet: number | null = null;
  /** Height of the floor under the player, and of the feet above it. */
  ground = 0;
  hop = 0;
  /** Lighting: 0 by the sky to 1 by the station's lamps, whose colour is `room`. */
  private readonly indoor = { value: 0 };
  readonly room = { value: new Color(1, 1, 1) };
  /** 0 outside to 1 inside a store, eased. */
  private shop = 0;
  private vx = 0;
  private vz = 0;
  private vy = 0;
  private phase = 0;
  /** How far off the camera's heading the character faces, which a locked view eases away. */
  private aside = 0;
  /** Which way the legs carry the body, off from where it faces: eased, and at most a sidestep either way. */
  private stray = 0;
  /** 1 walking forwards or sideways, -1 backwards, where the gait runs in reverse. */
  private gait = 1;
  private idle = 0;
  private readonly parts: Record<'body' | 'head' | 'arm_l' | 'arm_r' | 'leg_l' | 'leg_r', Object3D>;
  private readonly rig = new Group();
  private readonly folds: Record<'arm_l' | 'arm_r' | 'leg_l' | 'leg_r', (angle: number) => void>;

  constructor(model: Object3D, uniforms: SharedUniforms) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    patchMaterial(
      material,
      { ...uniforms, uIndoor: this.indoor, uRoom: this.room },
      {
        key: 'character',
        fragmentPars: `uniform float uIndoor;\n${ROOM_GLSL}`,
        after: {
          emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.4 + 0.16, 1.4) * uNight;
        `,
          // below ground the sun, its shadows and the street's night lights give way to the room's
          envmap_fragment: 'outgoingLight = mix(outgoingLight, roomLit(diffuseColor.rgb), uIndoor);',
        },
      },
    );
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
    const fold = (name: string, joint: number) => hinge((part(name) as Mesh).geometry, joint);
    this.folds = {
      arm_l: fold('arm_l', ELBOW),
      arm_r: fold('arm_r', ELBOW),
      leg_l: fold('leg_l', KNEE),
      leg_r: fold('leg_r', KNEE),
    };
    // the legs swing along the way they are turned, and the body leans along it
    for (const turned of [this.parts.leg_l, this.parts.leg_r, this.rig]) turned.rotation.order = 'YXZ';
    this.rig.add(model);
    this.object.add(this.rig);
  }

  teleport(x: number, z: number, yaw: number, places: Places, sheet: number | null = null): void {
    const at = places.findFree(x, z, sheet, PLAYER_RADIUS);
    this.sheet = at.sheet;
    this.ground = places.floor(at.sheet, at.x, at.z);
    this.position.set(at.x, this.ground, at.z);
    this.yaw = yaw;
    this.vx = this.vz = this.vy = this.speed = this.hop = this.aside = this.stray = 0;
    this.gait = 1;
    this.rig.rotation.x = 0;
    this.sync();
  }

  /**
   * `heading` is the camera yaw that input is relative to. `locked` keeps the character facing that way, stepping
   * sideways and backwards; otherwise they turn to where they go.
   */
  update(dt: number, intent: MoveIntent, heading: number, locked: boolean, places: Places): void {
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

    const moved = this.go(this.vx * dt, this.vz * dt, places);
    this.speed = dt > 0 ? moved / dt : 0;

    // the feet stay on the floor, up and down stairs; the small jump between two places is taken as a quick step
    const most = (this.speed + 2) * dt;
    this.ground += clamp(places.floor(this.sheet, this.position.x, this.position.z) - this.ground, -most, most);

    if (intent.jump && this.hop === 0) this.vy = HOP_SPEED;
    if (this.vy !== 0 || this.hop > 0) {
      this.vy -= GRAVITY * dt;
      this.hop += this.vy * dt;
      if (this.hop <= 0) {
        this.hop = 0;
        this.vy = 0;
      }
    }
    this.position.y = this.ground + this.hop;

    let stray = 0;
    if (locked) {
      this.aside = damp(this.aside, 0, 12, dt);
      this.yaw = heading + this.aside;
    }
    if (length > 0.01) {
      const way = yawFromDirection(dx, dz);
      if (locked) {
        stray = angleDelta(this.yaw, way);
        this.gait = Math.abs(stray) > (this.gait < 0 ? FORWARDS : BACKWARDS) ? -1 : 1;
        if (this.gait < 0) stray -= Math.sign(stray) * Math.PI;
      } else {
        this.gait = 1;
        this.yaw += angleDelta(this.yaw, way) * (1 - Math.exp(-12 * dt));
      }
    }
    if (!locked) this.aside = angleDelta(heading, this.yaw);
    this.stray = damp(this.stray, stray, 10, dt);

    this.animate(dt);
    this.sync();
  }

  /**
   * Lets a shop's light take over from the sky inside a store and give way again outside. It goes over what the station
   * has made of `indoor` and `room`, so it comes after those each frame.
   */
  shopLight(dt: number, inside: boolean): void {
    this.shop = damp(this.shop, inside ? 1 : 0, 6, dt);
    this.indoor.value = Math.max(this.indoor.value, this.shop);
    this.room.value.lerp(SHOP_LIGHT, this.shop);
  }

  private animate(dt: number): void {
    const moving = Math.min(1, this.speed / WALK_SPEED);
    const running = Math.min(1, Math.max(0, (this.speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED)));
    // metres per full gait cycle
    const stride = 1.7 + running * 1.5;
    this.phase += this.gait * (this.speed / stride) * Math.PI * 2 * dt;
    if (moving < 0.05) this.phase = damp(this.phase, Math.round(this.phase / Math.PI) * Math.PI, 10, dt);
    this.idle += dt;

    const swing = Math.sin(this.phase) * moving * (0.62 + running * 0.4);
    const air = Math.min(1, this.hop / 0.3);
    const breathe = Math.sin(this.idle * 1.8) * 0.025 * (1 - moving);
    const { body, head, arm_l, arm_r, leg_l, leg_r } = this.parts;
    // hips reach further forwards than back
    const hip = (s: number): number => (s > 0 ? s * 0.7 : s);
    leg_l.rotation.x = hip(swing) * (1 - air) - air * 0.55;
    leg_r.rotation.x = hip(-swing) * (1 - air) + air * 0.2;
    arm_l.rotation.x = -swing * 0.85 - running * 0.25 - air * 0.9 + breathe;
    arm_r.rotation.x = swing * 0.85 - running * 0.25 - air * 0.9 - breathe;
    arm_l.rotation.z = 0.05 + air * 0.35;
    arm_r.rotation.z = -0.05 - air * 0.35;
    body.rotation.y = Math.sin(this.phase) * 0.07 * moving;
    head.rotation.x = breathe * 0.6 - running * 0.08;
    // eased, as it swaps sides between running forwards and backwards
    this.rig.rotation.x = damp(this.rig.rotation.x, running * 0.14 * this.gait, 10, dt);
    this.rig.rotation.y = this.stray * BODY_TURN;
    head.rotation.y = -this.rig.rotation.y;
    leg_l.rotation.y = leg_r.rotation.y = this.stray - this.rig.rotation.y;
    this.rig.position.y = Math.abs(Math.cos(this.phase)) * (0.035 + running * 0.05) * moving + breathe * 0.2;

    // a knee folds while its leg swings forwards; elbows bend up as the pace picks up
    const knee = (lift: number): number => Math.max(0, lift) * moving * (0.9 + running * 0.6) + running * 0.15;
    const forwards = Math.cos(this.phase);
    this.folds.leg_l(knee(-forwards) * (1 - air) + air * 0.9);
    this.folds.leg_r(knee(forwards) * (1 - air) + air * 0.35);
    const elbow = (ahead: number): number => -(moving * (0.12 + Math.max(0, ahead) * 0.2) + running * 0.7 + air * 0.4);
    this.folds.arm_l(elbow(Math.sin(this.phase)));
    this.folds.arm_r(elbow(-Math.sin(this.phase)));
  }

  /** Moves out of the way by (dx, dz), sliding along walls. */
  push(dx: number, dz: number, places: Places): void {
    this.go(dx, dz, places);
    this.sync();
  }

  /** Walks by (dx, dz) as far as the walls allow, from place to place. Returns the metres covered. */
  private go(dx: number, dz: number, places: Places): number {
    const { x, z } = this.position;
    const after = places.move({ x, z, sheet: this.sheet }, dx, dz, PLAYER_RADIUS);
    this.sheet = after.sheet;
    this.position.x = after.x;
    this.position.z = after.z;
    return Math.hypot(after.x - x, after.z - z);
  }

  private sync(): void {
    this.indoor.value = clamp((-this.ground - 0.4) / 1.6, 0, 1);
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw + Math.PI;
  }
}

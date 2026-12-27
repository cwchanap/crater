/** The walking character: movement against collision, hopping, and code-driven animation. */
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from './collision';
import { crate } from './crate';
import { angleDelta, clamp, damp, forwardFromYaw, lerp, rightFromYaw, yawFromDirection } from './math';
import type { Ground } from './places';
import type { Ride } from './ride';
import { patchMaterial, ROOM_GLSL, type SharedUniforms } from './shading';
import { wardrobe } from './uniform';

export const PLAYER_RADIUS = 0.35;
const WALK_SPEED = 3.5;
export const RUN_SPEED = 8;
const HOP_SPEED = 3.9;
const GRAVITY = 13;
/** A shop's cool white, for its customers, the warmer light of a restaurant, and that of a car of the train. */
export const SHOP_LIGHT = new Color(0.9, 0.97, 1.06);
export const DINER_LIGHT = new Color(1.04, 0.95, 0.83);
const CAR_LIGHT = new Color(1, 0.98, 0.95);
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
/** Those joints, and how long the limbs are above and below the knee and the elbow. */
const HIP = 0.9;
const SHOULDER = 1.39;
const LEG = [0.42, 0.4] as const;
const ARM = [0.265, 0.25] as const;
/** m: how much room someone on a bike needs. */
const BIKE_RADIUS = 0.45;
/**
 * Sitting on a bike (bicycles.py), as [y, z] in its frame: where the hips are, what the hands hold, and the middle of
 * the cranks with how far from it the pedals are. The back leans forward by LEAN.
 */
const SADDLE = [0.98, -0.24] as const;
const GRIP = [1.04, 0.19] as const;
const CRANK = [0.28, -0.06] as const;
const PEDAL = 0.16;
const LEAN = 0.36;

/** m over the floor to where the hips rest on a seat of the train, and from the feet to the top of the head standing. */
const SEAT = 0.55;
const HEIGHT = 1.8;
/** m from the top of a seat to the hips of whoever is on it. */
const HIPS = 0.11;
/** m: how far ahead of the body the hands are at a dish, and at the mouth, and how high over the hips that is. */
const AT_DISH = 0.42;
const MOUTH = [0.58, 0.27] as const;
/** m: how long chopsticks are, and rad: which way they point from the hand, at the dish and at the mouth (0 straight down). */
const STICKS = 0.2;
const POINT = [-0.5, 1.75] as const;

/**
 * What carries the player along, a train: walking is worked out in its own frame, whose yaw is `yaw` in the world, and
 * the world follows (aboard.ts).
 */
export interface Carrier {
  readonly yaw: number;
  /** y of its floor, and m from that to its ceiling. */
  readonly floor: number;
  readonly headroom: number;
  /** Walks by (dx, dz) of the frame, as far as what is in it allows. Returns the metres covered. */
  walk(dx: number, dz: number): number;
  /** The world x, z of where the player is in the frame. */
  where(): Point;
}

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

/**
 * How far a limb of two parts turns at its joint and at its knee or elbow to reach (y, z) from there: `bend` is 1 for a
 * knee, which points ahead, and -1 for an elbow. Out of reach, it is stretched that way.
 */
export function reach([upper, lower]: readonly [number, number], y: number, z: number, bend: 1 | -1): [joint: number, fold: number] {
  const far = clamp(Math.hypot(y, z), Math.abs(upper - lower) + 0.01, upper + lower - 0.001);
  const inner = Math.acos((upper * upper + far * far - lower * lower) / (2 * upper * far));
  const fold = Math.PI - Math.acos((upper * upper + lower * lower - far * far) / (2 * upper * lower));
  return [Math.atan2(-z, -y) - bend * inner, bend * fold];
}

/** A pair of chopsticks held at the origin, pointing down. */
function chopsticks(material: Material): Mesh {
  const pair = mergeGeometries([-1, 1].map((side) => new BoxGeometry(0.009, STICKS, 0.009).translate(side * 0.009, -STICKS / 2, 0)));
  const wood = new Color(0.32, 0.12, 0.05);
  const { count } = pair.getAttribute('position');
  pair.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: count }, () => wood.toArray()).flat()), 3));
  const mesh = new Mesh(pair, material);
  mesh.visible = false;
  return mesh;
}

export class Player {
  readonly object = new Group();
  readonly position = new Vector3();
  /** Direction the character faces (0 = north). */
  yaw = 0;
  /** Ground speed actually achieved, which is lower than intended when pushing into a wall. */
  speed = 0;
  /** The sheet of the station or of a platform the player is on, or null on the street and aboard. */
  sheet: number | null = null;
  /** The train the player is aboard, the way they face in its frame, and whether they sit. */
  carrier: Carrier | null = null;
  private facing = 0;
  seated = false;
  /** Height of the floor under the player, and of the feet above it. */
  ground = 0;
  hop = 0;
  /** The bike the player is on. */
  ride: Ride | null = null;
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
  /** In the right hand, while eating. */
  private readonly chopsticks: Mesh;
  private readonly folds: Record<'arm_l' | 'arm_r' | 'leg_l' | 'leg_r', (angle: number) => void>;
  /** Puts the shop's uniform on or off. */
  readonly dress: (uniform: boolean) => void;
  /** What they hold before them with both hands: seen while `carrying`. */
  private readonly load: Mesh;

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
    this.chopsticks = chopsticks(material);
    this.parts.arm_r.add(this.chopsticks);
    // the legs swing along the way they are turned, and the body leans along it
    for (const turned of [this.parts.leg_l, this.parts.leg_r, this.rig]) turned.rotation.order = 'YXZ';
    this.dress = wardrobe(part('body') as Mesh, part('arm_l') as Mesh, part('arm_r') as Mesh);
    this.load = new Mesh(crate(), material);
    this.load.position.set(0, 0.98, 0.42);
    this.load.castShadow = true;
    this.load.visible = false;
    this.rig.add(model, this.load);
    this.object.add(this.rig);
    // on a bike they lean over to the side after turning to where it heads
    this.object.rotation.order = 'YXZ';
  }

  get carrying(): boolean {
    return this.load.visible;
  }

  set carrying(on: boolean) {
    this.load.visible = on;
  }

  /** m: how much room the player takes up. */
  get radius(): number {
    return this.ride ? BIKE_RADIUS : PLAYER_RADIUS;
  }

  /** Gets on a bike that faces `yaw`. */
  mount(ride: Ride, places: Ground): void {
    this.ride = ride;
    const at = places.findFree(this.position.x, this.position.z, this.sheet, BIKE_RADIUS);
    this.position.set(at.x, this.ground, at.z);
    this.vx = this.vz = this.vy = this.hop = this.stray = 0;
    this.gait = 1;
    this.yaw = ride.yaw;
    this.pedal();
    this.sync();
  }

  /** Gets off, to the left of the bike if there is room. */
  dismount(places: Ground): void {
    if (!this.ride) return;
    this.ride = null;
    this.speed = 0;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    const [rx, rz] = rightFromYaw(this.yaw);
    this.push(-rx * 0.6, -rz * 0.6, places);
    this.animate(0);
  }

  /** Is carried from here on: the way they go goes over into the frame. */
  board(carrier: Carrier): void {
    this.turnVelocity(-carrier.yaw);
    this.carrier = carrier;
    this.facing = this.yaw - carrier.yaw;
    this.sheet = null;
    this.ride = null;
  }

  /** Steps off onto a sheet, where they are. */
  alight(sheet: number): void {
    if (!this.carrier) return;
    this.turnVelocity(this.carrier.yaw);
    this.stand();
    this.sync();
    this.carrier = null;
    this.sheet = sheet;
  }

  private turnVelocity(by: number): void {
    const [cos, sin] = [Math.cos(by), Math.sin(by)];
    [this.vx, this.vz] = [this.vx * cos + this.vz * sin, this.vz * cos - this.vx * sin];
  }

  /** Sits down, facing `yaw` of the frame. */
  sit(yaw: number): void {
    this.seated = true;
    this.facing = yaw;
    this.vx = this.vz = this.vy = this.speed = this.hop = this.aside = this.stray = 0;
    this.pose();
  }

  /** Sits down on a seat somewhere in the city: its top is `y` over the floor at (x, z), facing `yaw`. */
  rest(x: number, z: number, y: number, yaw: number): void {
    this.chopsticks.visible = false;
    this.position.set(x, this.ground, z);
    this.yaw = yaw;
    this.sit(yaw);
    this.rig.position.y = y + HIPS - HIP;
    this.sync();
  }

  /** Gets up from it, onto the floor at (x, z). */
  rise(x: number, z: number): void {
    this.stand();
    this.position.set(x, this.ground, z);
    this.sync();
  }

  /** m that the eyes of someone seated are lower than standing. */
  get sunk(): number {
    return this.seated ? -this.rig.position.y : 0;
  }

  /**
   * Eats, seated, from a dish `table` over the floor: one hand holds it and the other goes from it, at `bite` 0, up to
   * the mouth, at 1.
   */
  dine(table: number, bite: number): void {
    const { head, arm_l, arm_r } = this.parts;
    const shoulder = SHOULDER + this.rig.position.y;
    const rim = table + 0.1 - shoulder;
    const mouth = MOUTH[0] + HIP - SHOULDER;
    const [left, leftElbow] = reach(ARM, rim, AT_DISH, -1);
    const [right, rightElbow] = reach(ARM, lerp(rim + 0.12, mouth, bite), lerp(AT_DISH, MOUTH[1], bite), -1);
    arm_l.rotation.set(left, 0, -0.28);
    arm_r.rotation.set(right, 0, 0.2 + bite * 0.25);
    this.folds.arm_l(leftElbow);
    this.folds.arm_r(rightElbow);
    head.rotation.x = 0.3 - bite * 0.16;
    this.chopsticks.visible = true;
    this.chopsticks.position.set(0, -ARM[0] - ARM[1] * Math.cos(rightElbow), -ARM[1] * Math.sin(rightElbow));
    this.chopsticks.rotation.x = lerp(...POINT, bite) - right;
  }

  stand(): void {
    if (!this.seated) return;
    this.chopsticks.visible = false;
    this.seated = false;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.animate(0);
  }

  teleport(x: number, z: number, yaw: number, places: Ground, sheet: number | null = null): void {
    this.stand();
    this.carrier = null;
    const at = places.findFree(x, z, sheet, this.radius);
    this.sheet = at.sheet;
    this.ground = places.floor(at.sheet, at.x, at.z);
    this.position.set(at.x, this.ground, at.z);
    this.yaw = yaw;
    this.vx = this.vz = this.vy = this.speed = this.hop = this.aside = this.stray = 0;
    this.gait = 1;
    this.rig.rotation.x = 0;
    // a bike comes along
    if (this.ride) Object.assign(this.ride, { yaw, speed: 0, lean: 0 });
    this.sync();
  }

  /**
   * `heading` is the camera yaw that input is relative to. `locked` keeps the character facing that way, stepping
   * sideways and backwards; otherwise they turn to where they go. A bike follows a locked view, and is steered by
   * `intent.x` alone under a free one.
   */
  update(dt: number, intent: MoveIntent, heading: number, locked: boolean, places: Ground): void {
    if (this.ride) return this.cycle(dt, this.ride, intent, heading, locked, places);
    const { carrier } = this;
    /** The yaw of the frame walked in: all below is of that frame until the end. */
    const frame = carrier?.yaw ?? 0;
    if (this.seated) return this.sync();
    if (carrier) {
      heading -= frame;
      this.yaw = this.facing;
    }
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

    const moved = carrier ? carrier.walk(this.vx * dt, this.vz * dt) : this.go(this.vx * dt, this.vz * dt, places);
    this.speed = dt > 0 ? moved / dt : 0;

    // the feet stay on the floor, up and down stairs; the small jump between two places is taken as a quick step
    const most = (this.speed + 2) * dt;
    this.ground += clamp((carrier?.floor ?? places.floor(this.sheet, this.position.x, this.position.z)) - this.ground, -most, most);

    if (intent.jump && this.hop === 0) this.vy = HOP_SPEED;
    if (this.vy !== 0 || this.hop > 0) {
      this.vy -= GRAVITY * dt;
      this.hop += this.vy * dt;
      // a hop in a car stops short of its ceiling
      if (carrier && this.hop > carrier.headroom - HEIGHT) [this.hop, this.vy] = [carrier.headroom - HEIGHT, Math.min(this.vy, 0)];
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
    if (carrier) {
      this.facing = this.yaw;
      this.yaw += frame;
    }
    this.sync();
  }

  private cycle(dt: number, ride: Ride, intent: MoveIntent, heading: number, locked: boolean, places: Ground): void {
    const metres = ride.update(dt, intent, locked ? heading : null);
    const [fx, fz] = forwardFromYaw(ride.yaw);
    const moved = this.go(fx * metres, fz * metres, places);
    if (metres !== 0) ride.held(moved / Math.abs(metres));
    this.speed = dt > 0 ? moved / dt : 0;
    this.ground = places.floor(this.sheet, this.position.x, this.position.z);
    this.position.y = this.ground;
    this.yaw = ride.yaw;
    // whoever gets off turns to a locked view from here
    this.aside = angleDelta(heading, this.yaw);
    this.pedal();
    this.sync();
  }

  /** Sits the character on a seat of the train, hands in the lap. */
  private pose(): void {
    const { body, head, arm_l, arm_r, leg_l, leg_r } = this.parts;
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.set(0, SEAT - HIP, 0);
    for (const [leg, side] of [
      [leg_l, 1],
      [leg_r, -1],
    ] as const) {
      leg.rotation.set(-Math.PI / 2 + 0.04, 0, side * 0.03, 'YXZ');
    }
    this.folds.leg_l(Math.PI / 2 - 0.04);
    this.folds.leg_r(Math.PI / 2 - 0.04);
    for (const [arm, side] of [
      [arm_l, 1],
      [arm_r, -1],
    ] as const) {
      arm.rotation.x = -0.35;
      arm.rotation.z = -side * 0.08;
    }
    this.folds.arm_l(-0.85);
    this.folds.arm_r(-0.85);
    body.rotation.y = head.rotation.y = head.rotation.x = 0;
  }

  /** Sits the character on the bike, hands on the bar and feet on the pedals. */
  private pedal(): void {
    const { body, head, arm_l, arm_r, leg_l, leg_r } = this.parts;
    const cos = Math.cos(LEAN);
    const sin = Math.sin(LEAN);
    this.rig.rotation.set(LEAN, 0, 0);
    // leaning turns the whole figure about its feet: put the hips back on the saddle
    this.rig.position.set(0, SADDLE[0] - HIP * cos, SADDLE[1] - HIP * sin);
    /** What is at (y, z) in the bike's frame, from a joint at that height of the figure. */
    const from = (joint: number, y: number, z: number): [number, number] => {
      const [dy, dz] = [y - this.rig.position.y, z - this.rig.position.z];
      return [dy * cos + dz * sin - joint, dz * cos - dy * sin];
    };
    const [arm, elbow] = reach(ARM, ...from(SHOULDER, ...GRIP), -1);
    for (const [part, side] of [
      [arm_l, 1],
      [arm_r, -1],
    ] as const) {
      part.rotation.x = arm;
      part.rotation.z = side * 0.02;
    }
    this.folds.arm_l(elbow);
    this.folds.arm_r(elbow);
    const turn = this.ride?.crank ?? 0;
    // the ankle is over and behind the pedal, which is under the ball of the foot
    const foot = (angle: number): [number, number] =>
      reach(LEG, ...from(HIP, CRANK[0] - Math.sin(angle) * PEDAL + 0.1, CRANK[1] + Math.cos(angle) * PEDAL - 0.07), 1);
    const [left, leftKnee] = foot(turn);
    const [right, rightKnee] = foot(turn + Math.PI);
    leg_l.rotation.x = left;
    leg_r.rotation.x = right;
    this.folds.leg_l(leftKnee);
    this.folds.leg_r(rightKnee);
    body.rotation.y = head.rotation.y = leg_l.rotation.y = leg_r.rotation.y = 0;
    head.rotation.x = -LEAN * 0.8;
  }

  /**
   * Lets a shop's light, or that of the room one is in, take over from the sky and give way again outside. It goes over what the station
   * has made of `indoor` and `room`, so it comes after those each frame.
   */
  shopLight(dt: number, inside: boolean, light = SHOP_LIGHT): void {
    // aboard a train it is the car's own light, by day and by night
    if (this.carrier) {
      this.indoor.value = 1;
      this.room.value.copy(CAR_LIGHT);
      return;
    }
    this.shop = damp(this.shop, inside ? 1 : 0, 6, dt);
    this.indoor.value = Math.max(this.indoor.value, this.shop);
    this.room.value.lerp(light, this.shop);
  }

  /** Changes when either leg reaches the end of its swing, in either direction. */
  get footfall(): number {
    return Math.round(this.phase / Math.PI);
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
    if (!this.carrying) return;
    for (const [arm, side] of [
      [arm_l, 1],
      [arm_r, -1],
    ] as const) {
      arm.rotation.x = -0.42 + breathe;
      arm.rotation.z = side * 0.1;
    }
    body.rotation.y = 0;
    this.folds.arm_l(-1);
    this.folds.arm_r(-1);
  }

  /** Moves out of the way by (dx, dz), sliding along walls. */
  push(dx: number, dz: number, places: Ground): void {
    this.go(dx, dz, places);
    this.sync();
  }

  /** Walks by (dx, dz) as far as the walls allow, from place to place. Returns the metres covered. */
  private go(dx: number, dz: number, places: Ground): number {
    const { x, z } = this.position;
    const after = places.move({ x, z, sheet: this.sheet }, dx, dz, this.radius);
    this.sheet = after.sheet;
    this.position.x = after.x;
    this.position.z = after.z;
    return Math.hypot(after.x - x, after.z - z);
  }

  private sync(): void {
    const { carrier } = this;
    if (carrier) {
      const { x, z } = carrier.where();
      this.ground = carrier.floor;
      this.position.set(x, this.ground + this.hop, z);
      this.yaw = this.facing + carrier.yaw;
    }
    this.indoor.value = clamp((-this.ground - 0.4) / 1.6, 0, 1);
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw + Math.PI;
    this.object.rotation.z = this.ride?.lean ?? 0;
  }
}

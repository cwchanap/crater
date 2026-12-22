/** Instanced pedestrians on the walk lines around the player, recycled as the player moves. */
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { CollisionWorld, Point } from './collision';
import { angleDelta, clamp, damp, mulberry32, yawFromDirection } from './math';
import { flattenModel } from './props';
import { patchMaterial, type SharedUniforms } from './shading';

const VARIANTS = ['person_a', 'person_b', 'person_c', 'person_d'];
/** Coats and tops: mostly Tokyo's blacks, navies and beiges with the odd bright one. */
const CLOTHES = [0x17181c, 0x20263a, 0x3a3d44, 0x8d8a85, 0xd9d4c8, 0x9c8566, 0x5b2a2e, 0x2f4a3c, 0xb5352d, 0xd7a02a, 0x4d6f9b, 0xc98a9a];
const TROUSERS = [0x1b1d23, 0x262a36, 0x3a3d44, 0x2b2726, 0x44546f, 0x6a7690, 0x8a795c];
const RANGE = 125;
const DRAW_RADIUS = 0.28;
/** Room between people where they appear, on open pavement and in the narrowest alleys. */
const SPACING = 2.8;
const ALLEY_SPACING = 6;
/** Walkers who drift closer than this step apart. */
const ELBOW_ROOM = 1.3;

interface Walker {
  /** Null while there is nowhere uncrowded to put them. */
  walk: number[] | null;
  /** Point index the current segment starts at, and which way along the line we go. */
  at: number;
  dir: 1 | -1;
  s: number;
  speed: number;
  side: number;
  x: number;
  z: number;
  yaw: number;
  phase: number;
  pace: number;
  /** Displacement from stepping around the player and each other. */
  dx: number;
  dz: number;
  /** Height relative to the model, and metres walked per gait cycle. */
  size: number;
  stride: number;
  variant: number;
  slot: number;
}

interface SpawnPoint {
  walk: number[];
  at: number;
  /** Metres along the segment. */
  s: number;
  x: number;
  z: number;
  /** 0 in a narrow alley .. 1 on open pavement. */
  room: number;
}

export interface Viewer {
  x: number;
  z: number;
  /** Horizontal view direction and the cosine of half the field of view, to spawn unseen. */
  fx: number;
  fz: number;
  cosHalf: number;
}

const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * How much of a pedestrian at (x, z) to draw: nothing close to the lens or on the line of sight from
 * it to the player, fading in just outside.
 */
export function visibility(x: number, z: number, lens: Point, player: Point): number {
  const near = smooth(2.2, 2.9, Math.hypot(x - lens.x, z - lens.z));
  const dx = player.x - lens.x;
  const dz = player.z - lens.z;
  const reach = Math.hypot(dx, dz) || 1;
  const depth = ((x - lens.x) * dx + (z - lens.z) * dz) / reach;
  if (depth <= 0) return near;
  const beside = smooth(0.7, 1.2, Math.abs((x - lens.x) * dz - (z - lens.z) * dx) / reach);
  // someone level with the player, or further off, hides nothing
  const beyond = smooth(reach - 1, reach - 0.4, depth);
  return Math.min(near, Math.max(beside, beyond));
}

/** How open a walk line is at (x, z) heading (ux, uz), from the walls on either side. */
function openness(collision: CollisionWorld, x: number, z: number, ux: number, uz: number): number {
  const probe = 5;
  const wall = (side: number): number => probe * collision.raycast(x, 1, z, x + uz * side, 1, z - ux * side);
  return clamp((wall(probe) + wall(-probe) - 3) / 5, 0, 1);
}

function blobMesh(count: number): InstancedMesh {
  const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -8,
    polygonOffsetUnits: -40,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.55 * smoothstep(0.5, 0.05, length(vUv - 0.5)));
      }
    `,
  });
  const mesh = new InstancedMesh(plane, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

export class Crowd {
  readonly group = new Group();
  private readonly walkers: Walker[] = [];
  private readonly meshes: InstancedMesh[] = [];
  private readonly gaits: InstancedBufferAttribute[] = [];
  private readonly cloths: InstancedBufferAttribute[] = [];
  private readonly trousers: InstancedBufferAttribute[] = [];
  private readonly blobs: InstancedMesh;
  private readonly points: SpawnPoint[] = [];
  private nearby: SpawnPoint[] = [];
  private nearbyFrom = { x: Infinity, z: Infinity };
  private readonly random = mulberry32(2024);
  private populated = false;

  constructor(
    models: Object3D,
    walks: readonly number[][],
    private readonly collision: CollisionWorld,
    uniforms: SharedUniforms,
    count: number,
  ) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    patchMaterial(material, uniforms, {
      key: 'pedestrian',
      // aRig is props.glb's (limb, clothing): limbs 1-2 are the arms and 3-4 the legs, clothing 1 is
      // the top and 2 the trousers, 0 keeps the model's colour
      vertexPars: /* glsl */ `
        attribute vec2 aRig;
        attribute vec3 aCloth;
        attribute vec3 aTrousers;
        attribute vec3 aGait;
        varying float vShown;
      `,
      displace: /* glsl */ `
        vShown = aGait.z;
        if (aRig.y > 0.5) vColor.rgb = aRig.y < 1.5 ? aCloth : aTrousers;
        float swing = sin(aGait.x) * aGait.y;
        if (aRig.x > 0.5) {
          float angle = aRig.x < 1.5 ? -0.7 * swing : aRig.x < 2.5 ? 0.7 * swing : aRig.x < 3.5 ? swing : -swing;
          float pivot = aRig.x < 2.5 ? 1.42 : 0.9;
          vec2 q = vec2(transformed.y - pivot, transformed.z);
          transformed.y = pivot + q.x * cos(angle) - q.y * sin(angle);
          transformed.z = q.x * sin(angle) + q.y * cos(angle);
        }
        transformed.y += abs(cos(aGait.x)) * 0.06 * aGait.y;
      `,
      fragmentPars: 'varying float vShown;',
      after: {
        // a screen-door fade needs no sorting
        clipping_planes_fragment: 'if (hash21(gl_FragCoord.xy) >= vShown) discard;',
        emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.0 + 0.08, 1.3) * uNight;
        `,
      },
    });

    const present = VARIANTS.filter((name) => models.getObjectByName(name));
    present.forEach((name, variant) => {
      const parts = flattenModel(models.getObjectByName(name) as Object3D);
      const geometry = parts.lit as BufferGeometry;
      geometry.setAttribute('aRig', geometry.getAttribute('uv'));
      geometry.deleteAttribute('uv');
      const capacity = Math.ceil(count / present.length);
      const perInstance = (): InstancedBufferAttribute =>
        new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
      const gait = perInstance();
      const cloth = perInstance();
      const trousers = perInstance();
      geometry.setAttribute('aGait', gait);
      geometry.setAttribute('aCloth', cloth);
      geometry.setAttribute('aTrousers', trousers);
      const mesh = new InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes[variant] = mesh;
      this.gaits[variant] = gait;
      this.cloths[variant] = cloth;
      this.trousers[variant] = trousers;
      this.group.add(mesh);
    });

    for (const walk of walks) {
      for (let at = 0; at + 3 < walk.length; at += 2) {
        const length = Math.hypot(walk[at + 2] - walk[at], walk[at + 3] - walk[at + 1]);
        const ux = (walk[at + 2] - walk[at]) / length;
        const uz = (walk[at + 3] - walk[at + 1]) / length;
        for (let along = 0; along < length; along += 2.5) {
          const x = walk[at] + ux * along;
          const z = walk[at + 1] + uz * along;
          this.points.push({ walk, at, s: along, x, z, room: openness(collision, x, z, ux, uz) });
        }
      }
    }

    if (this.meshes.length && this.points.length) {
      for (let i = 0; i < count; i++) {
        const variant = i % this.meshes.length;
        const slot = this.meshes[variant].count++;
        this.walkers.push({
          walk: null, at: 0, dir: 1, s: 0, speed: 1.2, side: 0, x: 0, z: 0, yaw: 0,
          phase: 0, pace: 1, dx: 0, dz: 0, size: 1, stride: 1.35, variant, slot,
        });
      }
    }
    this.blobs = blobMesh(this.walkers.length + 1);
    this.group.add(this.blobs);
  }

  /** Forget everyone, so the next update fills the streets around the new position. */
  reset(): void {
    this.populated = false;
  }

  private spawn(w: Walker, view: Viewer, anywhere: boolean): void {
    const list = this.nearby;
    w.walk = null;
    for (let attempt = 0; list.length && attempt < 14; attempt++) {
      const p = list[Math.floor(this.random() * list.length)];
      const distance = Math.hypot(p.x - view.x, p.z - view.z);
      // favour the neighbourhood of the player so the street feels busy, but keep alleys quiet
      if (this.random() > (0.15 + 0.85 * p.room) / (1 + distance / 35)) continue;
      if (distance < 6) continue;
      const ahead = ((p.x - view.x) * view.fx + (p.z - view.z) * view.fz) / distance;
      // the opening view is left clear; later on nobody appears where they would be seen to
      if (anywhere ? distance < 14 && ahead > view.cosHalf : distance <= 75 && (distance <= 12 || ahead >= view.cosHalf)) continue;
      const dir = this.random() < 0.5 ? 1 : -1;
      const side = (this.random() - 0.5) * 2.6 * p.room;
      const dx = p.walk[p.at + 2] - p.walk[p.at];
      const dz = p.walk[p.at + 3] - p.walk[p.at + 1];
      const length = Math.hypot(dx, dz);
      const x = p.x + ((dz * dir) / length) * side;
      const z = p.z - ((dx * dir) / length) * side;
      const spacing = ALLEY_SPACING + (SPACING - ALLEY_SPACING) * p.room;
      if (this.walkers.some((other) => other.walk && Math.hypot(other.x - x, other.z - z) < spacing)) continue;

      w.walk = p.walk;
      w.dir = dir;
      w.at = dir === 1 ? p.at : p.at + 2;
      w.s = dir === 1 ? p.s : length - p.s;
      w.x = x;
      w.z = z;
      w.side = side;
      w.speed = 0.75 + this.random() * 0.9;
      w.size = 0.9 + this.random() * 0.17;
      w.stride = w.size * (1.2 + this.random() * 0.3);
      w.phase = this.random() * Math.PI * 2;
      w.dx = w.dz = 0;
      w.pace = 1;
      w.yaw = NaN;
      this.dress(this.cloths[w.variant], w.slot, CLOTHES);
      this.dress(this.trousers[w.variant], w.slot, TROUSERS);
      return;
    }
  }

  private dress(attribute: InstancedBufferAttribute, slot: number, colors: readonly number[]): void {
    const color = new Color(colors[Math.floor(this.random() * colors.length)]);
    attribute.setXYZ(slot, color.r, color.g, color.b);
    attribute.needsUpdate = true;
  }

  /** Advances one walker along `walk`, stepping round the player. */
  private advance(w: Walker, walk: number[], dt: number, player: Vector3): [ux: number, uz: number] {
    let ax = walk[w.at];
    let az = walk[w.at + 1];
    let next = w.at + 2 * w.dir;
    let bx = walk[next];
    let bz = walk[next + 1];
    let length = Math.hypot(bx - ax, bz - az);
    w.s += w.speed * w.pace * dt;
    if (w.s > length) {
      w.s -= length;
      w.at = next;
      if (w.at + 2 * w.dir < 0 || w.at + 2 * w.dir + 1 >= walk.length) w.dir = w.dir === 1 ? -1 : 1;
      ax = walk[w.at];
      az = walk[w.at + 1];
      next = w.at + 2 * w.dir;
      bx = walk[next];
      bz = walk[next + 1];
      length = Math.hypot(bx - ax, bz - az);
      w.s = Math.min(w.s, length);
    }
    const ux = length > 0 ? (bx - ax) / length : 0;
    const uz = length > 0 ? (bz - az) / length : 1;
    let x = ax + ux * w.s + uz * w.side + w.dx;
    let z = az + uz * w.s - ux * w.side + w.dz;

    // step round the player on whichever side they are already on, without stopping
    const rx = x - player.x;
    const rz = z - player.z;
    const gap = Math.hypot(rx, rz);
    let pace = 1;
    if (gap < 2.4 && rx * ux + rz * uz < 0.5) {
      const across = rx * uz - rz * ux;
      const short = 0.9 - Math.abs(across);
      if (short > 0) {
        const step = (across < 0 ? -1 : 1) * Math.min(short, dt * 1.6);
        w.dx += uz * step;
        w.dz -= ux * step;
        if (gap < 1.4) pace = 0.6;
      }
    } else if (gap > 1.6) {
      w.dx = damp(w.dx, 0, 0.8, dt);
      w.dz = damp(w.dz, 0, 0.8, dt);
    }
    // and never overlap them
    if (gap < 0.7) {
      const push = (0.7 - gap) / Math.max(gap, 0.05);
      w.dx += rx * push;
      w.dz += rz * push;
    }
    w.pace = damp(w.pace, pace, 8, dt);
    if (this.collision.isInside(x, z)) {
      x = ax + ux * w.s;
      z = az + uz * w.s;
      w.side = w.dx = w.dz = 0;
    }
    const moved = Math.hypot(x - w.x, z - w.z);
    w.x = x;
    w.z = z;
    w.phase += (Math.min(moved, 3 * dt) / w.stride) * Math.PI * 2;
    return [ux, uz];
  }

  /** Those who have drifted together ease apart, so the crowd does not collect into knots. */
  private separate(dt: number): void {
    const step = dt * 0.8;
    for (let i = 0; i < this.walkers.length; i++) {
      const a = this.walkers[i];
      if (!a.walk) continue;
      for (let j = i + 1; j < this.walkers.length; j++) {
        const b = this.walkers[j];
        const x = b.x - a.x;
        const z = b.z - a.z;
        if (!b.walk || Math.abs(x) >= ELBOW_ROOM || Math.abs(z) >= ELBOW_ROOM) continue;
        const gap = Math.hypot(x, z);
        if (gap >= ELBOW_ROOM) continue;
        // away from each other, and a little round, so people meeting head on can get past
        const nx = gap > 1e-3 ? x / gap : 1;
        const nz = gap > 1e-3 ? z / gap : 0;
        const px = (nx - nz) * step;
        const pz = (nz + nx) * step;
        a.dx -= px;
        a.dz -= pz;
        b.dx += px;
        b.dz += pz;
      }
    }
  }

  update(dt: number, view: Viewer, player: Vector3, playerVisible: boolean): void {
    if (Math.hypot(view.x - this.nearbyFrom.x, view.z - this.nearbyFrom.z) > 15) {
      this.nearbyFrom = { x: view.x, z: view.z };
      this.nearby = this.points.filter((p) => Math.hypot(p.x - view.x, p.z - view.z) < RANGE - 15);
    }
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const scale = new Vector3();
    const anywhere = !this.populated;
    if (anywhere) for (const w of this.walkers) w.walk = null;

    this.walkers.forEach((w, index) => {
      // those left without a place try again about once a second
      const gone = w.walk ? Math.hypot(w.x - view.x, w.z - view.z) > RANGE : this.random() < dt;
      if (anywhere || gone) this.spawn(w, view, anywhere);
      let shown = 0;
      if (w.walk) {
        const [ux, uz] = this.advance(w, w.walk, dt, player);
        const heading = yawFromDirection(ux, uz);
        w.yaw = Number.isNaN(w.yaw) ? heading : w.yaw + angleDelta(w.yaw, heading) * (1 - Math.exp(-6 * dt));
        shown = visibility(w.x, w.z, view, player);
        this.gaits[w.variant].setXYZ(w.slot, w.phase, 0.55 * clamp((w.speed * w.pace) / 1.2, 0, 1), shown);
        rotation.setFromAxisAngle(up, w.yaw + Math.PI);
      }
      // a zero scale also takes away the shadow of someone faded right out
      const drawn = shown > 0.02 ? w.size : 0;
      this.meshes[w.variant].setMatrixAt(w.slot, matrix.compose(at.set(w.x, 0, w.z), rotation, scale.setScalar(drawn)));
      const blob = drawn * shown * DRAW_RADIUS * 3;
      this.blobs.setMatrixAt(index, matrix.compose(at.set(w.x, 0.07, w.z), rotation.identity(), scale.set(blob, 1, blob)));
    });
    this.separate(dt);

    at.set(player.x, 0.07, player.z);
    const size = playerVisible ? DRAW_RADIUS * 3.4 * Math.max(0.5, 1 - player.y * 0.5) : 0;
    this.blobs.setMatrixAt(this.walkers.length, matrix.compose(at, rotation.identity(), scale.set(size, 1, size)));
    this.blobs.instanceMatrix.needsUpdate = true;
    for (let v = 0; v < this.meshes.length; v++) {
      this.meshes[v].instanceMatrix.needsUpdate = true;
      this.gaits[v].needsUpdate = true;
    }
    this.populated = true;
  }
}

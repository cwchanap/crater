/** Instanced pedestrians on the walk lines around the player, recycled as the player moves. */
import {
  BufferAttribute,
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
import type { CollisionWorld } from './collision';
import { angleDelta, clamp, damp, mulberry32, yawFromDirection } from './math';
import { flattenModel } from './props';
import { patchMaterial, type SharedUniforms } from './shading';

const VARIANTS = ['person_a', 'person_b', 'person_c', 'person_d'];
/** Coats and tops: mostly Tokyo's blacks, navies and beiges with the odd bright one. */
const CLOTHES = [0x17181c, 0x20263a, 0x3a3d44, 0x8d8a85, 0xd9d4c8, 0x9c8566, 0x5b2a2e, 0x2f4a3c, 0xb5352d, 0xd7a02a, 0x4d6f9b, 0xc98a9a];
const RANGE = 125;
const DRAW_RADIUS = 0.28;

interface Walker {
  walk: number[];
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
  /** Displacement from stepping around the player. */
  dx: number;
  dz: number;
  variant: number;
  slot: number;
}

interface SpawnPoint {
  walk: number[];
  at: number;
  x: number;
  z: number;
}

export interface Viewer {
  x: number;
  z: number;
  /** Horizontal view direction and the cosine of half the field of view, to spawn unseen. */
  fx: number;
  fz: number;
  cosHalf: number;
}

/** Adds per-vertex limb ids and marks the upper garment so each pedestrian can be dressed differently. */
function rigPerson(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const count = position.count;
  const skin = (i: number): boolean => color.getX(i) > 0.5 && color.getY(i) > 0.25 && color.getZ(i) < 0.45;
  const keyOf = (i: number): string => `${color.getX(i).toFixed(3)},${color.getY(i).toFixed(3)},${color.getZ(i).toFixed(3)}`;

  const chest = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const y = position.getY(i);
    if (y > 1.1 && y < 1.45 && !skin(i)) chest.set(keyOf(i), (chest.get(keyOf(i)) ?? 0) + 1);
  }
  const garment = [...chest].sort((a, b) => b[1] - a[1])[0]?.[0];

  const part = new Float32Array(count);
  const tint = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const arm = Math.abs(x) > 0.19 && y > 0.68 && y < 1.5;
    if (arm) part[i] = x > 0 ? 3 : 4;
    else if (y < 0.9 && !skin(i)) part[i] = x > 0 ? 1 : 2;
    tint[i] = keyOf(i) === garment ? 1 : 0;
  }
  geometry.setAttribute('aPart', new BufferAttribute(part, 1));
  geometry.setAttribute('aTint', new BufferAttribute(tint, 1));
  return geometry;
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
      vertexPars: /* glsl */ `
        attribute float aPart;
        attribute float aTint;
        attribute vec3 aCloth;
        attribute vec2 aGait;
      `,
      displace: /* glsl */ `
        vColor.rgb = mix(vColor.rgb, aCloth, aTint);
        float swing = sin(aGait.x) * aGait.y;
        if (aPart > 0.5) {
          float angle = aPart < 1.5 ? swing : aPart < 2.5 ? -swing : aPart < 3.5 ? -0.7 * swing : 0.7 * swing;
          float pivot = aPart < 2.5 ? 0.9 : 1.42;
          vec2 q = vec2(transformed.y - pivot, transformed.z);
          transformed.y = pivot + q.x * cos(angle) - q.y * sin(angle);
          transformed.z = q.x * sin(angle) + q.y * cos(angle);
        }
        transformed.y += abs(cos(aGait.x)) * 0.06 * aGait.y;
      `,
      after: {
        emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * (glowAt(vWorld.xz) * 2.0 + 0.08) * uNight;
        `,
      },
    });

    const present = VARIANTS.filter((name) => models.getObjectByName(name));
    present.forEach((name, variant) => {
      const parts = flattenModel(models.getObjectByName(name) as Object3D);
      const geometry = rigPerson(parts.lit as BufferGeometry);
      const capacity = Math.ceil(count / present.length);
      const gait = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(DynamicDrawUsage);
      const cloth = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
      geometry.setAttribute('aGait', gait);
      geometry.setAttribute('aCloth', cloth);
      const mesh = new InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes[variant] = mesh;
      this.gaits[variant] = gait;
      this.cloths[variant] = cloth;
      this.group.add(mesh);
    });

    for (const walk of walks) {
      for (let at = 0; at + 3 < walk.length; at += 2) {
        const length = Math.hypot(walk[at + 2] - walk[at], walk[at + 3] - walk[at + 1]);
        for (let s = 0; s < length; s += 5) {
          const t = s / length;
          this.points.push({ walk, at, x: walk[at] + (walk[at + 2] - walk[at]) * t, z: walk[at + 1] + (walk[at + 3] - walk[at + 1]) * t });
        }
      }
    }

    if (this.meshes.length && this.points.length) {
      for (let i = 0; i < count; i++) {
        const variant = i % this.meshes.length;
        const slot = this.meshes[variant].count++;
        this.walkers.push({
          walk: this.points[0].walk, at: 0, dir: 1, s: 0, speed: 1.2, side: 0, x: 0, z: 0, yaw: 0,
          phase: 0, pace: 1, dx: 0, dz: 0, variant, slot,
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
    if (!list.length) {
      w.x = w.z = 1e5;
      return;
    }
    let chosen = list[0];
    for (let attempt = 0; attempt < 14; attempt++) {
      const p = list[Math.floor(this.random() * list.length)];
      const distance = Math.hypot(p.x - view.x, p.z - view.z);
      chosen = p;
      // favour the neighbourhood of the player so the street around them feels busy
      if (this.random() > 1 / (1 + distance / 35)) continue;
      if (distance < 3) continue;
      if (anywhere) break;
      const ahead = ((p.x - view.x) * view.fx + (p.z - view.z) * view.fz) / Math.max(distance, 1e-3);
      if (distance > 75 || (distance > 12 && ahead < view.cosHalf)) break;
    }
    w.walk = chosen.walk;
    w.at = chosen.at;
    w.dir = this.random() < 0.5 ? 1 : -1;
    const length = Math.hypot(w.walk[w.at + 2] - w.walk[w.at], w.walk[w.at + 3] - w.walk[w.at + 1]);
    w.s = this.random() * length;
    if (w.dir === -1) w.at += 2;
    w.speed = 0.85 + this.random() * 0.75;
    w.side = (this.random() - 0.5) * 2.6;
    w.phase = this.random() * Math.PI * 2;
    w.dx = w.dz = 0;
    w.pace = 1;
    w.yaw = NaN;
    const color = new Color(CLOTHES[Math.floor(this.random() * CLOTHES.length)]);
    this.cloths[w.variant].setXYZ(w.slot, color.r, color.g, color.b);
    this.cloths[w.variant].needsUpdate = true;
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
    const one = new Vector3(1, 1, 1);
    const none = new Vector3(0, 0, 0);
    const blob = new Vector3(DRAW_RADIUS * 3, 1, DRAW_RADIUS * 3);
    const anywhere = !this.populated;

    this.walkers.forEach((w, index) => {
      if (anywhere || Math.hypot(w.x - view.x, w.z - view.z) > RANGE) this.spawn(w, view, anywhere);

      let ax = w.walk[w.at];
      let az = w.walk[w.at + 1];
      let next = w.at + 2 * w.dir;
      let bx = w.walk[next];
      let bz = w.walk[next + 1];
      let length = Math.hypot(bx - ax, bz - az);
      w.s += w.speed * w.pace * dt;
      if (w.s > length) {
        w.s -= length;
        w.at = next;
        if (w.at + 2 * w.dir < 0 || w.at + 2 * w.dir + 1 >= w.walk.length) w.dir = w.dir === 1 ? -1 : 1;
        ax = w.walk[w.at];
        az = w.walk[w.at + 1];
        next = w.at + 2 * w.dir;
        bx = w.walk[next];
        bz = w.walk[next + 1];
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
      const heading = yawFromDirection(ux, uz);
      w.yaw = Number.isNaN(w.yaw) ? heading : w.yaw + angleDelta(w.yaw, heading) * (1 - Math.exp(-6 * dt));
      w.phase += (Math.min(moved, 3 * dt) / 1.35) * Math.PI * 2;

      this.gaits[w.variant].setXY(w.slot, w.phase, 0.55 * clamp((w.speed * w.pace) / 1.2, 0, 1));
      rotation.setFromAxisAngle(up, w.yaw + Math.PI);
      // nobody gets to fill the screen by standing in the lens, or just in front of it hiding the player
      const toLens = Math.hypot(x - view.x, z - view.z);
      const inLens = toLens < 1.5 || (toLens < 3 && toLens < Math.hypot(player.x - view.x, player.z - view.z) - 0.6);
      this.meshes[w.variant].setMatrixAt(w.slot, matrix.compose(at.set(x, 0, z), rotation, inLens ? none : one));
      this.blobs.setMatrixAt(index, matrix.compose(at.set(x, 0.07, z), rotation.identity(), blob));
    });

    at.set(player.x, 0.07, player.z);
    const size = playerVisible ? DRAW_RADIUS * 3.4 * Math.max(0.5, 1 - player.y * 0.5) : 0;
    this.blobs.setMatrixAt(this.walkers.length, matrix.compose(at, rotation.identity(), blob.set(size, 1, size)));
    this.blobs.instanceMatrix.needsUpdate = true;
    for (let v = 0; v < this.meshes.length; v++) {
      this.meshes[v].instanceMatrix.needsUpdate = true;
      this.gaits[v].needsUpdate = true;
    }
    this.populated = true;
  }
}

/** Draws the pedestrians of walkers.ts, instanced. */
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
import { clamp, mulberry32 } from './math';
import { flattenModel } from './props';
import { patchMaterial, type SharedUniforms } from './shading';
import { Walkers, type Viewer } from './walkers';

const VARIANTS = ['person_a', 'person_b', 'person_c', 'person_d'];
/** Coats and tops: mostly Tokyo's blacks, navies and beiges with the odd bright one. */
const CLOTHES = [0x17181c, 0x20263a, 0x3a3d44, 0x8d8a85, 0xd9d4c8, 0x9c8566, 0x5b2a2e, 0x2f4a3c, 0xb5352d, 0xd7a02a, 0x4d6f9b, 0xc98a9a];
const TROUSERS = [0x1b1d23, 0x262a36, 0x3a3d44, 0x2b2726, 0x44546f, 0x6a7690, 0x8a795c];
const DRAW_RADIUS = 0.28;

const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * How much of a pedestrian at (x, z) to draw: nothing close to the lens or on the line of sight from
 * it to the player, fading in just outside. In first person the lens is the player's eyes, which
 * people walk right up to, so they only go when about to fill the screen.
 */
export function visibility(x: number, z: number, lens: Point, player: Point, firstPerson = false): number {
  const distance = Math.hypot(x - lens.x, z - lens.z);
  const near = firstPerson ? smooth(0.6, 0.9, distance) : smooth(2.2, 2.9, distance);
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
  private readonly walkers: Walkers;
  private readonly meshes: InstancedMesh[] = [];
  private readonly gaits: InstancedBufferAttribute[] = [];
  private readonly cloths: InstancedBufferAttribute[] = [];
  private readonly trousers: InstancedBufferAttribute[] = [];
  private readonly blobs: InstancedMesh;
  private readonly random = mulberry32(2024);

  constructor(
    models: Object3D,
    walks: readonly number[][],
    collision: CollisionWorld,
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

    const variants = this.meshes.length;
    this.walkers = new Walkers(walks, collision, variants ? count : 0, (index) => {
      this.dress(this.cloths[index % variants], Math.floor(index / variants), CLOTHES);
      this.dress(this.trousers[index % variants], Math.floor(index / variants), TROUSERS);
    });
    // walker i is instance i / variants of the mesh i % variants
    this.walkers.list.forEach((_, index) => this.meshes[index % variants].count++);
    this.blobs = blobMesh(this.walkers.list.length + 1);
    this.group.add(this.blobs);
  }

  /** Forget everyone, so the next update fills the streets around the new position. */
  reset(): void {
    this.walkers.reset();
  }

  private dress(attribute: InstancedBufferAttribute, slot: number, colors: readonly number[]): void {
    const color = new Color(colors[Math.floor(this.random() * colors.length)]);
    attribute.setXYZ(slot, color.r, color.g, color.b);
    attribute.needsUpdate = true;
  }

  update(dt: number, view: Viewer, player: Vector3, firstPerson: boolean): void {
    this.walkers.update(dt, view, player);
    const variants = this.meshes.length;
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const scale = new Vector3();

    this.walkers.list.forEach((w, index) => {
      const variant = index % variants;
      const slot = Math.floor(index / variants);
      let shown = 0;
      if (w.walk) {
        shown = visibility(w.x, w.z, view, player, firstPerson);
        this.gaits[variant].setXYZ(slot, w.phase, 0.55 * clamp((w.speed * w.pace) / 1.2, 0, 1), shown);
        rotation.setFromAxisAngle(up, w.yaw + Math.PI);
      }
      // a zero scale also takes away the shadow of someone faded right out
      const drawn = shown > 0.02 ? w.size : 0;
      this.meshes[variant].setMatrixAt(slot, matrix.compose(at.set(w.x, 0, w.z), rotation, scale.setScalar(drawn)));
      const blob = drawn * shown * DRAW_RADIUS * 3;
      this.blobs.setMatrixAt(index, matrix.compose(at.set(w.x, 0.07, w.z), rotation.identity(), scale.set(blob, 1, blob)));
    });

    at.set(player.x, 0.07, player.z);
    const size = firstPerson ? 0 : DRAW_RADIUS * 3.4 * Math.max(0.5, 1 - player.y * 0.5);
    this.blobs.setMatrixAt(this.walkers.list.length, matrix.compose(at, rotation.identity(), scale.set(size, 1, size)));
    this.blobs.instanceMatrix.needsUpdate = true;
    for (let v = 0; v < variants; v++) {
      this.meshes[v].instanceMatrix.needsUpdate = true;
      this.gaits[v].needsUpdate = true;
    }
  }
}

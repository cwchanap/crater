/** Draws the pedestrians of walkers.ts, instanced. */
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Point } from './collision';
import { clamp, mulberry32, smooth } from './math';
import { flattenModel } from './props';
import type { RoadSurface } from './roadSurface';
import { patchMaterial, ROOM_GLSL, type SharedUniforms } from './shading';
import { Walkers, type Obstacles, type Road, type Viewer } from './walkers';

export const VARIANTS = ['person_a', 'person_b', 'person_c', 'person_d'];
/** Coats and tops: mostly Tokyo's blacks, navies and beiges with the odd bright one. */
const CLOTHES = [0x17181c, 0x20263a, 0x3a3d44, 0x8d8a85, 0xd9d4c8, 0x9c8566, 0x5b2a2e, 0x2f4a3c, 0xb5352d, 0xd7a02a, 0x4d6f9b, 0xc98a9a];
const TROUSERS = [0x1b1d23, 0x262a36, 0x3a3d44, 0x2b2726, 0x44546f, 0x6a7690, 0x8a795c];
/** The office worker wears a suit: jacket and trousers of one dark cloth. */
const SUITS = [0x17181c, 0x20263a, 0x2b2f38, 0x3a3d44, 0x4a4d55];
const DRAW_RADIUS = 0.28;
/** m from the camera within which people are drawn even out of view, so that none pops in as it turns. */
const ALWAYS = 8;

/** Colours for the top and the trousers or skirt of someone of one variant. */
export function outfit(variant: string, random: () => number): [top: number, trousers: number] {
  const pick = (colors: readonly number[]): number => colors[Math.floor(random() * colors.length)];
  if (variant !== 'person_a') return [pick(CLOTHES), pick(TROUSERS)];
  const suit = pick(SUITS);
  return [suit, suit];
}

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

/** Soft round shadows to lie under people's feet, `count` of them at most. */
export function blobMesh(count: number): InstancedMesh {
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

/** For a crowd below ground: the floor under each walk line, and the colour of the lamps overhead. */
export interface Below {
  floor(walk: number[], x: number, z: number): number;
  room: { value: Color };
}

export class Crowd {
  readonly group = new Group();
  readonly walkers: Walkers;
  private readonly meshes: InstancedMesh[] = [];
  private readonly gaits: InstancedBufferAttribute[] = [];
  private readonly cloths: InstancedBufferAttribute[] = [];
  private readonly trousers: InstancedBufferAttribute[] = [];
  private readonly blobs: InstancedMesh;
  private readonly random = mulberry32(2024);
  /** The floor under each walk line, of a crowd that is not at the height of the street. */
  private readonly floorOf?: Below['floor'];
  /** What each walker wears: the top and the trousers or skirt. */
  private readonly outfits: [top: Color, trousers: Color][] = [];
  private readonly drawn: number[] = [];
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly at = new Vector3();
  private readonly scale = new Vector3();
  private readonly up = new Vector3(0, 1, 0);

  constructor(
    models: Object3D,
    walks: readonly number[][],
    collision: Obstacles | ((walk: number[]) => Obstacles),
    uniforms: SharedUniforms,
    count: number,
    /** The traffic and the drawn road of a crowd in the street and how busy its walks are, what is below ground for one
     * that is there, or the floor of one that stands on something higher, under the sky. */
    {
      road,
      surface,
      busy,
      below,
      floor,
    }: { road?: Road; surface?: Pick<RoadSurface, 'covers'>; busy?: readonly number[]; below?: Below; floor?: Below['floor'] },
  ) {
    this.floorOf = below?.floor ?? floor;
    const material = new MeshLambertMaterial({ vertexColors: true, fog: !below });
    patchMaterial(material, below ? { ...uniforms, uRoom: below.room } : uniforms, {
      key: below ? 'pedestrian-room' : 'pedestrian',
      // aRig is props.glb's (limb, clothing): limbs 1-2 are the arms and 3-4 the legs, clothing 1 is
      // the top and 2 the trousers, 0 keeps the model's colour. The joint heights are tools/people.py's.
      vertexPars: /* glsl */ `
        attribute vec2 aRig;
        attribute vec3 aCloth;
        attribute vec3 aTrousers;
        attribute vec3 aGait;
        varying float vShown;
        vec2 turn(vec2 yz, float pivot, float angle) {
          vec2 q = vec2(yz.x - pivot, yz.y);
          return vec2(pivot + q.x * cos(angle) - q.y * sin(angle), q.x * sin(angle) + q.y * cos(angle));
        }
      `,
      displace: /* glsl */ `
        vShown = aGait.z;
        if (aRig.y > 0.5) vColor.rgb = aRig.y < 1.5 ? aCloth : aTrousers;
        float swing = sin(aGait.x) * aGait.y;
        if (aRig.x > 2.5) {
          // a knee folds while its leg swings forwards
          float lift = max(0.0, (aRig.x < 3.5 ? -1.0 : 1.0) * cos(aGait.x));
          float below = 1.0 - smoothstep(0.43, 0.53, transformed.y);
          transformed.yz = turn(transformed.yz, 0.48, lift * aGait.y * 1.4 * below);
        }
        if (aRig.x > 0.5) {
          float angle = aRig.x < 1.5 ? -0.7 * swing : aRig.x < 2.5 ? 0.7 * swing : aRig.x < 3.5 ? swing : -swing;
          // a top on a leg is a long coat's skirt, which the leg only pushes part of the way
          if (aRig.x > 2.5 && aRig.y > 0.5 && aRig.y < 1.5) angle *= 0.55;
          transformed.yz = turn(transformed.yz, aRig.x < 2.5 ? 1.39 : 0.9, angle);
        }
        transformed.y += abs(cos(aGait.x)) * 0.06 * aGait.y;
      `,
      fragmentPars: `varying float vShown;${below ? ROOM_GLSL : ''}`,
      after: {
        // a screen-door fade needs no sorting
        clipping_planes_fragment: 'if (hash21(gl_FragCoord.xy) >= vShown) discard;',
        emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.0 + 0.08, 1.3) * uNight;
        `,
        ...(below && { envmap_fragment: 'outgoingLight = roomLit(diffuseColor.rgb);' }),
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
      this.meshes[variant] = mesh;
      this.gaits[variant] = gait;
      this.cloths[variant] = cloth;
      this.trousers[variant] = trousers;
      this.group.add(mesh);
    });

    const variants = this.meshes.length;
    const dressed = (index: number): void => {
      const [top, trousers] = outfit(present[index % variants], this.random);
      this.outfits[index][0].setHex(top);
      this.outfits[index][1].setHex(trousers);
    };
    this.walkers = new Walkers(walks, collision, variants ? count : 0, dressed, road, surface, busy);
    for (let i = 0; i < this.walkers.list.length; i++) this.outfits.push([new Color(), new Color()]);
    this.blobs = blobMesh(this.walkers.list.length + 1);
    this.group.add(this.blobs);
  }

  /** Forget everyone, so the next update fills the streets around the new position. */
  reset(): void {
    this.walkers.reset();
  }

  /** Gives back what it is drawn with, once it is done with for good. */
  dispose(): void {
    for (const mesh of [...this.meshes, this.blobs]) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
  }

  /**
   * `ground` is the floor under the player, whose shadow blob this crowd then draws; null leaves it to another.
   * Only those in view are handed to the GPU, one after another in the mesh of their variant.
   */
  update(dt: number, view: Viewer, player: Vector3, firstPerson: boolean, ground: number | null = 0): void {
    this.walkers.update(dt, view, player);
    const { matrix, rotation, at, scale, up, drawn } = this;
    const variants = this.meshes.length;
    const sinHalf = Math.sqrt(1 - view.cosHalf * view.cosHalf);
    for (let v = 0; v < variants; v++) drawn[v] = 0;
    let blobs = 0;

    for (let index = 0; index < this.walkers.list.length; index++) {
      const w = this.walkers.list[index];
      if (!w.walk) continue;
      const x = w.x - view.x;
      const z = w.z - view.z;
      // how far outside the side of the view cone they are
      const outside = Math.abs(x * view.fz - z * view.fx) * view.cosHalf - (x * view.fx + z * view.fz) * sinHalf;
      if (outside > 1 && x * x + z * z > ALWAYS * ALWAYS) continue;
      const shown = visibility(w.x, w.z, view, player, firstPerson);
      // one faded right out takes its shadow with it
      if (shown <= 0.02) continue;
      const floor = this.floorOf?.(w.walk, w.x, w.z) ?? 0;
      const variant = index % variants;
      const slot = drawn[variant]++;
      const [top, trousers] = this.outfits[index];
      this.gaits[variant].setXYZ(slot, w.phase, 0.55 * clamp((w.speed * w.pace) / 1.2, 0, 1), shown);
      this.cloths[variant].setXYZ(slot, top.r, top.g, top.b);
      this.trousers[variant].setXYZ(slot, trousers.r, trousers.g, trousers.b);
      rotation.setFromAxisAngle(up, w.yaw + Math.PI);
      this.meshes[variant].setMatrixAt(slot, matrix.compose(at.set(w.x, floor, w.z), rotation, scale.setScalar(w.size)));
      const blob = w.size * shown * DRAW_RADIUS * 3;
      this.blobs.setMatrixAt(blobs++, matrix.compose(at.set(w.x, floor + 0.07, w.z), rotation.identity(), scale.set(blob, 1, blob)));
    }

    at.set(player.x, (ground ?? 0) + 0.07, player.z);
    const size = firstPerson || ground === null ? 0 : DRAW_RADIUS * 3.4 * Math.max(0.5, 1 - (player.y - ground) * 0.5);
    this.blobs.setMatrixAt(blobs++, matrix.compose(at, rotation.identity(), scale.set(size, 1, size)));
    this.blobs.count = blobs;
    this.blobs.instanceMatrix.needsUpdate = true;
    for (let v = 0; v < variants; v++) {
      const mesh = this.meshes[v];
      // a mesh with none keeps one that is not shown, to be compiled and uploaded before anyone is seen
      if (!drawn[v]) mesh.setMatrixAt(0, matrix.makeScale(0, 0, 0));
      mesh.count = drawn[v] || 1;
      mesh.visible = drawn[v] > 0;
      mesh.instanceMatrix.needsUpdate = true;
      this.gaits[v].needsUpdate = true;
      this.cloths[v].needsUpdate = true;
      this.trousers[v].needsUpdate = true;
    }
  }
}

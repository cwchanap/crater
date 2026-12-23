/**
 * Draws the cars of traffic.ts, instanced: full models close by and stand-ins further off, with their lamps, the
 * shadow under each and the light its headlamps throw on the road.
 */
import {
  AdditiveBlending,
  Box3,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Material,
} from 'three';
import type { Point } from './collision';
import { clamp, mulberry32 } from './math';
import { flattenModel, type ModelParts } from './props';
import { patchMaterial, type SharedUniforms } from './shading';
import { KINDS, type Car, type CarKind, type Traffic } from './traffic';
import type { Viewer } from './walkers';

/** m from the camera: full models within NEAR, stand-ins to FAR, road light and shadow to GROUND. */
const NEAR = 60;
const FAR = 500;
const GROUND = 180;
/** Cars this close are drawn even out of view, for the shadows they cast into it. */
const ALWAYS = 30;
/** Tokyo's paint, mostly white, silver and black; taxis and buses keep their own. */
const PAINTS: [hex: number, share: number][] = [
  [0xeceef0, 36],
  [0xaeb3ba, 20],
  [0x121317, 20],
  [0x54575d, 13],
  [0x9c1c22, 5],
  [0x1c3d78, 6],
];
const LIVERIED = ['taxi', 'bus'];

function partsOf(models: Object3D, name: string): ModelParts {
  const node = models.getObjectByName(name);
  if (!node) throw new Error(`props.glb has no node "${name}"`);
  return flattenModel(node);
}

function sizeOf(models: Object3D, name: string): Vector3 {
  const box = new Box3();
  for (const geometry of Object.values(partsOf(models, name)) as (BufferGeometry | null)[]) {
    if (!geometry) continue;
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox as Box3);
  }
  return box.getSize(new Vector3());
}

/** The kinds of car at the sizes of their models: the width from the stand-in, which has no mirrors. */
export function carKinds(models: Object3D): (CarKind & { height: number })[] {
  return KINDS.map((kind) => {
    const full = sizeOf(models, `car_${kind.name}`);
    return { ...kind, length: full.z, width: sizeOf(models, `car_${kind.name}_far`).x, height: full.y };
  });
}

const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

type Box = Pick<Car, 'x' | 'z' | 'dx' | 'dz' | 'length' | 'width'>;

/** Metres from (x, z) to the outline of a car seen from above. */
function beside(car: Box, x: number, z: number): number {
  const along = (x - car.x) * car.dx + (z - car.z) * car.dz;
  const across = (z - car.z) * car.dx - (x - car.x) * car.dz;
  return Math.hypot(Math.max(Math.abs(along) - car.length / 2, 0), Math.max(Math.abs(across) - car.width / 2, 0));
}

/**
 * How much of a car to draw: nothing where it touches the lens or stands on the line of sight from it to the
 * player, fading in just outside, so that the view is never the inside of a bus.
 */
export function carVisibility(car: Box, height: number, lens: Vector3, player: Point, firstPerson: boolean): number {
  let shown = smooth(0.35, 1.1, Math.hypot(beside(car, lens.x, lens.z), Math.max(lens.y - height, 0)));
  if (firstPerson) return shown;
  const dx = player.x - lens.x;
  const dz = player.z - lens.z;
  // up to just short of the player, who may well stand beside one
  const reach = 1 - 0.5 / Math.max(Math.hypot(dx, dz), 0.5);
  for (let i = 1; i <= 12 && shown > 0; i++) {
    const t = (i / 12) * reach;
    // the line of sight may pass over its roof
    if (lens.y + (1.2 - lens.y) * t > height + 0.2) continue;
    shown = Math.min(shown, smooth(0.05, 0.6, beside(car, lens.x + dx * t, lens.z + dz * t)));
  }
  return shown;
}

const VERTEX_PARS = /* glsl */ `
  attribute vec3 aCar;
  varying float vShown;
`;
/** A screen-door fade needs no sorting. */
const FADE = 'if (hash21(gl_FragCoord.xy) >= vShown) discard;';

function bodyMaterial(uniforms: SharedUniforms): Material {
  const material = new MeshLambertMaterial({ vertexColors: true });
  patchMaterial(material, uniforms, {
    key: 'car',
    vertexPars: VERTEX_PARS,
    // uv.x is props.glb's flag for colours that the paint must leave alone
    vertex: /* glsl */ `
      #ifdef USE_INSTANCING_COLOR
        if (uv.x > 0.5) vColor.rgb = color.rgb;
      #endif
      vShown = aCar.z;
    `,
    fragmentPars: 'varying float vShown;',
    after: {
      clipping_planes_fragment: FADE,
      emissivemap_fragment: /* glsl */ `
        totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.6 * exp(-max(vWorld.y, 0.0) / 9.0) + 0.04, 1.0) * uNight;
      `,
    },
  });
  return material;
}

/** Lamps: above 1 they bloom. uv.x says which: head, tail, left or right. aCar is (braking, indicator, shown). */
function lampMaterial(uniforms: SharedUniforms): Material {
  const material = new MeshBasicMaterial({ vertexColors: true });
  patchMaterial(material, uniforms, {
    key: 'car-lamp',
    vertexPars: /* glsl */ `
      ${VERTEX_PARS}
      uniform float uNight;
      uniform float uTime;
      varying float vPower;
    `,
    vertex: /* glsl */ `
      vShown = aCar.z;
      if (uv.x < 0.5) {
        vPower = mix(0.7, 2.3, uNight);
      } else if (uv.x < 1.5) {
        vPower = aCar.x > 0.5 ? mix(2.2, 3.6, uNight) : mix(0.35, 1.6, uNight);
      } else {
        bool blinking = aCar.y == (uv.x < 2.5 ? -1.0 : 1.0) && fract(uTime * 1.4) < 0.5;
        vPower = blinking ? mix(1.8, 3.0, uNight) : 0.12;
      }
    `,
    fragmentPars: 'varying float vShown;\nvarying float vPower;',
    after: { clipping_planes_fragment: FADE, color_fragment: 'diffuseColor.rgb *= vPower;' },
  });
  return material;
}

/** A flat quad on the road under or ahead of each car, shaded by `fragment` from vUv and vShown. */
function roadQuads(
  uniforms: SharedUniforms,
  capacity: number,
  shown: InstancedBufferAttribute,
  fragment: string,
  additive: boolean,
): InstancedMesh {
  const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  plane.setAttribute('aShown', shown);
  const material = new ShaderMaterial({
    uniforms: { uNight: uniforms.uNight },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -8,
    polygonOffsetUnits: -40,
    vertexShader: /* glsl */ `
      attribute float aShown;
      varying float vShown;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vShown = aShown;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vShown;
      varying vec2 vUv;
      void main() {
        ${fragment}
      }
    `,
  });
  if (additive) material.blending = AdditiveBlending;
  const mesh = new InstancedMesh(plane, material, capacity);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

/** The instances of one model: its body and its lamps share where they are and what state they are in. */
interface Batch {
  meshes: InstancedMesh[];
  body: InstancedMesh;
  state: InstancedBufferAttribute;
  count: number;
}

export class Vehicles {
  readonly group = new Group();
  /** Cars drawn in the last update. */
  drawn = 0;
  private readonly near: Batch[] = [];
  private readonly far: Batch[] = [];
  private readonly heights: number[];
  private readonly paint: Color[];
  private readonly shadows: InstancedMesh;
  private readonly pools: InstancedMesh;
  private readonly shown: InstancedBufferAttribute;
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly at = new Vector3();
  private readonly scale = new Vector3();
  private readonly up = new Vector3(0, 1, 0);

  constructor(
    models: Object3D,
    private readonly traffic: Traffic,
    private readonly uniforms: SharedUniforms,
  ) {
    this.heights = carKinds(models).map((k) => k.height);
    const body = bodyMaterial(uniforms);
    const lamps = lampMaterial(uniforms);
    KINDS.forEach(({ name }, kind) => {
      const capacity = Math.max(1, traffic.cars.filter((c) => c.kind === kind).length);
      this.near.push(this.batch(partsOf(models, `car_${name}`), capacity, body, lamps, true));
      this.far.push(this.batch(partsOf(models, `car_${name}_far`), capacity, body, lamps, false));
    });

    const random = mulberry32(31);
    const total = PAINTS.reduce((sum, [, share]) => sum + share, 0);
    const paints = PAINTS.map(([hex]) => new Color(hex));
    const white = new Color(1, 1, 1);
    this.paint = traffic.cars.map((car) => {
      if (LIVERIED.includes(KINDS[car.kind].name)) return white;
      let left = random() * total;
      return paints[PAINTS.findIndex(([, share]) => (left -= share) < 0)];
    });

    const capacity = Math.max(1, traffic.cars.length);
    this.shown = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    this.shadows = roadQuads(
      uniforms,
      capacity,
      this.shown,
      /* glsl */ `
      vec2 q = abs(vUv - 0.5) * 2.0;
      gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * smoothstep(1.0, 0.55, q.x) * smoothstep(1.0, 0.7, q.y) * vShown);
    `,
      false,
    );
    // two dipped beams that widen and die away, from the far end of the quad nearest the car
    this.pools = roadQuads(
      uniforms,
      capacity,
      this.shown,
      /* glsl */ `
      float across = abs(vUv.x - 0.5) * 2.0 / mix(0.55, 1.0, vUv.y);
      float beam = smoothstep(1.0, 0.25, across) * smoothstep(0.0, 0.16, vUv.y) * (1.0 - vUv.y) * (1.0 - vUv.y);
      gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * beam * 0.42 * uNight * vShown, 1.0);
    `,
      true,
    );
    this.group.add(this.shadows, this.pools);
    // one of each, out of sight, so that they can be compiled and uploaded before the first car is seen
    this.finish();
  }

  private batch(parts: ModelParts, capacity: number, body: Material, lamps: Material, near: boolean): Batch {
    const state = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    const make = (geometry: BufferGeometry, material: Material): InstancedMesh => {
      geometry.setAttribute('aCar', state);
      const mesh = new InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      // they move every frame, and what is out of view is left out anyway
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const lit = make(parts.lit as BufferGeometry, body);
    lit.setColorAt(0, new Color(1, 1, 1));
    lit.instanceColor!.setUsage(DynamicDrawUsage);
    lit.castShadow = lit.receiveShadow = near;
    const meshes = [lit];
    if (parts.glow) {
      const glow = make(parts.glow, lamps);
      glow.instanceMatrix = lit.instanceMatrix;
      meshes.push(glow);
    }
    return { meshes, body: lit, state, count: 0 };
  }

  update(view: Viewer, lens: Vector3, player: Point, firstPerson: boolean): void {
    for (const batch of this.near) batch.count = 0;
    for (const batch of this.far) batch.count = 0;
    let drawn = 0;
    let grounded = 0;
    const sinHalf = Math.sqrt(1 - view.cosHalf * view.cosHalf);
    const { matrix, rotation, at, scale, up } = this;

    this.traffic.cars.forEach((car, index) => {
      if (!car.on || car.shown <= 0.02) return;
      const x = car.x - view.x;
      const z = car.z - view.z;
      const distance = Math.hypot(x, z);
      if (distance > FAR) return;
      const ahead = x * view.fx + z * view.fz;
      // how far outside the side of the view cone its centre is
      if (distance > ALWAYS && Math.abs(x * view.fz - z * view.fx) * view.cosHalf - ahead * sinHalf > car.length / 2 + 1) return;
      let shown = car.shown;
      if (distance < 25) shown *= carVisibility(car, this.heights[car.kind], lens, player, firstPerson);
      if (shown <= 0.02) return;
      drawn++;

      const batch = (distance < NEAR ? this.near : this.far)[car.kind];
      const slot = batch.count++;
      rotation.setFromAxisAngle(up, car.yaw + Math.PI);
      batch.body.setMatrixAt(slot, matrix.compose(at.set(car.x, 0, car.z), rotation, scale.setScalar(1)));
      batch.body.setColorAt(slot, this.paint[index]);
      batch.state.setXYZ(slot, car.braking ? 1 : 0, car.indicator, shown);

      if (distance > GROUND) return;
      this.shown.setX(grounded, shown);
      this.shadows.setMatrixAt(
        grounded,
        matrix.compose(
          at.set(car.x, 0.035, car.z),
          rotation.setFromAxisAngle(up, car.yaw),
          scale.set(car.width + 0.5, 1, car.length + 0.5),
        ),
      );
      const reach = car.length / 2 + 4;
      this.pools.setMatrixAt(
        grounded,
        matrix.compose(at.set(car.x + car.dx * reach, 0.045, car.z + car.dz * reach), rotation, scale.set(car.width + 2.6, 1, 8.5)),
      );
      grounded++;
    });

    this.drawn = drawn;
    this.finish(grounded);
  }

  /** Hands the new instances to the GPU. A mesh with none keeps one that is not shown. */
  private finish(grounded = 0): void {
    for (const batch of [...this.near, ...this.far]) {
      if (!batch.count) batch.body.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
      for (const mesh of batch.meshes) {
        mesh.count = batch.count || 1;
        mesh.visible = batch.count > 0;
      }
      batch.body.instanceMatrix.needsUpdate = true;
      batch.body.instanceColor!.needsUpdate = true;
      batch.state.needsUpdate = true;
    }
    if (!grounded) {
      this.shadows.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
      this.pools.setMatrixAt(0, this.matrix);
    }
    for (const mesh of [this.shadows, this.pools]) {
      mesh.count = grounded || 1;
      mesh.visible = grounded > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.pools.visible &&= this.uniforms.uNight.value > 0.01;
    this.shown.needsUpdate = true;
  }
}

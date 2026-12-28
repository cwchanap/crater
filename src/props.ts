/** Instanced street furniture from props.glb, split into spatial chunks so far ones cost nothing. */
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLINK_HZ, DONT_WALK, GREEN, SIGNAL_GLSL, WALK } from './lights';
import { mulberry32 } from './math';
import { patchMaterial, type SharedUniforms } from './shading';
import type { LightGroup, TrafficData, WorldData } from './world';

export interface ModelParts {
  lit: BufferGeometry | null;
  glow: BufferGeometry | null;
}

/**
 * Collapses a model node into at most two geometries (lit and glowing) with everything baked into
 * vertex colours, so each prop costs one or two draw calls per chunk.
 */
export function flattenModel(node: Object3D): ModelParts {
  const lit: BufferGeometry[] = [];
  const glow: BufferGeometry[] = [];
  node.updateWorldMatrix(true, true);
  const toNode = new Matrix4().copy(node.matrixWorld).invert();
  node.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const material = child.material as MeshStandardMaterial;
    const glowing = material.name.startsWith('glow_');
    const source = child.geometry as BufferGeometry;
    const geometry = new BufferGeometry();
    const count = source.getAttribute('position').count;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const vertexColor = source.getAttribute('color');
    const base: Color = glowing && material.emissive.getHex() !== 0 ? material.emissive : material.color;
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(source.getAttribute('position'), i).toArray(position, i * 3);
      v.fromBufferAttribute(source.getAttribute('normal'), i).toArray(normal, i * 3);
      // glow materials carry their own colour, the vertex colour of those parts is not meaningful
      color[i * 3] = base.r * (vertexColor && !glowing ? vertexColor.getX(i) : 1);
      color[i * 3 + 1] = base.g * (vertexColor && !glowing ? vertexColor.getY(i) : 1);
      color[i * 3 + 2] = base.b * (vertexColor && !glowing ? vertexColor.getZ(i) : 1);
    }
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    // per-vertex ids: limb and clothing on the people, the tint mask on the vending machine
    const uv = source.getAttribute('uv');
    if (uv) geometry.setAttribute('uv', uv.clone());
    const index = source.index;
    geometry.setIndex(index ? Array.from(index.array) : Array.from({ length: count }, (_, i) => i));
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(toNode, child.matrixWorld));
    (glowing ? glow : lit).push(geometry);
  });
  return { lit: lit.length ? mergeGeometries(lit) : null, glow: glow.length ? mergeGeometries(glow) : null };
}

interface Placement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** Multiplies the model's colours, except where TEXCOORD_0.x is 1. */
  tint: Color;
  /** The lights a signal shows. */
  group?: LightGroup;
}

/** In place of a group that is not there. */
const NO_LIGHTS: LightGroup = [0, 0, 0];

const CHUNK = 220;
/** m: within this of the player, a model that has a lighter `<name>_far` node is drawn in full. */
export const NEAR = 55;
/** m the player moves before the near set is looked at again. */
const REFRESH = 4;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const WHITE = new Color(1, 1, 1);
/** Vending machine shells: mostly red and white, some blue. */
const SHELLS = [0xc4282c, 0xc4282c, 0xe2e4e6, 0xe2e4e6, 0x1f58ac].map((hex) => new Color(hex));

interface Chunk {
  x: number;
  z: number;
  range: number;
  meshes: InstancedMesh[];
}

/** One placement of a model with a far node: its stand-in in a chunk, and the mesh that draws it in full. */
interface Swap {
  x: number;
  z: number;
  matrix: Matrix4;
  tint: Color;
  far: InstancedMesh;
  slot: number;
  full: InstancedMesh;
  near: boolean;
}

/** What the unlit parts of every model of props.glb are drawn with, tinted for each instance. */
export function propMaterial(uniforms: SharedUniforms): MeshLambertMaterial {
  const lit = new MeshLambertMaterial({ vertexColors: true });
  patchMaterial(lit, uniforms, {
    key: 'prop',
    // uv.x is props.glb's flag for colours an instance's tint must leave alone
    vertex: /* glsl */ `
      #ifdef USE_INSTANCING_COLOR
        if (uv.x > 0.5) vColor.rgb = color.rgb;
      #endif
    `,
    after: {
      emissivemap_fragment: /* glsl */ `
        totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.6 * exp(-max(vWorld.y, 0.0) / 9.0) + 0.04, 1.0) * uNight;
      `,
    },
  });
  return lit;
}

/** A ginkgo in autumn: its leaves, the greener of its colours, turn to gold, and the bark stays as it is. */
export function golden(parts: ModelParts): ModelParts {
  const color = parts.lit!.getAttribute('color');
  for (let i = 0; i < color.count; i++) {
    const green = color.getY(i);
    if (green > color.getX(i)) color.setXYZ(i, green * 2.7, green * 1.6, color.getZ(i) * 0.8);
  }
  return parts;
}

/** Glowing parts: how bright their own colour is drawn by day and by night (above 1 they bloom). */
export function glowMaterial(uniforms: SharedUniforms, day: number, night: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true });
  patchMaterial(material, uniforms, {
    key: `prop-glow-${day}-${night}`,
    after: { color_fragment: `diffuseColor.rgb *= mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);` },
  });
  return material;
}

/** The lamp (TEXCOORD_0.x) lit on a pedestrian signal, -1 in the dark half of a blink or without a group. */
const PED_LAMP_GLSL = /* glsl */ `
int pedLamp(float time, vec3 group) {
  if (group.z <= 0.0) return -1;
  int walk = pedState(time, group);
  return walk == ${DONT_WALK} ? 4 : walk == ${WALK} || fract(time * ${BLINK_HZ.toFixed(1)}) < 0.5 ? 3 : -1;
}
`;

/**
 * A signal's lamps, lit by its group and the time (lights.ts). TEXCOORD_0.x says which: 0 green, 1 amber, 2 red on
 * a vehicle signal, 3 the walking and 4 the standing figure on a pedestrian one, whose group is that of the cars it
 * stops.
 */
function signalMaterial(uniforms: SharedUniforms): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true });
  patchMaterial(material, uniforms, {
    key: 'signal',
    vertexPars: /* glsl */ `
      attribute vec3 aGroup;
      uniform float uTime;
      varying float vLit;
      ${SIGNAL_GLSL}
      ${PED_LAMP_GLSL}
    `,
    vertex: /* glsl */ `
      // a cycle of 0 is no group at all
      int light = aGroup.z > 0.0 ? signalState(uTime, aGroup) : ${GREEN};
      int lamp = int(uv.x + 0.5);
      vLit = lamp == (lamp < 3 ? light : pedLamp(uTime, aGroup)) ? 1.0 : 0.0;
    `,
    fragmentPars: 'varying float vLit;',
    // an unlit lamp is dim dark glass
    after: {
      color_fragment: 'diffuseColor.rgb = mix(diffuseColor.rgb * 0.05 + 0.01, diffuseColor.rgb * mix(0.85, 2.2, uNight), vLit);',
    },
  });
  return material;
}

/**
 * A glow round the lit lamp of every signal, so that the lights catch the eye: one draw call for all of them. The
 * lamps' places and colours are the models' (TEXCOORD_0.x, as for signalMaterial). A vehicle signal's carries down
 * the avenue; a pedestrian one's is for across the street, and leaves the figure alone up close.
 */
function createHalos(models: Object3D, signals: Placement[], posts: Placement[], uniforms: SharedUniforms): Points | null {
  const lamps = [0, 1, 2, 3, 4].map(() => ({ box: new Box3(), colour: new Color(0, 0, 0) }));
  const vertex = new Vector3();
  const shade = new Color();
  for (const name of ['signal', 'signal_ped']) {
    const node = models.getObjectByName(name);
    const glow = node && flattenModel(node).glow;
    const uv = glow?.getAttribute('uv');
    if (!glow || !uv) continue;
    for (let i = 0; i < uv.count; i++) {
      const lamp = lamps[Math.round(uv.getX(i))];
      if (!lamp) continue;
      lamp.box.expandByPoint(vertex.fromBufferAttribute(glow.getAttribute('position'), i));
      // the brightest: a pedestrian lens glows dimly behind its figure
      shade.fromBufferAttribute(glow.getAttribute('color'), i);
      lamp.colour.setRGB(Math.max(lamp.colour.r, shade.r), Math.max(lamp.colour.g, shade.g), Math.max(lamp.colour.b, shade.b));
    }
  }
  const heads = [...signals, ...posts];
  if (!heads.length || lamps.some((l) => l.box.isEmpty())) return null;

  const geometry = new BufferGeometry();
  const attribute = (name: string, size: number, of: (p: Placement, i: number) => number[]): void => {
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(heads.flatMap(of)), size));
  };
  attribute('position', 3, (p) => [p.x, 0, p.z]);
  attribute('aYaw', 1, (p) => [p.yaw]);
  attribute('aGroup', 3, (p) => p.group!);
  attribute('aPed', 1, (_, i) => [i < signals.length ? 0 : 1]);
  const material = new ShaderMaterial({
    uniforms: {
      uNight: uniforms.uNight,
      uTime: uniforms.uTime,
      // the middle of each lamp's face
      uLamp: { value: lamps.map((l) => l.box.getCenter(new Vector3()).setZ(l.box.max.z)) },
      uColour: { value: lamps.map((l) => l.colour) },
      // of the picture, in pixels
      uHeight: { value: 720 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aYaw;
      attribute float aPed;
      attribute vec3 aGroup;
      uniform float uNight;
      uniform float uTime;
      uniform float uHeight;
      uniform vec3 uLamp[5];
      uniform vec3 uColour[5];
      varying vec4 vHalo;
      varying float vLens;
      ${SIGNAL_GLSL}
      ${PED_LAMP_GLSL}
      void main() {
        bool ped = aPed > 0.5;
        int lit = ped ? pedLamp(uTime, aGroup) : aGroup.z > 0.0 ? signalState(uTime, aGroup) : ${GREEN};
        vec3 lamp = uLamp[max(lit, 0)];
        vec3 facing = vec3(sin(aYaw), 0.0, cos(aYaw));
        vec3 at = position + vec3(facing.z * lamp.x + facing.x * lamp.z, lamp.y, facing.z * lamp.z - facing.x * lamp.x);
        vec3 toEye = cameraPosition - at;
        float away = length(toEye);
        // the lamps are hooded: nothing from the side or behind, nor in the dark half of a blink
        float seen = lit < 0 ? 0.0 : smoothstep(0.2, 0.6, dot(facing, toEye / away));
        seen *= 1.0 - (ped ? smoothstep(90.0, 140.0, away) : smoothstep(220.0, 320.0, away));
        // drawn a little towards the eye, clear of the lamp's own hood
        vec4 view = viewMatrix * vec4(at + toEye / away * 0.6, 1.0);
        gl_Position = seen > 0.0 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
        float lampPixels = (ped ? 0.36 : 0.31) * uHeight * projectionMatrix[1][1] / (-2.0 * view.z);
        // never less than a few pixels
        gl_PointSize = clamp(lampPixels * (ped ? 3.5 : 3.0), uHeight / 100.0, uHeight / (ped ? 30.0 : 16.0));
        // faint up close, where the lamp itself reads; a walker's none at all, so that the figure stays clear
        float strength = ped ? smoothstep(9.0, 18.0, away) * mix(0.4, 0.9, smoothstep(18.0, 40.0, away))
                             : mix(0.2, 1.0, smoothstep(12.0, 80.0, away));
        // a walker's stays low enough to keep its colour; the eye takes red for darker than green
        float glare = ped ? mix(1.0, 1.3, uNight) * (lit == 4 ? 1.7 : 1.0) : mix(0.9, 2.5, uNight);
        vHalo = vec4(uColour[max(lit, 0)] * glare, seen * strength * mix(0.7, 1.0, uNight));
        vLens = ped ? 0.5 * lampPixels / gl_PointSize : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 vHalo;
      varying float vLens;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float fall = max(1.0 - 2.0 * r, 0.0);
        float hole = vLens > 0.0 ? mix(0.3, 1.0, smoothstep(0.5 * vLens, 1.5 * vLens, r)) : 1.0;
        gl_FragColor = vec4(vHalo.rgb, fall * (vLens > 0.0 ? fall : sqrt(fall)) * vHalo.a * hole);
      }
    `,
  });
  const halos = new Points(geometry, material);
  // the lamps are metres from the points that place them
  halos.frustumCulled = false;
  const size = new Vector2();
  halos.onBeforeRender = (renderer) => void (material.uniforms.uHeight.value = renderer.getDrawingBufferSize(size).y);
  return halos;
}

export class Props {
  readonly group = new Group();
  private readonly chunks: Chunk[] = [];
  private readonly swaps: Swap[] = [];
  private readonly closeups: InstancedMesh[] = [];
  private readonly seenFrom = { x: Infinity, z: Infinity };

  constructor(
    models: Object3D,
    data: WorldData['props'],
    uniforms: SharedUniforms,
    traffic: Pick<TrafficData, 'groups' | 'signals' | 'pedSignals'>,
  ) {
    const lit = propMaterial(uniforms);
    // lamps and signals bloom at night; the drinks behind a vending window have to stay readable
    const bright = glowMaterial(uniforms, 0.55, 3.2);
    const signal = signalMaterial(uniforms);
    const shelves = glowMaterial(uniforms, 0.75, 1.45);

    const trees: Record<string, Placement[]> = { tree_a: [], tree_b: [] };
    const random = mulberry32(11);
    const shade = mulberry32(12);
    for (let i = 0; i + 2 < data.tree.length; i += 3) {
      const kind = random() < 0.6 ? 'tree_a' : 'tree_b';
      // no two quite the same green: lighter or darker, towards yellow or towards blue
      const light = 0.88 + shade() * 0.24;
      const warm = shade() - 0.5;
      const tint = new Color(light * (1 + 0.16 * warm), light, light * (1 - 0.12 * warm));
      const [x, z, scale] = data.tree.slice(i, i + 3);
      trees[kind].push({ x, z, scale, yaw: random() * Math.PI * 2, tint });
    }
    const ginkgos: Placement[] = [];
    for (let i = 0; data.ginkgo && i < data.ginkgo.length; i += 3) {
      const [x, z, scale] = data.ginkgo.slice(i, i + 3);
      const light = 0.92 + shade() * 0.16;
      ginkgos.push({ x, z, scale, yaw: random() * Math.PI * 2, tint: new Color(light, light * (0.95 + shade() * 0.1), light) });
    }
    // the pipeline writes prop yaw as a rotation of the +Z-facing model
    const oriented = (flat: number[], tint: () => Color = () => WHITE): Placement[] => {
      const list: Placement[] = [];
      for (let i = 0; i + 2 < flat.length; i += 3) {
        list.push({ x: flat[i], z: flat[i + 1], yaw: flat[i + 2], scale: 1, tint: tint() });
      }
      return list;
    };

    const shell = (): Color => SHELLS[Math.floor(shade() * SHELLS.length)];

    /** Signals of either kind, each with the lights of its group in `groups`. */
    const wired = (flat: number[], groups: number[]): Placement[] =>
      oriented(flat).map((p, i) => ({ ...p, group: traffic.groups[groups[i]] ?? NO_LIGHTS }));
    const signals = wired(data.signal, traffic.signals);
    const posts = wired(data.signal_ped, traffic.pedSignals);

    const kinds: [string, Placement[], number, MeshBasicMaterial, typeof golden?][] = [
      ['tree_a', trees.tree_a, 420, bright],
      ['tree_b', trees.tree_b, 420, bright],
      ['tree_b', ginkgos, 520, bright, golden],
      ['lamp', oriented(data.lamp), 420, bright],
      ['vending', oriented(data.vending, shell), 220, shelves],
      // by the chunk's middle, which may be 155 m from a signal in it: far enough that no halo glows on its own
      ['signal', signals, 480, signal],
      ['signal_ped', posts, 320, signal],
    ];

    const rotation = new Quaternion();
    const euler = new Euler();
    const compose = (p: Placement): Matrix4 => {
      rotation.setFromEuler(euler.set(0, p.yaw, 0));
      return new Matrix4().compose(new Vector3(p.x, 0, p.z), rotation, new Vector3(p.scale, p.scale, p.scale));
    };
    const instanced = (geometry: BufferGeometry, material: Material, count: number): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, count);
      mesh.castShadow = material === lit;
      mesh.receiveShadow = material === lit;
      // every lit prop has instance colours, so one shader serves them all
      if (material === lit) mesh.setColorAt(0, WHITE);
      this.group.add(mesh);
      return mesh;
    };

    for (const [name, placements, range, glow, dress = (parts: ModelParts) => parts] of kinds) {
      const node = models.getObjectByName(name);
      if (!node || !placements.length) continue;
      const stand = models.getObjectByName(`${name}_far`);
      const parts = dress(flattenModel(stand ?? node));
      // only the lit parts have a full version: nothing with a far node glows
      const detail = stand && dress(flattenModel(node)).lit;
      const full = detail ? instanced(detail, lit, placements.length) : null;
      if (full) {
        full.count = 0;
        // it surrounds the player, so there is nothing to cull
        full.frustumCulled = false;
        this.closeups.push(full);
      }

      const cells = new Map<string, Placement[]>();
      for (const p of placements) {
        const key = `${Math.floor(p.x / CHUNK)},${Math.floor(p.z / CHUNK)}`;
        const cell = cells.get(key);
        if (cell) cell.push(p);
        else cells.set(key, [p]);
      }
      for (const [key, list] of cells) {
        const [i, j] = key.split(',').map(Number);
        const meshes: InstancedMesh[] = [];
        for (const [geometry, material] of [
          [parts.lit, lit],
          [parts.glow, glow],
        ] as const) {
          if (!geometry) continue;
          // each chunk of signals carries its own lights, so its own copy of the geometry
          const own = material === signal ? geometry.clone() : geometry;
          if (material === signal) {
            own.setAttribute('aGroup', new InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.group!)), 3));
          }
          const mesh = instanced(own, material, list.length);
          list.forEach((p, slot) => {
            const matrix = compose(p);
            mesh.setMatrixAt(slot, matrix);
            if (material === lit) {
              mesh.setColorAt(slot, p.tint);
              if (full) this.swaps.push({ x: p.x, z: p.z, matrix, tint: p.tint, far: mesh, slot, full, near: false });
            }
          });
          mesh.computeBoundingSphere();
          meshes.push(mesh);
        }
        this.chunks.push({ x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, range, meshes });
      }
    }

    const halos = createHalos(models, signals, posts, uniforms);
    if (halos) this.group.add(halos);
  }

  update(x: number, z: number): void {
    for (const chunk of this.chunks) {
      const visible = Math.hypot(chunk.x - x, chunk.z - z) < chunk.range;
      for (const mesh of chunk.meshes) mesh.visible = visible;
    }
    if (Math.hypot(this.seenFrom.x - x, this.seenFrom.z - z) < REFRESH) return;
    this.seenFrom.x = x;
    this.seenFrom.z = z;
    this.swap(x, z);
  }

  /** Draws what is within NEAR of (x, z) in full, scaling its stand-in away meanwhile. */
  private swap(x: number, z: number): void {
    for (const mesh of this.closeups) mesh.count = 0;
    for (const s of this.swaps) {
      const near = Math.hypot(s.x - x, s.z - z) < NEAR;
      if (near) {
        s.full.setMatrixAt(s.full.count, s.matrix);
        s.full.setColorAt(s.full.count++, s.tint);
      }
      if (near !== s.near) {
        s.near = near;
        s.far.setMatrixAt(s.slot, near ? HIDDEN : s.matrix);
        s.far.instanceMatrix.needsUpdate = true;
      }
    }
    for (const mesh of this.closeups) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
}

/** Red aircraft warning lights on the roof corners of tall buildings, a fixture of the night skyline. */
export function createBeacons(polygons: readonly number[][], uniforms: SharedUniforms): Points {
  const positions: number[] = [];
  const phases: number[] = [];
  const taken: [number, number][] = [];
  const tall = polygons.filter((p) => p[0] >= 90).sort((a, b) => b[0] - a[0]);
  for (const [height, ...pts] of tall) {
    const corners = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ].map(([sx, sz]) => {
      let best = 0;
      for (let i = 2; i < pts.length; i += 2) {
        if (pts[i] * sx + pts[i + 1] * sz > pts[best] * sx + pts[best + 1] * sz) best = i;
      }
      return [pts[best], pts[best + 1]] as const;
    });
    const phase = (Math.abs(pts[0] * 7.3 + pts[1]) % 10) / 10;
    for (const [x, z] of corners) {
      if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 14)) continue;
      taken.push([x, z]);
      positions.push(x, height + 0.8, z);
      phases.push(phase);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('phase', new BufferAttribute(new Float32Array(phases), 1));
  const material = new ShaderMaterial({
    uniforms: { uNight: uniforms.uNight, uTime: uniforms.uTime },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float phase;
      uniform float uTime;
      varying float vOn;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(900.0 / -view.z, 2.0, 7.0);
        vOn = smoothstep(-0.2, 0.6, sin((uTime * 0.55 + phase) * 6.2832));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vOn;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(5.0, 0.25, 0.12) * (0.25 + 0.75 * vOn), smoothstep(0.5, 0.2, d) * uNight);
      }
    `,
  });
  return new Points(geometry, material);
}

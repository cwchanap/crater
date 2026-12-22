/** Instanced street furniture from props.glb, split into spatial chunks so far ones cost nothing. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './math';
import { patchMaterial, type SharedUniforms } from './shading';
import type { WorldData } from './world';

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
    // only the people have uv: per-vertex limb and clothing ids for the crowd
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
}

const CHUNK = 220;

interface Chunk {
  x: number;
  z: number;
  range: number;
  meshes: InstancedMesh[];
}

export class Props {
  readonly group = new Group();
  private readonly chunks: Chunk[] = [];

  constructor(models: Object3D, data: WorldData['props'], uniforms: SharedUniforms) {
    const lit = new MeshLambertMaterial({ vertexColors: true });
    patchMaterial(lit, uniforms, {
      key: 'prop',
      after: {
        emissivemap_fragment: /* glsl */ `
          totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.6 * exp(-max(vWorld.y, 0.0) / 9.0) + 0.04, 1.0) * uNight;
        `,
      },
    });
    const glow = new MeshBasicMaterial({ vertexColors: true });
    patchMaterial(glow, uniforms, {
      key: 'prop-glow',
      after: { color_fragment: 'diffuseColor.rgb *= mix(0.55, 3.2, uNight);' },
    });

    const trees: Record<string, Placement[]> = { tree_a: [], tree_b: [] };
    const random = mulberry32(11);
    for (let i = 0; i + 2 < data.tree.length; i += 3) {
      trees[random() < 0.6 ? 'tree_a' : 'tree_b'].push({ x: data.tree[i], z: data.tree[i + 1], scale: data.tree[i + 2], yaw: random() * Math.PI * 2 });
    }
    // the pipeline writes prop yaw as a rotation of the +Z-facing model
    const oriented = (flat: number[]): Placement[] => {
      const list: Placement[] = [];
      for (let i = 0; i + 2 < flat.length; i += 3) list.push({ x: flat[i], z: flat[i + 1], yaw: flat[i + 2], scale: 1 });
      return list;
    };

    const kinds: [string, Placement[], number][] = [
      ['tree_a', trees.tree_a, 420],
      ['tree_b', trees.tree_b, 420],
      ['lamp', oriented(data.lamp), 420],
      ['vending', oriented(data.vending), 220],
      ['signal', oriented(data.signal), 320],
    ];

    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const euler = new Euler();
    for (const [name, placements, range] of kinds) {
      const node = models.getObjectByName(name);
      if (!node || !placements.length) continue;
      const parts = flattenModel(node);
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
          const mesh = new InstancedMesh(geometry, material, list.length);
          list.forEach((p, k) => {
            rotation.setFromEuler(euler.set(0, p.yaw, 0));
            matrix.compose(new Vector3(p.x, 0, p.z), rotation, new Vector3(p.scale, p.scale, p.scale));
            mesh.setMatrixAt(k, matrix);
          });
          mesh.computeBoundingSphere();
          mesh.castShadow = material === lit;
          mesh.receiveShadow = material === lit;
          meshes.push(mesh);
          this.group.add(mesh);
        }
        this.chunks.push({ x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, range, meshes });
      }
    }
  }

  update(x: number, z: number): void {
    for (const chunk of this.chunks) {
      const visible = Math.hypot(chunk.x - x, chunk.z - z) < chunk.range;
      for (const mesh of chunk.meshes) mesh.visible = visible;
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

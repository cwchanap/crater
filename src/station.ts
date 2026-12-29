/**
 * Draws station.glb. The meshes carry positions only, so whatever a shader needs beyond them is measured here once:
 * which hall a triangle is in, how high above the floor a wall stands and where along it, and where steps have their
 * edges. Below ground nothing depends on the sky: these materials are unlit, and make their own light.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Group,
  Mesh,
  RGFormat,
  Vector3,
  Vector4,
  type Material,
  type Texture,
} from 'three';
import { inRing } from './math';
import type { Places } from './places';
import type { SharedUniforms } from './shading';
import { followFloor, measureFaces, measureSteps, setFloors } from './stationFaces';
import { stairwellMaterial, stationMaterial, SURFACES, type Surface } from './stationShaders';
import type { StationArea, StationData } from './world';

const UPRIGHT: readonly Surface[] = ['wall', 'pillar', 'shopfront', 'shutter'];

export { LAMPS } from './stationShaders';

/** The three parts that look different: the JR passage, the Metro Promenade and the Subnade mall. */
export function zoneOf(name: string): 0 | 1 | 2 {
  return /subnade|seibu|サブナード|西武/i.test(name) ? 2 : /metro|promenade|メトロ|プロムナード/i.test(name) ? 1 : 0;
}

/** The direction a ring is drawn out in, as an angle in xz: the way its passage runs. */
export function axisOf(ring: readonly number[]): number {
  let xx = 0;
  let zz = 0;
  let xz = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j];
    const dz = ring[i + 1] - ring[j + 1];
    // each edge counts by its length, so many short ones weigh no more than one long one
    const length = Math.hypot(dx, dz) || 1;
    xx += (dx * dx) / length;
    zz += (dz * dz) / length;
    xz += (dx * dz) / length;
  }
  return 0.5 * Math.atan2(2 * xz, xx - zz);
}

/** m per texel of the zone map. */
const TEXEL = 1;

/**
 * A map from above of which hall is where, as (zone, angle of the passage) per texel. Ground outside every hall takes
 * the nearest one's, so that walls, which stand on the edges, find theirs.
 */
export function zoneMap(areas: readonly StationArea[]): { data: Float32Array; width: number; height: number; minX: number; minZ: number } {
  const xs = areas.flatMap((a) => a.ring.filter((_, i) => i % 2 === 0));
  const zs = areas.flatMap((a) => a.ring.filter((_, i) => i % 2 === 1));
  const margin = 8;
  const minX = areas.length ? Math.min(...xs) - margin : 0;
  const minZ = areas.length ? Math.min(...zs) - margin : 0;
  const width = areas.length ? Math.ceil((Math.max(...xs) + margin - minX) / TEXEL) : 1;
  const height = areas.length ? Math.ceil((Math.max(...zs) + margin - minZ) / TEXEL) : 1;
  const hall = new Int16Array(width * height).fill(-1);
  const queue: number[] = [];
  areas.forEach((area, n) => {
    const x = area.ring.filter((_, i) => i % 2 === 0);
    const z = area.ring.filter((_, i) => i % 2 === 1);
    for (let j = Math.floor((Math.min(...z) - minZ) / TEXEL); j <= (Math.max(...z) - minZ) / TEXEL; j++) {
      for (let i = Math.floor((Math.min(...x) - minX) / TEXEL); i <= (Math.max(...x) - minX) / TEXEL; i++) {
        const t = j * width + i;
        if (hall[t] >= 0 || !inRing(area.ring, minX + (i + 0.5) * TEXEL, minZ + (j + 0.5) * TEXEL)) continue;
        hall[t] = n;
        queue.push(t);
      }
    }
  });
  // spread outwards from the halls, a ring of texels at a time
  for (let head = 0; head < queue.length; head++) {
    const t = queue[head];
    const i = t % width;
    for (const next of [i > 0 ? t - 1 : -1, i < width - 1 ? t + 1 : -1, t - width, t + width]) {
      if (next < 0 || next >= hall.length || hall[next] >= 0) continue;
      hall[next] = hall[t];
      queue.push(next);
    }
  }
  const rooms = areas.map((area) => [zoneOf(area.name), axisOf(area.ring)]);
  const data = new Float32Array(width * height * 2);
  hall.forEach((n, t) => data.set(rooms[n] ?? [0, 0], t * 2));
  return { data, width, height, minX, minZ };
}

/** The mesh's triangles in world space, corner by corner. */
function corners(mesh: Mesh): { positions: Float32Array; colors: Float32Array | null } {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const positions = new Float32Array(count * 3);
  const colors = color ? new Float32Array(count * 3) : null;
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    const at = index ? index.getX(i) : i;
    v.fromBufferAttribute(position, at)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(positions, i * 3);
    if (colors) colors.set([color.getX(at), color.getY(at), color.getZ(at)], i * 3);
  }
  return { positions, colors };
}

function geometryOf(positions: Float32Array, face: Float32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aFace', new BufferAttribute(face, 4));
  geometry.computeBoundingSphere();
  return geometry;
}

const PAVING = 0.3;

/**
 * The tactile paving: a ribbon along every walk line, on level floor only.
 * Returns corner positions and (along, across) for each.
 */
export function pavingAlong(places: Places, walks: StationData['walks']): { positions: number[]; face: number[] } {
  const positions: number[] = [];
  const face: number[] = [];
  for (const { sheet, points } of walks) {
    let along = 0;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, az, bx, bz] = [points[i], points[i + 1], points[i + 2], points[i + 3]];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-3) continue;
      const tx = (bx - ax) / length;
      const tz = (bz - az) / length;
      const pieces = Math.ceil(length / 0.6);
      for (let k = 0; k < pieces; k++) {
        const s0 = (length * k) / pieces;
        const s1 = (length * (k + 1)) / pieces;
        const floor = (s: number): number | null => places.sheets[sheet].floorAt(ax + tx * s, az + tz * s);
        const y0 = floor(s0);
        const y1 = floor(s1);
        // not on stairs, where the steps stand clear of the ramp that floorAt follows
        if (y0 === null || y1 === null || Math.abs(y1 - y0) > 0.05) continue;
        for (const [s, side] of [
          [s0, -1],
          [s1, -1],
          [s1, 1],
          [s0, -1],
          [s1, 1],
          [s0, 1],
        ] as const) {
          // the lines overlap a little at bends
          const reach = s === s0 ? -0.02 : 0.02;
          positions.push(
            ax + tx * (s + reach) - tz * side * (PAVING / 2),
            (s === s0 ? y0 : y1) + 0.012,
            az + tz * (s + reach) + tx * side * (PAVING / 2),
          );
          face.push(along + s, ((side + 1) / 2) * PAVING, 0, 0);
        }
      }
      along += length;
    }
  }
  return { positions, face };
}

export function buildStation(
  model: Group,
  data: StationData,
  places: Places,
  uniforms: SharedUniforms,
  words: Texture,
): { inside: Group; street: Group } {
  const inside = new Group();
  const street = new Group();
  const found: { surface: Surface | 'stairwell'; positions: Float32Array; colors: Float32Array | null; floors: number[] | null }[] = [];
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const name = (node.material as Material).name;
    const surface = name === 'stairwell' ? name : SURFACES.find((s) => `station_${s}` === name);
    if (!surface) throw new Error(`station.glb: unknown material "${name}"`);
    found.push({ surface, ...corners(node), floors: null });
  });

  // each surface on its own: a shopfront is laid out from its own ends and not from those of the wall it is set in
  const faceOf = new Map<Float32Array, Float32Array>();
  for (const surface of UPRIGHT) {
    const tiles = found.filter((m) => m.surface === surface);
    for (const m of tiles) Object.assign(m, followFloor(places, m.positions));
    const faces = measureFaces(tiles.map((m) => m.positions));
    setFloors(
      faces,
      tiles.map((m) => m.floors!),
    );
    tiles.forEach((m, i) => faceOf.set(m.positions, faces[i]));
  }

  const map = zoneMap(data.areas);
  const zones = new DataTexture(map.data, map.width, map.height, RGFormat, FloatType);
  zones.needsUpdate = true;
  const shared = {
    ...uniforms,
    uWords: { value: words },
    uZones: { value: zones },
    uZoneRect: { value: new Vector4(map.minX, map.minZ, 1 / (map.width * TEXEL), 1 / (map.height * TEXEL)) },
  };

  const materials = new Map<Surface | 'stairwell', Material>();
  for (const { surface, positions, colors, floors } of found) {
    let material = materials.get(surface);
    if (!material) {
      material = surface === 'stairwell' ? stairwellMaterial(uniforms) : stationMaterial(surface, shared);
      materials.set(surface, material);
    }
    if (surface === 'stairwell') {
      const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3));
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      street.add(mesh);
      continue;
    }
    const face = floors
      ? faceOf.get(positions)!
      : surface === 'steps'
        ? measureSteps(positions)
        : new Float32Array((positions.length / 3) * 4);
    const geometry = geometryOf(positions, face);
    // the shader has to know which way a face that may lie in another one looks
    if (floors || surface === 'steps') geometry.computeVertexNormals();
    if (surface === 'gate') {
      geometry.setAttribute('color', new BufferAttribute(colors ?? new Float32Array(positions.length).fill(0.5), 3));
    }
    inside.add(new Mesh(geometry, material));
  }

  const paving = pavingAlong(places, data.walks);
  if (paving.positions.length) {
    inside.add(
      new Mesh(geometryOf(Float32Array.from(paving.positions), Float32Array.from(paving.face)), stationMaterial('tactile', shared)),
    );
  }
  return { inside, street };
}

/** Turns the loaded city model into the scene: materials per node, layering, and the deck footprint. */
import {
  Box3,
  BufferGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Vector3,
  type Material,
} from 'three';
import { CoverMask, type Bounds } from './collision';
import { createBuildingMaterial, prepareBuildingGeometry } from './facade';
import { createGroundMaterial, SURFACES, type Surface } from './ground';
import type { SharedUniforms } from './shading';

export interface City {
  group: Group;
  /** Ground under the rail deck, where the camera has to stay low. */
  deck: CoverMask;
}

function addCover(mask: CoverMask, mesh: Mesh): void {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const count = index ? index.count : position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    for (let k = 0; k < 3; k++) {
      corners[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
    }
    const [a, b, c] = corners;
    // the underside of the deck, not the piers or whatever stands on top
    if (a.y > 4 && a.y < 5.5 && b.y < 5.5 && c.y < 5.5) mask.addTriangle(a.x, a.z, b.x, b.z, c.x, c.z);
  }
}

export function buildCity(source: Group, bounds: Bounds, uniforms: SharedUniforms): City {
  const group = new Group();
  const deck = new CoverMask();
  const building = createBuildingMaterial(uniforms);
  const materials = new Map<Surface, Material>();
  const ground: { mesh: Mesh; height: number }[] = [];
  const meshes: Mesh[] = [];
  source.updateMatrixWorld(true);
  source.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });

  for (const mesh of meshes) {
    const name = (mesh.material as Material).name;
    if (name === 'building') {
      prepareBuildingGeometry(mesh.geometry);
      mesh.material = building;
      mesh.castShadow = mesh.receiveShadow = true;
    } else {
      const surface = SURFACES.find((s) => s === name);
      if (!surface) throw new Error(`city.glb: unknown material "${name}"`);
      let material = materials.get(surface);
      if (!material) materials.set(surface, (material = createGroundMaterial(surface, uniforms)));
      mesh.material = material;
      mesh.receiveShadow = true;
      mesh.castShadow = surface === 'rail_deck';
      if (surface === 'rail_deck') addCover(deck, mesh);
      else ground.push({ mesh, height: new Box3().setFromObject(mesh).max.y });
    }
  }

  // Layers are only a few cm apart, below depth precision a kilometre away: order them explicitly too.
  const heights = [...new Set(ground.map((g) => Math.round(g.height * 100)))].sort((a, b) => a - b);
  for (const { mesh, height } of ground) {
    const rank = heights.indexOf(Math.round(height * 100));
    const material = mesh.material as Material;
    material.polygonOffset = rank > 0;
    material.polygonOffsetFactor = -rank;
    material.polygonOffsetUnits = -4 * rank;
  }

  for (const mesh of meshes) {
    mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // bare earth out to the haze, so the edge of the data is never a cliff into the sky
  const margin = 2500;
  const earth = new Mesh(
    new PlaneGeometry(bounds.maxX - bounds.minX + margin * 2, bounds.maxZ - bounds.minZ + margin * 2).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ color: 0x23252a, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 16 }),
  );
  earth.position.set((bounds.minX + bounds.maxX) / 2, -0.08, (bounds.minZ + bounds.maxZ) / 2);
  group.add(earth);
  return { group, deck };
}

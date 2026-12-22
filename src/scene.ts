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
  type Texture,
} from 'three';
import { CoverMask, type Bounds } from './collision';
import { createBuildingMaterial, prepareBuildingGeometry } from './facade';
import { createGroundMaterial, SURFACES, type Surface } from './ground';
import { patchMaterial, type SharedUniforms } from './shading';

export interface City {
  group: Group;
  /** Ground under the rail deck and overhanging buildings, where the camera has to stay low. */
  ceiling: CoverMask;
}

/** Marks the ground under whatever hangs low over it: the rail deck, and building bases above passages. */
export function addCover(mask: CoverMask, mesh: Mesh): void {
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
    if (Math.min(a.y, b.y, c.y) < 4 || Math.max(a.y, b.y, c.y) > 5.5) continue;
    // only faces looking down: low roofs and piers are not ceilings
    if ((b.x - a.x) * (c.z - a.z) > (c.x - a.x) * (b.z - a.z)) mask.addTriangle(a.x, a.z, b.x, b.z, c.x, c.z);
  }
}

export function buildCity(source: Group, bounds: Bounds, uniforms: SharedUniforms, words: Texture): City {
  const group = new Group();
  const ceiling = new CoverMask();
  const building = createBuildingMaterial(uniforms, words);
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
      addCover(ceiling, mesh);
    } else {
      const surface = SURFACES.find((s) => s === name);
      if (!surface) throw new Error(`city.glb: unknown material "${name}"`);
      let material = materials.get(surface);
      if (!material) materials.set(surface, (material = createGroundMaterial(surface, uniforms)));
      mesh.material = material;
      mesh.receiveShadow = true;
      mesh.castShadow = surface === 'rail_deck';
      if (surface === 'rail_deck') addCover(ceiling, mesh);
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
  const soil = new MeshLambertMaterial({ color: 0x23252a, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 16 });
  patchMaterial(soil, uniforms, {
    key: 'earth',
    after: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * NIGHT_FILL * uNight;' },
  });
  // subdivided because two kilometre-sized triangles lose enough depth precision near the camera to show through the paving
  const earth = new Mesh(
    new PlaneGeometry(bounds.maxX - bounds.minX + margin * 2, bounds.maxZ - bounds.minZ + margin * 2, 100, 100).rotateX(-Math.PI / 2),
    soil,
  );
  earth.position.set((bounds.minX + bounds.maxX) / 2, -0.08, (bounds.minZ + bounds.maxZ) / 2);
  group.add(earth);
  return { group, ceiling };
}

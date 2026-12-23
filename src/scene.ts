/** Turns the loaded city model into the scene: materials per node and the deck footprint. */
import { BufferGeometry, Group, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

/**
 * A flat frame reaching `margin` beyond the bounds. Inside them the ground layers are complete, except where
 * stairwells go down, which nothing may cover.
 */
export function earthFrame(bounds: Bounds, margin: number): BufferGeometry {
  const { minX, maxX, minZ, maxZ } = bounds;
  // subdivided because two kilometre-sized triangles lose enough depth precision near the camera to show through
  const piece = (x0: number, z0: number, x1: number, z1: number): BufferGeometry =>
    new PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 60), Math.ceil((z1 - z0) / 60))
      .rotateX(-Math.PI / 2)
      .translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  return mergeGeometries([
    piece(minX - margin, minZ - margin, maxX + margin, minZ),
    piece(minX - margin, maxZ, maxX + margin, maxZ + margin),
    piece(minX - margin, minZ, minX, maxZ),
    piece(maxX, minZ, maxX + margin, maxZ),
  ]);
}

export function buildCity(source: Group, bounds: Bounds, uniforms: SharedUniforms, words: Texture): City {
  const group = new Group();
  const ceiling = new CoverMask();
  const building = createBuildingMaterial(uniforms, words);
  const materials = new Map<Surface, Material>();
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
    }
  }

  for (const mesh of meshes) {
    mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // bare earth out to the haze, so the edge of the data is never a cliff into the sky
  const soil = new MeshLambertMaterial({ color: 0x23252a, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 16 });
  patchMaterial(soil, uniforms, {
    key: 'earth',
    after: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * NIGHT_FILL * uNight;' },
  });
  const earth = new Mesh(earthFrame(bounds, 2500), soil);
  earth.position.y = -0.08;
  group.add(earth);
  return { group, ceiling };
}

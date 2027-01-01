/** The city in the scene: the skyline, the tiles that are loaded, their materials and the deck footprint. */
import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshDepthMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { CoverMask, type Bounds } from './collision';
import { createBuildingMaterial, prepareBuildingGeometry } from './facade';
import { createGroundMaterial, SURFACES } from './ground';
import { RoadSurface } from './roadSurface';
import { drawOnce, patchMaterial, type SharedUniforms } from './shading';
import { createMetroMaterial } from './metro';
import { tileAt, tileBounds, tileGrid, type TileGrid } from './tiles';
import { carve, type Cut } from './wallOpenings';
import type { WorldData } from './world';

/** m: the height of the bare soil, just under the ground layers. */
const SOIL = -0.08;
/** m: the most between two corners of the earth: triangles of a kilometre lose too much depth precision near the camera. */
const EARTH_CELL = 120;
/** What stands high enough to throw a shadow, besides buildings. */
const CASTS_SHADOW: readonly string[] = ['rail_deck', 'keikyu_deck', 'canopy', 'viaduct'];

/** Marks the ground under whatever hangs low over it: the rail deck, and building bases above passages. */
export function addCover(mask: CoverMask, mesh: Mesh): void {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const [a, b, c] = corners;
  const low = (corner: Vector3, at: number): boolean => {
    corner.fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(mesh.matrixWorld);
    return corner.y >= 4 && corner.y <= 5.5;
  };
  const count = index ? index.count : position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    // most faces reach the ground or the sky: the first corner out of the band ends the look at them
    if (!low(a, i) || !low(b, i + 1) || !low(c, i + 2)) continue;
    // only faces looking down: low roofs and piers are not ceilings
    if ((b.x - a.x) * (c.z - a.z) > (c.x - a.x) * (b.z - a.z)) mask.addTriangle(a.x, a.z, b.x, b.z, c.x, c.z);
  }
}

/** A flat rectangle of ground at y = 0, facing up. */
function ground(x0: number, z0: number, x1: number, z1: number): BufferGeometry {
  // subdivided because two kilometre-sized triangles lose enough depth precision near the camera to show through
  return new PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 60), Math.ceil((z1 - z0) / 60))
    .rotateX(-Math.PI / 2)
    .translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
}

/**
 * Bare earth from what is built out to `margin` beyond all of it. Inside a built part the ground layers are complete,
 * except where stairwells and railway cuttings go down, which nothing may cover, and under the stores, which have a floor
 * of their own.
 */
export function earthAround(built: readonly Bounds[], margin: number): BufferGeometry {
  /** Lines along every edge, and between them where they are far apart. */
  const lines = (edges: number[]): number[] => {
    const sorted = [...new Set([Math.min(...edges) - margin, ...edges, Math.max(...edges) + margin])].sort((a, b) => a - b);
    const between = sorted.slice(1).flatMap((to, i) => {
      const n = Math.ceil((to - sorted[i]) / EARTH_CELL);
      return Array.from({ length: n }, (_, k) => sorted[i] + ((to - sorted[i]) * (k + 1)) / n);
    });
    return [sorted[0], ...between];
  };
  const xs = lines(built.flatMap((b) => [b.minX, b.maxX]));
  const zs = lines(built.flatMap((b) => [b.minZ, b.maxZ]));
  const index: number[] = [];
  for (let j = 0; j + 1 < zs.length; j++) {
    const z = (zs[j] + zs[j + 1]) / 2;
    const row = built.filter((b) => z > b.minZ && z < b.maxZ);
    for (let i = 0; i + 1 < xs.length; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      if (row.some((b) => x > b.minX && x < b.maxX)) continue;
      const [near, far] = [j * xs.length + i, (j + 1) * xs.length + i];
      index.push(near, far, near + 1, near + 1, far, far + 1);
    }
  }
  const points = zs.flatMap((z) => xs.flatMap((x) => [x, 0, z]));
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(points, 3))
    .setAttribute(
      'normal',
      new Float32BufferAttribute(
        points.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    )
    .setIndex(index);
}

/** The meshes of a model, each to be placed on its own where the model has it. */
function meshesOf(model: Group): Mesh[] {
  const meshes: Mesh[] = [];
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
}

export class City {
  readonly group = new Group();
  /** Ground under the rail deck and overhanging buildings, where the camera has to stay low. */
  readonly ceiling = new CoverMask();
  /** Where the road runs, as far as it is there. */
  readonly road: Pick<RoadSurface, 'covers'> = { covers: (x, z) => this.roads.get(tileAt(this.grid, x, z))?.covers(x, z) ?? false };
  private readonly concourses = new Map<string, RoadSurface>();
  private readonly grid: TileGrid;
  private readonly roads = new Map<string, RoadSurface>();
  /** By the name a mesh has its material under in the model files. */
  private readonly materials = new Map<string, Material>();
  /** What is there for a tile that is not: its part of the skyline and a square of bare ground. */
  private readonly standIns = new Map<string, Object3D[]>();
  private readonly tiles = new Map<string, Mesh[]>();
  private readonly covered = new Set<string>();
  private readonly within: Mesh[] = [];
  private opened = false;

  /** `cuts` are openings in the city for what stands in it but is made by the game itself (malls.ts). */
  constructor(
    skyline: Group,
    data: Pick<WorldData, 'bounds' | 'tiles'>,
    uniforms: SharedUniforms,
    words: Texture,
    private readonly cuts: readonly Cut[] = [],
  ) {
    this.materials.set('building', createBuildingMaterial(uniforms, words));
    this.materials.set('metro', createMetroMaterial(uniforms));
    for (const surface of SURFACES) this.materials.set(surface, createGroundMaterial(surface, uniforms));

    const soil = new MeshLambertMaterial({ color: 0x5e5b56, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 16 });
    patchMaterial(soil, uniforms, {
      key: 'earth',
      after: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * NIGHT_FILL * uNight;' },
    });
    const lay = (geometry: BufferGeometry): Mesh => {
      const mesh = new Mesh(geometry, soil);
      mesh.position.y = SOIL;
      this.group.add(mesh);
      return mesh;
    };
    this.grid = tileGrid(data);
    const { names, strips, under = {} } = this.grid;
    // bare earth out to the haze and about as light as pavement, so the edge of the data is no cliff into the sky and no black gap
    lay(earthAround([data.bounds, ...Object.values(strips ?? {})], 2500));
    for (const name of names) {
      if (name in under) continue;
      const { minX, minZ, maxX, maxZ } = tileBounds(this.grid, name);
      const bounds = strips?.[name] ?? data.bounds;
      this.standIns.set(name, [lay(ground(minX, minZ, Math.min(maxX, bounds.maxX), Math.min(maxZ, bounds.maxZ)))]);
    }

    // the high buildings of every tile, which stand in for it until it is in, and the bay and its far shore, which always show
    for (const mesh of meshesOf(skyline)) {
      this.place(mesh, (mesh.material as Material).name, 'skyline.glb');
      this.standIns.get(mesh.name.replace('skyline_', ''))?.push(mesh);
    }
    this.group.add(this.samples());
  }

  /**
   * Puts a tile's model up a mesh per step. What stands in for it makes way with the last one, so that there is never
   * a gap.
   */
  *show(name: string, model: Group): Generator<void> {
    const meshes = meshesOf(model);
    const shown: Mesh[] = [];
    this.tiles.set(name, shown);
    for (const [i, mesh] of meshes.entries()) {
      if (i > 0) yield;
      const { name: kind } = mesh.material as Material;
      if (kind === 'road') this.roads.set(name, RoadSurface.of(mesh));
      if (kind === 'concourse') this.concourses.set(name, RoadSurface.of(mesh, kind));
      const walls = carve(mesh.geometry, mesh.matrixWorld, this.cuts);
      this.place(mesh, kind, `tiles/${name}.glb`);
      // the mask keeps what it was told: once is enough, however often a tile comes back
      if (!this.covered.has(name) && (kind === 'building' || kind.endsWith('_deck'))) addCover(this.ceiling, mesh);
      drawOnce(mesh);
      shown.push(mesh);
      if (walls) {
        const within = new Mesh(walls, mesh.material);
        within.matrixWorld.copy(mesh.matrix);
        this.place(within, kind, `tiles/${name}.glb`);
        within.visible = !this.opened;
        this.within.push(within);
        shown.push(within);
      }
    }
    this.covered.add(name);
    this.standIn(name, false);
  }

  /** Whether the walls that stand in the rooms cut out of the city are left out, for someone who is in them. */
  set open(open: boolean) {
    this.opened = open;
    for (const mesh of this.within) mesh.visible = !open;
  }

  /** JR's concourses under the tracks are part of the street-level tiles. */
  inConcourse(x: number, z: number): boolean {
    return this.concourses.get(tileAt(this.grid, x, z))?.covers(x, z) ?? false;
  }

  /** Takes a tile down, however much of it is up. */
  hide(name: string): void {
    for (const mesh of this.tiles.get(name) ?? []) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      const i = this.within.indexOf(mesh);
      if (i >= 0) this.within.splice(i, 1);
    }
    this.tiles.delete(name);
    this.roads.delete(name);
    this.concourses.delete(name);
    this.standIn(name, true);
  }

  private standIn(name: string, visible: boolean): void {
    for (const node of this.standIns.get(name) ?? []) node.visible = visible;
  }

  /** Gives a mesh of a model file its material of the game and adds it to the city. */
  private place(mesh: Mesh, kind: string, file: string): void {
    const material = this.materials.get(kind);
    if (!material) throw new Error(`${file}: unknown material "${kind}"`);
    if (kind === 'building' || kind === 'metro') prepareBuildingGeometry(mesh.geometry);
    mesh.material = material;
    this.shade(mesh, kind);
    mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }

  private shade(mesh: Mesh, kind: string): void {
    mesh.castShadow = kind === 'building' || CASTS_SHADOW.includes(kind);
    mesh.receiveShadow = kind !== 'metro';
  }

  /**
   * One unseen triangle of every ground material, so that their shaders are compiled with everything else at the
   * start, not when the first tile with a canopy or a viaduct comes up. A shader goes by the attributes and the
   * shadow of what it draws, so each is as tools/build_world.py exports that surface.
   */
  private samples(): Group {
    const samples = new Group();
    samples.visible = false;
    for (const surface of SURFACES) {
      // the canopy has colours of its own, with an alpha, and is shaded flat; the rest of the ground has normals
      const [name, size] = surface === 'canopy' ? ['color', 4] : ['normal', 3];
      const triangle = new BufferGeometry()
        .setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
        .setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
      const mesh = new Mesh(triangle, this.materials.get(surface));
      this.shade(mesh, surface);
      // three builds a shadow shader for whichever caster happens to need one first: a material of its own sees that
      // this one's is among them
      if (mesh.castShadow) mesh.customDepthMaterial = new MeshDepthMaterial();
      samples.add(mesh);
    }
    return samples;
  }
}

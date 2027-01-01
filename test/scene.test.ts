import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  PlaneGeometry,
  Raycaster,
  Texture,
  Vector3,
  type Material,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CoverMask } from '../src/collision';
import { SURFACES } from '../src/ground';
import { addCover, City, earthAround } from '../src/scene';
import { createSharedUniforms } from '../src/shading';
import { compile } from './shader.fixture';

/** A level 6 m triangle at height y, seen from below when `down`. */
function slab(x: number, y: number, down: boolean): Mesh {
  const corners = [x, y, 0, x + 6, y, 0, x, y, 6];
  if (!down) corners.splice(3, 6, ...corners.slice(6), ...corners.slice(3, 6));
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3)));
}

describe('low ceilings for the camera', () => {
  it('marks undersides at clearance height, not roofs or high overhangs', () => {
    const mask = new CoverMask();
    addCover(mask, slab(0, 5, true));
    addCover(mask, slab(20, 5, false));
    addCover(mask, slab(40, 9, true));
    expect(mask.covers(1, 1)).toBe(true);
    expect(mask.covers(21, 1)).toBe(false);
    expect(mask.covers(41, 1)).toBe(false);
  });
});

/** A mesh of a model file, the name of whose material says what it is. */
function node(material: string, geometry: BufferGeometry = slab(0, 5, true).geometry): Mesh {
  const vertices = geometry.getAttribute('position').count;
  for (const name of ['uv', 'uv1']) geometry.setAttribute(name, new BufferAttribute(new Float32Array(vertices * 2), 2));
  return new Mesh(geometry, new MeshBasicMaterial({ name: material }));
}

/** A model of one tile, a mesh of each of the named materials. */
const model = (...materials: string[]): Group => new Group().add(...materials.map((name) => node(name)));

const bounds = { minX: 0, maxX: 800, minZ: 0, maxZ: 500 };
const uniforms = createSharedUniforms(new Texture(), bounds);
const words = new Texture();

/** Two tiles of 500 m side by side, the map ending 300 m into the second. */
function city(): City {
  const skyline = model('building', 'building');
  skyline.children.forEach((mesh, i) => (mesh.name = `skyline_${i}_0`));
  return new City(skyline, { bounds, tiles: { size: 500, names: ['0_0', '1_0'] } }, uniforms, words);
}

/** The meshes of the city that are drawn, the ground frame and the hidden shader samples aside. */
const drawn = (of: City): Mesh[] => of.group.children.slice(1).filter((mesh) => mesh instanceof Mesh && mesh.visible) as Mesh[];

function showAll(of: City, name: string, tile: Group): void {
  const steps = of.show(name, tile);
  while (!steps.next().done);
}

/** The corners of a box around a geometry, moved to where its mesh stands. */
function extent(mesh: Mesh): number[][] {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  return [min, max].map((corner) => corner.clone().add(mesh.position).toArray());
}

describe('tiles of the city', () => {
  it('stands in for a tile with its skyline and bare ground until the last mesh of it is in', () => {
    const scene = city();
    const standIns = drawn(scene);
    expect(standIns).toHaveLength(4);
    const tile = model('building', 'road', 'road');
    const show = scene.show('1_0', tile);
    for (const meshes of [1, 2]) {
      expect(show.next().done).toBe(false);
      expect(drawn(scene)).toHaveLength(4 + meshes);
      expect(drawn(scene)).toEqual(expect.arrayContaining(standIns));
    }
    expect(show.next().done).toBe(true);
    // three meshes, and the skyline and ground of the other tile
    expect(drawn(scene)).toHaveLength(5);
  });

  it('has a mesh drawn once wherever the camera looks, so that it is uploaded at once', () => {
    const scene = city();
    const tile = model('road');
    const [road] = tile.children;
    scene.show('0_0', tile).next();
    expect(road.frustumCulled).toBe(false);
    road.onAfterRender(null as never, null as never, null as never, null as never, null as never, null as never);
    expect(road.frustumCulled).toBe(true);
  });

  it('frees a tile that is taken down, puts its stand-ins back and marks its ceilings only once', () => {
    const scene = city();
    const standIns = drawn(scene);
    const marked = vi.spyOn(scene.ceiling, 'addTriangle');
    let freed = 0;
    for (let visit = 1; visit <= 2; visit++) {
      const tile = model('building', 'road');
      tile.traverse((mesh) => mesh instanceof Mesh && mesh.geometry.addEventListener('dispose', () => freed++));
      showAll(scene, '0_0', tile);
      scene.hide('0_0');
      expect(drawn(scene)).toEqual(standIns);
      expect(freed).toBe(2 * visit);
    }
    expect(marked).toHaveBeenCalledTimes(1);
    expect(scene.ceiling.covers(1, 1)).toBe(true);
  });

  it('leaves the walls out that stand in the rooms cut into it, for whoever is in there', () => {
    const skyline = model('building');
    const cuts = [{ x: 2, z: 2, yaw: 0, w: 2, d: 2, y0: 0, y1: 9, keep: true }];
    const scene = new City(skyline, { bounds, tiles: { size: 500, names: ['0_0'] } }, uniforms, words, cuts);
    const indexed = (): Group => {
      const tile = model('building');
      (tile.children[0] as Mesh).geometry.setIndex([0, 1, 2]);
      return tile;
    };
    const before = drawn(scene).length;
    showAll(scene, '0_0', indexed());
    const all = drawn(scene).length;
    scene.open = true;
    expect(drawn(scene)).toHaveLength(all - 1);
    scene.hide('0_0');
    expect(drawn(scene)).toHaveLength(before);
    // a tile that comes in meanwhile is open at once
    showAll(scene, '0_0', indexed());
    expect(drawn(scene)).toHaveLength(all - 1);
    scene.open = false;
    expect(drawn(scene)).toHaveLength(all);
  });

  it('takes down a tile that is only half up', () => {
    const scene = city();
    const standIns = drawn(scene);
    const show = scene.show('0_0', model('road', 'building', 'marking'));
    show.next();
    show.next();
    scene.hide('0_0');
    expect(drawn(scene)).toEqual(standIns);
    expect(scene.road.covers(1, 1)).toBe(false);
  });

  it('refuses a material it does not know', () => {
    const show = city().show('0_0', model('lava'));
    expect(() => show.next()).toThrow('tiles/0_0.glb: unknown material "lava"');
  });

  it('recognizes a street-level concourse only on its floor while the tile is loaded', () => {
    const scene = city();
    showAll(scene, '0_0', model('concourse'));
    expect(scene.inConcourse(1, 1)).toBe(true);
    expect(scene.inConcourse(5, 5)).toBe(false);
    expect(scene.road.covers(1, 1)).toBe(false);
    scene.hide('0_0');
    expect(scene.inConcourse(1, 1)).toBe(false);
  });

  it('knows where the road runs only while that tile is in', () => {
    const scene = city();
    const covered = (): boolean[] => [scene.road.covers(100, 100), scene.road.covers(110, 100), scene.road.covers(600, 100)];
    expect(covered()).toEqual([false, false, false]);
    showAll(scene, '0_0', new Group().add(node('road', new PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(100, 0, 100))));
    expect(covered()).toEqual([true, false, false]);
    scene.hide('0_0');
    expect(covered()).toEqual([false, false, false]);
  });
});

describe('the models turned into the scene', () => {
  /** A building over a passage, two stretches of road, their paint, a piece of the rail deck and a canopy. */
  function tile(): { model: Group; meshes: Mesh[] } {
    const flat = (): BufferGeometry => new PlaneGeometry(4, 4).rotateX(-Math.PI / 2);
    const under = (x: number): BufferGeometry => new PlaneGeometry(6, 6).rotateX(Math.PI / 2).translate(x, 5, 0);
    const meshes = [
      node('building', new BoxGeometry(6, 6, 6).translate(0, 7.5, 0)),
      node('road', flat()),
      node('road', flat()),
      node('marking', flat()),
      node('rail_deck', under(30)),
      node('canopy', under(60)),
      node('viaduct', flat()),
    ];
    // as in the files, the meshes hang under nodes that may stand anywhere
    const model = new Group().add(new Group().add(...meshes));
    model.position.x = 10;
    return { model, meshes };
  }

  it('keeps every mesh where it stood, its place fixed, on a frame of bare earth', () => {
    const scene = city();
    const { model, meshes } = tile();
    showAll(scene, '0_0', model);
    for (const mesh of meshes) {
      expect([mesh.parent, mesh.position.x, mesh.matrixAutoUpdate]).toEqual([scene.group, 10, false]);
      expect(mesh.matrix.elements[12]).toBe(10);
    }
    const earth = scene.group.children[0] as Mesh;
    expect(earth.position.y).toBeLessThan(0);
    // out to the haze, far beyond the map
    expect(extent(earth)[0][0]).toBeLessThan(bounds.minX - 1000);
    expect(extent(earth)[1][0]).toBeGreaterThan(bounds.maxX + 1000);
    expect(compile(earth.material as Material).uniforms.uNight).toBe(uniforms.uNight);
  });

  it('puts a square of bare earth under each tile, no further than the map goes', () => {
    const squares = drawn(city()).filter((mesh) => mesh.position.y < 0);
    const corners = squares.map(extent).map(([[west, , north], [east, , south]]) => [west, north, east, south]);
    expect(corners).toEqual([
      [0, 0, 500, 500],
      [500, 0, 800, 500],
    ]);
  });

  it('dresses each by its name, one material for all of a kind, and says which casts a shadow', () => {
    const scene = city();
    const [first, second] = [tile(), tile()];
    showAll(scene, '0_0', first.model);
    showAll(scene, '1_0', second.model);
    const [building, road, more, marking, deck] = first.meshes;
    expect(more.material).toBe(road.material);
    expect(second.meshes.map((mesh, i) => mesh.material === first.meshes[i].material)).not.toContain(false);
    expect(marking.material).not.toBe(road.material);
    expect(deck.material).not.toBe(building.material);
    expect(first.meshes.map((mesh) => [mesh.castShadow, mesh.receiveShadow])).toEqual([
      [true, true],
      [false, true],
      [false, true],
      [false, true],
      [true, true],
      [true, true],
      [true, true],
    ]);
    // the facade shader reads the wall coordinates under names of its own
    expect(Object.keys(building.geometry.attributes)).toEqual(expect.arrayContaining(['aWall', 'aStyle']));
    expect(building.geometry.getAttribute('uv')).toBeUndefined();
    expect(compile(building.material as Material).uniforms.uWords.value).toBe(words);
  });

  it('has no earth and no shadows of its own for what lies under the city', () => {
    const grid = { bounds, tiles: { size: 500, names: ['0_0', 'm08'], under: { m08: { minX: 100, maxX: 300, minZ: 0, maxZ: 90 } } } };
    const scene = new City(model('building'), grid, uniforms, words);
    const before = drawn(scene).length;
    const station = model('metro');
    showAll(scene, 'm08', station);
    expect(drawn(scene)).toHaveLength(before + 1);
    const [mesh] = station.children.length ? (station.children as Mesh[]) : drawn(scene).slice(-1);
    expect([mesh.castShadow, mesh.receiveShadow]).toEqual([false, false]);
    expect(mesh.geometry.getAttribute('aStyle')).toBeDefined();
    scene.hide('m08');
    expect(drawn(scene)).toHaveLength(before);
  });

  it('dresses the skyline as the buildings it stands in for', () => {
    const scene = city();
    const skyline = drawn(scene).filter((mesh) => mesh.name.startsWith('skyline_'));
    const { model, meshes } = tile();
    showAll(scene, '0_0', model);
    expect(skyline).toHaveLength(2);
    for (const mesh of skyline) {
      expect(mesh.material).toBe(meshes[0].material);
      expect([mesh.castShadow, mesh.geometry.getAttribute('aWall') !== undefined]).toEqual([true, true]);
    }
  });

  it('knows where the camera has to stay low: under the deck and over passages', () => {
    const scene = city();
    const low = (): boolean[] => [10, 40, 25, 70].map((x) => scene.ceiling.covers(x, 0));
    expect(low()).toEqual([false, false, false, false]);
    showAll(scene, '0_0', tile().model);
    // not under a canopy, which the camera may pass through
    expect(low()).toEqual([true, true, false, false]);
  });

  it('has the shader of every ground surface made ready at the start, on a triangle that is not seen', () => {
    const scene = city();
    const samples = scene.group.children.find((child) => child instanceof Group)!;
    expect(samples.visible).toBe(false);
    const meshes = SURFACES.map((surface) => node(surface));
    showAll(scene, '0_0', new Group().add(...meshes));
    expect(samples.children).toHaveLength(SURFACES.length);
    SURFACES.forEach((surface, i) => {
      const sample = samples.children[i] as Mesh;
      // a shader goes by the material, the shadow and the attributes of what it draws
      expect(sample.material).toBe(meshes[i].material);
      expect([sample.castShadow, sample.receiveShadow]).toEqual([meshes[i].castShadow, meshes[i].receiveShadow]);
      expect(sample.customDepthMaterial instanceof MeshDepthMaterial).toBe(sample.castShadow);
      const attributes = Object.entries(sample.geometry.attributes).map(([name, attribute]) => [name, attribute.itemSize]);
      expect(attributes).toEqual([['position', 3], surface === 'canopy' ? ['color', 4] : ['normal', 3]]);
    });
  });

  it('lays earth all round what is built, and none in it, where stairs and cuttings go down', () => {
    // the second part stands clear of the first, and the third in the corner between them
    const built = [
      { minX: -100, maxX: 100, minZ: -60, maxZ: 60 },
      { minX: 300, maxX: 550, minZ: 40, maxZ: 290 },
      { minX: 100, maxX: 300, minZ: 60, maxZ: 90 },
    ];
    const earth = new Mesh(earthAround(built, 500), new MeshBasicMaterial());
    const { min, max } = new Box3().setFromObject(earth);
    expect([min.toArray(), max.toArray()]).toEqual([
      [-600, 0, -560],
      [1050, 0, 790],
    ]);
    const covered = (x: number, z: number): boolean =>
      new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0)).intersectObject(earth).length > 0;
    for (let x = -595; x < 1050; x += 35) {
      for (let z = -555; z < 790; z += 35) {
        const inside = built.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
        expect(covered(x, z), `${x} ${z}`).toBe(!inside);
      }
    }
  });
});

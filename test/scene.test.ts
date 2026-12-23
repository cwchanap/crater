import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { CoverMask } from '../src/collision';
import { addCover, buildCity, earthFrame } from '../src/scene';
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

describe('the city model turned into the scene', () => {
  const bounds = { minX: -100, maxX: 100, minZ: -60, maxZ: 60 };
  const uniforms = createSharedUniforms(new Texture(), bounds);
  const words = new Texture();
  const node = (name: string, geometry: BufferGeometry): Mesh => new Mesh(geometry, new MeshStandardMaterial({ name }));

  /** A building over a passage, two stretches of road, their paint and a piece of the rail deck, moved 10 m east. */
  function city() {
    const box = new BoxGeometry(6, 6, 6).translate(0, 7.5, 0);
    box.setAttribute('uv1', box.getAttribute('uv').clone());
    const flat = (): BufferGeometry => new PlaneGeometry(4, 4).rotateX(-Math.PI / 2);
    const deck = new PlaneGeometry(6, 6).rotateX(Math.PI / 2).translate(30, 5, 0);
    const meshes = [node('building', box), node('road', flat()), node('road', flat()), node('marking', flat()), node('rail_deck', deck)];
    const source = new Group().add(new Group().add(...meshes));
    source.position.x = 10;
    return { meshes, ...buildCity(source, bounds, uniforms, words) };
  }

  it('keeps every mesh where it stood, its place fixed, on a frame of bare earth', () => {
    const { group, meshes } = city();
    expect(group.children).toHaveLength(meshes.length + 1);
    for (const mesh of meshes) {
      expect([mesh.parent, mesh.position.x, mesh.matrixAutoUpdate]).toEqual([group, 10, false]);
      expect(mesh.matrix.elements[12]).toBe(10);
    }
    const earth = group.children.at(-1) as Mesh;
    expect(earth.position.y).toBeLessThan(0);
    expect(compile(earth.material as MeshStandardMaterial).uniforms.uNight).toBe(uniforms.uNight);
  });

  it('dresses each by its name, one material for all of a kind, and says which casts a shadow', () => {
    const { meshes } = city();
    const [building, road, more, marking, deck] = meshes;
    expect(more.material).toBe(road.material);
    expect(marking.material).not.toBe(road.material);
    expect(meshes.map((m) => [m.castShadow, m.receiveShadow])).toEqual([
      [true, true],
      [false, true],
      [false, true],
      [false, true],
      [true, true],
    ]);
    // the facade shader reads the wall coordinates under names of its own
    expect(Object.keys(building.geometry.attributes)).toEqual(expect.arrayContaining(['aWall', 'aStyle']));
    expect(building.geometry.getAttribute('uv')).toBeUndefined();
    expect(compile(building.material as MeshStandardMaterial).uniforms.uWords.value).toBe(words);
    expect(deck.material).not.toBe(building.material);
  });

  it('knows where the camera has to stay low: under the deck and over passages', () => {
    const { ceiling } = city();
    expect([ceiling.covers(10, 0), ceiling.covers(40, 0), ceiling.covers(25, 0)]).toEqual([true, true, false]);
  });

  it('refuses a mesh it has no material for', () => {
    const source = new Group().add(node('glass', new BoxGeometry()));
    expect(() => buildCity(source, bounds, uniforms, words)).toThrow('city.glb: unknown material "glass"');
  });

  it('frames the bounds in earth without covering anything inside them', () => {
    const frame = earthFrame(bounds, 500);
    frame.computeBoundingBox();
    expect([frame.boundingBox!.min.toArray(), frame.boundingBox!.max.toArray()]).toEqual([
      [-600, expect.closeTo(0), -560],
      [600, expect.closeTo(0), 560],
    ]);
    const position = frame.getAttribute('position');
    const index = frame.index!;
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map((k) => index.getX(i + k));
      const x = corners.reduce((sum, c) => sum + position.getX(c), 0) / 3;
      const z = corners.reduce((sum, c) => sum + position.getZ(c), 0) / 3;
      expect(Math.abs(x) < 100 && Math.abs(z) < 60).toBe(false);
    }
  });
});

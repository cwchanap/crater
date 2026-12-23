import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { RoadSurface } from '../src/roadSurface';

/** A mesh of one triangle with the corners (0, 0), (40, 0) and (0, 40), of the material `name`. */
function triangle(name: string): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 40, 0, 0, 0, 0, 40]), 3));
  return new Mesh(geometry, new MeshBasicMaterial({ name }));
}

describe('where the road is', () => {
  it('is wherever the mesh of the material road lies, as its node places it', () => {
    const city = new Group();
    const road = triangle('road');
    road.position.set(100, 0, -50);
    city.add(road, triangle('sidewalk'));
    const surface = RoadSurface.of(city);
    expect(surface.covers(101, -49)).toBe(true);
    expect(surface.covers(119, -31)).toBe(true);
    // beyond the long side, outside the other two, and under the sidewalk
    expect(surface.covers(125, -25)).toBe(false);
    expect(surface.covers(99, -49)).toBe(false);
    expect(surface.covers(101, -51)).toBe(false);
    expect(surface.covers(1, 1)).toBe(false);
  });

  it('takes triangles wound either way', () => {
    const surface = new RoadSurface([0, 0, 0, 10, 10, 0]);
    expect(surface.covers(2, 2)).toBe(true);
    expect(surface.covers(8, 8)).toBe(false);
  });

  it('is not misled by a triangle with no area', () => {
    const surface = new RoadSurface([1, 1, 1, 1, 1, 1, 0, 0, 2, 2, 4, 4]);
    expect(surface.covers(3, 1)).toBe(false);
    expect(surface.covers(6, 6)).toBe(false);
  });
});

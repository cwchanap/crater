import { BufferAttribute, BufferGeometry, Color, Mesh } from 'three';
import { expect, it } from 'vitest';
import { crate } from '../src/crate';
import { wardrobe } from '../src/uniform';

/** A mesh of one vertex for each colour, at these heights and depths. */
function cloth(...vertices: [colour: [number, number, number], y: number, z: number][]): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices.flatMap(([, y, z]) => [0, y, z])), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(vertices.flatMap(([colour]) => colour)), 3));
  return new Mesh(geometry);
}
const colours = ({ geometry }: Mesh): number[][] => {
  const colour = geometry.getAttribute('color');
  return Array.from({ length: colour.count }, (_, i) =>
    new Color()
      .fromBufferAttribute(colour, i)
      .toArray()
      .map((c) => +c.toFixed(2)),
  );
};

it('the uniform goes over the jacket and the backpack, and off again', () => {
  const [jacket, trousers, skin, pack] = [
    [0.8, 0.1, 0.05],
    [0.05, 0.08, 0.2],
    [0.8, 0.6, 0.5],
    [0.1, 0.15, 0.3],
  ] as [number, number, number][];
  const body = cloth([jacket, 0.4, 0.1], [trousers, 0, 0], [skin, 0.5, 0.1], [pack, 0.3, -0.3]);
  const arm = cloth([jacket, -0.1, 0], [skin, -0.5, 0]);
  const bare = new Mesh(new BufferGeometry());
  const dress = wardrobe(body, arm, bare);

  dress(true);
  const [top, legs, neck, back] = colours(body);
  expect(top[1]).toBeGreaterThan(top[0]);
  expect(back).toEqual(top);
  expect([legs, neck]).toEqual([trousers, skin]);
  expect(colours(arm)).toEqual([top, skin]);
  // flat over the back, where the backpack was
  expect(body.geometry.getAttribute('position').getZ(3)).toBeGreaterThan(-0.15);

  dress(false);
  expect(colours(body)).toEqual([jacket, trousers, skin, pack]);
  expect(body.geometry.getAttribute('position').getZ(3)).toBeCloseTo(-0.3);
});

it('the crate stands on its bottom, half a metre wide', () => {
  const geometry = crate();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect(min.y).toBeCloseTo(0);
  expect(max.x - min.x).toBeCloseTo(0.52, 1);
  expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
});

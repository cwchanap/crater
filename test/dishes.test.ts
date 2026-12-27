import { Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Dish } from '../src/dining';
import { Dishes } from '../src/dishes';

/** Each a box as high as its place in the list, by which it is known again. */
const NODES = ['dish_shoyu', 'dish_shoyu_food', 'dish_gyoza', 'dish_gyoza_food'];
function model(): Group {
  return new Group().add(
    ...NODES.map((name, i) => {
      const mesh = new Mesh(new BoxGeometry(0.2, i + 1, 0.2), new MeshStandardMaterial());
      mesh.name = name;
      return mesh;
    }),
  );
}
const drawn = (node: Object3D): string[] =>
  (node === food ? food.children[0] : node).children
    .filter((child): child is Mesh => child instanceof Mesh)
    .map(({ geometry }) => {
      geometry.computeBoundingBox();
      return NODES[Math.round(geometry.boundingBox!.max.y * 2) - 1];
    });
const dish = (more: Partial<Dish> = {}): Dish => ({ meal: 'shoyu', at: [3, 1, -4], yaw: 0.5, left: 1, ...more });

let dishes: Dishes;
let food: Object3D;
beforeEach(() => {
  dishes = new Dishes(model());
  food = dishes.group.children.find((child) => child instanceof Group)!;
});

describe('the dish on the table', () => {
  it('is there only when one is', () => {
    expect(dishes.group.visible).toBe(false);
    dishes.update(dish());
    expect([dishes.group.visible, dishes.group.position.toArray(), dishes.group.rotation.y]).toEqual([true, [3, 1, -4], 0.5]);
    expect([drawn(dishes.group), drawn(food)]).toEqual([['dish_shoyu'], ['dish_shoyu_food']]);
    dishes.update(null);
    expect(dishes.group.visible).toBe(false);
  });

  it('empties as it is eaten, down to the crockery', () => {
    dishes.update(dish());
    expect([food.visible, food.children[0].scale.y]).toEqual([true, 1]);
    dishes.update(dish({ left: 0.4 }));
    expect(food.children[0].scale.y).toBeCloseTo(0.4);
    dishes.update(dish({ left: 0 }));
    expect([dishes.group.visible, food.visible]).toEqual([true, false]);
  });

  it('empties each of two bowls about its own middle', () => {
    // as wide as the noodles, and as the soup beside them
    const parts = [
      new CylinderGeometry(0.088, 0.088, 0.045, 12).translate(-0.075, 0.05, -0.01),
      new CylinderGeometry(0.057, 0.057, 0.01, 12).translate(0.105, 0.05, 0.03),
    ];
    const nodes = [new BoxGeometry(), mergeGeometries(parts)].map((geometry) => new Mesh(geometry, new MeshStandardMaterial()));
    nodes.forEach((mesh, i) => (mesh.name = ['dish_tsukemen', 'dish_tsukemen_food'][i]));
    dishes = new Dishes(new Group().add(...nodes));
    food = dishes.group.children.find((child) => child instanceof Group)!;
    const middles = (left: number): number[][] => {
      dishes.update(dish({ meal: 'tsukemen', at: [0, 0, 0], yaw: 0, left }));
      dishes.group.updateMatrixWorld(true);
      return food.children.map((bowl) => {
        const { x, z } = new Box3().setFromObject(bowl).getCenter(new Vector3());
        return [x, z].map((n) => Math.round(n * 1000) / 1000);
      });
    };
    expect(middles(1)).toEqual([
      [-0.075, -0.01],
      [0.105, 0.03],
    ]);
    expect(middles(0.1)).toEqual(middles(1));
  });

  it('makes room for the next', () => {
    dishes.update(dish());
    dishes.update(dish({ meal: 'gyoza' }));
    expect([drawn(dishes.group), drawn(food)]).toEqual([['dish_gyoza'], ['dish_gyoza_food']]);
  });

  it('has to be in the model', () => {
    expect(() => dishes.update(dish({ meal: 'pizza' }))).toThrow('stores.glb has no node "dish_pizza"');
  });
});

import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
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
  node.children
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
    expect([food.visible, food.scale.y]).toEqual([true, 1]);
    dishes.update(dish({ left: 0.4 }));
    expect(food.scale.y).toBeCloseTo(0.4);
    dishes.update(dish({ left: 0 }));
    expect([dishes.group.visible, food.visible]).toEqual([true, false]);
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

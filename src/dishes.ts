/** Draws the dish that stands before the player in a restaurant, from the nodes `dish_<id>` of stores.glb. */
import { Group, Matrix4, Mesh, type Object3D } from 'three';
import type { Dish } from './dining';
import { lerp } from './math';
import { materials, split } from './storeModel';

export class Dishes {
  readonly group = new Group();
  private readonly food = new Group();
  /** Which dish is drawn. */
  private shown: string | null = null;
  private readonly material = materials();

  constructor(private readonly model: Object3D) {
    this.group.add(this.food);
    this.group.visible = false;
  }

  update(dish: Dish | null): void {
    this.group.visible = dish !== null;
    if (!dish) return;
    if (dish.meal !== this.shown) this.fill(dish.meal);
    this.group.position.set(...dish.at);
    this.group.rotation.y = dish.yaw;
    // it sinks into the bowl, which is narrower down there
    this.food.visible = dish.left > 0;
    const wide = lerp(0.62, 1, dish.left);
    this.food.scale.set(wide, Math.max(dish.left, 0.01), wide);
    this.food.position.y = 0.014 * (1 - dish.left);
  }

  private fill(meal: string): void {
    this.shown = meal;
    for (const old of this.group.children.filter((child): child is Mesh => child instanceof Mesh)) this.drop(this.group, old);
    for (const old of [...this.food.children] as Mesh[]) this.drop(this.food, old);
    this.group.add(...this.draw(`dish_${meal}`));
    this.food.add(...this.draw(`dish_${meal}_food`));
  }

  private drop(from: Object3D, mesh: Mesh): void {
    from.remove(mesh);
    mesh.geometry.dispose();
  }

  private draw(name: string): Mesh[] {
    const node = this.model.getObjectByName(name);
    if (!node) throw new Error(`stores.glb has no node "${name}"`);
    return split(node, new Matrix4()).map(([surface, geometry]) => new Mesh(geometry, this.material[surface]));
  }
}

/** Draws the dish that stands before the player in a restaurant, from the nodes `dish_<id>` of stores.glb. */
import { type BufferGeometry, Group, Matrix4, Mesh, type Object3D } from 'three';
import type { Dish } from './dining';
import { lerp } from './math';
import { materials, split } from './storeModel';

/** m from the middle of a dish: where its bowls stand, if there is more than the one in the middle (tools/store_food.py). */
const BOWLS: Record<string, [x: number, z: number][]> = {
  tsukemen: [
    [-0.075, -0.01],
    [0.105, 0.03],
  ],
};

/** The faces of `food` that are nearest to the bowl at `own`, as seen from there. */
function within(food: BufferGeometry, bowls: [x: number, z: number][], own: [x: number, z: number]): BufferGeometry {
  const at = food.getAttribute('position');
  const far = (i: number, [x, z]: [x: number, z: number]): number => Math.hypot(at.getX(i) - x, at.getZ(i) - z);
  const corners = Array.from(food.index!.array);
  const faces = corners.filter((_, k) => {
    const first = corners[k - (k % 3)];
    return bowls.every((bowl) => far(first, own) <= far(first, bowl));
  });
  return food.clone().setIndex(faces).toNonIndexed().translate(-own[0], 0, -own[1]);
}

export class Dishes {
  readonly group = new Group();
  /** What is in it: a group for each bowl, about the middle of that. */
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
    // it sinks into its bowl, which is narrower down there
    this.food.visible = dish.left > 0;
    const wide = lerp(0.62, 1, dish.left);
    for (const bowl of this.food.children) bowl.scale.set(wide, Math.max(dish.left, 0.01), wide);
    this.food.position.y = 0.014 * (1 - dish.left);
  }

  private fill(meal: string): void {
    this.shown = meal;
    this.clear(this.group);
    for (const bowl of this.food.children) this.clear(bowl);
    this.group.add(...this.draw(`dish_${meal}`));
    const food = this.draw(`dish_${meal}_food`);
    const bowls = BOWLS[meal] ?? [[0, 0]];
    this.food.clear().add(
      ...bowls.map(([x, z]) => {
        const bowl = new Group().add(...food.map((mesh) => new Mesh(within(mesh.geometry, bowls, [x, z]), mesh.material)));
        bowl.position.set(x, 0, z);
        return bowl;
      }),
    );
  }

  private clear(from: Object3D): void {
    for (const old of from.children.filter((child): child is Mesh => child instanceof Mesh)) {
      from.remove(old);
      old.geometry.dispose();
    }
  }

  private draw(name: string): Mesh[] {
    const node = this.model.getObjectByName(name);
    if (!node) throw new Error(`stores.glb has no node "${name}"`);
    return split(node, new Matrix4()).map(([surface, geometry]) => new Mesh(geometry, this.material[surface]));
  }
}

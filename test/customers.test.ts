import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Customers, SIZE } from '../src/customers';
import { TRADES } from '../src/goods';
import { WORKPLACE } from '../src/jobs';
import { mulberry32 } from '../src/math';
import { StoreDuty } from '../src/storeDuty';
import type { StoreKind, StoreSite } from '../src/world';

const room: StoreKind = {
  size: [9, 7.5, 2.9],
  door: [0.3, 2.1],
  spots: [
    { id: 'till', kind: 'till', x: 2.45, z: -3, w: 0, d: 1.6 },
    { id: 'drinks', kind: 'shelf', x: -0.8, z: -6.2, w: 0, d: 0 },
  ],
  labels: [],
};
const site: StoreSite = { kind: WORKPLACE, name: 'a', x: 100, z: 50, yaw: Math.PI / 2 };

/** props.glb with one kind of person, as tall as people are. */
function models(): Group {
  const person = new Mesh(
    new BoxGeometry(0.5, 1.7, 0.3, 4, 12, 2).translate(0, 0.85, 0),
    new MeshStandardMaterial({ color: new Color(0.5, 0.1, 0.1) }),
  );
  person.name = 'person_a';
  return new Group().add(person);
}

function shop(props = models()) {
  const customers = new Customers(props, room);
  const duty = new StoreDuty(room, () => {}, mulberry32(1));
  const [counter] = customers.group.children;
  const people = () => customers.group.children.filter((child) => child !== counter);
  const until = (there: () => unknown): void => {
    for (let i = 0; i < 2000 && !there(); i++) {
      duty.update(0.05, 0);
      customers.update(0.05, duty, site, null);
    }
    expect(there()).toBeTruthy();
  };
  return { customers, duty, counter, people, until };
}

describe('the customers of a shift', () => {
  it('are drawn where they walk, in the store the player works in', () => {
    const { customers, duty, people, until } = shop();
    customers.update(0.05, null, null, null);
    expect(customers.group.visible).toBe(false);
    until(() => duty.atTill);
    expect(customers.group.visible).toBe(true);
    expect(people()).toHaveLength(duty.customers.length);
    customers.group.updateMatrixWorld(true);
    const { x, z } = duty.atTill!;
    // the store is turned to face east
    const at = people()[0].getWorldPosition(new Vector3());
    expect([at.x, at.z]).toEqual([expect.closeTo(100 + z), expect.closeTo(50 - x)]);
  });

  it('lay what they buy on the counter', () => {
    const { duty, counter, until } = shop();
    until(() => duty.customers.length);
    expect(counter.visible).toBe(false);
    until(() => duty.atTill);
    expect(counter.visible).toBe(true);
    const { geometry } = counter as Mesh;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    // beyond the customer, at the height of the counter
    expect(min.x).toBeGreaterThan(duty.atTill!.x);
    expect([min.y > 0.8, max.y < 1.5]).toEqual([true, true]);
    duty.serve();
    duty.done();
    until(() => !counter.visible);
  });

  it('reach out to pay', () => {
    const { duty, people, until } = shop();
    until(() => duty.atTill);
    const pose = (): string => JSON.stringify((people()[0].children as Mesh[]).map(({ rotation }) => rotation.x.toFixed(2)));
    until(() => !duty.atTill!.walking);
    const before = pose();
    duty.serve()!.paid = 1000;
    let steps = 0;
    until(() => ++steps > 40);
    expect(pose()).not.toBe(before);
  });

  it('are left out where they would stand before the lens', () => {
    const { customers, duty, people, until } = shop();
    until(() => duty.atTill);
    const [x, z] = [100 + duty.atTill!.z, 50 - duty.atTill!.x];
    const seen = (lens: { x: number; z: number }): boolean => {
      customers.update(0, duty, site, { lens, player: { x: 100, z: 50 }, firstPerson: false });
      return people()[0].visible;
    };
    expect(seen({ x: x + 0.5, z })).toBe(false);
    expect(seen({ x: x + 12, z: z + 12 })).toBe(true);
  });

  it('can buy anything there is: every kind of pack in the shop has a size for the counter', () => {
    const packs = TRADES[WORKPLACE].shelves.flatMap((shelf) => shelf.goods.map((good) => good.pack));
    expect(packs.filter((pack) => !SIZE[pack])).toEqual([]);
  });

  it('go with the shift, and do without models', () => {
    const { customers, duty, people, until } = shop();
    until(() => duty.customers.length > 1);
    customers.update(0.05, null, null, null);
    expect(people()).toHaveLength(0);

    const bare = shop(new Group());
    bare.until(() => bare.duty.customers.length);
    expect(bare.people()).toHaveLength(0);
  });
});

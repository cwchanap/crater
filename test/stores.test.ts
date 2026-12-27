// @vitest-environment happy-dom
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beforeToneMapping } from '../src/filmic';
import { PLAYER_RADIUS, RUN_SPEED } from '../src/player';
import { StoreRooms } from '../src/storeRooms';
import { Stores } from '../src/stores';
import type { TileGrid } from '../src/tiles';
import type { StoreKind, StoresData } from '../src/world';
import { fakeCanvas } from './canvas.fixture';

/** Two shops facing +z side by side, and one 200 m off. */
const konbini: StoreKind = {
  size: [8, 6, 2.9],
  door: [1, 2.6],
  spots: [
    { id: 'drinks', kind: 'shelf', x: -1, z: -5, w: 0, d: 0 },
    { id: 'till', kind: 'till', x: 2, z: -3, w: 0, d: 0 },
  ],
  labels: [],
};
const data: StoresData = {
  kinds: { konbini },
  sites: [0, 20, 200].map((x) => ({ kind: 'konbini', name: `shop at ${x}`, x, z: 0, yaw: 0 })),
};
/** The first two in one tile of the city, the third in the next. */
const grid: TileGrid = { minX: -100, minZ: -100, size: 200, columns: 2, rows: 1, names: ['0_0', '1_0'] };
/** Where the clerk stands, straight behind the till. */
const FEET = new Vector3(3.5, 0, -3);
const PARTS = ['konbini', 'konbini_glass', 'konbini_door_l', 'konbini_door_r', 'konbini_clerk', 'konbini_far'] as const;
type Part = (typeof PARTS)[number];

/** A box for every part, each of its own height, by which it is known again among the meshes. */
function model(without?: Part): Group {
  const group = new Group();
  PARTS.forEach((name, i) => {
    if (name === without) return;
    const material = new MeshStandardMaterial({ name: name === 'konbini_glass' ? 'glass' : 'paint', color: 0x808080 });
    const mesh = new Mesh(new BoxGeometry(0.5, i + 1, 0.5), material);
    mesh.name = name;
    if (name === 'konbini_door_l') mesh.position.set(1.4, 0, 0);
    if (name === 'konbini_door_r') mesh.position.set(2.2, 0, 0);
    if (name === 'konbini_clerk') mesh.position.copy(FEET);
    group.add(mesh);
  });
  return group;
}

function meshes(stores: Stores, part: Part): InstancedMesh[] {
  return stores.group.children.filter((child): child is InstancedMesh => {
    const { geometry } = child as InstancedMesh;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return Math.round(max.y - min.y) === PARTS.indexOf(part) + 1;
  });
}
const mesh = (stores: Stores, part: Part): InstancedMesh => meshes(stores, part)[0];

function matrix(stores: Stores, part: Part, slot = 0): Matrix4 {
  const out = new Matrix4();
  mesh(stores, part).getMatrixAt(slot, out);
  return out;
}
const x = (stores: Stores, part: Part, slot = 0): number => new Vector3().setFromMatrixPosition(matrix(stores, part, slot)).x;
/** rad the clerk is turned by. */
const turn = (stores: Stores, slot = 0): number => {
  const ahead = new Vector3(0, 0, 1).transformDirection(matrix(stores, 'konbini_clerk', slot));
  return Math.atan2(ahead.x, ahead.z);
};

/** With the city there all round. */
function make(): Stores {
  const stores = new Stores(model(), new StoreRooms(data), grid);
  grid.names.forEach((name) => stores.show(name));
  return stores;
}
function run(stores: Stores, player: Vector3, { lens = player, street = true, seconds = 3 } = {}): Stores {
  for (let t = 0; t < seconds; t += 0.05) stores.update(0.05, player, street, lens);
  return stores;
}
const STREET = new Vector3(1.8, 0, 12);
const TILL = new Vector3(2, 0, -3);

describe('what is drawn', () => {
  it('is the full shop near the camera and a stand-in further off', () => {
    const stores = run(make(), STREET);
    expect(PARTS.map((part) => mesh(stores, part).count)).toEqual([2, 2, 2, 2, 2, 1]);
    expect(x(stores, 'konbini', 1)).toBeCloseTo(20);
    expect(x(stores, 'konbini_far')).toBeCloseTo(200);
    run(stores, new Vector3(200, 0, 12));
    expect(PARTS.map((part) => mesh(stores, part).count)).toEqual([1, 1, 1, 1, 1, 2]);
    expect(x(stores, 'konbini')).toBeCloseTo(200);
  });

  it('is nothing where the city is not loaded', () => {
    const drawn = (stores: Stores): number[] => ['konbini', 'konbini_far'].map((part) => mesh(stores, part as Part).count);
    const stores = new Stores(model(), new StoreRooms(data), grid);
    expect(drawn(run(stores, STREET))).toEqual([0, 0]);
    stores.show('1_0');
    expect(drawn(run(stores, STREET))).toEqual([0, 1]);
    stores.show('0_0');
    expect(drawn(run(stores, STREET))).toEqual([2, 1]);
    stores.hide('1_0');
    expect(drawn(run(stores, STREET))).toEqual([2, 0]);
  });

  it('needs every part of the model', () => {
    expect(() => new Stores(model('konbini_clerk'), new StoreRooms(data), grid)).toThrow('stores.glb has no node "konbini_clerk"');
  });

  it('has the colours that the tone mapping brings back, by what each surface is', () => {
    const shining = model();
    const lamp = new Mesh(
      new BoxGeometry(0.5, 1, 0.5),
      new MeshStandardMaterial({ name: 'glow_lamp', color: 0x000000, emissive: new Color().setRGB(0.5, 0.5, 0.5) }),
    );
    const count = lamp.geometry.getAttribute('position').count;
    lamp.geometry.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).fill(0.5), 3));
    shining.getObjectByName('konbini')!.add(lamp);
    const stores = new Stores(shining, new StoreRooms(data), grid);
    const drawn = meshes(stores, 'konbini').map((m) => m.geometry.getAttribute('color').getX(0));
    const wanted = (value: number): number => beforeToneMapping(new Color().setRGB(value, value, value)).r;
    expect(drawn).toHaveLength(2);
    expect(drawn[0]).toBeCloseTo(wanted(new Color(0x808080).r * 0.78), 4);
    // the light's own strength is in its vertices
    expect(drawn[1]).toBeCloseTo(wanted(0.25 * 0.83), 4);
    const glass = mesh(stores, 'konbini_glass').material as MeshBasicMaterial;
    expect([glass.transparent, glass.depthWrite]).toEqual([true, false]);
  });
});

describe('the kinds of store', () => {
  /** A shop of another kind beside the first one, with its own model, and a board inside. */
  const board = { t: '激安', x: 0, y: 2, z: -3, yaw: 0, w: 1, h: 0.4, bg: '#ffd400', fg: '#d8101a' };
  const mixed: StoresData = {
    kinds: { konbini, donki: { ...konbini, size: [12, 11, 3.4], labels: [board] } },
    sites: [...data.sites, { kind: 'donki', name: 'big', x: -20, z: 0, yaw: 0 }],
  };
  const both = (): Group => {
    const group = model();
    for (const part of [...model().children]) {
      part.name = part.name.replace('konbini', 'donki');
      group.add(part);
    }
    return group;
  };

  beforeEach(() => void fakeCanvas());
  afterEach(() => vi.restoreAllMocks());

  it('are each drawn with their own shop, at their own sites', () => {
    const stores = new Stores(both(), new StoreRooms(mixed), grid);
    grid.names.forEach((name) => stores.show(name));
    run(stores, STREET);
    expect(meshes(stores, 'konbini').map((m) => m.count)).toEqual([2, 1]);
    expect(meshes(stores, 'konbini_far').map((m) => m.count)).toEqual([1, 0]);
    // the boards come with the shop
    const boards = stores.group.children.filter((child) => (child as InstancedMesh<BufferGeometry, MeshBasicMaterial>).material.map);
    expect(boards.map((child) => (child as InstancedMesh).count)).toEqual([1]);
  });

  it('say which one the player is in', () => {
    const stores = new Stores(both(), new StoreRooms(mixed), grid);
    expect(run(stores, STREET).kind).toBeNull();
    expect(run(stores, TILL).kind).toBe('konbini');
    expect(run(stores, new Vector3(-15, 0, -10)).kind).toBe('donki');
  });
});

describe('where the player is', () => {
  it('is known by store and spot, and forgotten on the way out', () => {
    const stores = run(make(), STREET);
    expect([stores.inside, stores.spot]).toEqual([null, null]);
    run(stores, new Vector3(22, 0, -3));
    expect([stores.inside, stores.spot?.id]).toEqual([1, 'till']);
    run(stores, new Vector3(19, 0, -4.5));
    expect(stores.spot?.id).toBe('drinks');
    run(stores, STREET);
    expect([stores.inside, stores.spot]).toEqual([null, null]);
  });

  it('is in no store down in the station', () => {
    const stores = run(make(), TILL, { street: false });
    expect([stores.inside, stores.spot]).toEqual([null, null]);
  });
});

describe('the doors', () => {
  const leaves = (stores: Stores, slot = 0): number[] => [x(stores, 'konbini_door_l', slot), x(stores, 'konbini_door_r', slot)];

  it('slide apart for the player and close behind them, at one store only', () => {
    const stores = run(make(), STREET);
    expect(leaves(stores)).toEqual([0, 0]);
    run(stores, new Vector3(1.8, 0, 1.5), { seconds: 0.2 });
    expect(leaves(stores)[1]).toBeGreaterThan(0);
    expect(leaves(stores)[1]).toBeLessThan(0.8);
    run(stores, new Vector3(1.8, 0, 1.5));
    expect(leaves(stores)[0]).toBeCloseTo(-0.8);
    expect(leaves(stores)[1]).toBeCloseTo(0.8);
    expect(leaves(stores, 1)[0]).toBeCloseTo(20);
    run(stores, STREET);
    expect(leaves(stores)[0]).toBeCloseTo(0);
  });

  it.each([
    ['in', 60, -1],
    ['in', 30, -1],
    ['out', 60, 1],
    ['out', 30, 1],
  ])('are out of the way of someone who runs %s along the edge of the doorway, at %i frames a second', (_, rate, way) => {
    const [x0, x1] = konbini.door;
    // the leaves hang just behind the front, and meet in the middle
    const [hung, middle] = [-0.12, (x0 + x1) / 2];
    for (const lx of [x0 + PLAYER_RADIUS, x1 - PLAYER_RADIUS]) {
      const stores = make();
      let nearest = Infinity;
      for (let z = -5 * way; Math.abs(z) <= 5; z += (way * RUN_SPEED) / rate) {
        const runner = new Vector3(lx, 0, z);
        stores.update(1 / rate, runner, true, runner);
        if (Math.abs(z - hung) > PLAYER_RADIUS) continue;
        const [left, right] = leaves(stores);
        nearest = Math.min(nearest, lx - (middle + left), middle + right - lx);
      }
      expect(nearest).toBeGreaterThan(PLAYER_RADIUS - 0.01);
    }
  });

  it('stay open between the player and the camera', () => {
    const deep = new Vector3(0, 0, -5);
    expect(leaves(run(make(), deep))[1]).toBeCloseTo(0);
    expect(leaves(run(make(), deep, { lens: new Vector3(1.8, 1.5, 0.5) }))[1]).toBeCloseTo(0.8);
  });

  it('do not open for someone in the station below', () => {
    expect(leaves(run(make(), new Vector3(1.8, 0, 1), { street: false }))[1]).toBeCloseTo(0);
  });
});

describe('the clerk', () => {
  it('is off while the player has their place, in that shop only', () => {
    const stores = make();
    stores.relieved = true;
    run(stores, TILL);
    const size = (slot: number): number => new Vector3().setFromMatrixScale(matrix(stores, 'konbini_clerk', slot)).x;
    expect([size(0), size(1)]).toEqual([0, expect.closeTo(1)]);
    stores.relieved = false;
    run(stores, TILL);
    expect(size(0)).toBeCloseTo(1);
  });

  it('is not the only one the door opens for: customers of a shift come through it too', () => {
    const back = new Vector3(-3, 0, -5.4);
    const stores = run(make(), back);
    const shut = x(stores, 'konbini_door_l');
    stores.atDoor = true;
    run(stores, back);
    expect(x(stores, 'konbini_door_l')).not.toBeCloseTo(shut);
  });

  it('stands behind the till and turns to the customer, no further than is comfortable', () => {
    const stores = run(make(), STREET);
    expect(new Vector3().setFromMatrixPosition(matrix(stores, 'konbini_clerk')).distanceTo(FEET)).toBeCloseTo(0);
    expect(turn(stores)).toBeCloseTo(0);
    run(stores, TILL);
    expect(turn(stores)).toBeCloseTo(0, 2);
    // to the clerk's right, by the door, and to the left, at the back
    run(stores, new Vector3(2, 0, -1.5));
    expect(turn(stores)).toBeCloseTo(Math.PI / 4, 2);
    run(stores, new Vector3(3, 0, -5.9));
    expect(turn(stores)).toBeCloseTo(-1.2, 2);
    expect(turn(stores, 1)).toBeCloseTo(0);
  });

  it('turns back once the customer has gone', () => {
    const stores = run(make(), new Vector3(2, 0, -1.5));
    run(stores, STREET);
    expect(turn(stores)).toBeCloseTo(0, 2);
  });

  it('in a restaurant is a cook, who faces the counter on the left', () => {
    const spots: StoreKind['spots'] = [{ id: 'machine', kind: 'ticket', x: -2, z: -1, w: 0, d: 0 }];
    const diner = new StoreRooms({ ...data, kinds: { konbini: { ...konbini, spots } } });
    const stores = new Stores(model(), diner, grid);
    stores.show('0_0');
    expect(run(stores, STREET).serves).toBe(false);
    run(stores, new Vector3(0, 0, -3));
    expect([stores.serves, turn(stores)]).toEqual([true, expect.closeTo(0, 2)]);
    run(stores, new Vector3(2, 0, -1.5));
    expect(turn(stores)).toBeCloseTo(Math.PI / 4, 2);
    expect(run(make(), TILL).serves).toBe(false);
  });
});

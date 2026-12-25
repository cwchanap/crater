// @vitest-environment happy-dom
import { Color, Matrix4, Vector3, type InstancedMesh, type MeshLambertMaterial, Object3D, Texture } from 'three';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bikes } from '../src/bikes';
import { Rental, SERVICES } from '../src/rental';
import { Ride } from '../src/ride';
import { createSharedUniforms } from '../src/shading';
import type { World } from '../src/world';
import { fakeCanvas } from './canvas.fixture';
import { compile } from './shader.fixture';
import { fixtureWorld } from './world.fixture';

let world: World;
let canvases: ReturnType<typeof fakeCanvas>;
let rental: Rental;
let bikes: Bikes;

beforeAll(async () => {
  world = await fixtureWorld();
});
beforeEach(() => {
  canvases = fakeCanvas();
  rental = new Rental(world.data.bikes, { purse: 1000, spend: () => true }, () => {});
  bikes = new Bikes(world.props, rental, createSharedUniforms(new Texture(), world.data.bounds));
});
afterAll(() => void vi.restoreAllMocks());

const LISTS = ['full', 'far', 'docks', 'posts', 'docomo', 'hello'] as const;
const list = (name: (typeof LISTS)[number]): InstancedMesh => bikes.group.children[LISTS.indexOf(name)] as InstancedMesh;
const counts = (): number[] => LISTS.map((name) => list(name).count);
const rider = new Object3D();
const look = (x: number, z: number, ride: Ride | null = null): void => bikes.update(new Vector3(x, 0, z), ride, rider);
const at = (mesh: InstancedMesh, i = 0): Vector3 => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
};

describe('the stations', () => {
  // the fixture has 2 + 1 + 3 bikes in 4 + 3 + 5 places, the last station 70 m beyond the first two
  it('are drawn in full near the player and simply further off', () => {
    look(0, 0);
    expect(counts()).toEqual([3, 3, 7, 3, 2, 1]);
    look(0, 90);
    expect(counts()).toEqual([3, 3, 5, 3, 2, 1]);
    look(0, 1700);
    expect(counts()).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('stand behind their front, in the colour of the service', () => {
    look(0, 0);
    const [first] = world.data.bikes;
    // this one faces north, so its bikes are south of it
    expect(at(list('full')).z).toBeGreaterThan(first.z + 0.5);
    expect(at(list('full')).z).toBeLessThan(first.z + 1.5);
    const colour = new Color();
    list('full').getColorAt(0, colour);
    expect(colour.getHexString()).toBe(SERVICES.docomo.colour.slice(1));
  });

  it('have the name of the service on their sign, lit at night', () => {
    const written = canvases.all.flatMap((c) => c.of('fillText').map((call) => call.args[0]));
    expect(written).toEqual([SERVICES.docomo.ja, SERVICES.docomo.en, SERVICES.hello.ja, SERVICES.hello.en]);
    expect(compile(list('docomo').material as MeshLambertMaterial).fragmentShader).toContain('* uNight');
  });

  it('are missing a bike once it is rented, which shows again where it is left', () => {
    look(4, 19);
    const before = counts()[0];
    rental.update({ x: 4, z: 19, yaw: 0, speed: 0 });
    rental.use();
    look(4, 19, new Ride(0));
    expect(counts()[0]).toBe(before - 1);
    rental.update({ x: 10, z: 5, yaw: 1, speed: 0 });
    rental.leave();
    look(10, 5);
    expect(counts()[0]).toBe(before);
    expect(at(list('full'), before - 1).toArray()).toEqual([10, 0, 5]);
    // from afar
    look(10, 105);
    expect(at(list('far'), counts()[1] - 1).toArray()).toEqual([10, 0, 5]);
  });
});

it('carries the bike under its rider, wheels turning', () => {
  const own = bikes.group.children.at(-1)!;
  look(0, 0);
  expect(own.visible).toBe(false);
  rental.update({ x: 4, z: 19, yaw: 0, speed: 0 });
  rental.use();
  rider.position.set(3, 0, 7);
  rider.rotation.set(0, 1, 0.2);
  const ride = new Ride(0);
  ride.wheel = Math.PI / 2;
  look(3, 7, ride);
  expect([own.visible, own.position.toArray(), own.rotation.z]).toEqual([true, [3, 0, 7], 0.2]);
  const [frame, wheels, crank] = own.children as InstancedMesh[];
  expect([frame.count, wheels.count, crank.count]).toEqual([1, 2, 1]);
  const turned = new Matrix4();
  wheels.getMatrixAt(0, turned);
  // what was on top has gone round to the front
  expect(new Vector3(0, 1, 0).transformDirection(turned).z).toBeCloseTo(1);
});

it('needs every part of the model', () => {
  const uniforms = createSharedUniforms(new Texture(), world.data.bounds);
  expect(() => new Bikes(new Object3D(), rental, uniforms)).toThrow('props.glb has no "bike"');
});

// @vitest-environment happy-dom
import {
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
  type MeshBasicMaterial,
  type InstancedMesh,
} from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INNER, NORTH } from '../e2e/fixtureRailway';
import { createSharedUniforms } from '../src/shading';
import type { Train } from '../src/railway';
import type { Viewer } from '../src/walkers';
import { panelsOf, Trains, trianglesOf } from '../src/trains';
import type { World } from '../src/world';
import { fakeCanvas } from './canvas.fixture';
import { fixtureWorld, linesOf } from './world.fixture';

let world: World;
beforeAll(async () => {
  world = await fixtureWorld();
});
beforeEach(() => void fakeCanvas());
afterEach(() => vi.restoreAllMocks());

function line(posters?: Texture) {
  const { railway } = world;
  const lines = linesOf(railway);
  const [{ consist, track }] = lines;
  const trains = new Trains(world.train, railway, lines, consist, createSharedUniforms(new Texture(), world.data.bounds), 1, posters);
  /** A train of the inner line standing with its middle at the northern station. */
  const standing = (doors = 0, eta = 0): Train => ({
    line: 0,
    run: { n: 0, s: track.nearest(INNER, NORTH), v: 0, doors, at: eta ? null : 0, next: 0, eta, leaves: 10 },
    stop: 0,
    side: -1,
  });
  const meshes = trains.group.children as InstancedMesh[];
  /** The matrices of everything drawn. */
  const placed = (): Matrix4[] =>
    meshes.flatMap((mesh) =>
      Array.from({ length: mesh.count }, (_, i) => {
        const matrix = new Matrix4();
        mesh.getMatrixAt(i, matrix);
        return matrix;
      }),
    );
  return { consist, lines, trains, standing, meshes, placed };
}

/** Looking north, or south, from beside the middle of the train. */
const view = (z: number, fz: number, cosHalf = Math.cos(0.7)): [Viewer, Vector3] => [
  { x: INNER + 5, z, fx: 0, fz, cosHalf },
  new Vector3(INNER + 5, 9, z),
];

describe('the trains drawn', () => {
  it('are in full near the camera, as stand-ins further off, and not at all out of view', () => {
    const { trains, standing } = line();
    trains.update([standing()], ...view(NORTH, -1, -1));
    const [near, far] = trains.drawn;
    expect(near + far).toBe(11);
    expect(near).toBeGreaterThan(5);
    expect(far).toBeGreaterThan(0);
    // behind the camera only the cars hard by are drawn
    trains.update([standing()], ...view(NORTH - 200, -1));
    expect(trains.drawn).toEqual([0, 0]);
    trains.update([standing()], ...view(NORTH - 200, 1));
    expect(trains.drawn[1]).toBeGreaterThan(0);
    trains.update([], ...view(NORTH, -1));
    expect(trains.drawn).toEqual([0, 0]);
  });

  it('show screens only near, and a destination on the front of a leading car', () => {
    const { trains, standing, meshes } = line();
    trains.update([standing()], ...view(NORTH, -1, -1));
    const panels = meshes.slice(-3).map((mesh) => mesh.count);
    expect(panels[0]).toBe(trains.drawn[0]);
    expect(panels[1]).toBe(trains.drawn[0]);
    expect(panels[2]).toBeLessThanOrEqual(2);
  });

  it('shows the poster sheet on each nearby car, including the cab, and skips the distant stand-ins', () => {
    const posters = new Texture();
    const { trains, standing, meshes } = line(posters);
    const prints = meshes.filter((mesh) => (mesh.material as MeshBasicMaterial).map === posters);
    trains.update([standing()], ...view(NORTH - 90, 1));
    expect(trains.drawn[1]).toBeGreaterThan(0);
    expect(prints.map((mesh) => mesh.count)).toEqual([trains.drawn[0] - 1, 1]);
    trains.update([standing()], ...view(NORTH - 200, 1));
    expect(prints.map((mesh) => mesh.count)).toEqual([0, 0]);
  });

  it('slide the doors of the platform side only', () => {
    const { trains, standing, placed } = line();
    const at = (doors: number): number[] => {
      trains.update([standing(doors)], ...view(NORTH, -1, -1));
      return placed().flatMap((m) => [m.elements[12], m.elements[14]]);
    };
    const shut = at(0);
    const open = at(1);
    expect(open).toHaveLength(shut.length);
    const moved = shut.flatMap((v, i) => (Math.abs(v - open[i]) > 1e-3 ? [{ i, by: Math.abs(v - open[i]) }] : []));
    // two leaves in each of four doorways, on one side of each near car
    expect(moved.length).toBeGreaterThan(8 * trains.drawn[0] - 1);
    for (const { by } of moved) expect(by).toBeCloseTo(0.65, 2);
    // the platform of this stop is to the left of a train going south, which is +x
    for (const { i } of moved) expect(shut[i - 1]).toBeGreaterThan(INNER);
  });

  it('say what comes next on their screens', () => {
    const { trains, standing } = line();
    for (const eta of [0, 10, 60]) trains.update([standing(0, eta)], ...view(NORTH, -1, -1));
    expect(trains.drawn[0]).toBeGreaterThan(0);
  });

  it('need every node of the model', () => {
    const { consist, lines } = line();
    const model = world.train.clone();
    model.getObjectByName('door')!.removeFromParent();
    expect(() => new Trains(model, world.railway, lines, consist, createSharedUniforms(new Texture(), world.data.bounds), 1)).toThrow(
      'model has no node "door"',
    );
  });
});

describe('the model', () => {
  it('is split by what its materials are called', () => {
    const names = ['paint', 'cabin', 'glass', 'glow_lamp', 'glow_window', 'glow_head', 'glow_tail', 'glow_screen'];
    const model = new Group().add(
      ...names.map((name) => {
        const material = new MeshStandardMaterial({ name, emissive: name === 'glow_head' ? 0xffffff : 0 });
        return new Mesh(new BoxGeometry(1, 1, 1), material);
      }),
    );
    expect([...trianglesOf(model).keys()]).toEqual(['paint', 'cabin', 'glass', 'glow', 'window', 'head', 'tail']);
  });

  it('draws what is called cabin with the paint, lit by the car’s own lamps', () => {
    const { consist, lines } = line();
    const model = world.train.clone();
    const cabin = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'cabin' }));
    model.getObjectByName('car')!.add(cabin);
    const trains = new Trains(model, world.railway, lines, consist, createSharedUniforms(new Texture(), world.data.bounds), 1);
    const inside = (trains.group.children as InstancedMesh[]).flatMap((mesh) => {
      const mark = mesh.geometry.getAttribute('aInside');
      return mark ? [Math.max(...(mark.array as Float32Array))] : [];
    });
    expect(inside).toContain(1);
    expect(inside).toContain(0);
  });

  it('has its panels laid over the whole of a picture each', () => {
    const geometry = panelsOf(world.train.getObjectByName('screen')!);
    const uv = geometry.getAttribute('uv');
    const values = Array.from({ length: uv.count * 2 }, (_, i) => uv.array[i]);
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBe(1);
    expect(uv.count % 6).toBe(0);
  });
});

import {
  BoxGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Texture,
  Vector3,
  type InstancedMesh,
  type MeshLambertMaterial,
  type Object3D,
} from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { Crowd, type Below } from '../src/crowd';
import { createSharedUniforms } from '../src/shading';
import { compile } from './shader.fixture';

const bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
const uniforms = createSharedUniforms(new Texture(), bounds);
const open = new CollisionWorld([], bounds);
const walks = [
  [-40, -10, 40, -10],
  [-40, -20, 40, -20],
];

function people(...names: string[]): Object3D {
  return new Group().add(
    ...names.map((name) => {
      const person = new Mesh(new BoxGeometry(0.4, 1.7, 0.2), new MeshStandardMaterial({ name: 'paint' }));
      person.name = name;
      return person;
    }),
  );
}

function crowd(count: number, names = ['person_a', 'person_b'], below?: Below) {
  const made = new Crowd(people(...names), walks, open, uniforms, count, { below });
  const meshes = made.group.children as InstancedMesh[];
  return { crowd: made, variants: meshes.slice(0, -1), blobs: meshes.at(-1)! };
}

const view = { x: 0, z: 5, fx: 0, fz: -1, cosHalf: 0.5 };
const player = new Vector3(0, 0, 0);

function placed(mesh: InstancedMesh, i: number): { at: Vector3; size: number; facing: Vector3 } {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  const [at, turn, scale] = [new Vector3(), new Quaternion(), new Vector3()];
  matrix.decompose(at, turn, scale);
  // taken apart by itself: decompose gives up on a matrix scaled to nothing
  scale.setFromMatrixScale(matrix);
  at.setFromMatrixPosition(matrix);
  return { at, size: scale.x, facing: new Vector3(0, 0, 1).applyQuaternion(turn) };
}

describe('drawing the pedestrians', () => {
  it('shares them out between the figures the model file has', () => {
    const { variants, blobs } = crowd(9);
    expect(variants.map((m) => m.count)).toEqual([5, 4]);
    // and a shadow each, with one for the player
    expect(blobs.count).toBe(10);
  });

  it('draws each where they walk, at their size and facing their way, on a shadow', () => {
    const { crowd: c, variants, blobs } = crowd(12);
    const sent = (): number[] => [...variants, blobs].map((m) => m.instanceMatrix.version);
    const before = sent();
    c.update(1 / 60, view, player, false);
    // where they have got to is sent to the GPU
    sent().forEach((version, i) => expect(version).toBeGreaterThan(before[i]));
    const present = c.walkers.list.flatMap((w, i) => (w.walk ? [{ w, i }] : []));
    expect(present.length).toBeGreaterThan(8);
    for (const { w, i } of present) {
      const figure = placed(variants[i % 2], Math.floor(i / 2));
      expect([figure.at.x, figure.at.y, figure.at.z]).toEqual([expect.closeTo(w.x), 0, expect.closeTo(w.z)]);
      expect(figure.size).toBeCloseTo(w.size);
      // the models face +Z and walkers' yaw 0 is north
      expect(figure.facing.x).toBeCloseTo(-Math.sin(w.yaw));
      expect(figure.facing.z).toBeCloseTo(-Math.cos(w.yaw));
      expect(placed(blobs, i).size).toBeGreaterThan(0);
    }
  });

  it('shrinks to nothing those with no place to be, and those right before the lens', () => {
    // far more than two streets have room for
    const { crowd: c, variants, blobs } = crowd(120);
    c.update(1 / 60, view, player, false);
    const index = c.walkers.list.findIndex((w) => !w.walk);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(placed(variants[index % 2], Math.floor(index / 2)).size).toBe(0);

    const near = c.walkers.list.findIndex((w) => w.walk);
    const { x, z } = c.walkers.list[near];
    c.update(0, { ...view, x, z: z + 0.5 }, new Vector3(x, 0, z - 5), false);
    expect(placed(variants[near % 2], Math.floor(near / 2)).size).toBe(0);
    expect(placed(blobs, near).size).toBe(0);
  });

  it('dresses everyone who appears, the office worker in a suit', () => {
    const { crowd: c, variants } = crowd(8);
    c.update(1 / 60, view, player, false);
    const rgb = (mesh: InstancedMesh, name: string, i: number): number[] =>
      Array.from(mesh.geometry.getAttribute(name).array.slice(i * 3, i * 3 + 3));
    const gait = (i: number): number[] => rgb(variants[i % 2], 'aGait', Math.floor(i / 2));
    const stride = c.walkers.list.map((_, i) => gait(i)[0]);
    c.walkers.list.forEach((w, i) => {
      if (!w.walk) return;
      const [mesh, slot] = [variants[i % 2], Math.floor(i / 2)];
      expect(new Color(...rgb(mesh, 'aCloth', slot)).getHex()).toBeGreaterThan(0);
      if (i % 2 === 0) expect(rgb(mesh, 'aTrousers', slot)).toEqual(rgb(mesh, 'aCloth', slot));
      // how far through their stride, how hard they swing, and how much of them is seen
      const [, swing, shown] = gait(i);
      expect(swing).toBeGreaterThan(0);
      expect(shown).toBeGreaterThan(0);
    });
    c.update(1 / 60, view, player, false);
    c.walkers.list.forEach((w, i) => void (w.walk && expect(gait(i)[0]).not.toBe(stride[i])));
  });

  it('draws the shadow of the player, smaller up in a hop, none in first person or where another crowd does', () => {
    const { crowd: c, blobs } = crowd(4);
    const shadow = (p: Vector3, firstPerson: boolean, ground: number | null): { at: Vector3; size: number } => {
      c.update(0, view, p, firstPerson, ground);
      return placed(blobs, 4);
    };
    const standing = shadow(new Vector3(3, 0, 1), false, 0);
    expect(standing.at.toArray()).toEqual([3, expect.closeTo(0.07), 1]);
    expect(standing.size).toBeGreaterThan(0.5);
    expect(shadow(new Vector3(3, 0.6, 1), false, 0).size).toBeLessThan(standing.size);
    expect(shadow(new Vector3(3, -4, 1), false, -4).at.y).toBeCloseTo(-3.93);
    expect(shadow(player, true, 0).size).toBe(0);
    expect(shadow(player, false, null).size).toBe(0);
  });

  it('below ground stands them on the floor, lit by the room and out of the haze', () => {
    const room = { value: new Color(1, 0.5, 0) };
    const { crowd: c, variants } = crowd(6, ['person_a'], { floor: () => -4, room });
    c.update(1 / 60, view, new Vector3(0, -4, 0), false, -4);
    const index = c.walkers.list.findIndex((w) => w.walk);
    expect(placed(variants[0], index).at.y).toBe(-4);
    const material = variants[0].material as MeshLambertMaterial;
    expect([material.fog, material.customProgramCacheKey()]).toEqual([false, 'pedestrian-room']);
    expect(compile(material).uniforms.uRoom).toBe(room);
    const outdoors = crowd(1).variants[0].material as MeshLambertMaterial;
    expect([outdoors.fog, outdoors.customProgramCacheKey()]).toEqual([true, 'pedestrian']);
    expect(compile(outdoors).uniforms.uRoom).toBeUndefined();
  });

  it('has nobody where the model file holds no people, only the shadow of the player', () => {
    const { crowd: c, variants, blobs } = crowd(10, []);
    c.update(1 / 60, view, player, false);
    expect([variants.length, c.walkers.list.length, blobs.count]).toEqual([0, 0, 1]);
    expect(placed(blobs, 0).size).toBeGreaterThan(0);
  });

  it('fills the streets anew around the player after a reset', () => {
    const { crowd: c } = crowd(12);
    c.update(1 / 60, view, player, false);
    const before = c.walkers.list.map((w) => [w.x, w.z]);
    c.reset();
    c.update(0, view, player, false);
    expect(c.walkers.list.map((w) => [w.x, w.z])).not.toEqual(before);
  });
});

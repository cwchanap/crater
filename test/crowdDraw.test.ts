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
  type InstancedBufferAttribute,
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
/** Far enough back that the whole of both walks is in view. */
const wide = { x: 0, z: 40, fx: 0, fz: -1, cosHalf: 0.3 };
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

/** Which of the instances handed to the GPU stands at (x, z), or -1: they are packed, so it is told by the place. */
function instanceAt(mesh: InstancedMesh, { x, z }: { x: number; z: number }): number {
  for (let i = 0; mesh.visible && i < mesh.count; i++) {
    const { at } = placed(mesh, i);
    if (Math.hypot(at.x - x, at.z - z) < 1e-3) return i;
  }
  return -1;
}

const values = (mesh: InstancedMesh, name: string, i: number): number[] =>
  Array.from(mesh.geometry.getAttribute(name).array.slice(i * 3, i * 3 + 3));

describe('drawing the pedestrians', () => {
  it('shares them out between the figures the model file has', () => {
    const { crowd: c, variants, blobs } = crowd(9);
    c.update(1 / 60, wide, player, false);
    expect(c.walkers.list.every((w) => w.walk)).toBe(true);
    expect(variants.map((m) => m.count)).toEqual([5, 4]);
    // and a shadow each, with one for the player
    expect(blobs.count).toBe(10);
  });

  it('draws each where they walk, at their size and facing their way, on a shadow', () => {
    const { crowd: c, variants, blobs } = crowd(12);
    const sent = (): number[] => [
      ...[...variants, blobs].map((m) => m.instanceMatrix.version),
      ...variants.flatMap((m) =>
        ['aGait', 'aCloth', 'aTrousers'].map((name) => (m.geometry.getAttribute(name) as InstancedBufferAttribute).version),
      ),
    ];
    const before = sent();
    c.update(1 / 60, wide, player, false);
    // where they have got to and what they wear there is sent to the GPU
    sent().forEach((version, i) => expect(version).toBeGreaterThan(before[i]));
    const present = c.walkers.list.flatMap((w, i) => (w.walk ? [{ w, i }] : []));
    expect(present.length).toBeGreaterThan(8);
    for (const { w, i } of present) {
      const figure = placed(variants[i % 2], instanceAt(variants[i % 2], w));
      expect([figure.at.x, figure.at.y, figure.at.z]).toEqual([expect.closeTo(w.x), 0, expect.closeTo(w.z)]);
      expect(figure.size).toBeCloseTo(w.size);
      // the models face +Z and walkers' yaw 0 is north
      expect(figure.facing.x).toBeCloseTo(-Math.sin(w.yaw));
      expect(figure.facing.z).toBeCloseTo(-Math.cos(w.yaw));
      expect(placed(blobs, instanceAt(blobs, w)).size).toBeGreaterThan(0);
    }
  });

  it('draws nothing for those with no place to be, nor for those right before the lens', () => {
    // far more than two streets have room for
    const { crowd: c, variants, blobs } = crowd(120);
    c.update(1 / 60, wide, player, false);
    const present = c.walkers.list.filter((w) => w.walk);
    expect(present.length).toBeLessThan(120);
    expect(variants[0].count + variants[1].count).toBe(present.length);
    expect(blobs.count).toBe(present.length + 1);

    const near = c.walkers.list.findIndex((w) => w.walk);
    const { x, z } = c.walkers.list[near];
    c.update(0, { ...view, x, z: z + 0.5 }, new Vector3(x, 0, z - 5), false);
    expect([instanceAt(variants[near % 2], { x, z }), instanceAt(blobs, { x, z })]).toEqual([-1, -1]);
  });

  it('lets people walk right up in first person, fading them and their shadows as they near the eyes', () => {
    const { crowd: c, variants, blobs } = crowd(4);
    c.update(1 / 60, wide, player, false);
    const w = c.walkers.list[0];
    const from = (distance: number): { shown: number; shadow: number } => {
      const eyes = new Vector3(w.x, 0, w.z + distance);
      c.update(0, { ...view, x: eyes.x, z: eyes.z }, eyes, true);
      const slot = instanceAt(variants[0], w);
      return { shown: values(variants[0], 'aGait', slot)[2], shadow: placed(blobs, instanceAt(blobs, w)).size };
    };
    const clear = from(1.5);
    expect(clear.shown).toBe(1);
    const close = from(0.75);
    expect(close.shown).toBeCloseTo(0.5);
    expect(close.shadow).toBeCloseTo(clear.shadow / 2);
  });

  it('draws those out of view only when close by, so that none pops in as one turns', () => {
    const { crowd: c, variants } = crowd(4);
    c.update(1 / 60, wide, player, false);
    const w = c.walkers.list[0];
    const behind = (distance: number): number => {
      const eyes = new Vector3(w.x, 0, w.z + distance);
      // looking south, away from them
      c.update(0, { ...view, x: eyes.x, z: eyes.z, fz: 1 }, eyes, true);
      return instanceAt(variants[0], w);
    };
    expect(behind(5)).toBeGreaterThanOrEqual(0);
    expect(behind(20)).toBe(-1);
  });

  it('keeps one figure of each kind, out of sight, while it has nobody of that kind to draw', () => {
    const { crowd: c, variants, blobs } = crowd(12);
    c.update(1 / 60, { ...wide, fz: 1 }, player, false);
    expect(variants.map((m) => [m.visible, m.count])).toEqual([
      [false, 1],
      [false, 1],
    ]);
    for (const mesh of variants) expect(placed(mesh, 0).size).toBe(0);
    // the shadow of the player alone
    expect(blobs.count).toBe(1);
  });

  it('swings their legs as hard as they walk, and not at all while they stand', () => {
    const { crowd: c, variants } = crowd(1);
    c.update(1 / 60, wide, player, false);
    const [w] = c.walkers.list;
    const swing = (speed: number, pace: number): number => {
      Object.assign(w, { speed, pace });
      c.update(0, wide, player, false);
      return values(variants[0], 'aGait', 0)[1];
    };
    expect(swing(1.2, 0)).toBe(0);
    expect(swing(0.6, 1)).toBeCloseTo(0.275);
    // no further than a full stride, however fast
    expect(swing(3, 1)).toBeCloseTo(0.55);
  });

  it('dresses everyone who appears, the office worker in a suit', () => {
    const { crowd: c, variants } = crowd(8);
    c.update(1 / 60, wide, player, false);
    const gait = (i: number): number[] => values(variants[i % 2], 'aGait', instanceAt(variants[i % 2], c.walkers.list[i]));
    const stride = c.walkers.list.map((_, i) => gait(i)[0]);
    c.walkers.list.forEach((w, i) => {
      const [mesh, slot] = [variants[i % 2], instanceAt(variants[i % 2], w)];
      expect(new Color(...values(mesh, 'aCloth', slot)).getHex()).toBeGreaterThan(0);
      if (i % 2 === 0) expect(values(mesh, 'aTrousers', slot)).toEqual(values(mesh, 'aCloth', slot));
      // how far through their stride, how hard they swing, and how much of them is seen
      const [, swing, shown] = gait(i);
      expect(swing).toBeGreaterThan(0);
      expect(shown).toBeGreaterThan(0);
    });
    c.update(1 / 60, wide, player, false);
    c.walkers.list.forEach((_, i) => expect(gait(i)[0]).not.toBe(stride[i]));
  });

  it('draws the shadow of the player, smaller up in a hop, none in first person or where another crowd does', () => {
    const { crowd: c, blobs } = crowd(4);
    const shadow = (p: Vector3, firstPerson: boolean, ground: number | null): { at: Vector3; size: number } => {
      c.update(0, view, p, firstPerson, ground);
      // after those of the people
      return placed(blobs, blobs.count - 1);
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
    c.update(1 / 60, wide, new Vector3(0, -4, 0), false, -4);
    const w = c.walkers.list.find((walker) => walker.walk)!;
    expect(placed(variants[0], instanceAt(variants[0], w)).at.y).toBe(-4);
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

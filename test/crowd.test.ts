import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { Crowd, outfit, visibility } from '../src/crowd';
import { mulberry32 } from '../src/math';
import { createSharedUniforms } from '../src/shading';

// the camera 5.5 m behind (south of) a player at the origin
const lens = { x: 0, z: 5.5 };
const player = { x: 0, z: 0 };

describe('what pedestrians wear', () => {
  it('puts the office worker in one dark cloth and leaves the others to mix', () => {
    const random = mulberry32(1);
    const suits = Array.from({ length: 40 }, () => outfit('person_a', random));
    expect(suits.every(([top, trousers]) => top === trousers && top >> 16 < 0x60)).toBe(true);
    const others = Array.from({ length: 40 }, () => outfit('person_b', random));
    expect(others.some(([top, trousers]) => top !== trousers)).toBe(true);
  });
});

describe('which pedestrians are drawn', () => {
  it('hides anyone close to the camera, on either side of it', () => {
    for (const [x, z] of [
      [1.5, 5.5],
      [-2, 5],
      [0, 7],
    ])
      expect(visibility(x, z, lens, player)).toBe(0);
  });

  it('hides anyone standing between the camera and the player, fading at the edges', () => {
    expect(visibility(0, 2, lens, player)).toBe(0);
    expect(visibility(0.5, 1.5, lens, player)).toBe(0);
    const edge = visibility(0.95, 2, lens, player);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it('draws people to the side, level with the player or beyond', () => {
    for (const [x, z] of [
      [2, 2],
      [0.8, 0],
      [0, -0.7],
      [0, -20],
      [3, 6],
    ])
      expect(visibility(x, z, lens, player)).toBe(1);
  });

  it('in first person, where the lens is the eyes, only hides those about to fill the screen', () => {
    for (const [x, z] of [
      [0, -1],
      [0, -1.5],
      [1, 0],
      [0, 1.2],
    ])
      expect(visibility(x, z, player, player, true)).toBe(1);
    expect(visibility(0, -0.5, player, player, true)).toBe(0);
    const edge = visibility(0, -0.75, player, player, true);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });
});

describe('the crowd as drawn', () => {
  const bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
  const person = new Mesh(new BoxGeometry(0.4, 1.7, 0.2), new MeshStandardMaterial({ name: 'paint' }));
  person.name = 'person_b';
  // walks running north and south either side of the player, who looks east
  const walks = [
    [-20, -60, -20, 60],
    [20, -60, 20, 60],
  ];
  const crowd = new Crowd(
    new Object3D().add(person),
    walks,
    new CollisionWorld([], bounds),
    createSharedUniforms(new Texture(), bounds),
    60,
    {},
  );
  const mesh = crowd.group.children[0] as InstancedMesh;
  const player = new Vector3(0, 0, 0);
  const look = (fx: number): void => crowd.update(1 / 60, { x: 0, z: 0, fx, fz: 0, cosHalf: 0.7 }, player, false);
  /** Where each one drawn is, and the colour of their top. */
  const drawn = (): { x: number; z: number; top: number }[] => {
    const matrix = new Matrix4();
    const at = new Vector3();
    const tops = mesh.geometry.getAttribute('aCloth');
    return Array.from({ length: mesh.visible ? mesh.count : 0 }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      return { x: at.x, z: at.z, top: tops.getX(i) * 100 + tops.getY(i) * 10 + tops.getZ(i) };
    });
  };

  it('is only those in view, each still in their own clothes', () => {
    look(1);
    const east = drawn();
    expect(east.length).toBeGreaterThan(5);
    expect(east.every((p) => p.x > 0)).toBe(true);
    look(-1);
    const west = drawn();
    expect(west.length).toBeGreaterThan(5);
    expect(west.every((p) => p.x < 0)).toBe(true);
    look(1);
    for (const p of drawn()) {
      const before = east.find((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.2);
      expect(before?.top).toBeCloseTo(p.top);
    }
    expect(new Set(east.map((p) => p.top)).size).toBeGreaterThan(3);
  });
});

// @vitest-environment happy-dom
import { Box3, Texture, Vector3, type CanvasTexture, type Mesh, type MeshBasicMaterial } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APARTMENTS } from '../src/apartments';
import { Entrances } from '../src/entrances';
import { Homes } from '../src/homes';
import { createSharedUniforms } from '../src/shading';
import { toLocal } from '../src/storeRooms';
import { fakeCanvas } from './canvas.fixture';
import { compile } from './shader.fixture';

let canvases: ReturnType<typeof fakeCanvas>;
let homes: Homes;
let entrances: Entrances;
const [first, second] = APARTMENTS;

beforeEach(() => {
  canvases = fakeCanvas();
  homes = new Homes(APARTMENTS, { purse: 0, spend: () => true }, () => ({ getItem: () => null, setItem: () => {} }));
  entrances = new Entrances(homes, createSharedUniforms(new Texture(), { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }));
});
afterEach(() => void vi.restoreAllMocks());

const written = (mesh: Mesh): unknown[] => {
  const { image } = (mesh.material as MeshBasicMaterial).map as CanvasTexture;
  return canvases
    .of(image as HTMLCanvasElement)
    .of('fillText')
    .map((call) => call.args[0]);
};

describe('the entrance of a building', () => {
  it('stands against its wall, with nothing to bump into sticking out', () => {
    const group = entrances.group.children[0];
    group.updateWorldMatrix(true, true);
    expect(group.position.toArray()).toEqual([first.x, 0, first.z]);
    const corner = new Vector3(0, 0, 1).applyMatrix4(group.matrixWorld);
    expect(toLocal(first, corner.x, corner.z)).toEqual([expect.closeTo(0), expect.closeTo(1)]);
    for (const mesh of group.children as Mesh[]) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) if (position.getY(i) < 2.6) expect(position.getZ(i)).toBeLessThan(0.12);
      expect(new Box3().setFromBufferAttribute(position as never).min.y).toBeGreaterThan(-1e-6);
    }
  });

  it('bears its name, and the rent for as long as nobody pays it', () => {
    const [, , , name, plate] = entrances.group.children[1].children as Mesh[];
    expect(written(name)).toEqual([second.nameJa, second.name.toUpperCase()]);
    expect(written(plate)).toContain('¥238,000');
    entrances.update(new Vector3(second.x, 0, second.z));
    expect(plate.visible).toBe(true);
    homes.rent(second);
    entrances.update(new Vector3(second.x, 0, second.z));
    expect(plate.visible).toBe(false);
  });

  it('is drawn near the player only', () => {
    entrances.update(new Vector3(first.x + 20, 0, first.z));
    expect(entrances.group.children.map((group) => group.visible)).toEqual([true, false, false, false, false, false]);
  });

  it('is lit from within after dark', () => {
    const [, , inside] = entrances.group.children[0].children as Mesh[];
    expect(compile(inside.material as MeshBasicMaterial).fragmentShader).toContain('mix(0.50, 1.05, uNight)');
  });
});

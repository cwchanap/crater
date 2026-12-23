import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  type ShaderMaterial,
  Texture,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { NEAR, Props } from '../src/props';
import { createSharedUniforms } from '../src/shading';

function model(name: string): Object3D {
  const node = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'paint' }));
  node.name = name;
  return node;
}

function scaleOf(mesh: InstancedMesh, i: number): number {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  return new Vector3().setFromMatrixScale(matrix).x;
}

describe('trees', () => {
  // two clumps of trees, far enough apart that only one can be near
  const tree = [0, 0, 1, 3, 0, 1, 6, 0, 1, 9, 0, 1, 600, 0, 1, 603, 0, 1];
  const models = new Object3D().add(model('tree_a'), model('tree_a_far'), model('tree_b'), model('tree_b_far'));
  const uniforms = createSharedUniforms(new Texture(), { minX: -10, maxX: 700, minZ: -10, maxZ: 10 });
  const props = new Props(models, { tree, lamp: [], vending: [], signal: [], signal_ped: [] }, uniforms, {
    groups: [],
    signals: [],
    pedSignals: [],
  });
  const meshes = props.group.children as InstancedMesh[];
  // the full models surround the player, so they alone are never culled
  const full = meshes.filter((m) => !m.frustumCulled);
  const standIns = meshes.filter((m) => m.frustumCulled);
  const count = (list: InstancedMesh[]): number => list.reduce((sum, m) => sum + m.count, 0);
  const slots = (mesh: InstancedMesh): number[] => [...Array(mesh.count).keys()];
  const hidden = (): number => standIns.reduce((n, m) => n + slots(m).filter((i) => scaleOf(m, i) === 0).length, 0);

  it('draws those near the player in full instead of their stand-ins', () => {
    props.update(0, 0);
    expect(count(full)).toBe(4);
    expect(hidden()).toBe(4);
    expect(count(standIns)).toBe(6);
  });

  it('brings the stand-ins back once the player has left', () => {
    props.update(600, NEAR - 10);
    expect(count(full)).toBe(2);
    expect(hidden()).toBe(2);
    props.update(300, 0);
    expect(count(full)).toBe(0);
    expect(hidden()).toBe(0);
  });

  it('tints each one a little differently', () => {
    const colour = new Color();
    const tints = standIns.flatMap((m) =>
      slots(m).map((i) => {
        m.getColorAt(i, colour);
        return colour.getHex();
      }),
    );
    expect(new Set(tints).size).toBeGreaterThan(3);
  });
});

describe('signals', () => {
  const uniforms = createSharedUniforms(new Texture(), { minX: -10, maxX: 100, minZ: -10, maxZ: 10 });
  // a model's glowing parts: a box for each tag, side by side a metre apart
  const lamps = (name: string, tags: number[]): Object3D => {
    const node = new Object3D();
    node.name = name;
    for (const tag of tags) {
      const box = new BoxGeometry(0.3, 0.3, 0.2).translate(tag, 5, 0);
      const uv = box.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, tag, 0);
      node.add(new Mesh(box, new MeshStandardMaterial({ name: 'glow_lamp' })));
    }
    return node;
  };
  const data = { tree: [], lamp: [], vending: [], signal: [0, 0, 0, 5, 0, 0, 9, 0, 1.5], signal_ped: [2, 0, 0, 4, 0, 0] };
  const props = new Props(new Object3D().add(lamps('signal', [0, 1, 2]), lamps('signal_ped', [3, 4])), data, uniforms, {
    groups: [
      [7, 1],
      [3, 0],
    ],
    signals: [1, -1, 0],
    pedSignals: [0, 1],
  });
  const meshes = props.group.children.filter((c) => c instanceof InstancedMesh);
  const groups = (mesh: InstancedMesh): number[] => Array.from(mesh.geometry.getAttribute('aGroup').array);

  it('give each pole and post the lights of its group, and none of its own to one that has no group', () => {
    expect(meshes.map(groups)).toEqual([
      [3, 0, 0, -1, 7, 1],
      [7, 1, 3, 0],
    ]);
  });

  it('put a glow on the lamps of every signal of either kind, all in one draw', () => {
    const halos = props.group.children.filter((c) => c instanceof Points);
    expect(halos).toHaveLength(1);
    const { geometry, material } = halos[0] as Points<BufferGeometry, ShaderMaterial>;
    const attribute = (name: string): number[] => Array.from(geometry.getAttribute(name).array);
    expect(attribute('position')).toEqual([0, 0, 0, 5, 0, 0, 9, 0, 0, 2, 0, 0, 4, 0, 0]);
    expect(attribute('aYaw')).toEqual([0, 0, 1.5, 0, 0]);
    expect(attribute('aGroup')).toEqual([3, 0, 0, -1, 7, 1, 7, 1, 3, 0]);
    expect(attribute('aPed')).toEqual([0, 0, 0, 1, 1]);
    // the front faces of the lamps, as the models have them
    const at = (material.uniforms.uLamp.value as Vector3[]).map((v) => v.toArray().map((n) => Math.round(n * 100) / 100));
    expect(at).toEqual([0, 1, 2, 3, 4].map((tag) => [tag, 5, 0.1]));
  });
});

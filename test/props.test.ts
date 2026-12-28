import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createBeacons, flattenModel, NEAR, Props } from '../src/props';
import { createSharedUniforms } from '../src/shading';
import { compile } from './shader.fixture';

function model(name: string): Object3D {
  const node = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'paint' }));
  node.name = name;
  return node;
}

function matrixOf(mesh: InstancedMesh, i: number): Matrix4 {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  return matrix;
}

const scaleOf = (mesh: InstancedMesh, i: number): number => new Vector3().setFromMatrixScale(matrixOf(mesh, i)).x;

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

  const tintOf = (mesh: InstancedMesh, i: number): number => {
    const colour = new Color();
    mesh.getColorAt(i, colour);
    return colour.getHex();
  };
  /** Every instance's matrix and then its tint, from west to east. */
  const instances = (list: InstancedMesh[]): number[][] =>
    list.flatMap((m) => slots(m).map((i) => [...matrixOf(m, i).elements, tintOf(m, i)])).sort((a, b) => a[12] - b[12]);

  it('draws those near the player in full instead of their stand-ins', () => {
    const near = instances(standIns).filter((m) => m[12] < NEAR);
    const versions = (): number[] => meshes.map((m) => m.instanceMatrix.version);
    const before = versions();
    props.update(0, 0);
    expect(count(full)).toBe(4);
    // each where its stand-in was, turned, sized and tinted the same
    expect(instances(full)).toEqual(near);
    expect(hidden()).toBe(4);
    expect(count(standIns)).toBe(6);
    // the full models and the stand-ins that made way for them are sent to the GPU again
    versions().forEach((version, i) => {
      const mesh = meshes[i];
      if (full.includes(mesh) || slots(mesh).some((s) => scaleOf(mesh, s) === 0)) expect(version).toBeGreaterThan(before[i]);
    });
  });

  it('brings the stand-ins back once the player has left', () => {
    props.update(600, NEAR - 10);
    expect(count(full)).toBe(2);
    expect(hidden()).toBe(2);
    props.update(300, 0);
    expect(count(full)).toBe(0);
    expect(hidden()).toBe(0);
  });

  it('leaves the near ones as they are until the player has moved a few metres', () => {
    props.update(0, 0);
    const versions = (): number[] => meshes.map((m) => m.instanceMatrix.version);
    const before = versions();
    props.update(1, 0);
    expect(versions()).toEqual(before);
    props.update(10, 0);
    expect(versions()).not.toEqual(before);
  });

  it('tints each one a little differently', () => {
    const tints = standIns.flatMap((m) => slots(m).map((i) => tintOf(m, i)));
    expect(new Set(tints).size).toBeGreaterThan(3);
  });

  it('turns the leaves of an avenue of ginkgos to gold, and not their bark nor the leaves of any other tree', () => {
    const [LEAF, BARK] = [new Color(0x3f8f2f), new Color(0x7a5a40)];
    const node = new Object3D();
    node.name = 'tree_b';
    for (const color of [LEAF, BARK]) node.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'paint', color })));
    const trees = { tree: [0, 0, 1, 5, 0, 1, 9, 0, 1, 14, 0, 1], ginkgo: [20, 0, 1.2, 30, 0, 1.4] };
    const none = { groups: [], signals: [], pedSignals: [] };
    const { group } = new Props(new Object3D().add(node), { ...trees, lamp: [], vending: [], signal: [], signal_ped: [] }, uniforms, none);
    const colours = (mesh: InstancedMesh): Color[] => {
      const colour = mesh.geometry.getAttribute('color');
      return [0, colour.count / 2].map((i) => new Color().fromBufferAttribute(colour, i));
    };
    const [street, avenue] = group.children as InstancedMesh[];
    expect(avenue.count).toBe(2);
    expect(colours(street).map((c) => c.getHex())).toEqual([LEAF.getHex(), BARK.getHex()]);
    const [leaf, bark] = colours(avenue);
    expect(leaf.r).toBeGreaterThan(leaf.g);
    expect(leaf.g).toBeGreaterThan(4 * leaf.b);
    expect(bark.getHex()).toBe(BARK.getHex());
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
      [7, 20, 52],
      [3, 57, 104],
    ],
    signals: [1, -1, 0],
    pedSignals: [0, 1],
  });
  const meshes = props.group.children.filter((c) => c instanceof InstancedMesh);
  const groups = (mesh: InstancedMesh): number[] => Array.from(mesh.geometry.getAttribute('aGroup').array);

  it('give each pole and post the lights of its group, and none of its own to one that has no group', () => {
    expect(meshes.map(groups)).toEqual([
      [3, 57, 104, 0, 0, 0, 7, 20, 52],
      [7, 20, 52, 3, 57, 104],
    ]);
    expect(compile(meshes[0].material as Material).uniforms.uTime).toBe(uniforms.uTime);
  });

  it('put a glow on the lamps of every signal of either kind, all in one draw', () => {
    const halos = props.group.children.filter((c) => c instanceof Points);
    expect(halos).toHaveLength(1);
    const { geometry, material } = halos[0] as Points<BufferGeometry, ShaderMaterial>;
    const attribute = (name: string): number[] => Array.from(geometry.getAttribute(name).array);
    expect(attribute('position')).toEqual([0, 0, 0, 5, 0, 0, 9, 0, 0, 2, 0, 0, 4, 0, 0]);
    expect(attribute('aYaw')).toEqual([0, 0, 1.5, 0, 0]);
    expect(attribute('aGroup')).toEqual([3, 57, 104, 0, 0, 0, 7, 20, 52, 7, 20, 52, 3, 57, 104]);
    expect(attribute('aPed')).toEqual([0, 0, 0, 1, 1]);
    // the front faces of the lamps, as the models have them
    const at = (material.uniforms.uLamp.value as Vector3[]).map((v) => v.toArray().map((n) => Math.round(n * 100) / 100));
    expect(at).toEqual([0, 1, 2, 3, 4].map((tag) => [tag, 5, 0.1]));
  });

  it('tell the glow how tall the picture is, by which it keeps a far one a few pixels wide', () => {
    const halos = props.group.children.find((c) => c instanceof Points) as Points<BufferGeometry, ShaderMaterial>;
    const renderer = { getDrawingBufferSize: (size: Vector2) => size.set(900, 1600) };
    halos.onBeforeRender(renderer as never, null as never, null as never, null as never, null as never, null as never);
    expect(halos.material.uniforms.uHeight.value).toBe(1600);
  });
});

describe('a model flattened for instancing', () => {
  const colour = (name: string, more: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial =>
    new MeshStandardMaterial({ name, ...more });

  it('has its lit and glowing parts apart, coloured by vertex, about the origin of its node', () => {
    const painted = new BoxGeometry(1, 1, 1);
    painted.setAttribute('color', new BufferAttribute(new Float32Array(painted.getAttribute('position').count * 3).fill(0.5), 3));
    const body = new Mesh(painted, colour('paint', { color: 0xff0000 }));
    // loose triangles, without an index
    const loose = new Mesh(new PlaneGeometry(1, 1).toNonIndexed(), colour('paint'));
    loose.position.y = 2;
    const lamp = new Mesh(new BoxGeometry(1, 1, 1), colour('glow_lamp', { color: 0x000000, emissive: 0x00ff00 }));
    const dull = new Mesh(new BoxGeometry(1, 1, 1), colour('glow_plain', { color: 0x0000ff }));
    const node = new Object3D().add(body, loose, lamp, dull);
    node.position.set(100, 0, 0);
    const { lit, glow } = flattenModel(node);

    expect(lit!.index!.count).toBe(36 + 6);
    // red paint over half grey vertices
    expect([0, 1, 2].map((i) => lit!.getAttribute('color').array[i])).toEqual([0.5, 0, 0]);
    lit!.computeBoundingBox();
    expect([lit!.boundingBox!.min.x, lit!.boundingBox!.max.y]).toEqual([-0.5, 2.5]);
    // the glow colour is the emissive one, or the base colour where there is none
    const glowing = glow!.getAttribute('color');
    expect([glowing.getX(0), glowing.getY(0), glowing.getZ(0)]).toEqual([0, 1, 0]);
    expect([glowing.getY(24), glowing.getZ(24)]).toEqual([0, 1]);
  });

  it('has no geometry for a kind of part it lacks', () => {
    expect(flattenModel(new Object3D())).toEqual({ lit: null, glow: null });
  });
});

describe('street furniture', () => {
  const uniforms = createSharedUniforms(new Texture(), { minX: -10, maxX: 1000, minZ: -10, maxZ: 10 });
  const lamp = new Object3D();
  lamp.name = 'lamp';
  lamp.add(
    new Mesh(new BoxGeometry(1, 4, 1), new MeshStandardMaterial({ name: 'paint' })),
    new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: 'glow_lamp' })),
  );
  const flat = (n: number, x: number): number[] => Array.from({ length: n }, (_, i) => [x + i, 0, 0]).flat();

  it('is drawn only as far off as each kind can be made out', () => {
    const models = new Object3D().add(lamp.clone(), model('vending'));
    const data = { tree: [], lamp: flat(1, 0), vending: flat(1, 0), signal: [], signal_ped: [] };
    const props = new Props(models, data, uniforms, { groups: [], signals: [], pedSignals: [] });
    const shown = (x: number): boolean[] => {
      props.update(x, 0);
      return (props.group.children as InstancedMesh[]).map((m) => m.visible);
    };
    // the lamp's post and light, then the vending machine
    expect(shown(0)).toEqual([true, true, true]);
    expect(shown(400)).toEqual([true, true, false]);
    expect(shown(900)).toEqual([false, false, false]);
  });

  it('stands where the map puts it, lights what glows without shading, and only the lit parts cast shadows', () => {
    const data = { tree: [], lamp: [30, -5, Math.PI / 2, 40, -15, 0], vending: [], signal: [], signal_ped: [] };
    const props = new Props(new Object3D().add(lamp.clone()), data, uniforms, { groups: [], signals: [], pedSignals: [] });
    const [post, light] = props.group.children as InstancedMesh[];
    expect([post.count, light.count]).toEqual([2, 2]);
    expect(post.material).toBeInstanceOf(MeshLambertMaterial);
    expect([post.castShadow, light.castShadow]).toEqual([true, false]);
    const turned = new Matrix4().makeRotationY(Math.PI / 2).setPosition(30, 0, -5);
    for (const mesh of [post, light]) expect(matrixOf(mesh, 0).elements).toEqual(turned.elements.map((v) => expect.closeTo(v)));
    for (const mesh of [post, light]) expect(compile(mesh.material as Material).uniforms.uNight).toBe(uniforms.uNight);
  });

  it('paints vending machines in the few colours of their makers', () => {
    const props = new Props(
      new Object3D().add(model('vending')),
      { tree: [], lamp: [], vending: flat(20, 0), signal: [], signal_ped: [] },
      uniforms,
      {
        groups: [],
        signals: [],
        pedSignals: [],
      },
    );
    const [shells] = props.group.children as InstancedMesh[];
    const colour = new Color();
    const painted = Array.from({ length: 20 }, (_, i) => {
      shells.getColorAt(i, colour);
      return colour.getHex();
    });
    expect(new Set(painted)).toEqual(new Set([0xc4282c, 0xe2e4e6, 0x1f58ac]));
  });
});

describe('the red lights on tall roofs', () => {
  const uniforms = createSharedUniforms(new Texture(), { minX: -10, maxX: 100, minZ: -10, maxZ: 100 });
  const block = (height: number, x0: number, x1: number): number[] => [height, x0, 0, x1, 0, x1, 40, x0, 40];
  const lights = (polygons: number[][]): [number, number, number][] => {
    const position = createBeacons(polygons, uniforms).geometry.getAttribute('position');
    return Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)]);
  };

  it('stand just above the four corners of the roof, on towers only', () => {
    const found = lights([block(100, 0, 40), block(60, 200, 240)]);
    expect(found).toHaveLength(4);
    expect(found.every(([x, y, z]) => [0, 40].includes(x) && Math.abs(y - 100.8) < 1e-4 && [0, 40].includes(z))).toBe(true);
  });

  it('are not doubled where two towers meet, the taller one keeping them', () => {
    const found = lights([block(95, 45, 80), block(150, 0, 40)]);
    expect(found).toHaveLength(6);
    expect(found.filter(([x]) => x >= 45).map(([x]) => x)).toEqual([80, 80]);
  });

  it('blink together on one building, seen by night', () => {
    const beacons = createBeacons([block(100, 0, 40)], uniforms);
    const phases = Array.from(beacons.geometry.getAttribute('phase').array);
    expect(new Set(phases).size).toBe(1);
    expect((beacons.material as ShaderMaterial).uniforms.uNight).toBe(uniforms.uNight);
  });
});

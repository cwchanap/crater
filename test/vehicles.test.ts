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
  type Material,
  type Object3D,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createSharedUniforms } from '../src/shading';
import { CAPACITY, KINDS, Traffic, type Car } from '../src/traffic';
import { carVisibility, Vehicles } from '../src/vehicles';
import { street } from './roads';
import { compile } from './shader.fixture';

const TAXI = 0;
const SEDAN = 1;
const BUS = 5;

/** Models that can be told apart by their size: kind + 1 wide, 1 high in full and 2 as a stand-in, lamps half as long. */
function models(): Object3D {
  const part = (material: string, w: number, h: number, d: number): Mesh =>
    new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ name: material }));
  return new Group().add(
    ...KINDS.flatMap(({ name }, kind) => {
      const near = new Group().add(part('paint', kind + 1, 1, 1), part('glow_head', kind + 1, 1, 0.5));
      const far = new Group().add(part('paint', kind + 1, 2, 1));
      near.name = `car_${name}`;
      far.name = `car_${name}_far`;
      return [near, far];
    }),
  );
}

/** A fleet of cars standing where asked, heading east. */
function fleet(places: [kind: number, x: number, z: number][], night = true) {
  const traffic = new Traffic(street(), [], 0);
  places.forEach(([kind, x, z], i) => Object.assign(traffic.add(0, 190 - i * 12, 0, kind), { x, z, dx: 1, dz: 0, yaw: -Math.PI / 2 }));
  const uniforms = createSharedUniforms(new Texture(), { minX: -900, maxX: 900, minZ: -900, maxZ: 900 });
  uniforms.uNight.value = night ? 1 : 0;
  const vehicles = new Vehicles(models(), traffic, uniforms);
  const meshes = vehicles.group.children as InstancedMesh[];
  const sizes = new Map(
    meshes.map((mesh) => {
      mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new Vector3()).toArray();
      return [mesh, size.map((v) => Math.round(v * 10) / 10).join()];
    }),
  );
  const find = (size: string): InstancedMesh[] => meshes.filter((m) => sizes.get(m) === size);
  const full = (kind: number): InstancedMesh => find(`${kind + 1},1,1`)[0];
  const lamps = (kind: number): InstancedMesh => find(`${kind + 1},1,0.5`)[0];
  const stand = (kind: number): InstancedMesh => find(`${kind + 1},2,1`)[0];
  // flat on the road: the shadows first, then the light of the headlamps
  const [shadows, pools] = find('1,0,1');
  return { traffic, vehicles, uniforms, meshes, full, lamps, stand, shadows, pools };
}

/** Looking north from the origin, a third-person camera a little behind the player. */
const view = { x: 0, z: 0, fx: 0, fz: -1, cosHalf: Math.cos(Math.PI / 4) };
const lens = new Vector3(0, 2.5, 5);
const player = { x: 0, z: 0 };
const count = (mesh: InstancedMesh): number => (mesh.visible ? mesh.count : 0);
const aCar = (mesh: InstancedMesh): InstancedBufferAttribute => mesh.geometry.getAttribute('aCar') as InstancedBufferAttribute;

function placed(mesh: InstancedMesh, i = 0): { at: number[]; scale: number[]; facing: number[] } {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  const [at, turn, scale] = [new Vector3(), new Quaternion(), new Vector3()];
  matrix.decompose(at, turn, scale);
  return { at: at.toArray(), scale: scale.toArray(), facing: new Vector3(0, 0, 1).applyQuaternion(turn).toArray() };
}

function colourOf(mesh: InstancedMesh, i: number): number {
  const colour = new Color();
  mesh.getColorAt(i, colour);
  return colour.getHex();
}

describe('drawing the cars', () => {
  it('has one of each model ready, out of sight, before any car is seen', () => {
    const { meshes } = fleet([]);
    // a body, its lamps and a stand-in for each kind, the shadows and the light on the road
    expect(meshes).toHaveLength(KINDS.length * 3 + 2);
    expect(meshes.every((m) => !m.visible && m.count === 1)).toBe(true);
  });

  it('draws cars close by in full, further ones as stand-ins, and the distant ones not at all', () => {
    const { vehicles, full, lamps, stand, shadows, pools } = fleet([
      [SEDAN, 0, -20],
      [SEDAN, 0, -200],
      [SEDAN, 0, -600],
    ]);
    const sent = (): number[] => [full(SEDAN), stand(SEDAN), shadows, pools].map((m) => m.instanceMatrix.version);
    // the same frame after frame
    for (let frame = 0; frame < 2; frame++) {
      const before = sent();
      vehicles.update(view, lens, player, false);
      // and sent to the GPU each time
      sent().forEach((version, i) => expect(version).toBeGreaterThan(before[i]));
      expect([vehicles.drawn, count(full(SEDAN)), count(lamps(SEDAN)), count(stand(SEDAN))]).toEqual([2, 1, 1, 1]);
    }
    expect(placed(full(SEDAN)).at).toEqual([0, 0, -20]);
    expect(placed(stand(SEDAN)).at).toEqual([0, 0, -200]);
    // the lamps are carried by the body
    expect(lamps(SEDAN).instanceMatrix).toBe(full(SEDAN).instanceMatrix);
    // room for as many of any kind as there can ever be: cars come and go as the player moves
    expect([full(SEDAN).instanceMatrix.count, full(BUS).instanceMatrix.count]).toEqual([CAPACITY, CAPACITY]);
    // near, far and in view are all as seen from the viewer: from east of the last car, looking west
    vehicles.update({ ...view, x: 200, z: -600, fx: -1, fz: 0 }, new Vector3(200, 2.5, -600), { x: 200, z: -600 }, false);
    expect([vehicles.drawn, count(full(SEDAN)), count(stand(SEDAN))]).toEqual([1, 0, 1]);
    expect(placed(stand(SEDAN)).at).toEqual([0, 0, -600]);
  });

  it('hands the GPU only as much of each array as this frame has filled', () => {
    const { vehicles, traffic, full, shadows, pools } = fleet([
      [SEDAN, 0, -20],
      [SEDAN, 3, -30],
    ]);
    const shown = shadows.geometry.getAttribute('aShown') as InstancedBufferAttribute;
    const ranges = (): { start: number; count: number }[][] =>
      [full(SEDAN).instanceMatrix, full(SEDAN).instanceColor!, aCar(full(SEDAN)), shadows.instanceMatrix, pools.instanceMatrix, shown].map(
        (attribute) => attribute.updateRanges,
      );
    const upTo = (cars: number) => [16, 3, 3, 16, 16, 1].map((size) => [{ start: 0, count: cars * size }]);
    vehicles.update(view, lens, player, false);
    expect(ranges()).toEqual(upTo(2));
    traffic.cars.pop();
    vehicles.update(view, lens, player, false);
    expect(ranges()).toEqual(upTo(1));
  });

  it('turns the model the way the car heads', () => {
    const { vehicles, full } = fleet([[SEDAN, 0, -20]]);
    vehicles.update(view, lens, player, false);
    // models face +Z, this car east
    expect(placed(full(SEDAN)).facing).toEqual([expect.closeTo(1), expect.closeTo(0), expect.closeTo(0)]);
  });

  it('leaves out what is behind the view, except close by where its shadow reaches into it', () => {
    const { vehicles } = fleet([
      [SEDAN, 0, 100],
      [SEDAN, 90, -10],
      [SEDAN, 0, 10],
    ]);
    vehicles.update(view, lens, player, true);
    expect(vehicles.drawn).toBe(1);
  });

  it('skips cars that are faded out, and draws none that the traffic has taken away', () => {
    const { vehicles, traffic, full } = fleet([
      [SEDAN, -5, -20],
      [SEDAN, 5, -20],
    ]);
    vehicles.update(view, lens, player, false);
    expect(vehicles.drawn).toBe(2);
    traffic.cars[1].shown = 0.01;
    vehicles.update(view, lens, player, false);
    expect([vehicles.drawn, count(full(SEDAN))]).toEqual([1, 1]);
    traffic.cars.shift();
    vehicles.update(view, lens, player, false);
    expect([vehicles.drawn, count(full(SEDAN))]).toEqual([0, 0]);
  });

  it('paints private cars like Tokyo ones and leaves taxis and buses their livery', () => {
    const many = Array.from({ length: 12 }, (_, i): [number, number, number] => [SEDAN, i - 6, -30]);
    const { vehicles, full } = fleet([...many, [TAXI, 0, -40], [BUS, 0, -50]]);
    vehicles.update(view, lens, player, false);
    expect([colourOf(full(TAXI), 0), colourOf(full(BUS), 0)]).toEqual([0xffffff, 0xffffff]);
    const paints = new Set(many.map((_, i) => colourOf(full(SEDAN), i)));
    expect(paints.size).toBeGreaterThan(2);
    expect(paints.has(0xffffff)).toBe(false);
  });

  it('lets each car keep its own colour, close by and far off, whoever else is drawn', () => {
    const { vehicles, traffic, full, stand } = fleet(Array.from({ length: 12 }, (_, i) => [SEDAN, i * 5 - 30, -30]));
    /** The colour each car is drawn in, seen from the south at z. */
    const colours = (z: number): number[] => {
      vehicles.update({ x: 0, z, fx: 0, fz: -1, cosHalf: 0.1 }, new Vector3(0, 3, z), { x: 0, z }, true);
      return traffic.cars.map((car) => {
        for (const mesh of [full(SEDAN), stand(SEDAN)]) {
          for (let i = 0; i < count(mesh); i++) if (Math.abs(placed(mesh, i).at[0] - car.x) < 0.1) return colourOf(mesh, i);
        }
        return -1;
      });
    };
    const near = colours(0);
    expect(vehicles.drawn).toBe(12);
    expect(near).not.toContain(-1);
    expect(new Set(near).size).toBeGreaterThan(2);
    // further off they are the stand-ins
    expect(colours(200)).toEqual(near);
    expect(count(stand(SEDAN))).toBe(12);
    // and after some are gone the rest move up
    traffic.cars.splice(0, 5);
    expect(colours(0)).toEqual(near.slice(5));
    expect(vehicles.drawn).toBe(7);
  });

  it('tells the shader which car is braking or indicating', () => {
    const { vehicles, traffic, uniforms, full, lamps } = fleet([[SEDAN, 0, -20]]);
    Object.assign(traffic.cars[0], { braking: true, indicator: -1, shown: 0.5 });
    vehicles.update(view, lens, player, false);
    expect(Array.from(aCar(lamps(SEDAN)).array.slice(0, 3))).toEqual([1, -1, 0.5]);
    for (const mesh of [full(SEDAN), lamps(SEDAN)]) expect(compile(mesh.material as Material).uniforms.uNight).toBe(uniforms.uNight);
  });

  it('puts a shadow under the nearer cars, and by night the light of their headlamps ahead of them', () => {
    const { vehicles, shadows, pools } = fleet([
      [SEDAN, 0, -20],
      [SEDAN, 0, -300],
    ]);
    vehicles.update(view, lens, player, false);
    expect([count(shadows), count(pools)]).toEqual([1, 1]);
    const [shadow, pool] = [placed(shadows), placed(pools)];
    expect([shadow.at[0], shadow.at[2]]).toEqual([0, -20]);
    // a little larger than the car all round
    expect([shadow.scale[0], shadow.scale[2]]).toEqual([
      expect.closeTo(KINDS[SEDAN].width + 0.5),
      expect.closeTo(KINDS[SEDAN].length + 0.5),
    ]);
    // this car heads east, so its beams fall to the east of it
    expect(pool.at[0]).toBeGreaterThan(5);
    expect(pool.at[2]).toBeCloseTo(-20);
  });

  it('casts no headlamp light by day', () => {
    const { vehicles, shadows, pools } = fleet([[SEDAN, 0, -20]], false);
    vehicles.update(view, lens, player, false);
    expect([shadows.visible, pools.visible]).toEqual([true, false]);
  });

  it('clears a car out of the way of the camera, but not from the eyes in first person', () => {
    const { vehicles, full } = fleet([[SEDAN, 0, 2.5]]);
    vehicles.update(view, new Vector3(0, 1.5, 5), player, false);
    expect([vehicles.drawn, count(full(SEDAN))]).toEqual([0, 0]);
    vehicles.update(view, new Vector3(0, 1.5, 0), player, true);
    expect([vehicles.drawn, count(full(SEDAN))]).toEqual([1, 1]);
  });

  it('needs every model', () => {
    const traffic = new Traffic(street(), [], 0);
    const uniforms = createSharedUniforms(new Texture(), { minX: -1, maxX: 1, minZ: -1, maxZ: 1 });
    expect(() => new Vehicles(new Group(), traffic, uniforms)).toThrow('props.glb has no node "car_taxi"');
  });
});

describe('how much of a car is drawn behind the player', () => {
  /** A sedan facing east at the origin. */
  const car: Pick<Car, 'x' | 'z' | 'dx' | 'dz' | 'length' | 'width'> = { x: 0, z: 0, dx: 1, dz: 0, length: 4.4, width: 1.72 };

  it('is all of it away from the camera and its line of sight', () => {
    expect(carVisibility(car, 1.45, new Vector3(20, 2, 6), { x: 20, z: 0 })).toBe(1);
  });

  it('is none where it holds the lens or stands between it and the player', () => {
    expect(carVisibility(car, 1.45, new Vector3(0, 1, 0), { x: 0, z: -8 })).toBe(0);
    expect(carVisibility(car, 1.45, new Vector3(0, 1.5, 6), { x: 0, z: -6 })).toBe(0);
  });

  it('fades in just beside the line of sight', () => {
    const shown = carVisibility(car, 1.45, new Vector3(2.5, 1.5, 6), { x: 2.5, z: -6 });
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(1);
  });

  it('is all of it where the camera looks over its roof', () => {
    expect(carVisibility(car, 1.45, new Vector3(0, 5, 3), { x: 0, z: -12 })).toBe(1);
  });
});

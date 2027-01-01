// @vitest-environment happy-dom
import { Color, Group, InstancedMesh, Matrix4, Mesh, Scene, Texture, Vector3, type Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { Places, type Raised } from '../src/places';
import { createSharedUniforms } from '../src/shading';
import { Sky } from '../src/sky';
import { LAMPS } from '../src/station';
import { Underground } from '../src/underground';
import type { StationSign, World } from '../src/world';
import { fakeCanvas } from './canvas.fixture';
import { HALL_FLOOR } from './station.fixture';
import { fixtureWorld } from './world.fixture';

// the fixture's station lies 50 m north: its stairwell spans x 0..7 and its hall x 10..30, z -55..-45
const world = await fixtureWorld();
const Z = -50;

beforeEach(() => void fakeCanvas());
afterEach(() => vi.restoreAllMocks());

function underground(from: World = world, line?: Raised) {
  const places = new Places(new CollisionWorld(from.polygons, from.data.bounds), from.station, undefined, undefined, [], line);
  const uniforms = createSharedUniforms(new Texture(), from.data.bounds);
  const station = new Underground(from, places, uniforms, new Texture(), { people: 12, anisotropy: 1 });
  const scene = new Scene();
  const sky = new Sky(scene, uniforms, 512);
  const city = new Group();
  const dome = sky.group.children.find((c) => c instanceof Mesh)!;
  const show = (sheet: number | null, ground: number, lensX: number): boolean =>
    station.show(scene, sky, city, sheet, ground, new Vector3(lensX, ground + 2, Z));
  return { station, scene, sky, city, dome, show };
}

function every<T extends Object3D>(root: Object3D, type: new (...args: never[]) => T): T[] {
  const found: T[] = [];
  root.traverse((node) => void (node instanceof type && found.push(node as T)));
  return found;
}

describe('the station in the game', () => {
  it('puts the halls, their signs and people inside, and the parapets in the street', () => {
    const sign: StationSign = { ja: '駅', en: 'Station', x: 0, y: 3, z: Z, nx: -1, nz: 0, w: 2, h: 0.5, style: 'entrance' };
    const { station } = underground({ ...world, station: { ...world.station, signs: [...world.station.signs, sign] } });
    const inside = every(station.inside, Mesh);
    expect(inside.some((m) => m instanceof InstancedMesh)).toBe(true);
    // floor, ceiling, wall, paving and the one exit sign, besides the crowd and its shadows
    expect(inside.filter((m) => !(m instanceof InstancedMesh))).toHaveLength(5);
    // the parapets and the entrance sign
    expect(every(station.street, Mesh)).toHaveLength(2);
  });

  it('is drawn from below or near a stairwell, and the city from the street or near one', () => {
    const { station, scene, city, dome, show } = underground();
    const seen = (): boolean[] => [station.inside.visible, city.visible, dome.visible];

    expect(show(null, 0, 60)).toBe(true);
    expect(seen()).toEqual([false, true, true]);
    show(null, 0, 20);
    expect(seen()).toEqual([true, true, true]);
    expect(scene.background).toBeNull();
    // down in the halls and away from every stair there is no sky to see
    expect(show(1, HALL_FLOOR, 60)).toBe(false);
    expect(seen()).toEqual([true, false, false]);
    expect((scene.background as Color).getHex()).toBeLessThan(0x202020);
    expect(show(1, HALL_FLOOR, 20)).toBe(true);
    expect(seen()).toEqual([true, true, true]);
    // nor is the city lost near the top of a long way down
    expect(show(0, -1, 60)).toBe(true);
  });

  it('is out of sight from the floors of another building, and the city from those below the street', () => {
    const { station, scene, sky, city, dome } = underground();
    expect(station.leave(scene, sky, city, true)).toBe(true);
    expect([station.inside.visible, city.visible, dome.visible, scene.background]).toEqual([false, true, true, null]);
    expect(station.leave(scene, sky, city, false)).toBe(false);
    expect([station.inside.visible, city.visible, dome.visible]).toEqual([false, false, false]);
    expect((scene.background as Color).getHex()).toBeLessThan(0x202020);
  });

  it('is seen from the line beside it through its doors, and the line from it, but no sky', () => {
    // the hall is the line's here, with a door 60 m east of the stairwell
    const { station, city, dome, show } = underground(world, { from: 1, feet: [], doors: [[60, Z]], seen: [world.station.sheets[1]] });
    const seen = (): boolean[] => [station.inside.visible, city.visible, dome.visible];
    show(1, -6, 90);
    expect(seen()).toEqual([true, true, false]);
    show(1, -6, 160);
    expect(seen()).toEqual([false, true, false]);
    show(0, HALL_FLOOR, 90);
    expect(seen()).toEqual([true, true, false]);
    show(0, HALL_FLOOR, 160);
    expect(seen()).toEqual([true, false, false]);
    // and nothing of it from the street over the door
    show(null, 0, 60);
    expect(station.inside.visible).toBe(false);
  });

  it('fills the halls with people on their floor, but only while they can be seen', () => {
    const { station } = underground();
    const [figures] = every(station.inside, InstancedMesh);
    // at the east end of the hall, looking west along the walk: only those in view are drawn
    const view = { x: 29, z: -46, fx: -1, fz: 0, cosHalf: 0.5 };
    const player = new Vector3(29, HALL_FLOOR, -46);
    const standing = (): Vector3[] =>
      Array.from({ length: figures.count }, (_, i) => {
        const matrix = new Matrix4();
        figures.getMatrixAt(i, matrix);
        return new Vector3().setFromMatrixScale(matrix).x > 0 ? new Vector3().setFromMatrixPosition(matrix) : null;
      }).filter((at) => at !== null);
    const run = (dt: number): string => {
      station.update(dt, view, player, false, HALL_FLOOR);
      return Array.from(figures.instanceMatrix.array).join();
    };

    station.inside.visible = false;
    const untouched = Array.from(figures.instanceMatrix.array).join();
    expect(run(1 / 60)).toBe(untouched);

    station.inside.visible = true;
    const first = run(1 / 60);
    const people = standing();
    expect(people.length).toBeGreaterThan(0);
    for (const at of people) {
      expect(at.y).toBeCloseTo(HALL_FLOOR);
      expect(at.x > 10 && at.x < 30 && at.z > -55 && at.z < -45).toBe(true);
    }
    expect(run(0)).toBe(first);

    // whoever stood there when the halls went out of sight is forgotten
    station.inside.visible = false;
    run(0);
    station.inside.visible = true;
    const second = run(0);
    expect(second).not.toBe(first);
    station.reset();
    expect(run(0)).not.toBe(second);
  });

  it('lights people with the lamps of the hall they are in, easing from one hall to the next', () => {
    const metro: World = { ...world, station: { ...world.station, areas: [{ ...world.station.areas[0], name: 'Metro Promenade' }] } };
    const { station } = underground(metro);
    const colour = new Color();
    const lamps = (zone: number): number[] => LAMPS[zone].map((v) => expect.closeTo(v * 0.72));
    // between halls, the first one's
    station.light(1, 60, Z, colour);
    expect(colour.toArray()).toEqual(lamps(0));
    station.light(0.1, 20, Z, colour);
    const between = colour.r;
    expect(between).toBeGreaterThan(Math.min(LAMPS[0][0], LAMPS[1][0]) * 0.72);
    expect(between).toBeLessThan(Math.max(LAMPS[0][0], LAMPS[1][0]) * 0.72);
    station.light(Infinity, 20, Z, colour);
    expect(colour.toArray()).toEqual(lamps(1));
    station.light(1, 60, Z, colour);
    expect(colour.toArray()).toEqual(lamps(1));
  });

  it('blooms by night in the street, and always a little below ground', () => {
    const { station } = underground();
    expect([station.bloom(2, 1), station.bloom(2, 0)]).toEqual([0.55, 0]);
    expect([station.bloom(-4, 1), station.bloom(-4, 0)]).toEqual([expect.closeTo(0.2), expect.closeTo(0.2)]);
    expect(station.bloom(-0.8, 1)).toBeCloseTo(0.375);
  });
});

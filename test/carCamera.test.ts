// @vitest-environment happy-dom
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { INNER, NORTH } from '../e2e/fixtureRailway';
import { Aboard, CEILING } from '../src/aboard';
import { CarCamera, CarSolids } from '../src/carCamera';
import { Consist, Track } from '../src/consist';
import type { World } from '../src/world';
import { fixtureWorld } from './world.fixture';

let world: World;
beforeAll(async () => {
  world = await fixtureWorld();
});

/** Someone at (x, z) of the middle car of a train of the inner line at the northern station, doors open by `doors`. */
function aboardAt(x: number, z: number, doors = 0, car = 5, entering = 0) {
  const { railway } = world;
  const consist = new Consist(railway.train);
  const track = new Track(railway.tracks[0].points);
  const s = track.nearest(INNER, NORTH);
  const floor = railway.rail + railway.train.floor;
  const aboard = new Aboard(consist, track, 0, 0, floor, { x, z: -consist.middle(car) + z });
  aboard.follow(0, s, -1, doors);
  const camera = new CarCamera(world.train, railway.train.length);
  const around = camera.surroundings(consist, track, s, railway.rail, aboard, false, entering);
  /** How far a line from the player to (x, y, z) of the same car gets, both given as in the frame. */
  const look = (to: [x: number, y: number, z: number], from: [number, number, number] = [x, 1.45, z]): number => {
    const a = consist.place(track, s, from[0], -consist.middle(car) + from[2]);
    const b = consist.place(track, s, to[0], -consist.middle(car) + to[2]);
    return around.raycast(a.x, floor + from[1], a.z, b.x, floor + to[1], b.z);
  };
  return { consist, around, look, floor, camera, track, s, aboard };
}

describe('the camera in a car', () => {
  it('is kept under the ceiling and to the aisle', () => {
    const { look, around, floor } = aboardAt(0, 0);
    expect(look([0, 1.5, 2])).toBe(1);
    expect(look([0, 4, 0])).toBeLessThan((CEILING - 1.45) / (4 - 1.45));
    expect(look([3, 1.5, 0])).toBeCloseTo(0.8 / 3);
    expect(look([-3, 1.5, 0])).toBeCloseTo(0.8 / 3);
    expect(around.floor(0, 0)).toBe(floor);
    expect(around.ceiling!(0, 0)).toBeCloseTo(floor + CEILING - 0.18);
  });

  it('looks at a point brought in from the side, so that it trails clear of the seats and their ends', () => {
    const { around, consist, track, s } = aboardAt(1.1, 2.47);
    const point = (x: number) => {
      const at = consist.place(track, s, x, -consist.middle(5) + 2.47);
      return new Vector3(at.x, 0, at.z);
    };
    for (const [x, held] of [
      [1.1, 0.5],
      [-1.1, -0.5],
      [0.3, 0.3],
    ]) {
      const moved = point(x);
      around.confine!(moved);
      expect(moved.distanceTo(point(held))).toBeLessThan(0.01);
    }
  });

  it('goes out with someone on their way through an open door', () => {
    const at = (x: number, doors: number) => {
      const { around, consist, track, s } = aboardAt(x, 2.47, doors);
      const point = consist.place(track, s, x, -consist.middle(5) + 2.47);
      const moved = new Vector3(point.x, 0, point.z);
      around.confine!(moved);
      return moved.distanceTo(new Vector3(point.x, 0, point.z));
    };
    expect(at(-1.6, 1)).toBeLessThan(0.01);
    // by the shut side, or with nobody going anywhere, it is held in
    expect(at(1.1, 1)).toBeCloseTo(0.6);
    expect(at(-1.1, 1)).toBeCloseTo(0.6);
    expect(at(-1.1, 0)).toBeCloseTo(0.6);
  });

  it('is out through an open door only while it follows someone in by it, and only on that side', () => {
    const door = 2.47;
    // by the open door on the left (-x of the frame), looking out of it, having just come through
    const by = aboardAt(-1, door, 1, 5, 1);
    expect(by.look([-2.5, 1.45, door])).toBe(1);
    expect(by.look([2.5, 1.45, door])).toBeLessThan(1);
    // the same place once the view has come in, and with the doors shut
    expect(aboardAt(-1, door, 1).look([-2.5, 1.45, door], [-0.5, 1.45, door])).toBeLessThan(0.2);
    expect(aboardAt(-1, door, 0, 5, 1).look([-2.5, 1.45, door], [-0.5, 1.45, door])).toBeLessThan(0.2);
  });

  it('does not go past the end of the car from a seat', () => {
    const { camera, consist, track, s, aboard, look } = aboardAt(0, 9);
    const end = world.railway.train.length / 2 - 0.4;
    const seated = camera.surroundings(consist, track, s, world.railway.rail, aboard, true, 0);
    const [from, to] = [8, 12].map((z) => consist.place(track, s, 0, -consist.middle(5) - z));
    const y = aboard.floor + 1.2;
    expect(seated.raycast(from.x, y, from.z, to.x, y, to.z)).toBeCloseTo((end - 8) / 4, 1);
    expect(look([0, 1.2, -12], [0, 1.2, -8])).toBe(1);
  });

  it('is stopped by what is drawn of the car it is in and of those either side', () => {
    const { look } = aboardAt(0, 8, 0, 4);
    // the end wall beside the gangway, seen from the far side of it
    expect(look([1.1, 1.5, 13], [1.1, 1.5, 8])).toBeLessThan(1);
    expect(look([0, 1.5, 13], [0, 1.5, 8])).toBe(1);
  });

  it('keeps lower for someone seated', () => {
    const { camera, consist, track, s, aboard } = aboardAt(0, 0);
    const seated = camera.surroundings(consist, track, s, world.railway.rail, aboard, true, 0);
    const stood = camera.surroundings(consist, track, s, world.railway.rail, aboard, false, 0);
    expect(seated.pivot).toBeLessThan(stood.pivot!);
    expect(seated.eye).toBeLessThan(stood.eye!);
  });

  it('needs both cars of the model', () => {
    const model = world.train.clone();
    model.getObjectByName('cab')!.removeFromParent();
    expect(() => new CarCamera(model, 20)).toThrow('train.glb has no node "cab"');
  });

  it('meets a triangle from either side, and not beside it', () => {
    const solids = new CarSolids(world.train.getObjectByName('car')!);
    expect(solids.raycast(0, 1, 0, 0, 3, 0)).toBeGreaterThan(0);
    expect(solids.raycast(0, 2, 0, 0, 2, 0.1)).toBe(1);
    expect(solids.raycast(0, 1, 0, 0, 3, 0)).toBeLessThan(1);
    expect(solids.raycast(0, 2, 0, 0, 0, 0)).toBeLessThan(1);
  });
});

// @vitest-environment happy-dom
import { InstancedMesh, Texture, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { INNER, NORTH } from '../e2e/fixtureRailway';
import { CollisionWorld } from '../src/collision';
import { Consist, fromCar, Track } from '../src/consist';
import { Passengers, seenInCar } from '../src/passengers';
import { Places } from '../src/places';
import type { Train } from '../src/railway';
import { withRailway } from '../src/railway';
import { riders } from '../src/riders';
import { createSharedUniforms } from '../src/shading';
import type { Viewer } from '../src/walkers';
import type { World } from '../src/world';
import { fixtureWorld } from './world.fixture';

let world: World;
let places: Places;
beforeAll(async () => {
  world = await fixtureWorld();
  const line = withRailway(world.station, world.railway, world.data.bounds);
  places = new Places(new CollisionWorld(world.polygons, world.data.bounds), line.station, undefined, undefined, [], line.raised);
});

function people() {
  const { railway } = world;
  const consist = new Consist(railway.train);
  const tracks = railway.tracks.map((t) => new Track(t.points));
  const passengers = new Passengers(
    world.props,
    railway,
    consist,
    tracks,
    places,
    world.station.sheets.length,
    createSharedUniforms(new Texture(), world.data.bounds),
    20,
  );
  const train: Train = {
    line: 0,
    run: { n: 3, s: tracks[0].nearest(INNER, NORTH), v: 0, doors: 0, at: 0, next: 0, eta: 0, leaves: 10 },
    stop: 0,
    side: -1,
  };
  const floor = railway.rail + railway.train.floor;
  /** Looking south along the train from its middle. */
  const view: Viewer = { x: INNER, z: NORTH - 2, fx: 0, fz: 1, cosHalf: 0.7 };
  const camera = new Vector3(INNER, floor + 1.5, NORTH - 2);
  const player = new Vector3(INNER, floor, NORTH);
  const update = (trains: Train[] = [train], inside: { line: number; run: number; at: { x: number; z: number } } | null = null): void =>
    passengers.update(1 / 60, trains, view, camera, player, false, inside, inside ? null : floor);
  return { consist, passengers, update, train, view, camera };
}

describe('how much of someone in a car is drawn', () => {
  const lens = { x: 0, z: 0 };
  const player = { x: 0, z: 3 };

  it('is none of who fills the lens or stands in the way of the player', () => {
    expect(seenInCar(0.2, 0.2, lens, player, false)).toBe(0);
    expect(seenInCar(0, 2, lens, player, false)).toBe(0);
    expect(seenInCar(1.5, 2, lens, player, false)).toBe(1);
    expect(seenInCar(0, 5, lens, player, false)).toBe(1);
    expect(seenInCar(0, -3, lens, player, false)).toBe(1);
  });

  it('is all but the very nearest in first person', () => {
    expect(seenInCar(0, 0.2, lens, player, true)).toBe(0);
    expect(seenInCar(0, 0.9, lens, player, true)).toBe(1);
    expect(seenInCar(0, 0, lens, lens, false)).toBe(0);
  });
});

describe('the passengers', () => {
  it('are drawn in the cars near the camera only, the same ones every time', () => {
    const { consist, passengers, update } = people();
    update();
    const drawn = passengers.drawn;
    const everyone = Array.from({ length: consist.cars }, (_, car) => riders(consist, 0, 3, car).length).reduce((a, b) => a + b);
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(everyone / 2);
    update();
    expect(passengers.drawn).toBe(drawn);
    update([]);
    expect(passengers.drawn).toBe(0);
  });

  it('cast blobs where they stand, with the player’s own aboard', () => {
    const { passengers, update } = people();
    const blobs = passengers.group.children.find((c) => c instanceof InstancedMesh && !c.geometry.getAttribute('aPose')) as InstancedMesh;
    update();
    const without = blobs.count;
    update(undefined, { line: 0, run: 3, at: { x: 0, z: 0 } });
    expect(blobs.count).toBeGreaterThanOrEqual(without);
    expect(blobs.count).toBeGreaterThan(0);
  });

  it('clear the lens over a moment, and are never left by halves', () => {
    const { consist, passengers, update, view, camera } = people();
    /** How much of each rider drawn there is. */
    const presences = (): number[] =>
      (passengers.group.children as InstancedMesh[]).flatMap((mesh) => {
        const pose = mesh.geometry?.getAttribute('aPose');
        return pose ? Array.from({ length: mesh.count }, (_, i) => pose.getY(i)) : [];
      });
    const stands = riders(consist, 0, 3, 4).find((r) => r.seat === null)!;
    const track = new Track(world.railway.tracks[0].points);
    const pose = track.car(track.nearest(INNER, NORTH) + consist.middle(4));
    const [x, z] = fromCar(pose, consist.middle(4), stands.x, stands.z);
    // seen from a little short of one of those who stand, who are then walked up to
    Object.assign(view, { x, z: z - 2 });
    camera.set(x, camera.y, z - 2);
    update();
    expect(presences().every((p) => p === 1)).toBe(true);
    camera.set(x, camera.y, z);
    Object.assign(view, { z });
    update();
    expect(presences().some((p) => p > 0 && p < 1)).toBe(true);
    const going = passengers.drawn;
    for (let i = 0; i < 20; i++) update();
    expect(passengers.drawn).toBeLessThan(going);
    expect(presences().every((p) => p === 1)).toBe(true);
  });

  it('lean out of the way of the player aboard', () => {
    const { consist, passengers, update } = people();
    // the car ahead, which the camera looks into
    const stands = riders(consist, 0, 3, 4).find((r) => r.seat === null);
    expect(stands).toBeDefined();
    const places = (): string =>
      (passengers.group.children as InstancedMesh[])
        .filter((c) => c.geometry?.getAttribute('aPose'))
        .map((mesh) => Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)).join())
        .join();
    update();
    const stood = places();
    update(undefined, { line: 0, run: 3, at: { x: stands!.x * 0.5, z: stands!.z } });
    expect(places()).not.toBe(stood);
  });

  it('walk the platforms, and fill them anew after being forgotten', () => {
    const { passengers, update } = people();
    for (let i = 0; i < 5; i++) update([]);
    expect(passengers.waiting.length).toBeGreaterThan(0);
    for (const [x, z] of passengers.waiting) expect(places.floor(world.station.sheets.length, x, z)).toBeGreaterThan(0);
    passengers.reset();
    update([]);
    expect(passengers.waiting.length).toBeGreaterThan(0);
  });
});

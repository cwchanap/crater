/** What holds for every section in the east: a walk past its sights, room at each, and a crowd that keeps out of the buildings. */
import { readFileSync } from 'node:fs';
import { Box2, Box3, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/camera';
import { CollisionWorld } from '../src/collision';
import { Track } from '../src/consist';
import { yawFromDirection } from '../src/math';
import { Places, type Spot } from '../src/places';
import { PLAYER_RADIUS, RUN_SPEED } from '../src/player';
import { withRailway } from '../src/railway';
import { tileAt, tileGrid } from '../src/tiles';
import { models } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { RailwayData, StationData, WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { addEast, guides, pairs } from './eastern';
import { fixtureWorld } from './world.fixture';

// on the real city where it is there: two of the walks begin in the west
const small = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : small.data;
const polygons = isBuilt ? readPolygons() : small.polygons;
const rail = isBuilt ? read<RailwayData>('railway.json') : small.railway;
const west = isBuilt ? read<StationData>('station.json') : small.station;
const city = new CollisionWorld(polygons, addEast(data, polygons, rail));
const { station, raised } = withRailway(west, rail);
const places = new Places(city, station, undefined, undefined, data.boards, raised);
const grid = tileGrid(data);

/** The sights whose place to stand is just over the seam, on a neighbour's ground. */
const OVER_THE_SEAM = ['yotsuya', 'prince_hotel', 'kk01'];

/** What lies level with the streets: of two of these in one place, one hides the other. */
const GROUND = ['gravel', 'park', 'path', 'road', 'sidewalk', 'water'];
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

describe.each(Object.entries(guides))('%s', (section, { district, tiles, landmarks, walks, tree, lamp, signs }) => {
  it('is one walk past its sights and back, on foot all the way', () => {
    const { points, stops } = data.districts.find((d) => d.id === district.id)!.route!;
    expect(stops.every((s, i) => i === 0 || s.metres > stops[i - 1].metres)).toBe(true);
    const path = pairs(points);
    // from the sight that is its first stop, where another section's walk may end, to the last
    for (const [{ id }, { x, z }] of [[stops[0], path[0]] as const, [stops.at(-1)!, path.at(-1)!] as const]) {
      const { spawn } = data.landmarks.find((l) => l.id === id)!;
      expect(Math.hypot(spawn[0] - x, spawn[1] - z), id).toBeLessThan(1);
    }
    let at: Spot = { ...path[0], sheet: null };
    for (const p of [...path, ...path.slice().reverse()]) {
      at = places.move(at, p.x - at.x, p.z - at.z, PLAYER_RADIUS);
      expect(Math.hypot(at.x - p.x, at.z - p.z), JSON.stringify(p)).toBeLessThan(0.01);
    }
    expect(at.sheet).toBeNull();
  });

  it('has room at every sight, in the district that lists it', () => {
    const crowded = landmarks.filter(({ spawn: [x, z] }) => !city.isClear(x, z, 0.6));
    expect(crowded.map(({ name }) => name)).toEqual([]);
    const elsewhere = landmarks.filter(({ spawn: [x, z], district }) => locate(data, x, z).district.id !== district);
    expect(elsewhere.map(({ id }) => id).filter((id) => !OVER_THE_SEAM.includes(id))).toEqual([]);
  });

  it('keeps its crowd out of the buildings and the stairs', () => {
    const blocked: string[] = [];
    for (const points of walks) {
      const track = new Track(points);
      for (let s = 0; s <= track.length; s++) {
        const [x, z] = track.at(s);
        if (city.isInside(x, z) || places.inHole(x, z)) blocked.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
    expect(blocked).toEqual([]);
  });

  it('has its signs, trees and lamps on tiles of its own, which all have a model', () => {
    const own = Object.keys(tiles ?? { [district.id]: district.box });
    expect(own.filter((name) => !models[name])).toEqual([]);
    const things = signs.map(({ x, z }) => [x, z]);
    for (const flat of [tree, lamp]) for (let i = 0; i < flat.length; i += 3) things.push([flat[i], flat[i + 1]]);
    expect(things.filter(([x, z]) => !own.includes(tileAt(grid, x, z)))).toEqual([]);
  });

  it('lays no ground over the streets of another section', async () => {
    const own = Object.keys(tiles ?? { [district.id]: district.box });
    const others = Object.entries(data.tiles.strips!).filter(([name]) => !own.includes(name));
    const covered: string[] = [];
    for (const tile of own) {
      const file = new Uint8Array(readFileSync(`data/${section.split('/')[0]}/${tile}.glb`)).buffer;
      const { scene } = await loader.parseAsync(file, '');
      for (const part of scene.children.filter(({ name }) => GROUND.includes(name))) {
        const { min, max } = new Box3().setFromObject(part);
        const ground = new Box2(new Vector2(min.x, min.z), new Vector2(max.x, max.z)).expandByScalar(-1);
        for (const [name, { minX, minZ, maxX, maxZ }] of others) {
          const street = new Box2(new Vector2(minX, minZ), new Vector2(maxX, maxZ));
          if (ground.intersectsBox(street)) covered.push(`${part.name} of ${tile} over ${name}`);
        }
      }
    }
    expect(covered).toEqual([]);
  });
});

describe('the stairs from Shibaura up to the Rainbow Bridge', () => {
  const sheet = station.sheets.findIndex(({ id }) => id === 'rainbow_bridge');
  const bridge = places.sheets[sheet];
  const dt = 1 / 60;
  // each staircase from its head to its foot
  const stairs = [
    [5312.6, 5764.3, 5230, 5732.1],
    [5295.3, 5808.7, 5212.7, 5776.4],
  ].map(([x0, z0, x1, z1]) => ({ x0, z0, dx: x1 - x0, dz: z1 - z0, length: Math.hypot(x1 - x0, z1 - z0) }));

  /** Moves the camera on behind someone at `at`, and says how high it is over them, and over the steps under it if any. */
  const follow = (rig: CameraRig, at: Spot): { up: number; clear: number } => {
    const ground = places.floor(at.sheet, at.x, at.z);
    rig.update(dt, new Vector3(at.x, ground, at.z), 0, places.surroundings(at.sheet, at, ground));
    const { x, y, z } = rig.camera.position;
    return { up: y - ground, clear: y - (bridge.floorAt(x, z) ?? -Infinity) };
  };

  it.each([2, 5.5, 18])('pass under a camera %d m behind someone on the way down, and it glides to the street with them', (distance) => {
    for (const { x0, z0, dx, dz, length } of stairs) {
      const rig = new CameraRig();
      Object.assign(rig, { distance, yaw: yawFromDirection(dx, dz) }).snap();
      let at: Spot = { x: x0, z: z0, sheet };
      let last = follow(rig, at).up;
      // at a run, and on until the camera has left the steps too
      for (let gone = 0; gone < length + 25; gone += RUN_SPEED * dt) {
        at = places.move(at, (dx / length) * RUN_SPEED * dt, (dz / length) * RUN_SPEED * dt, PLAYER_RADIUS);
        const { up, clear } = follow(rig, at);
        const where = `${gone.toFixed(1)} m from the head at ${x0}`;
        // the steps are drawn up to 0.35 m over the floor walked on
        expect(clear, where).toBeGreaterThan(0.6);
        expect(Math.abs(up - last), where).toBeLessThan(0.4);
        last = up;
      }
      expect(at.sheet).toBeNull();
    }
  });

  it('pass under it as one looks around on them, and it does not leap where it swings out over the railing', () => {
    // the first of them: close beside the other stands the anchorage, a wall that the camera comes in for
    const [{ x0, z0, dx, dz, length }] = stairs;
    for (let gone = 1; gone < length + 6; gone += 3) {
      const at = { x: x0 + (dx * gone) / length, z: z0 + (dz * gone) / length, sheet: gone < length ? sheet : null };
      const rig = new CameraRig();
      let last = follow(rig, at).up;
      for (; rig.yaw < 2 * Math.PI; rig.yaw += 2 * dt) {
        const { up, clear } = follow(rig, at);
        const where = `${gone} m from the head, turned to ${rig.yaw.toFixed(2)}`;
        expect(clear, where).toBeGreaterThan(0.6);
        expect(Math.abs(up - last), where).toBeLessThan(0.4);
        last = up;
      }
    }
  });
});

describe('the nine wards', () => {
  const walks = Object.entries(guides)
    .filter(([key]) => key.startsWith('wards/'))
    .map(([, g]) => g);
  it('gives each walk a distinct code and each destination a single identifier', () => {
    expect(new Set(data.districts.map((d) => d.code)).size).toBe(data.districts.length);
    expect(new Set(data.landmarks.map((m) => m.id)).size).toBe(data.landmarks.length);
  });

  it('keeps every arrival on its own map with a view behind the player', () => {
    const trouble: string[] = [];
    for (const mark of walks.flatMap((g) => g.landmarks)) {
      const [x, z, yaw] = mark.spawn;
      const where = locate(data, x, z);
      if (where.district.id !== mark.district || !where.area?.name || !where.area.nameJa) trouble.push(mark.id + ' label');
      const at = places.withRoomBehind(places.findFree(x, z, null, PLAYER_RADIUS), yaw, 4.5, PLAYER_RADIUS);
      if (Math.hypot(x - at.x, z - at.z) > 0.01) trouble.push(mark.id + ' camera');
    }
    expect(trouble).toEqual([]);
  });

  it('gives every stop its walking distance along the marked path', () => {
    for (const { district, landmarks } of walks) {
      const { points, stops } = district.route!;
      const path = new Track(points);
      for (const stop of stops) {
        const [x, z] = path.at(stop.metres);
        const [sx, sz] = landmarks.find((m) => m.id === stop.id)!.spawn;
        expect(Math.hypot(sx - x, sz - z), stop.id).toBeLessThan(1);
      }
    }
  });
});

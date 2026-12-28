import { readFileSync } from 'node:fs';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import gaien from '../data/chuo/gaien.json';
import iidabashi from '../data/chuo/iidabashi.json';
import ochanomizu from '../data/chuo/ochanomizu.json';
import akasaka from '../data/marunouchi/akasaka.json';
import ginza from '../data/marunouchi/ginza.json';
import kasumigaseki from '../data/marunouchi/kasumigaseki.json';
import line from '../data/marunouchi/line.json';
import street from '../data/marunouchi/street.json';
import south from '../data/shinagawa/south.json';
import tile from '../data/tokyo/tile.json';
import north from '../data/ueno/ueno.json';
import avenue from '../data/yotsuya/avenue.json';
import { CollisionWorld } from '../src/collision';
import { fromCar, Track } from '../src/consist';
import { yawFromDirection } from '../src/math';
import { Places } from '../src/places';
import { PLAYER_RADIUS } from '../src/player';
import { neighbours } from '../src/railSigns';
import { withRailway } from '../src/railway';
import { tileAt, tileBounds, tileGrid } from '../src/tiles';
import { addMetro, addTokyo, models, type Metro, type TokyoTile } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { RailwayData, StationData, WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { still, walker as walkerOn } from './walker.fixture';
import { fixtureWorld } from './world.fixture';

const small = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : small.data;
const polygons = isBuilt ? readPolygons() : small.polygons;
const rail = isBuilt ? read<RailwayData>('railway.json') : small.railway;
const west = isBuilt ? read<StationData>('station.json') : small.station;
const parts = [avenue, tile, south, north, gaien, iidabashi, ochanomizu, akasaka, kasumigaseki, ginza];
const bounds = addTokyo(data, polygons, parts as unknown as TokyoTile[], rail);
const before = { sheets: rail.sheets.length, tracks: rail.tracks.length, stations: rail.stations.length, gates: rail.gates.length };
addMetro(data, rail, line as unknown as Metro);
const city = new CollisionWorld(polygons, bounds);
const { station, raised } = withRailway(west, rail);
const base = raised.from;
const places = new Places(city, station, undefined, undefined, data.boards, raised);
const [EAST, WEST] = [before.tracks, before.tracks + 1];
const walker = () => walkerOn(rail, places, base, bounds);
const at = (code: string): number => rail.stations.findIndex((s) => s.code === code);

/** Walks from (x, z) for so many metres on whatever floor is there, 10 cm at a time as the game does. */
function walk(from: { x: number; z: number; sheet: number | null }, [dx, dz]: number[], metres: number) {
  let here = from;
  for (let s = 0; s < metres; s += 0.1) here = places.move(here, dx * 0.1, dz * 0.1, PLAYER_RADIUS);
  return here;
}

describe('the streets over the Marunouchi Line', () => {
  const districts = [akasaka, kasumigaseki, ginza];

  it('hold the camera above the ground over the halls and platforms', () => {
    expect(places.surroundings(null, { x: 5656.2, z: 1905.8 }, 0).floor(5656.2, 1905.8)).toBe(0);
    for (const { id, points } of line.railway.sheets) {
      for (let i = 0; i < points.length; i += 3) {
        const [x, z] = [points[i], points[i + 2]];
        expect(places.surroundings(null, { x, z }, 0).floor(x, z), `${id} at ${x}, ${z}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('have a walk past their sights and back, with room at every one', () => {
    for (const { district, landmarks } of districts) {
      const { points } = district.route;
      const path = Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[2 * i], z: points[2 * i + 1] }));
      let here = path[0];
      for (const p of [...path, ...path.slice().reverse()]) {
        here = city.move(here, p.x - here.x, p.z - here.z, PLAYER_RADIUS);
        expect(Math.hypot(here.x - p.x, here.z - p.z), `${district.id} ${JSON.stringify(p)}`).toBeLessThan(0.01);
      }
      for (const { spawn, name } of landmarks) {
        expect(city.isClear(spawn[0], spawn[1], 0.6), name).toBe(true);
        expect(locate(data, spawn[0], spawn[1]).district.id, name).toBe(district.id);
      }
    }
  });

  it('keep their crowd out of the buildings and the stairs', () => {
    for (const { walks } of districts) {
      for (const points of walks) {
        const track = new Track(points);
        for (let s = 0; s <= track.length; s++) {
          const [x, z] = track.at(s);
          expect(city.isInside(x, z), `${x}, ${z}`).toBe(false);
          expect(places.inHole(x, z), `${x}, ${z}`).toBe(false);
        }
      }
    }
  });
});

const EYES = 1.55;

/** The eyes of someone at the foot and at the head of each of a sheet's stairs, which are its slopes. */
function flights({ points, triangles }: { points: number[]; triangles: number[] }): [Vector3, Vector3][] {
  const slopes: { corners: Map<string, Vector3>; normal: Vector3 }[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(points, 3 * triangles[t + k]));
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (Math.abs(normal.y) > 0.99) continue;
    const corners = new Map(
      [a, b, c].map((v) => [
        v
          .toArray()
          .map((x) => x.toFixed(2))
          .join(),
        v,
      ]),
    );
    const edge = (s: (typeof slopes)[0]): boolean => [...corners.keys()].filter((k) => s.corners.has(k)).length === 2;
    const other = slopes.find((s) => Math.abs(s.normal.dot(normal)) > 0.999 && edge(s));
    if (other) corners.forEach((v, k) => other.corners.set(k, v));
    else slopes.push({ corners, normal });
  }
  return slopes.map(({ corners }) => {
    const [a, b, c, d] = [...corners.values()].sort((p, q) => p.y - q.y);
    const eyes = (p: Vector3, q: Vector3): Vector3 =>
      p
        .clone()
        .lerp(q, 0.5)
        .setY(p.y + EYES);
    return [eyes(a, b), eyes(c, d)];
  });
}

describe('the Marunouchi Line', () => {
  it('runs from Shinjuku to Tokyo and back through ten stations with its own red train', () => {
    const [there, back] = [EAST, WEST].map((i) => rail.tracks[i].stops.map((s) => rail.stations[s.station].code));
    expect(there).toEqual(['M08', 'M09', 'M10', 'M11', 'M12', 'M13', 'M14', 'M15', 'M16', 'M17']);
    expect(back).toEqual([...there].reverse());
    expect(rail.tracks[EAST].line).toMatchObject({ code: 'M', color: '#f62e36' });
    expect(rail.tracks[EAST].train).toMatchObject({ cars: 6 });
  });

  it('keeps the two platforms of the Ginza Line at Akasaka-mitsuke, once each', () => {
    expect(rail.others.filter(({ code }) => code === 'G05').map(({ platform }) => platform)).toEqual(['1', '3']);
  });

  it('names the stations on both sides of each, also where it turns', () => {
    for (let i = at('M08'); i <= at('M17'); i++) {
      const names = [...neighbours(rail, i, 1, 0), ...neighbours(rail, i, 0, 1)].map((s) => s?.code);
      for (const j of [i - 1, i + 1]) if (rail.stations[j]?.code.startsWith('M')) expect(names).toContain(rail.stations[j].code);
      if (i > at('M08') && i < at('M17')) expect(names).not.toContain(undefined);
    }
  });

  it('charges as Tokyo Metro does', () => {
    expect(rail.fares[at('M08')][at('M12')]).toBe(178);
    expect(rail.fares[at('M08')][at('M17')]).toBe(209);
  });

  it('keeps its tunnels to itself: the ground over them stays that of the streets', () => {
    const grid = tileGrid(data);
    for (const name of Object.keys(line.tiles)) {
      expect(models[name], name).toBeTypeOf('string');
      expect(grid.names).toContain(name);
      const { minX, maxX, minZ, maxZ } = tileBounds(grid, name);
      expect(tileAt(grid, (minX + maxX) / 2, (minZ + maxZ) / 2)).not.toBe(name);
    }
  });

  it('has room before every entrance, in the district that lists it', () => {
    for (const { spawn, name, district } of line.landmarks) {
      // the western city has the first of them only once it is built
      if (district === 'shinjuku' && !isBuilt) continue;
      expect(city.isClear(spawn[0], spawn[1], 0.6), name).toBe(true);
      expect(locate(data, spawn[0], spawn[1]).district.id, name).toBe(district);
    }
  });

  it('is reached from the street by every one of its stairs', () => {
    for (const { at: head, holes } of street) {
      if (head[0] < 800 && !isBuilt) continue;
      const ring = (holes.type === 'Polygon' ? holes.coordinates[0] : []) as number[][];
      // Yotsuya's hall is walked in the next test
      if (ring.length !== 5) continue;
      const middle = [0, 1].map((k) => ring.slice(0, 4).reduce((sum, p) => sum + p[k], 0) / 4);
      const far = Math.hypot(middle[0] - head[0], middle[1] - head[1]);
      const down = [(middle[0] - head[0]) / far, (middle[1] - head[1]) / far];
      const start = { x: head[0] - down[0] * 2, z: head[1] - down[1] * 2, sheet: null };
      const there = walk(start, down, 12);
      expect(there.sheet, String(head)).toBeGreaterThanOrEqual(base + before.sheets);
      expect(places.floor(there.sheet, there.x, there.z), String(head)).toBeCloseTo(-5.6);
      expect(walk(there, [-down[0], -down[1]], 13).sheet, String(head)).toBeNull();
    }
  });

  it('has nothing across any of its stairs that hides where they lead', async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    for (const code of Object.keys(line.tiles)) {
      const file = new Uint8Array(readFileSync(`data/marunouchi/${code}.glb`)).buffer;
      const { scene } = await loader.parseAsync(file, '');
      scene.updateMatrixWorld(true);
      scene.traverse((o) => o instanceof Mesh && (o.material = new MeshBasicMaterial({ side: DoubleSide })));
      const stairs = line.railway.sheets.filter(({ id }) => id.startsWith(code)).flatMap(flights);
      expect(stairs.length, code).toBeGreaterThan(1);
      for (const [foot, head] of stairs) {
        const way = head.clone().sub(foot);
        const [hit] = new Raycaster(foot, way.clone().normalize(), 0, way.length()).intersectObject(scene);
        expect(hit?.point, `${code}, up from ${foot.toArray()}`).toBeUndefined();
      }
    }
  });

  it('has gates one can walk through on every way in', () => {
    const gates = rail.gates.slice(before.gates);
    expect(gates).toHaveLength(15);
    for (const gate of gates) {
      const { player, railway, paid, run } = walker();
      const [ax, az, bx, bz] = gate.line;
      const name = `${rail.stations[gate.station].name} ${gate.en}`;
      // the passages of Shinjuku are not in the small city
      if (gate.below && !isBuilt) continue;
      const sheet = gate.sheet !== undefined ? base + gate.sheet : null;
      let through = false;
      // some of the row is the staffed window and the machines
      for (let k = 0.15; k < 0.9 && !through; k += 0.05) {
        const [x, z] = [ax + (bx - ax) * k, az + (bz - az) * k];
        const on = gate.below ? places.sheets.findIndex((s) => s.floorAt(x + gate.out[0] * 2, z + gate.out[1] * 2) !== null) : sheet;
        player.teleport(x + gate.out[0] * 2, z + gate.out[1] * 2, 0, places, on);
        run(2, { ...still, y: 1 }, yawFromDirection(-gate.out[0], -gate.out[1]));
        through = (player.position.x - x) * gate.out[0] + (player.position.z - z) * gate.out[1] < -1;
      }
      expect(through, name).toBe(true);
      railway.ticket.board((gate.station + 1) % rail.stations.length);
      run(2, { ...still, y: 1 }, yawFromDirection(...gate.out));
      expect(paid.length, name).toBe(1);
    }
  });

  it.runIf(isBuilt)('is reached from the passages of Shinjuku through both of its gates, and left by them', () => {
    for (const { en, line: gate, out } of rail.gates.filter((g) => g.below && g.sheet !== undefined)) {
      const [ax, az, bx, bz] = gate;
      const found = [0.2, 0.3, 0.4].map((k) => {
        const [x, z] = [ax + (bx - ax) * k + out[0] * 2, az + (bz - az) * k + out[1] * 2];
        const sheet = places.sheets.findIndex((s) => s.floorAt(x, z) !== null);
        const down = walk({ x, z, sheet }, [-out[0], -out[1]], 22);
        return places.floor(down.sheet, down.x, down.z) < -11.9 && walk(down, out, 24).sheet === sheet;
      });
      expect(found, en).toContain(true);
    }
  });

  it('lets one on and off by every door that has a platform beside it', () => {
    const { player, railway, run, wait } = walker();
    const failed: string[] = [];
    let tried = 0;
    for (const i of [EAST, WEST]) {
      const { track, consist, data: section } = railway.lines[i];
      const { width } = section.train!;
      for (const [s, stop] of section.stops.slice(0, -1).entries()) {
        for (const door of consist.doors) {
          wait(i, s, 6);
          const middle = consist.middle(door.car);
          const pose = track.car(stop.s + middle);
          const sheet = base + stop.sheet;
          const spots = [0.6, 0.7, 0.78].map((out) => fromCar(pose, middle, stop.doors * (width / 2 + out), door.z));
          const spot = spots.find(([x, z]) => places.sheets[sheet].collision.isClear(x, z, PLAYER_RADIUS, places.floor(sheet, x, z)));
          const [x, z] = spot ?? spots[0];
          const [tx, tz] = fromCar(pose, middle, 0, door.z);
          const into = yawFromDirection(tx - x, tz - z);
          player.teleport(x, z, into, places, sheet);
          tried++;
          run(1.5, { ...still, y: 1 }, into);
          const on = !!railway.aboard;
          if (on) run(2, { ...still, y: 1 }, into + Math.PI);
          if (!on || railway.aboard) failed.push(`${rail.stations[stop.station].name} ${stop.platform} ${door.car} ${door.z}`);
          railway.leave();
        }
      }
    }
    expect(failed).toEqual([]);
    expect(tried).toBe(2 * 9 * 18);
  }, 60_000);

  it('takes one from each end to the other', () => {
    for (const i of [EAST, WEST]) {
      const { player, railway, run, wait } = walker();
      // the first platforms reach over the edge of the small city
      run(2.5, { ...still, y: 1 }, wait(i, isBuilt ? 0 : 3));
      expect(railway.aboard, rail.tracks[i].id).not.toBeNull();
      for (let second = 0; second < 1200 && railway.aboard; second += 5) run(5);
      expect(railway.aboard, rail.tracks[i].id).toBeNull();
      expect(player.sheet, rail.tracks[i].id).toBe(base + rail.tracks[i].stops.at(-1)!.sheet);
    }
  }, 30_000);
});

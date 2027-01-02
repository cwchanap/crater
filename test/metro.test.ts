import { readFileSync } from 'node:fs';
import { DoubleSide, type Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import central from '../data/central/guide.json';
import ginzaStreet from '../data/ginza/street.json';
import marunouchiStreet from '../data/marunouchi/street.json';
import { CollisionWorld } from '../src/collision';
import { fromCar, Track } from '../src/consist';
import { yawFromDirection } from '../src/math';
import { Places } from '../src/places';
import { PLAYER_RADIUS } from '../src/player';
import { neighbours } from '../src/railSigns';
import { withRailway } from '../src/railway';
import { isSight } from '../src/sightseeing';
import { StoreRooms } from '../src/storeRooms';
import { tileAt, tileBounds, tileGrid } from '../src/tiles';
import { models, type Line } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { RailSign, RailwayData, StationData, WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { addEast, guides as sections, lines as guides } from './eastern';
import { still, walker as walkerOn } from './walker.fixture';
import { fixtureWorld } from './world.fixture';

const small = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : small.data;
const polygons = isBuilt ? readPolygons() : small.polygons;
const rail = isBuilt ? read<RailwayData>('railway.json') : small.railway;
const west = isBuilt ? read<StationData>('station.json') : small.station;
const bounds = addEast(data, polygons, rail);

interface Metro {
  name: string;
  guide: Line;
  street: { at: number[]; holes: { type: string; coordinates: unknown[] }; solids: unknown[][] }[];
  folder: string;
  /** Its first stop in the small city, where the platforms before reach over the edge. */
  first: number;
  /** Where its own sheets and its two tracks begin among all. */
  from: Record<'sheets' | 'tracks', number>;
}

function metro(folder: string, street: Metro['street'], first: number): Metro {
  const guide = guides[`${folder}/line`];
  const { name, code } = guide.railway.line!;
  const from = {
    sheets: rail.sheets.indexOf(guide.railway.sheets[0]),
    tracks: rail.tracks.findIndex(({ line }) => line?.code === code),
  };
  return { name, guide, street, folder, first, from };
}
const lines = [metro('marunouchi', marunouchiStreet, 3), metro('ginza', ginzaStreet, 1)];
const city = new CollisionWorld(polygons, bounds);
const { station, raised } = withRailway(west, rail);
const base = raised.from;
const places = new Places(city, station, undefined, new StoreRooms(data.stores), data.boards, raised);
const walker = () => walkerOn(rail, places, base, bounds);
const at = (code: string): number => rail.stations.findIndex((s) => s.code === code);
/** The small city has neither the passages of Shinjuku nor anything of Shibuya. */
const isThere = (x: number): boolean => isBuilt || x > 800;
/** The codes of the stations on a track, by the line that it is of. */
const codes = (track: number): string[] => rail.tracks[track].stops.map((s) => s.code ?? rail.stations[s.station].code);

/** Walks from (x, z) for so many metres on whatever floor is there, 10 cm at a time as the game does. */
function walk(from: { x: number; z: number; sheet: number | null }, [dx, dz]: number[], metres: number) {
  let here = from;
  for (let s = 0; s < metres; s += 0.1) here = places.move(here, dx * 0.1, dz * 0.1, PLAYER_RADIUS);
  return here;
}

/** All of a line that stands in the street, as those who build the city there make it solid. */
function standing({ street }: Metro): CollisionWorld {
  const solids = street.flatMap((s) => s.solids as [{ coordinates: number[][][] }, number][]);
  return new CollisionWorld(
    solids.map(([{ coordinates }, height]) => [height, ...coordinates[0].flat()]),
    bounds,
  );
}

/** The model of a station, to be seen from either side of its faces. */
async function model(folder: string, code: string): Promise<Group> {
  const file = new Uint8Array(readFileSync(`data/${folder}/${code}.glb`)).buffer;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file, '');
  scene.updateMatrixWorld(true);
  scene.traverse((o) => o instanceof Mesh && (o.material = new MeshBasicMaterial({ side: DoubleSide })));
  return scene;
}

describe('the five central and eastern wards on the joined map', () => {
  it('blocks the projecting columns and doors but keeps the approach to each hall open', () => {
    expect(city.isClear(6774.795, -2730.586, PLAYER_RADIUS)).toBe(false); // Bunka Kaikan column
    expect(city.isClear(6772.227, -2732.141, PLAYER_RADIUS)).toBe(false); // foyer door
    expect(city.isClear(6775.323, -2731.528, PLAYER_RADIUS)).toBe(true);
    expect(city.isClear(4970.516, 2027.329, PLAYER_RADIUS)).toBe(false); // Hibiya Public Hall pier
    expect(city.isClear(4971.313, 2025.686, PLAYER_RADIUS)).toBe(true); // between piers
  });

  it('keeps the walls and posts of the Ueno sanctuaries out of walkable space', async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const halls = { ueno_0_3: ['myojin'], ueno_0_0: ['toshogu', 'karamon'], ueno_1_1: ['kiyomizu'] };
    for (const [tile, names] of Object.entries(halls)) {
      const file = new Uint8Array(readFileSync(`data/ueno/${tile}.glb`)).buffer;
      const { scene } = await loader.parseAsync(file, '');
      scene.updateMatrixWorld(true);
      for (const name of names) {
        const hall = scene.getObjectByName(`buildings_${name}`) as Mesh;
        const positions = hall.geometry.getAttribute('position');
        const point = new Vector3();
        const exposed = [];
        for (let i = 0; i < positions.count; i++) {
          const { x, y, z } = point.fromBufferAttribute(positions, i).applyMatrix4(hall.matrixWorld);
          if (y <= 1.8 && city.isClear(x, z, PLAYER_RADIUS)) exposed.push([x, y, z]);
        }
        expect(exposed, name).toEqual([]);
      }
    }
  });

  it('names the station at the entrance and the neighbourhood a street away', () => {
    for (const [id, name] of [
      ['jy27', 'Tamachi Station'],
      ['jy26', 'Takanawa Gateway Station'],
      ['jy25', 'Shinagawa Station'],
      ['kk01', 'Shinagawa Station'],
      ['yaesu', 'Tokyo Station, Yaesu'],
      ['g02', 'Omotesando Station'],
      ['g14', 'Suehirocho Station'],
      ['g18', 'Tawaramachi Station'],
      ['m16', 'Ginza Station'],
      ['kiyosumi_station', 'Kiyosumi-shirakawa Station'],
    ]) {
      const gate = data.landmarks.find((m) => m.id === id)!;
      for (const [x, z] of [gate.spawn, [gate.x, gate.z]]) expect(locate(data, x, z).area?.name, id).toBe(name);
    }
    expect(locate(data, 4332, 4968).area?.name).toBe('Shibaura 3-chome');
  });

  it('keeps the addresses apart from the market, station, shrines and the electric district', () => {
    for (const [id, name] of [
      ['jy05', '上野駅'],
      ['ameyoko', 'アメ横'],
      ['jb16', '飯田橋駅'],
      ['daijingu', '東京大神宮'],
      ['denkigai', '秋葉原電気街'],
      ['kanda_myojin', '神田明神'],
      ['toshogu', '上野東照宮'],
      ['kiyomizu', '清水観音堂'],
    ]) {
      const {
        spawn: [x, z],
      } = data.landmarks.find((m) => m.id === id)!;
      expect(locate(data, x, z).area?.nameJa, id).toBe(name);
    }
    // The address north of Electric Town is in Taito. Misakicho regained the Kanda prefix in 2018.
    expect(locate(data, 6792, -1390).area).toMatchObject({ nameJa: '秋葉原', name: 'Akihabara' });
    expect(locate(data, 4963, -1220).area).toMatchObject({ nameJa: '神田三崎町二丁目', name: 'Kanda-Misakicho 2-chome' });
    expect(data.streets.find((s) => s.name === 'アキバ田代通り')?.nameEn).toBeTruthy();
    expect(data.streets.find((s) => s.name === '秋月通り')?.nameEn).toBe('Akizuki-dori');
    expect(data.streets.find((s) => s.name === 'ひすいアベニュー')?.nameEn).toBe('Jade Avenue');
    expect(data.streets.some((s) => s.name === 'Itocia地下歩道')).toBe(false);
    const daimyo = data.streets.filter((s) => s.name === '大名小路');
    expect(daimyo.map((s) => s.nameEn)).toEqual(['Daimyo-koji', 'Daimyo-koji']);
    expect(daimyo[0].points.slice(-2)).toEqual(daimyo[1].points.slice(0, 2));
    expect(daimyo[1].points.at(-1)).toBeLessThan(1350);
  });

  it('shows the address and district along the new Ginza Line walks in both wards', () => {
    expect(locate(data, 8953, -2512)).toMatchObject({
      district: { id: 'asakusa' },
      area: { nameJa: '花川戸一丁目', name: 'Hanakawado 1-chome' },
    });
    expect(locate(data, 3996, 2025)).toMatchObject({
      district: { id: 'toranomon' },
      area: { nameJa: '霞が関三丁目', name: 'Kasumigaseki 3-chome' },
    });
  });

  it('labels the Minato slopes and the island reached from the Odaiba tab', () => {
    for (const [name, nameEn] of [
      ['鳥居坂', 'Torii-zaka'],
      ['聖坂', 'Hijiri-zaka'],
      ['いちょう坂', 'Icho-zaka'],
      ['釣堀坂', 'Tsuribori-zaka'],
      ['御組坂', 'Okumi-zaka'],
    ]) {
      expect(data.streets).toContainEqual(expect.objectContaining({ name, nameEn }));
    }
    expect(locate(data, 5952, 6183)).toMatchObject({
      district: { id: 'odaiba' },
      area: { nameJa: '第六台場', name: 'Daiba Battery No. 6' },
    });
  });

  it('gives every added or revised sight a single listing and room behind the player for the arrival camera', () => {
    const ids = new Set(data.landmarks.map((m) => m.id));
    expect(ids.size).toBe(data.landmarks.length);
    // the gallery has a page for each district, and counts the sights of all pages
    const districts = new Set(data.districts.map((d) => d.id));
    expect(data.landmarks.filter((m) => isSight(m) && !districts.has(m.district)).map((m) => m.name)).toEqual([]);
    for (const mark of central.landmarks) {
      const [x, z, yaw] = mark.spawn;
      if (!isThere(x)) continue;
      const m = data.landmarks.find((l) => l.id === mark.id)!;
      expect(locate(data, x, z).district.id, m.name).toBe(m.district);
      expect(locate(data, x, z).area?.name, m.name).toBeTruthy();
      const spot = places.findFree(x, z, null, PLAYER_RADIUS);
      const at = places.withRoomBehind(spot, yaw, 4.5, PLAYER_RADIUS);
      expect(Math.hypot(x - at.x, z - at.z), m.name).toBeLessThan(0.01);
    }
  });

  it('can walk the amended lines in both directions and reaches each sight at its posted distance', () => {
    for (const { id } of central.repairs) {
      const { points, stops } = data.districts.find((d) => d.id === id)!.route!;
      const track = new Track(points);
      const original = Object.values(sections).find((t) => t.district.id === id)!.district.route!;
      expect(stops.map((s) => s.id)).toEqual(original.stops.map((s) => s.id));
      for (const stop of stops) {
        const [x, z] = track.at(stop.metres);
        const [u, v] = data.landmarks.find((m) => m.id === stop.id)!.spawn;
        expect(Math.hypot(x - u, z - v), stop.id).toBeLessThan(1);
      }
      const path = Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[2 * i], z: points[2 * i + 1] }));
      let at = path[0];
      for (const p of [...path, ...path.slice().reverse()]) {
        at = city.move(at, p.x - at.x, p.z - at.z, PLAYER_RADIUS);
        expect(Math.hypot(at.x - p.x, at.z - p.z), id).toBeLessThan(0.01);
      }
    }
  });
});

describe('the streets over the metro', () => {
  it('hold the camera above the ground over the halls and platforms', () => {
    expect(places.surroundings(null, { x: 5656.2, z: 1905.8 }, 0).floor(5656.2, 1905.8)).toBe(0);
    for (const { id, points } of lines.flatMap(({ guide }) => guide.railway.sheets)) {
      for (let i = 0; i < points.length; i += 3) {
        const [x, z] = [points[i], points[i + 2]];
        expect(places.surroundings(null, { x, z }, 0).floor(x, z), `${id} at ${x}, ${z}`).toBeGreaterThanOrEqual(0);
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

describe.each(lines)('the $name', (line) => {
  const { guide, street, folder, first, from } = line;
  const { sheets, gates } = guide.railway;
  const [THERE, BACK] = [from.tracks, from.tracks + 1];

  it('names the stations on both sides of each, also where it turns', () => {
    const order = codes(THERE);
    for (const [k, { station, code }] of rail.tracks[THERE].stops.entries()) {
      const names = [...neighbours(rail, station, 1, 0, code), ...neighbours(rail, station, 0, 1, code)].map((s) => s?.id);
      for (const j of [k - 1, k + 1]) if (order[j]) expect(names).toContain(rail.stations[rail.tracks[THERE].stops[j].station].id);
      if (order[k - 1] && order[k + 1]) expect(names).not.toContain(undefined);
    }
  });

  it('names a station on either side of its platforms as the line does whose trains stop there', () => {
    const { player, railway } = walker();
    const stations = rail.stations.map(({ code }) => code);
    const read = rail.signs.flatMap(({ kind, station, x, y, z, nx, nz, code = stations[station], color }) => {
      if (kind !== 'name' || !stations[station].startsWith(guide.railway.line!.code)) return [];
      // a step before the board, on the floor that it hangs over: none for those over the stairs in the street
      const sheet = places.sheets.findIndex((s) => Math.abs(y - (s.floorAt(x + nx, z + nz) ?? NaN) - 2) < 1);
      if (sheet < 0) return [];
      player.teleport(x + nx, z + nz, 0, places, sheet);
      const place = railway.place()!;
      if (place.at === 'other')
        return [
          [
            [code, color],
            [place.code, place.color],
          ],
        ];
      if (place.at !== 'platform') return [];
      const stop = rail.tracks[place.line].stops.find((s) => s.station === station && s.platform === place.platform)!;
      return [[[code, color], stop.code ? [stop.code, rail.tracks[place.line].line!.color] : [stations[station], undefined]]];
    });
    expect(read.map(([sign]) => sign)).toEqual(read.map(([, stop]) => stop));
    // and one of its stations is another line's too
    expect(read.map(([, [code]]) => code)).toContain(guide.railway.others[0].code);
  });

  it('shows the way out on the back of what is coming, and as wide, so that neither hides the other', () => {
    const { signs } = guide.railway;
    const exits = signs.filter(({ ja }) => ja === '出口');
    expect(exits.length).toBeGreaterThan(20);
    for (const exit of exits) {
      const { nx, nz, station } = exit;
      const boards = signs
        .filter((s) => s.station === station && s.nx * nx + s.nz * nz < -0.99 && Math.abs(s.y - exit.y) < 0.1)
        .map((s) => ({ w: s.w, ahead: (s.x - exit.x) * nx + (s.z - exit.z) * nz, aside: (s.x - exit.x) * nz - (s.z - exit.z) * nx }))
        .filter(({ ahead, aside }) => Math.abs(ahead) < 0.3 && Math.abs(aside) < exit.w / 2);
      const where = `${guide.railway.stations[station].code} (${exit.x}, ${exit.z})`;
      expect(boards.length, where).toBeGreaterThan(0);
      for (const { ahead } of boards) expect(ahead, where).toBeCloseTo(-0.08, 1);
      const ends = boards.flatMap(({ aside, w }) => [aside - w / 2, aside + w / 2]);
      expect(Math.min(...ends), where).toBeCloseTo(-exit.w / 2, 1);
      expect(Math.max(...ends), where).toBeCloseTo(exit.w / 2, 1);
    }
  });

  it('keeps its tunnels to itself: the ground over them stays that of the streets', () => {
    const grid = tileGrid(data);
    for (const name of Object.keys(guide.tiles!)) {
      expect(models[name], name).toBeTypeOf('string');
      expect(grid.names).toContain(name);
      const { minX, maxX, minZ, maxZ } = tileBounds(grid, name);
      expect(tileAt(grid, (minX + maxX) / 2, (minZ + maxZ) / 2)).not.toBe(name);
    }
  });

  it('has room before every entrance, in the district that lists it', () => {
    for (const { spawn, name, district } of guide.landmarks) {
      if (!isThere(spawn[0])) continue;
      expect(city.isClear(spawn[0], spawn[1], 0.6), name).toBe(true);
      expect(locate(data, spawn[0], spawn[1]).district.id, name).toBe(district);
    }
  });

  it('is reached from the street by every one of its stairs', () => {
    for (const { at: head, holes } of street) {
      const ring = (holes.type === 'Polygon' ? holes.coordinates[0] : []) as number[][];
      // Yotsuya's and Shibuya's halls are walked in the test of the gates
      if (ring.length !== 5 || !isThere(head[0])) continue;
      const middle = [0, 1].map((k) => ring.slice(0, 4).reduce((sum, p) => sum + p[k], 0) / 4);
      const far = Math.hypot(middle[0] - head[0], middle[1] - head[1]);
      const down = [(middle[0] - head[0]) / far, (middle[1] - head[1]) / far];
      const start = { x: head[0] - down[0] * 2, z: head[1] - down[1] * 2, sheet: null };
      const there = walk(start, down, 12);
      expect(there.sheet, String(head)).toBeGreaterThanOrEqual(base + from.sheets);
      expect(places.floor(there.sheet, there.x, there.z), String(head)).toBeCloseTo(-5.6);
      expect(walk(there, [-down[0], -down[1]], 13).sheet, String(head)).toBeNull();
    }
  });

  it('has nothing across any of its stairs that hides where they lead', async () => {
    for (const code of Object.keys(guide.tiles!)) {
      if (code === 'g05') continue; // Akasaka-mitsuke, whose stairs are those of the Marunouchi Line
      const scene = await model(folder, code);
      const stairs = sheets.filter(({ id }) => id.startsWith(code)).flatMap(flights);
      expect(stairs.length, code).toBeGreaterThan(1);
      for (const [foot, head] of stairs) {
        const way = head.clone().sub(foot);
        const [hit] = new Raycaster(foot, way.clone().normalize(), 0, way.length()).intersectObject(scene);
        expect(hit?.point, `${code}, up from ${foot.toArray()}`).toBeUndefined();
      }
    }
  });

  it('has gates one can walk through on every way in', () => {
    const own = rail.gates.filter((g) => rail.stations[g.station].code.startsWith(guide.railway.line!.code));
    expect(own).toHaveLength(gates.length);
    for (const gate of own) {
      const { player, railway, paid, run } = walker();
      const [ax, az, bx, bz] = gate.line;
      const name = `${rail.stations[gate.station].name} ${gate.en}`;
      if ((gate.below || gate.sheet === undefined) && !isThere(ax)) continue;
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

  it('has nothing in the way before or behind its gates in the street', () => {
    const solid = standing(line);
    const own = gates.filter(({ below, sheet }) => !below && sheet === undefined);
    expect(own.length).toBeGreaterThan(0);
    for (const { line: row, out, en } of own) {
      const [ax, az, bx, bz] = row;
      for (let k = 0.05; k < 1; k += 0.05) {
        // in the row itself are the machines and the staffed window
        for (const off of [-5, -4, -3, -2, 2, 3, 4, 5]) {
          const [x, z] = [ax + (bx - ax) * k + out[0] * off, az + (bz - az) * k + out[1] * off];
          const where = `${en}, at ${x.toFixed(1)}, ${z.toFixed(1)}`;
          expect(solid.isClear(x, z, 0.1), where).toBe(true);
          if (isThere(ax)) expect(city.isClear(x, z, 0.1), `${where} of the city`).toBe(true);
        }
      }
    }
  });

  it('lets one on and off by every door that has a platform beside it', () => {
    const { player, railway, run, wait } = walker();
    const failed: string[] = [];
    let tried = 0;
    for (const i of [THERE, BACK]) {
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
    expect(tried).toBe(2 * (codes(THERE).length - 1) * 18);
  }, 90_000);

  it('takes one from each end to the other', () => {
    for (const i of [THERE, BACK]) {
      const { player, railway, run, wait } = walker();
      run(2.5, { ...still, y: 1 }, wait(i, i === THERE && !isBuilt ? first : 0));
      expect(railway.aboard, rail.tracks[i].id).not.toBeNull();
      for (let second = 0; second < 3000 && railway.aboard; second += 5) run(5);
      expect(railway.aboard, rail.tracks[i].id).toBeNull();
      expect(player.sheet, rail.tracks[i].id).toBe(base + rail.tracks[i].stops.at(-1)!.sheet);
    }
  }, 60_000);
});

describe('the Marunouchi Line', () => {
  it('runs from Shinjuku to Tokyo and back through ten stations with its own red train', () => {
    const { tracks } = lines[0].from;
    expect(codes(tracks)).toEqual(['M08', 'M09', 'M10', 'M11', 'M12', 'M13', 'M14', 'M15', 'M16', 'M17']);
    expect(codes(tracks + 1)).toEqual([...codes(tracks)].reverse());
    expect(rail.tracks[tracks].line).toMatchObject({ code: 'M', color: '#f62e36' });
    expect(rail.tracks[tracks].train).toMatchObject({ cars: 6 });
  });

  it('charges as Tokyo Metro does', () => {
    expect(rail.fares[at('M08')][at('M12')]).toBe(178);
    expect(rail.fares[at('M08')][at('M17')]).toBe(209);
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
});

describe('the Ginza Line', () => {
  const { tracks } = lines[1].from;

  it('runs from Shibuya to Asakusa and back through nineteen stations with its own yellow train', () => {
    expect(codes(tracks)).toEqual(Array.from({ length: 19 }, (_, i) => `G${String(i + 1).padStart(2, '0')}`));
    expect(codes(tracks + 1)).toEqual([...codes(tracks)].reverse());
    expect(rail.tracks[tracks].line).toMatchObject({ code: 'G', color: '#ff9500' });
    expect(rail.tracks[tracks].train).toMatchObject({ cars: 6 });
  });

  it('takes over the platforms that the Marunouchi Line has for it at Akasaka-mitsuke, with all of their signs', () => {
    const stops = [tracks, tracks + 1].map((i) => rail.tracks[i].stops.find((s) => s.code === 'G05')!);
    expect(stops.map(({ station, platform }) => [rail.stations[station].code, platform])).toEqual([
      ['M13', '3'],
      ['M13', '1'],
    ]);
    expect(rail.others.filter(({ code }) => code === 'G05')).toEqual([]);
    const signs = rail.signs.filter((s) => s.station === at('M13') && ['1', '3'].includes(s.platform!) && s.en);
    expect(signs.length).toBeGreaterThan(4);
    for (const { platform, en } of signs) expect(en).toContain(platform === '1' ? 'for Shibuya' : 'for Asakusa');
    // as many boards say when the next trains come, and as many only the number, as across the platform
    const hang = (platform: string) =>
      ['departures', 'platform', 'way'].map(
        (kind) => rail.signs.filter((s) => s.station === at('M13') && s.kind === kind && s.platform === platform).length,
      );
    expect(Math.min(...hang('2'), ...hang('4'))).toBeGreaterThan(0);
    expect([hang('1'), hang('3')]).toEqual([hang('2'), hang('4')]);
  });

  it('gives the next stations of the Hanzomon Line at Omotesando, which has no trains in the game', () => {
    const boards = rail.signs.filter(({ kind, code }) => kind === 'name' && code === 'Z02');
    expect(boards).toHaveLength(2);
    for (const { station, nx, nz, left, right } of boards) {
      expect(station).toBe(at('G02'));
      // both lines go the same way to Shibuya
      const [before] = neighbours(rail, station, nz, -nx);
      expect([left, right]).toEqual(
        before!.name === 'Shibuya' ? ['渋谷 Shibuya', 'Aoyama-itchome 青山一丁目'] : ['青山一丁目 Aoyama-itchome', 'Shibuya 渋谷'],
      );
    }
  });

  it('says on a platform with gates beside it which trains stop there, and names the gates in the hall behind them', () => {
    const { player, railway } = walker();
    const stand = ([x, z]: number[], sheet: number) => {
      player.teleport(x, z, 0, places, base + sheet);
      return railway.place();
    };
    let found = 0;
    for (const [line, { stops }] of rail.tracks.entries()) {
      for (const { station, platform, sheet, s, doors } of stops) {
        const gate = rail.gates.find((g) => g.sheet === sheet);
        if (!gate) continue;
        found++;
        const [ax, az, bx, bz] = gate.line;
        const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
        const name = `${rail.stations[station].name} ${platform}`;
        for (let along = -48; along <= 48; along += 8) {
          const spot = fromCar(railway.lines[line].track.car(s + along), 0, doors * 3, 0);
          if (Math.hypot(spot[0] - x, spot[1] - z) < 10) continue;
          expect(stand(spot, sheet), `${name}, ${along} m along it`).toEqual({ at: 'platform', line, station, platform });
        }
        const { out } = gate;
        const [[foot, head]] = flights(rail.sheets[sheet]);
        for (const spot of [
          [x + out[0] * 5, z + out[1] * 5],
          [(foot.x + head.x) / 2, (foot.z + head.z) / 2],
        ])
          expect(stand(spot, sheet), `${name}, outside its gates`).toEqual({ at: 'gate', station, nameJa: gate.ja, name: gate.en });
      }
    }
    expect(found).toBe(10);
  });

  it('charges as Tokyo Metro does, also from the stations of the Marunouchi Line, and nothing to change between the two', () => {
    const yen = (a: string, b: string): number[] => [rail.fares[at(a)][at(b)], rail.fares[at(b)][at(a)]];
    expect(yen('G01', 'G06')).toEqual([178, 178]);
    expect(yen('G01', 'G09')).toEqual([209, 209]);
    expect(yen('G01', 'G19')).toEqual([252, 252]);
    expect(yen('M08', 'G19')).toEqual([252, 252]);
    expect(yen('M13', 'G01')).toEqual([178, 178]);
    expect(yen('M16', 'G09')).toEqual([0, 0]);
    expect(yen('M14', 'G06')).toEqual([0, 0]);
  });

  /** The stairs from the street up to Shibuya's platform: their length, and a place so many m up them and to the right, 1.2 m high. */
  const stairs = lines[1].guide.railway.sheets
    .filter(({ id }) => id.startsWith('g01_stairs'))
    .flatMap(flights)
    .map(([foot, head]) => {
      const up = head.clone().sub(foot).setY(0);
      const run = up.length();
      up.normalize();
      const spot = (s: number, t = 0): Vector3 => new Vector3(foot.x + up.x * s - up.z * t, 1.2, foot.z + up.z * s + up.x * t);
      return { foot, head, up, run, spot };
    });

  /** What whoever looks down one of them reads there, `from` to `to` m up it, and on which side of them the gates are. */
  const read = (i: number, from: number, to: number): { signs: RailSign[]; gates: string } => {
    const { gates, signs } = lines[1].guide.railway;
    const { foot, up } = stairs[i];
    const beyond = (x: number, z: number): number => (x - foot.x) * up.x + (z - foot.z) * up.z;
    const aside = (x: number, z: number): number => (x - foot.x) * up.z - (z - foot.z) * up.x;
    const [x0, z0, x1, z1] = gates[i].line;
    return {
      signs: signs.filter(({ station, x, z, nx, nz }) => {
        const s = beyond(x, z);
        return station === 0 && nx * up.x + nz * up.z > 0.99 && Math.abs(aside(x, z)) < 1 && s > from && s < to;
      }),
      gates: aside((x0 + x1) / 2, (z0 + z1) / 2) > 0 ? 'right' : 'left',
    };
  };

  it('tells whoever comes down them to the street which way the gates are, on the back of what the others read there', () => {
    for (const [i] of stairs.entries()) {
      const { signs, gates } = read(i, -1, 1);
      expect(signs.map(({ en }) => en)).toEqual(['Exit', lines[1].guide.railway.gates[i].en]);
      expect(signs[0].arrow).toBe(gates);
    }
  });

  it('leads whoever comes to the wall under them round to their foot on the side of the gates', () => {
    const at = stairs.map((_, i) => read(i, 5, 8));
    expect(at.map(({ gates }) => gates)).toEqual(['right', 'left']);
    for (const { signs, gates } of at) expect(signs.map(({ arrow }) => arrow)).toEqual([gates, gates]);
  });

  it('stops one under the stairs up to Shibuya only where one sees them', async () => {
    const solids = [standing(lines[1]), ...(isBuilt ? [city] : [])];
    const scene = await model('ginza', 'g01');
    expect(stairs).toHaveLength(2);
    for (const { run, spot } of stairs) {
      // from behind, and from both sides, first at the posts at their foot
      const looks = [[spot(run + 2), spot(0)]];
      for (let s = -0.25; s < run; s += s < 0 ? 2.25 : 0.5) looks.push([spot(s, -2.5), spot(s)], [spot(s, 2.5), spot(s)]);
      for (const [from, to] of looks) {
        const far = from.distanceTo(to);
        const [seen] = new Raycaster(from, to.clone().sub(from).normalize(), 0, far).intersectObject(scene);
        for (const solid of solids) {
          const stopped = far * solid.raycast(from.x, from.y, from.z, to.x, to.y, to.z);
          const where = `from ${from.x.toFixed(1)}, ${from.z.toFixed(1)}${solid === city ? ' in the city' : ''}`;
          expect(Math.abs((seen?.distance ?? far) - stopped), where).toBeLessThan(0.3);
        }
      }
    }
  });

  it('has the camera under those stairs with whoever walks there, and over their steps behind whoever comes down', () => {
    for (const { foot, up, spot } of stairs) {
      // from below them and from beside them, to where they are lower, higher and on their other side
      for (const from of [spot(14), spot(14, 3)]) {
        const around = places.surroundings(null, from, 0);
        for (const to of [spot(3), spot(9), spot(18), spot(16, -6), spot(9, -5), spot(20, -5)]) {
          const way = `from ${from.x.toFixed(1)} to ${to.x.toFixed(1)}`;
          expect(around.floor(to.x, to.z), way).toBe(0);
          const highest = around.under(from.x, 1.6, from.z, to.x, to.z);
          expect(highest, way).toBeGreaterThan(0.5);
          for (let part = 0; part <= 1; part += 0.02) {
            const { x, z } = from.clone().lerp(to, part);
            const [s, t] = [(x - foot.x) * up.x + (z - foot.z) * up.z, (z - foot.z) * up.x - (x - foot.x) * up.z];
            if (Math.abs(t) < 1.5) expect(1.6 + (highest - 1.6) * part, `${way}, ${s.toFixed(1)} m up`).toBeLessThan(s * 0.6 - 0.42);
          }
        }
      }
      const below = places.surroundings(null, spot(-1), 0);
      for (let s = 1; s < 18; s += 1) {
        const { x, z } = spot(s);
        expect(below.floor(x, z), `${s} m up`).toBeGreaterThan(s * 0.6);
        expect(below.ceiling(x, z), `${s} m up`).toBeGreaterThan(20);
      }
    }
  });

  it.runIf(isBuilt)('is up over Meiji-dori at Shibuya, with a stair to the platform from either of its halls', () => {
    const platform = base + rail.tracks[tracks].stops[0].sheet;
    for (const { foot, up } of stairs) {
      const top = walk({ x: foot.x - up.x * 3, z: foot.z - up.z * 3, sheet: null }, [up.x, up.z], 28);
      expect(top.sheet).toBe(platform);
      expect(places.floor(top.sheet, top.x, top.z)).toBeCloseTo(13);
      expect(walk(top, [-up.x, -up.z], 28).sheet).toBeNull();
    }
  });
});

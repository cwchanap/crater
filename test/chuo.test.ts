import { describe, expect, it } from 'vitest';
import gaien from '../data/chuo/gaien.json';
import iidabashi from '../data/chuo/iidabashi.json';
import ochanomizu from '../data/chuo/ochanomizu.json';
import south from '../data/shinagawa/south.json';
import tile from '../data/tokyo/tile.json';
import north from '../data/ueno/ueno.json';
import avenue from '../data/yotsuya/avenue.json';
import { CollisionWorld } from '../src/collision';
import { fromCar, Track } from '../src/consist';
import { yawFromDirection } from '../src/math';
import { Places } from '../src/places';
import { PLAYER_RADIUS } from '../src/player';
import { withRailway } from '../src/railway';
import { HEADWAY } from '../src/timetable';
import { addTokyo, type TokyoTile } from '../src/tokyo';
import { locate } from '../src/wayfinding';
import type { RailwayData, StationData, WorldData } from '../src/world';
import { isBuilt, read, readPolygons } from './builtCity';
import { still, walker as walkerOn } from './walker.fixture';
import { fixtureWorld } from './world.fixture';

// on the real city where it is there: the small one of the other tests has no platforms for the line in Shinjuku
const small = await fixtureWorld();
const data = isBuilt ? read<WorldData>('world.json') : small.data;
const polygons = isBuilt ? readPolygons() : small.polygons;
const rail = isBuilt ? read<RailwayData>('railway.json') : small.railway;
const west = isBuilt ? read<StationData>('station.json') : small.station;
const parts = [gaien, iidabashi, ochanomizu];
const bounds = addTokyo(data, polygons, [avenue, tile, south, north, ...parts] as unknown as TokyoTile[], rail);
const city = new CollisionWorld(polygons, bounds);
const { station, raised } = withRailway(west, rail);
const base = raised.from;
const places = new Places(city, station, undefined, undefined, data.boards, raised);
const own = ochanomizu.railway;
/** The line's sheets are the last of all. */
const sheets = rail.sheets.length - own.sheets.length;
const LINES = rail.tracks.flatMap(({ line }, i) => (line && ['JC', 'JB'].includes(line.code) ? [i] : []));
const [DOWN, UP, LOCAL_DOWN, LOCAL_UP] = LINES;
const tracks = LINES.map((i) => rail.tracks[i]);
const TRAIN = tracks[0].train!;
const walker = () => walkerOn(rail, places, base, bounds);
const codes = (line: number): string[] => rail.tracks[line].stops.map((s) => rail.stations[s.station].code);

const pairs = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i) => ({ x: flat[2 * i], z: flat[2 * i + 1] }));

describe('Yoyogi to Ochanomizu on foot', () => {
  it('is one walk past every station and sight and back', () => {
    let last: { x: number; z: number } | null = null;
    for (const { district, landmarks } of parts) {
      const { points, stops } = district.route;
      const path = pairs(points);
      // each part goes on from the last sight of the one before
      if (last) expect(Math.hypot(path[0].x - last.x, path[0].z - last.z)).toBeLessThan(1);
      last = path.at(-1)!;
      expect(stops.every((s, i) => i === 0 || s.metres > stops[i - 1].metres)).toBe(true);
      const own = new Set(stops.map((s) => s.id));
      expect(landmarks.filter((l) => !own.has(l.id))).toEqual([]);
      let at = path[0];
      for (const p of [...path, ...path.slice().reverse()]) {
        at = city.move(at, p.x - at.x, p.z - at.z, 0.35);
        expect(Math.hypot(at.x - p.x, at.z - p.z), JSON.stringify(p)).toBeLessThan(0.01);
      }
    }
  });

  it('has room at every sight, in its own district', () => {
    for (const { district, landmarks } of parts) {
      for (const { spawn, name } of landmarks) {
        expect(city.isClear(spawn[0], spawn[1], 0.6), name).toBe(true);
        expect(locate(data, spawn[0], spawn[1]).district.id, name).toBe(district.id);
      }
    }
  });

  it('keeps its crowd out of the buildings', () => {
    for (const { walks } of parts) {
      for (const walk of walks) {
        const track = new Track(walk);
        for (let s = 0; s <= track.length; s++) {
          const [x, z] = track.at(s);
          expect(city.isInside(x, z), `${x}, ${z}`).toBe(false);
        }
      }
    }
  });
});

describe('the Chuo Line', () => {
  it('has orange trains that stop at few stations and yellow ones that stop at all of them', () => {
    const [rapid, local] = [codes(DOWN), codes(LOCAL_DOWN)];
    // from Shinjuku and Yoyogi, which only the real city has
    expect(rapid.slice(-4)).toEqual(['JC04', 'JC03', 'JC02', 'JC01']);
    expect(local.slice(-7)).toEqual(['JB12', 'JB13', 'JC04', 'JB15', 'JB16', 'JB17', 'JC03']);
    if (isBuilt) expect([rapid.length, local.length]).toEqual([5, 9]);
    expect(codes(UP)).toEqual(rapid.reverse());
    expect(codes(LOCAL_UP)).toEqual(local.reverse());
    expect(tracks.map((t) => t.line!.color)).toEqual(['#f15a22', '#f15a22', '#ffd400', '#ffd400']);
  });

  // the small city's own trains run on tracks of its own
  it.runIf(isBuilt)('never has a train where there is another, of any line', () => {
    const { railway } = walker();
    const half = railway.lines[DOWN].consist.half;
    /** Where the middle of the line is under each train, every 8 m. */
    const bodies = (line: number, clock: number): [number, number][] =>
      railway.lines[line].timetable.runs(clock).flatMap(({ s }) => {
        const { track } = railway.lines[line];
        return Array.from({ length: Math.ceil((2 * half) / 8) + 1 }, (_, i) => track.at(Math.min(s - half + i * 8, s + half)));
      });
    // 40 minutes into the timetable, when there is a train everywhere: from then on it repeats itself every headway
    for (let clock = 20 * HEADWAY; clock < 21 * HEADWAY; clock += 1.5) {
      const seen = new Map<string, { line: number; x: number; z: number }[]>();
      for (const line of railway.lines.keys()) {
        for (const [x, z] of bodies(line, clock)) {
          const [i, j] = [Math.floor(x / 8), Math.floor(z / 8)];
          for (let di = -1; di <= 1; di++) {
            for (let dj = -1; dj <= 1; dj++) {
              const near = seen
                .get(`${i + di} ${j + dj}`)
                ?.find((o) => o.line !== line && (LINES.includes(line) || LINES.includes(o.line)) && Math.hypot(o.x - x, o.z - z) < 2.9);
              // at the end of the line one is the other, about to go back
              const turned = near && [line, near.line].some((k) => rail.tracks[k].after === (k === line ? near.line : line));
              if (near && !turned) throw new Error(`${rail.tracks[near.line].id} and ${rail.tracks[line].id} at ${x}, ${z}, ${clock} s`);
            }
          }
          const key = `${i} ${j}`;
          seen.set(key, [...(seen.get(key) ?? []), { line, x, z }]);
        }
      }
    }
  });

  it('turns its trains round: one goes back from the platform at which it came in', () => {
    const { railway } = walker();
    for (const [there, back] of [
      [DOWN, UP],
      [LOCAL_DOWN, LOCAL_UP],
    ]) {
      const [came, goes] = [railway.lines[there], railway.lines[back]];
      const [end, start] = [came.data.stops.at(-1)!, goes.data.stops[0]];
      expect([start.sheet, start.platform]).toEqual([end.sheet, end.platform]);
      const [a, b] = [came.track.at(end.s), goes.track.at(start.s)];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.5);
      expect(goes.timetable.when(0, 5)).toBeCloseTo(came.timetable.departs(came.data.stops.length - 1, 5));
    }
  });

  it('asks whoever walks at a train that is about to go back to wait a moment', () => {
    const { railway, told, run, wait } = walker();
    const yaw = wait(LOCAL_DOWN, rail.tracks[LOCAL_DOWN].stops.length - 1);
    run(2, { ...still, y: 1 }, yaw);
    expect(railway.aboard).toBeNull();
    expect(told).toEqual(['This train goes back for Shinjuku: get on in a moment']);
    run(20, { ...still, y: 1 });
    expect(railway.aboard?.line).toBe(LOCAL_UP);
  });

  it('says on the sides without trains that they are not in service', () => {
    const { player, railway } = walker();
    const said = own.others.map(({ station, platform, sheet, points }) => {
      const floor = sheet + sheets;
      const side = new Track(points);
      const line = LINES.find((i) => rail.tracks[i].stops.some((s) => s.sheet === floor))!;
      const [x, z] = side.at(side.length / 2);
      const [tx, tz] = railway.lines[line].track.at(railway.lines[line].track.nearest(x, z));
      const off = 2.4 / Math.hypot(tx - x, tz - z);
      player.teleport(x + (tx - x) * off, z + (tz - z) * off, 0, places, base + floor);
      const at = railway.place()!;
      expect(at.station).toBe(station + rail.stations.length - own.stations.length);
      expect(at.at === 'other' && [at.platform, at.name]).toEqual([platform, 'Not in service']);
      return `${rail.stations[at.station].name} ${platform}`;
    });
    expect(said).toEqual(['Ochanomizu 2', 'Tokyo 1']);
  });

  it.runIf(isBuilt)('says on every sign of the platforms in the west where the trains really go', () => {
    const said = (id: string, platform: string): string[] => {
      const station = rail.stations.findIndex((s) => s.id === id);
      const signs = rail.signs.filter((s) => s.station === station && s.platform === platform && s.en);
      return [...new Set(signs.map((s) => `${s.ja} / ${s.en}`))].sort();
    };
    expect(said('shinjuku', '8')).toEqual(['8番線 中央線 東京方面 / 8  for Tokyo']);
    expect(said('shinjuku', '12')).toEqual(['12番線 中央線 降車専用 / 12  Arrivals only']);
    expect(said('shinjuku', '13')).toEqual(['13番線 総武線 御茶ノ水方面 / 13  for Ochanomizu']);
    expect(said('shinjuku', '16')).toEqual(['16番線 総武線 降車専用 / 16  Arrivals only']);
    expect(said('yoyogi', '3')).toEqual(['3番線 総武線 新宿方面 / 3  for Shinjuku', '総武線 新宿方面 / for Shinjuku']);
    expect(said('yoyogi', '4')).toEqual(['4番線 総武線 御茶ノ水方面 / 4  for Ochanomizu', '総武線 御茶ノ水方面 / for Ochanomizu']);
    // and those down in the concourse
    const halls = data.signs.map(({ t }) => t);
    for (const gone of ['for Takao', 'for Chiba', 'for Mitaka', '中央線 高尾方面', '総武線 代々木・千葉', '総武線 中野・三鷹']) {
      expect(halls).not.toContain(gone);
    }
    for (const now of ['中央線 降車専用', '総武線 降車専用', 'Arrivals only', 'for Ochanomizu']) expect(halls).toContain(now);
  });

  it('has a way from the street through the gates to every platform', () => {
    for (const { stops } of tracks) {
      for (const stop of stops.filter((s) => rail.stations[s.station].line)) {
        const foot = pairs(own.feet[stop.sheet - sheets]);
        const middle = { x: (foot[0].x + foot[3].x) / 2, z: (foot[0].z + foot[3].z) / 2 };
        const [dx, dz] = rail.gates.find((g) => g.station === stop.station)!.out;
        const there = places.move({ x: middle.x + dx, z: middle.z + dz, sheet: null }, -dx * 17, -dz * 17, 0.35);
        expect(there.sheet, `${rail.stations[stop.station].name} ${stop.platform}`).toBe(base + stop.sheet);
      }
    }
  });

  it('lets one on and off again by every door that has a platform beside it', () => {
    const { player, railway, run, wait } = walker();
    const failed: string[] = [];
    let tried = 0;
    for (const line of LINES) {
      const { track, consist, data: section } = railway.lines[line];
      // the last stop takes nobody on
      for (const [s, stop] of section.stops.slice(0, -1).entries()) {
        for (const door of consist.doors) {
          wait(line, s, 6);
          const middle = consist.middle(door.car);
          const pose = track.car(stop.s + middle);
          const sheet = base + stop.sheet;
          // as close to the edge as one gets: on a curve the middle of a car, or its ends, stands further off
          const spots = [0.6, 0.7, 0.78].map((out) => fromCar(pose, middle, stop.doors * (TRAIN.width / 2 + out), door.z));
          if (places.sheets[sheet].floorAt(...spots[0], 0.5) === null) continue;
          const spot = spots.find(([x, z]) => places.sheets[sheet].collision.isClear(x, z, PLAYER_RADIUS, 7.29));
          // the stairs at Yoyogi leave no room before two doors
          if (!spot && !rail.stations[stop.station].line) continue;
          const [x, z] = spot ?? spots[0];
          const [tx, tz] = fromCar(pose, middle, 0, door.z);
          const into = yawFromDirection(tx - x, tz - z);
          player.teleport(x, z, into, places, sheet);
          tried++;
          run(1.5, { ...still, y: 1 }, into);
          const on = !!railway.aboard;
          if (on) run(2, { ...still, y: 1 }, into + Math.PI);
          if (!on || railway.aboard)
            failed.push(`${rail.stations[stop.station].name} ${stop.platform} ${door.car} ${door.z}: ${on ? 'off' : 'on'}`);
          railway.leave();
        }
      }
    }
    expect(failed).toEqual([]);
    // the made up city of the tests has fewer platforms at Shinjuku than the built one
    expect(tried).toBeGreaterThan(750);
  }, 60_000);

  it('leaves nobody who gets off shut in between a train and a wall', () => {
    const { player, railway, run, wait } = walker();
    const stuck: string[] = [];
    for (const line of LINES) {
      const { track, consist, data: section } = railway.lines[line];
      for (const [s, stop] of section.stops.slice(0, -1).entries()) {
        for (const door of consist.doors) {
          railway.leave();
          wait(line, s, 6);
          railway.enter(line, s);
          Object.assign(railway.aboard!.at, { x: stop.doors * (consist.side - 0.5), z: door.z });
          const middle = consist.middle(door.car);
          const pose = track.car(stop.s + middle);
          const [x0, z0] = fromCar(pose, middle, 0, door.z);
          const [x1, z1] = fromCar(pose, middle, stop.doors, door.z);
          const out = yawFromDirection(x1 - x0, z1 - z0);
          run(1.5, { ...still, y: 1 }, out);
          const { x, z } = player.position;
          const free = [-1, 1].some((way) => {
            run(1.5, { ...still, y: 1 }, out + (way * Math.PI) / 2);
            return Math.hypot(player.position.x - x, player.position.z - z) > 2;
          });
          if (railway.aboard || !free) stuck.push(`${rail.stations[stop.station].name} ${stop.platform} ${door.car} ${door.z}`);
        }
      }
    }
    expect(stuck).toEqual([]);
  }, 60_000);

  it('takes one from each platform to the end of the line, on orange and yellow trains', () => {
    for (const line of LINES) {
      const { stops } = rail.tracks[line];
      const { player, railway, run, wait } = walker();
      const yaw = wait(line, 0);
      run(2.5, { ...still, y: 1 }, yaw);
      expect(railway.aboard, rail.tracks[line].id).not.toBeNull();
      for (let second = 0; second < 900 && railway.aboard; second += 5) run(5);
      expect(railway.aboard, rail.tracks[line].id).toBeNull();
      expect(player.sheet, rail.tracks[line].id).toBe(base + stops.at(-1)!.sheet);
    }
  }, 30_000);

  it('charges the fare at the gate, from the stations of the west too', () => {
    const at = (code: string): number => rail.stations.findIndex((s) => s.code === code);
    expect(rail.fares[at('JB12')][at('JC01')]).toBe(209);
    expect(rail.fares[at('JC02')][at('JC01')]).toBe(155);
    const { player, railway, paid, run } = walker();
    const gate = rail.gates.find((g) => g.station === at('JC01'))!;
    const [ax, az, bx, bz] = gate.line;
    const [x, z] = [(ax + bx) / 2 - gate.out[0] * 2, (az + bz) / 2 - gate.out[1] * 2];
    railway.ticket.board(at('JC04'));
    player.teleport(x, z, yawFromDirection(...gate.out), places, null);
    run(2, { ...still, y: 1 }, yawFromDirection(...gate.out));
    expect(paid).toEqual([rail.fares[at('JC04')][at('JC01')]]);
    if (isBuilt) {
      const shinjuku = rail.stations.findIndex((s) => s.id === 'shinjuku');
      expect(rail.fares[shinjuku].slice(-9)).toEqual([155, 155, 199, 199, 199, 209, 209, 209, 242]);
    }
  });
});

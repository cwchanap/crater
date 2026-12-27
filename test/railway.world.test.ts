/**
 * Walks the built line with the game's own movement: from every platform there is a way down to the street and none onto
 * the tracks, and every ride ends on a platform. Needs the world under public/world/ (tools/build.sh, or DVC).
 */
import { existsSync, readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { carYaw, fromCar, Track } from '../src/consist';
import { goesOut } from '../src/fare';
import { Places, type Spot } from '../src/places';
import { Player, PLAYER_RADIUS, type MoveIntent } from '../src/player';
import { Railway, withRailway } from '../src/railway';
import { createSharedUniforms } from '../src/shading';
import { rightFromYaw, yawFromDirection } from '../src/math';
import type { Gate, RailwayData, StationData, WorldData } from '../src/world';
import { read, readPolygons } from './builtCity';

/** m walked at a time. */
const STRIDE = 0.4;
const DT = 1 / 60;
const still: MoveIntent = { x: 0, y: 0, run: false, jump: false };

/** The parts a player is made of, as boxes: how they look is nothing to the walk. */
function character(): Group {
  const parts = ['body', 'head', 'arm_l', 'arm_r', 'leg_l', 'leg_r'].map((name) => {
    const mesh = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial());
    mesh.name = name;
    return mesh;
  });
  return new Group().add(...parts);
}

describe.runIf(existsSync('public/world/railway.json'))('the built line', () => {
  let world: WorldData;
  let rail: RailwayData;
  let station: StationData;
  let places: Places;
  let tracks: Track[];
  let base: number;

  beforeAll(() => {
    world = read<WorldData>('world.json');
    rail = read<RailwayData>('railway.json');
    station = read<StationData>('station.json');
    base = station.sheets.length;
    const line = withRailway(station, rail);
    places = new Places(new CollisionWorld(readPolygons(), world.bounds), line.station, undefined, undefined, world.boards, line.raised);
    tracks = rail.tracks.map((t) => new Track(t.points));
  });

  function walker() {
    const player = new Player(character(), createSharedUniforms(new Texture(), world.bounds));
    const railway = new Railway(rail, places, base, player, { pay: () => true, tell: () => {} });
    let elapsed = 0;
    let heading = 0;
    const run = (seconds: number, intent: MoveIntent = still, yaw?: number): void => {
      if (yaw !== undefined) heading = yaw;
      for (let frame = 0; frame < seconds / DT; frame++) {
        elapsed += DT;
        heading += railway.update(DT, elapsed);
        const steered = railway.steer(intent, heading, false);
        player.update(DT, steered.intent, steered.heading, steered.locked, places);
        railway.walked(steered.intent, steered.heading);
      }
    };
    const wait = (line: number, stop: number): number => {
      const at = railway.seek(line, stop, 4, elapsed);
      player.teleport(at.x, at.z, at.yaw, places, at.sheet);
      return at.yaw;
    };
    return { player, railway, run, wait };
  }

  /** m from (x, z) to the nearest track's middle. */
  const fromTrack = ({ x, z }: Spot): number =>
    Math.min(
      ...tracks.map((track) => {
        const [tx, tz] = track.at(track.nearest(x, z));
        return Math.hypot(tx - x, tz - z);
      }),
    );

  it('has a way from every platform to the street through a gate, and none onto the tracks', () => {
    const { player, wait } = walker();
    const clear = rail.train.width / 2 + PLAYER_RADIUS - 0.05;
    rail.tracks.forEach((track, line) => {
      track.stops.forEach((stop, s) => {
        wait(line, s);
        const start: Spot = { x: player.position.x, z: player.position.z, sheet: player.sheet };
        const where = `${track.id} at ${rail.stations[stop.station].name}`;
        const key = (at: Spot): string => `${at.sheet} ${Math.round(at.x / STRIDE)} ${Math.round(at.z / STRIDE)}`;
        const seen = new Set([key(start)]);
        const queue = [start];
        let street = false;
        let closest = Infinity;
        for (let i = 0; i < queue.length; i++) {
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            const to = places.move(queue[i], Math.cos(a) * STRIDE, Math.sin(a) * STRIDE, PLAYER_RADIUS);
            if (to.sheet === null) {
              street = true;
              continue;
            }
            if (seen.has(key(to))) continue;
            seen.add(key(to));
            queue.push(to);
            // on the floor of the platforms, not under them on the way down
            if (places.floor(to.sheet, to.x, to.z) > rail.rail) closest = Math.min(closest, fromTrack(to));
          }
        }
        expect(street, where).toBe(true);
        expect(closest, where).toBeGreaterThan(clear);
      });
    });
  }, 60_000);

  it.each([
    { name: 'Shinjuku', gates: 13, below: 3, platforms: 16 },
    { name: 'Yoyogi', gates: 3, below: 0, platforms: 4 },
    { name: 'Harajuku', gates: 1, below: 0, platforms: 2 },
    { name: 'Shibuya', gates: 1, below: 0, platforms: 2 },
  ])(
    'has a way from inside all $gates gates of $name, $below of them below ground, to its $platforms platforms',
    (its) => {
      const inside = rail.gates.filter((gate) => rail.stations[gate.station].name === its.name);
      expect(inside).toHaveLength(its.gates);
      expect(inside.filter((gate) => gate.below)).toHaveLength(its.below);
      const { player, railway } = walker();
      const key = (at: Spot): string => `${at.sheet} ${Math.round(at.x / STRIDE)} ${Math.round(at.z / STRIDE)}`;
      /** Where one stands having come in by the gate. */
      const start = ({ line: [x0, z0, x1, z1], out, below }: Gate): Spot => {
        const [x, z] = [(x0 + x1) / 2 - out[0] * 2.5, (z0 + z1) / 2 - out[1] * 2.5];
        const sheet = below ? places.sheets.findIndex((s) => !s.raised && s.floorAt(x, z) !== null) : null;
        return places.findFree(x, z, sheet, PLAYER_RADIUS);
      };
      const seen = new Set([key(start(inside[0]))]);
      const queue = [start(inside[0])];
      const reached = new Set<string>();
      let closest = Infinity;
      const others = rail.others.map((other) => ({ ...other, track: new Track(other.points) }));
      for (let i = 0; i < queue.length; i++) {
        const at = queue[i];
        if (at.sheet !== null && at.sheet >= base && places.floor(at.sheet, at.x, at.z) > rail.rail) {
          for (const { track } of others.filter((other) => other.sheet === at.sheet! - base)) {
            const [tx, tz] = track.at(track.nearest(at.x, at.z));
            closest = Math.min(closest, Math.hypot(tx - at.x, tz - at.z));
          }
          player.teleport(at.x, at.z, 0, places, at.sheet);
          const place = railway.place();
          if (place?.at === 'other' || place?.at === 'platform') reached.add(place.platform);
        }
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const to = places.move(at, Math.cos(a) * STRIDE, Math.sin(a) * STRIDE, PLAYER_RADIUS);
          const level = (gate: Gate): boolean => !!gate.below === (to.sheet !== null && to.sheet < base);
          if (seen.has(key(to)) || inside.some((gate) => level(gate) && goesOut(gate, at, to))) continue;
          seen.add(key(to));
          queue.push(to);
        }
      }
      const near = [-STRIDE, 0, STRIDE];
      const lost = inside.filter((gate) => {
        const { x, z, sheet } = start(gate);
        return !near.some((dx) => near.some((dz) => seen.has(key({ x: x + dx, z: z + dz, sheet }))));
      });
      expect(lost.map((gate) => gate.en)).toEqual([]);
      expect([...reached].map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: its.platforms }, (_, i) => i + 1));
      // and nobody gets off a platform on to the other lines' tracks either
      expect(closest).toBeGreaterThan(rail.train.width / 2 + PLAYER_RADIUS - 0.05);
    },
    120_000,
  );

  it('takes one aboard at every platform, and puts one down on another at the end', () => {
    rail.tracks.forEach((track, line) => {
      // the last stop takes nobody on
      for (let s = 0; s + 1 < track.stops.length; s++) {
        const { player, railway, run, wait } = walker();
        const where = `${track.id} from ${rail.stations[track.stops[s].station].name}`;
        const yaw = wait(line, s);
        run(2.5, { ...still, y: 1 }, yaw);
        expect(railway.aboard, where).not.toBeNull();
        for (let second = 0; second < 600 && railway.aboard; second += 5) run(5);
        expect(railway.aboard, where).toBeNull();
        const last = track.stops[track.stops.length - 1];
        expect(player.sheet, where).toBe(base + last.sheet);
        expect(player.position.y, where).toBeCloseTo(rail.rail + rail.train.floor, 1);
        expect(fromTrack({ x: player.position.x, z: player.position.z, sheet: null }), where).toBeGreaterThan(rail.train.width / 2);
      }
    });
  }, 60_000);

  it('lets one on and off again by every door that has a platform beside it', () => {
    const { player, railway, run, wait } = walker();
    const { consist } = railway.lines[0];
    const failed: string[] = [];
    let tried = 0;
    rail.tracks.forEach((track, line) => {
      // the last stop takes nobody on
      for (const [s, stop] of track.stops.entries()) {
        if (s + 1 === track.stops.length) continue;
        for (const door of consist.doors) {
          wait(line, s);
          const middle = consist.middle(door.car);
          const pose = tracks[line].car(stop.s + middle);
          const sheet = base + stop.sheet;
          const [ix, iz] = rightFromYaw(carYaw(pose)).map((v) => -v * stop.doors);
          const yaw = yawFromDirection(ix, iz);
          // close by the edge, where a flight down may leave no more than a strip of platform: the first of these places
          // that there is room to stand in
          const spots = [0.6, 0.55, 0.5].map((out) => fromCar(pose, middle, stop.doors * (rail.train.width / 2 + out), door.z));
          if (places.sheets[sheet].floorAt(...spots[0], 0.5) === null) continue;
          const free = spots.find(([x, z]) => {
            const at = places.findFree(x, z, sheet, PLAYER_RADIUS);
            return Math.hypot(at.x - x, at.z - z) < 0.05;
          });
          const [x, z] = free ?? spots[0];
          player.teleport(x, z, yaw, places, sheet);
          tried++;
          const where = `${track.id} ${rail.stations[stop.station].name} car ${door.car} door at ${door.z.toFixed(1)}`;
          run(1.5, { ...still, y: 1 }, yaw);
          if (!railway.aboard) failed.push(`${where}: did not get on`);
          else {
            run(2, { ...still, y: 1 }, yaw + Math.PI);
            if (railway.aboard) failed.push(`${where}: did not get off`);
          }
          railway.leave();
        }
      }
    });
    expect(failed).toEqual([]);
    expect(tried).toBeGreaterThan(200);
  }, 60_000);

  it('puts one on the platform, not behind its edge, who goes out of a doorway and along the train', () => {
    const { player, railway, run, wait } = walker();
    const { consist } = railway.lines[0];
    const failed: string[] = [];
    rail.tracks.forEach((track, line) => {
      for (const [s, stop] of track.stops.slice(0, -1).entries()) {
        for (const door of consist.doors) {
          for (const way of [-1, 1]) {
            for (const out of [0.03, 0.18, 0.33, 0.53]) {
              railway.leave();
              wait(line, s);
              railway.enter(line, s);
              const aboard = railway.aboard!;
              aboard.at.x = stop.doors * (rail.train.width / 2 + out);
              aboard.at.z = door.z;
              run(DT);
              run(1, { ...still, y: 1 }, aboard.yaw + (way > 0 ? Math.PI : 0));
              const off = fromTrack({ x: player.position.x, z: player.position.z, sheet: null });
              if (railway.aboard || off > rail.train.width / 2 + 0.2) continue;
              failed.push(
                `${track.id} at ${rail.stations[stop.station].name}, car ${door.car} at ${door.z.toFixed(1)}: ${off.toFixed(2)} m`,
              );
            }
          }
        }
      }
    });
    expect(failed).toEqual([]);
  }, 60_000);

  it('takes the fare at the gates in the street, not on a platform that lies over them', () => {
    const { player, railway, run } = walker();
    const under: number[] = [];
    railway.ticket.board(1);
    rail.gates.forEach((gate) => {
      const [x0, z0, x1, z1] = gate.line;
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
      const sheet = rail.sheets.findIndex((_, i) => places.sheets[base + i].floorAt(x, z) !== null);
      if (sheet < 0 || gate.station === 1) return;
      under.push(gate.station);
      player.teleport(x - gate.out[0] * 2, z - gate.out[1] * 2, yawFromDirection(...gate.out), places, base + sheet);
      expect(player.ground).toBeGreaterThan(rail.rail);
      run(2, { ...still, y: 1 }, yawFromDirection(...gate.out));
      expect(railway.ticket.from).toBe(1);
      expect(['platform', 'other']).toContain(railway.place()?.at);
    });
    // two of Shinjuku's lie under its platforms
    expect(under).toContain(0);
  });

  it('loads a train with all the parts that are drawn', async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const file = new Uint8Array(readFileSync('public/world/train.glb')).buffer;
    const { scene } = await loader.parseAsync(file, '');
    for (const name of ['car', 'cab', 'car_far', 'cab_far', 'door', 'screen', 'dest', 'dest_front']) {
      expect(scene.getObjectByName(name), name).toBeDefined();
    }
  });
});

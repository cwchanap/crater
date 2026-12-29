import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FLIGHT, foot, INNER, NORTH, OUTER, railway } from '../e2e/fixtureRailway';
import { CameraRig, type Surroundings } from '../src/camera';
import { CollisionWorld, CoverMask } from '../src/collision';
import { clamp } from '../src/math';
import { Places } from '../src/places';
import { withRailway } from '../src/railway';
import { station, street as stairStreet } from './station.fixture';

const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
/** a long shopfront: its face is the plane x = 0, the street lies to the west of it */
const street = new CollisionWorld([[10, 0, -50, 8, -50, 8, 50, 0, 50]], bounds);
const sky = new CoverMask();
const dt = 1 / 60;
const nowhere = { sheets: [], holes: [], walks: [], signs: [], areas: [] };
const places = new Places(street, nowhere, sky);
const look = (rig: CameraRig, player: Vector3): void => rig.update(dt, player, 0, places.surroundings(null, player, 0));

function lookingDown(): CameraRig {
  const rig = new CameraRig();
  rig.pitch = -0.65;
  return rig;
}

describe('camera beside a wall', () => {
  it('stays under the eaves, and goes where it likes in the open', () => {
    const rig = lookingDown();
    look(rig, new Vector3(-0.65, 0, 0));
    expect(rig.camera.position.y).toBeCloseTo(3.1, 2);
    rig.snap();
    look(rig, new Vector3(-5, 0, 0));
    expect(rig.camera.position.y).toBeCloseTo(1.6 + rig.distance * Math.sin(0.65), 2);
  });

  it('eases in and out as the player walks up to the wall and away again', () => {
    const rig = lookingDown();
    const player = new Vector3(-5, 0, 0);
    const reach = (): number => {
      look(rig, player);
      return rig.camera.position.distanceTo(new Vector3(player.x, 1.6, player.z));
    };
    let last = reach();
    let closest = last;
    for (const towards of [1, -1]) {
      for (let frame = 0; frame < 200; frame++) {
        player.x = Math.max(-5, Math.min(-0.65, player.x + towards * 3.5 * dt));
        const now = reach();
        expect(Math.abs(now - last)).toBeLessThan(rig.distance * 0.03);
        closest = Math.min(closest, now);
        last = now;
      }
    }
    expect(closest).toBeLessThan(2.8);
    expect(last).toBeGreaterThan(rig.distance - 0.2);
  });

  it('is not pulled in by a pillar', () => {
    const pillar = new CollisionWorld([[4.8, -0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4]], bounds);
    expect(pillar.wallDistance(-1, 0, 1.8)).toBe(1.8);
    expect(street.wallDistance(-1, 0, 1.8)).toBeCloseTo(1);
  });
});

describe('camera at the head of a stair', () => {
  it('has no wall between it and the player', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(0.1, -0.05, 1);
    const rig = new CameraRig();
    rig.yaw = Math.PI / 3;
    const around = stair.surroundings(0, player, player.y);
    rig.update(dt, player, 0, around);
    const { x, y, z } = rig.camera.position;
    expect(around.raycast(player.x, player.y + around.pivot, player.z, x, y, z)).toBe(1);
    // from the street, over the parapet
    expect(y).toBeGreaterThan(1.05);
  });

  it('stays inside the stair where it looks across it at a wall further down', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(4.2, -2.1, 0.36);
    const rig = new CameraRig();
    rig.yaw = (58 * Math.PI) / 180;
    rig.pitch = 0.3;
    for (let frame = 0; frame < 120; frame++) rig.update(dt, player, 0, stair.surroundings(0, player, player.y));
    // the south wall stands at z 2
    expect(rig.camera.position.z).toBeLessThan(2);
  });

  it('has none while it turns either, and has its distance again afterwards', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(0.9, -0.45, 1);
    const around = stair.surroundings(0, player, player.y);
    const rig = new CameraRig();
    for (let degrees = 0; degrees <= 360; degrees++) {
      rig.yaw = (degrees * Math.PI) / 180;
      rig.update(dt, player, 0, around);
      const { x, y, z } = rig.camera.position;
      expect(around.raycast(player.x, player.y + around.pivot, player.z, x, y, z), `at ${degrees} degrees`).toBe(1);
    }
    // out of the mouth of the stair there is room
    rig.yaw = -Math.PI / 2;
    for (let frame = 0; frame < 180; frame++) rig.update(dt, player, 0, around);
    expect(player.x - rig.camera.position.x).toBeGreaterThan(rig.distance - 1.5);
  });
});

describe('camera under what hangs over a way', () => {
  // a row of ticket gates along x, the board over it with its lower edge at 2.82 m
  const low = 2.82;
  const gate = new Places(new CollisionWorld([], bounds), nowhere, sky, undefined, [[-14, 0, 14, 0, low]]);

  /** Whether the view from `camera` to someone's head at (x, z) passes well under the board. */
  const clear = (camera: Vector3, x: number, z: number): boolean => {
    if (camera.z * z >= 0) return true;
    const t = z / (z - camera.z);
    return Math.abs(x + (camera.x - x) * t) > 14 || 1.6 + (camera.y - 1.6) * t < low - 0.2;
  };
  /** Moves the player or the view bit by bit; the camera may neither lose sight of them nor jump. */
  const glide = (rig: CameraRig, player: Vector3, seconds: number, move: () => void): void => {
    let last: Vector3 | null = null;
    for (let t = 0; t < seconds; t += dt) {
      rig.update(dt, player, 0, gate.surroundings(null, player, 0));
      const now = rig.camera.position.clone();
      expect(clear(now, player.x, player.z)).toBe(true);
      if (last) expect(Math.abs(now.y - last.y)).toBeLessThan(0.25);
      last = now;
      move();
    }
  };

  describe.each([-0.06, -0.35, -0.55, -0.8])('at a pitch of %f', (pitch) => {
    it.each([
      ['away from it', Math.PI, 1],
      ['backwards towards it and on', Math.PI, -1],
      ['past it at an angle', Math.PI - 0.9, 1],
      ['past it sideways', Math.PI / 2, 1],
    ])('sees the player, and glides, as they walk %s', (_way, yaw, dir) => {
      const rig = new CameraRig();
      rig.pitch = pitch;
      rig.yaw = yaw;
      const player = new Vector3(0, 0, -10 * dir);
      glide(rig, player, 7, () => (player.z += 3.5 * dir * dt));
      // back up to where it was before the board
      expect(rig.camera.position.y).toBeCloseTo(1.6 - 5.5 * Math.sin(pitch), 1);
    });

    it('sees the player, and glides, as they look around beside it', () => {
      for (const [x, z] of [
        [0, 1.2],
        [0, 3],
        [13, 2],
        [16, 2],
      ]) {
        const rig = new CameraRig();
        rig.pitch = pitch;
        glide(rig, new Vector3(x, 0, z), 8, () => (rig.yaw += 0.8 * dt));
      }
    });
  });

  it('takes no notice of one off to the side or behind the camera', () => {
    const at = (x: number, z: number): number => {
      const rig = lookingDown();
      const player = new Vector3(x, 0, z);
      rig.update(dt, player, 0, gate.surroundings(null, player, 0));
      return rig.camera.position.y;
    };
    // the camera trails towards +z
    expect(at(0, -3)).toBeLessThan(at(0, 3) - 1);
    expect(at(20, -3)).toBeCloseTo(at(0, 3), 5);
    expect(at(0, -8)).toBeCloseTo(at(0, 3), 5);
  });
});

/** Nothing in the way of the camera but what a test puts there. */
const openAir: Surroundings = {
  raycast: () => 1,
  wallDistance: (_x, _z, reach) => reach,
  floor: () => 0,
  ceiling: () => Infinity,
  under: () => Infinity,
  cap: Infinity,
  reach: 18,
  pivot: 1.6,
  shoulder: 0.55,
};

describe('the camera in the hands of the player', () => {
  const settled = (rig: CameraRig, around: Surroundings = openAir, player = new Vector3()): Vector3 => {
    for (let frame = 0; frame < 120; frame++) rig.update(dt, player, 0, around);
    return rig.camera.position;
  };

  /** How far to the side the camera stands, less the further back it is. */
  const aside = (rig: CameraRig): number => openAir.shoulder * clamp((11 - rig.distance) / 7, 0, 1);

  it('turns with the look, but never over the top or under the feet', () => {
    const rig = new CameraRig();
    rig.look(0.5, 10);
    expect([rig.yaw, rig.pitch]).toEqual([0.5, 1.3]);
    rig.look(0.25, -10);
    expect([rig.yaw, rig.pitch]).toEqual([0.75, -1.25]);
  });

  it('turns the player with it while locked, and in first person either way', () => {
    const rig = new CameraRig();
    expect(rig.turnsPlayer).toBe(true);
    rig.locked = false;
    expect(rig.turnsPlayer).toBe(false);
    rig.firstPerson = true;
    expect(rig.turnsPlayer).toBe(true);
  });

  it('zooms by a share of the distance per step, within its limits', () => {
    const rig = new CameraRig();
    const before = rig.distance;
    rig.zoom(1);
    expect(rig.distance).toBeCloseTo(before * Math.exp(0.12));
    rig.zoom(100);
    expect(rig.distance).toBe(18);
    rig.zoom(-100);
    expect(rig.distance).toBe(2);
  });

  it('sees wider on a tall screen', () => {
    const rig = new CameraRig();
    const fov = (width: number, height: number): number => {
      rig.resize(width, height);
      expect(rig.camera.aspect).toBe(width / height);
      return rig.camera.fov;
    };
    expect(fov(1600, 900)).toBe(60);
    expect(fov(810, 1000)).toBeCloseTo(64 / 0.9);
    expect(fov(400, 900)).toBe(80);
    expect(fov(990, 1000)).toBeCloseTo(64 / Math.sqrt(0.99));
  });

  it('stands behind the player, over their right shoulder when close', () => {
    const rig = new CameraRig();
    const near = settled(rig).clone();
    expect(near.z).toBeGreaterThan(rig.distance - 0.5);
    expect(near.x).toBeCloseTo(aside(rig));
    expect(rig.hidesPlayer).toBe(false);
    rig.distance = 12;
    expect(settled(rig).x).toBeCloseTo(0);
  });

  it('gives up the shoulder to a wall on that side, and comes close before one behind', () => {
    const solid = (walls: number[][]): Surroundings => {
      const world = new CollisionWorld(walls, bounds);
      return { ...openAir, raycast: (...ray) => world.raycast(...ray) };
    };
    const beside = new CameraRig();
    expect(settled(beside, solid([[10, 0.35, -20, 5, -20, 5, 20, 0.35, 20]])).x).toBeLessThan(0.1);
    const behind = new CameraRig();
    const at = settled(behind, solid([[10, -20, 0.7, 20, 0.7, 20, 5, -20, 5]]));
    expect(at.z).toBeLessThan(0.7);
    // too close to draw the player
    expect(behind.hidesPlayer).toBe(true);
  });

  it('looks out of the eyes of the player in first person', () => {
    const rig = new CameraRig();
    rig.firstPerson = true;
    rig.yaw = Math.PI / 2;
    rig.pitch = 0.4;
    rig.update(dt, new Vector3(3, -4, 7), 0, openAir);
    expect(rig.camera.position.toArray()).toEqual([expect.closeTo(2.92), expect.closeTo(-4 + 1.62), expect.closeTo(7)]);
    expect([rig.camera.rotation.x, rig.camera.rotation.y]).toEqual([0.4, Math.PI / 2]);
    expect(rig.hidesPlayer).toBe(true);
  });

  it('stays above the floor looking up, and lets the player sink out of frame', () => {
    const rig = new CameraRig();
    rig.pitch = 1;
    const at = settled(rig);
    expect(at.y).toBeCloseTo(0.55);
    expect(rig.camera.rotation.x).toBe(1);
  });

  it('held under a low ceiling, tips down to keep the player in frame', () => {
    const rig = new CameraRig();
    rig.pitch = -0.6;
    const at = settled(rig, { ...openAir, ceiling: () => 3, cap: 3 });
    expect(at.y).toBeLessThanOrEqual(3 + 1e-6);
    // flatter than the look, aimed at the player
    expect(rig.camera.rotation.x).toBeGreaterThan(-0.6);
    expect(rig.camera.rotation.x).toBeLessThan(0);
    expect(rig.camera.rotation.x).toBeCloseTo(-Math.atan2(at.y - 1.6, Math.hypot(at.x - aside(rig), at.z)));
  });
});

describe('the camera on the raised line', () => {
  const raised = { from: 0, feet: railway.feet, seen: railway.sheets };
  const street = new CollisionWorld([], { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 });
  const middle = (INNER + OUTER) / 2;
  const top = railway.rail + railway.train.floor;
  const [low, high] = [foot({ s: NORTH }), foot({ s: NORTH }) + FLIGHT];
  // over the foot of the flight, at the end of the rail deck where it comes up, and over the platform
  const boards = [
    [middle - 1.2, low, middle + 1.2, low, 2.8],
    [middle - 1.2, low + 5, middle + 1.2, low + 5, 4.8],
    [middle - 1.2, high + 20, middle + 1.2, high + 20, top + 2.5],
  ];
  const line = new Places(street, { ...station, sheets: railway.sheets, holes: [], areas: [] }, undefined, undefined, boards, raised);

  it('has the open sky on a platform, stays up over the tracks, and ducks under what hangs there', () => {
    const at = { x: middle, z: high + 22 };
    const around = line.surroundings(0, at, top);
    expect(around.reach).toBe(18);
    expect(around.floor(middle, high + 30)).toBeCloseTo(top, 5);
    expect(around.floor(INNER, high + 30)).toBeCloseTo(top, 5);
    expect(around.ceiling(INNER, high + 30)).toBe(Infinity);
    expect(around.under!(at.x, top + 1.6, at.z, middle, high + 20)).toBeLessThan(top + 2.5);
  });

  it('keeps close behind on a flight, over its steps and under its ceiling', () => {
    const [z, behind] = [low + FLIGHT / 2, low + FLIGHT / 4];
    const ground = line.floor(0, middle, z);
    expect(ground).toBeCloseTo(top / 2, 1);
    const around = line.surroundings(0, { x: middle, z }, ground);
    expect(around.reach).toBeLessThan(4);
    expect(around.floor(middle, behind)).toBeCloseTo(top / 4, 1);
    // going down, the steps behind stand up over the floor that is walked on
    expect(around.floor(middle, low + (FLIGHT * 3) / 4)).toBeGreaterThan((top * 3) / 4 + 0.2);
    expect(around.ceiling(middle, behind)).toBeLessThan(top / 4 + railway.sheets[0].headroom);
    expect(around.raycast(middle, ground + 1.5, z, middle + 5, ground + 1.5, z)).toBeLessThan(0.3);
  });

  it('never has a board between it and one who climbs a flight, nor its steps on the way down', () => {
    const rig = new CameraRig();
    rig.distance = 4;
    rig.pitch = 0;
    const player = new Vector3(middle, 0, low - 4);
    /** One frame on from `z`, with the view that way. */
    const go = (z: number, yaw: number): void => {
      const sheet = z > low ? 0 : null;
      player.set(middle, sheet === null ? 0 : line.floor(0, middle, z), z);
      rig.yaw = yaw;
      rig.update(dt, player, 0, line.surroundings(sheet, player, player.y));
    };
    // up is south, +z
    for (let z = low - 4; z < high; z += 0.04) {
      go(z, Math.PI);
      const { y, z: from } = rig.camera.position;
      for (const [, at, , , edge] of boards) {
        if (from >= at || z <= at) continue;
        const head = player.y + 1.7;
        expect(y + ((head - y) * (at - from)) / (z - from), `at ${z.toFixed(1)}`).toBeLessThan(edge);
      }
    }
    rig.snap();
    let last: number | null = null;
    for (let z = high - 1; z > low - 2; z -= 0.04) {
      go(z, 0);
      const { y, z: from } = rig.camera.position;
      if (from > low && from < high) expect(y, `down at ${z.toFixed(1)}`).toBeGreaterThan(line.floor(0, middle, from) + 0.3);
      if (last !== null) expect(Math.abs(y - last)).toBeLessThan(0.2);
      last = y;
    }
  });

  it('stands over all the steps behind whoever has come down them, but not on the platform or beside them', () => {
    const { floor } = line.surroundings(null, { x: middle, z: low - 1 }, 0);
    for (const z of [low + 2, high - 2]) expect(floor(middle, z)).toBeGreaterThan(line.floor(0, middle, z) + 0.2);
    expect(floor(middle, high + 2)).toBe(0);
    expect(floor(middle + 2, low + 2)).toBe(0);
  });

  it('looks over the railings of a way in the open, and stays under what hangs over it', () => {
    const open = railway.sheets.map((sheet) => ({ ...sheet, open: true as const }));
    const bridge = withRailway({ ...station, sheets: [], holes: [], areas: [] }, { ...railway, sheets: open });
    const way = new Places(street, bridge.station, undefined, undefined, [], bridge.raised);
    const z = low + FLIGHT / 2;
    const ground = way.floor(0, middle, z);
    const around = way.surroundings(0, { x: middle, z }, ground);
    expect(around.reach).toBe(18);
    expect(around.raycast(middle, ground + 1.5, z, middle + 5, ground + 1.5, z)).toBe(1);
    // beside it as over it
    for (const x of [middle, middle + 5]) expect(around.ceiling(x, z)).toBeLessThan(ground + open[0].headroom);
    // it has its room over all the steps behind someone on the way down, and beside those sinks by a metre for each metre
    const [edge, up] = [middle + 1.2, z + 2];
    for (const step of [up, high]) expect(around.floor(middle, step)).toBeGreaterThan(way.floor(0, middle, step) + 0.2);
    expect(around.ceiling(middle, high)).toBeGreaterThan(around.floor(middle, high) + 1);
    expect(around.floor(edge + 0.6, up) - around.floor(edge + 1.1, up)).toBeCloseTo(0.5, 5);
    expect(way.sheets[0].floorAt(edge + 7.5, up, 12, 1)).toBeCloseTo(way.floor(0, middle, up) - 7, 5);
    // whoever is in the street has its steps to stand the camera on from before its foot, but passes under it from the side
    const { floor } = way.surroundings(null, { x: middle, z: low - 5 }, 0);
    for (const step of [low + 4, high - 1]) expect(floor(middle, step)).toBeGreaterThan(way.floor(0, middle, step));
    expect(way.surroundings(null, { x: middle + 8, z: high - 1 }, 0).floor(middle, high - 1)).toBe(0);
  });

  it('does not duck on a platform for what hangs in the hall below', () => {
    const z = low + 2;
    const around = line.surroundings(0, { x: middle, z }, top);
    expect(around.under!(middle, top + 1.6, z, middle, low + 1)).toBeGreaterThan(top + 1.6);
  });

  describe('at a way in the open that comes up out of the ground', () => {
    // 10 m along x under the street, then up to 5 m over it, and on at that height
    const heights = [
      [0, -1],
      [10, -1],
      [20, 5],
      [40, 5],
    ];
    const points = heights.flatMap(([x, y]) => [x, y, -1, x, y, 1]);
    const triangles = [0, 2, 4].flatMap((i) => [i, i + 1, i + 3, i, i + 3, i + 2]);
    const sheet = { id: 'way', points, triangles, walls: [], wallFloors: [], headroom: 9, open: true as const };
    const ways = { from: 0, feet: [], seen: [sheet] };
    const way = new Places(street, { ...nowhere, sheets: [sheet] }, undefined, undefined, [], ways);

    it('stands on it where that is over the street, and takes no notice of the rest', () => {
      const { floor } = way.surroundings(null, { x: 5, z: 3 }, 0);
      expect(floor(5, -3)).toBe(0);
      expect(floor(18, -1)).toBeGreaterThan(3.8);
    });

    it('has a height to be at however near below it the player is', () => {
      const { under } = way.surroundings(null, { x: 25, z: 0 }, 0);
      // from the street, from as high as the camera may be under it, and from higher
      for (const eyes of [1.6, 4.18, 4.5]) expect(Number.isFinite(under(25, eyes, 0, 25, 8)), `eyes at ${eyes} m`).toBe(true);
    });
  });
});

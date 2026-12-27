import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/camera';
import { Places, wallWorld, type Spot } from '../src/places';
import { bounds, DEEP_FLOOR, HALL_FLOOR, parapet, station, street } from './station.fixture';
import { CollisionWorld, CoverMask } from '../src/collision';
import { StoreRooms } from '../src/storeRooms';
import type { StoresData } from '../src/world';

const R = 0.35;
const [STAIR, HALL, DEEP] = [0, 1, 2];
const places = new Places(street(), station);

/** Walks to each point in turn in steps of `stride` metres, noting every place passed through. */
function walk(from: Spot, points: [number, number][], stride = 0.1): { at: Spot; places: (number | null)[]; floors: number[] } {
  let at = from;
  const seen = [at.sheet];
  const floors = [places.floor(at.sheet, at.x, at.z)];
  for (const [x, z] of points) {
    for (let i = 0; i < 2000 && Math.hypot(x - at.x, z - at.z) > stride / 2; i++) {
      const length = Math.hypot(x - at.x, z - at.z);
      const next = places.move(at, ((x - at.x) / length) * stride, ((z - at.z) / length) * stride, R);
      if (Math.hypot(next.x - at.x, next.z - at.z) < 1e-6) break;
      at = next;
      if (at.sheet !== seen[seen.length - 1]) seen.push(at.sheet);
      floors.push(places.floor(at.sheet, at.x, at.z));
    }
  }
  return { at, places: seen, floors };
}

const biggestDrop = (floors: number[]): number => Math.max(...floors.slice(1).map((y, i) => Math.abs(y - floors[i])));

describe('walking between the street and the station', () => {
  const start: Spot = { x: -3, z: 1, sheet: null };

  it('goes down the stair into the hall and climbs back to the street, with no step in the floor', () => {
    const down = walk(start, [[20, 1]]);
    expect(down.places).toEqual([null, STAIR, HALL]);
    expect(places.floor(down.at.sheet, down.at.x, down.at.z)).toBe(HALL_FLOOR);
    expect(biggestDrop(down.floors)).toBeLessThan(0.1);

    const up = walk(down.at, [[-3, 1]]);
    expect(up.places).toEqual([HALL, STAIR, null]);
    expect(up.at.x).toBeCloseTo(-3, 1);
    expect(biggestDrop(up.floors)).toBeLessThan(0.1);
  });

  it('takes the same way at a run, in long strides', () => {
    expect(walk(start, [[20, 1]], 0.8).places).toEqual([null, STAIR, HALL]);
    expect(walk({ x: 20, z: 1, sheet: HALL }, [[-3, 1]], 0.8).places).toEqual([HALL, STAIR, null]);
  });

  it('goes down to the deeper sheet and keeps to it where it passes under the hall', () => {
    const route: [number, number][] = [
      [40, 0],
      [40, 10],
      [22, 10],
      [22, -8],
    ];
    const under = walk({ x: 20, z: 0, sheet: HALL }, route);
    expect(under.places).toEqual([HALL, DEEP]);
    expect(places.floor(DEEP, under.at.x, under.at.z)).toBe(DEEP_FLOOR);
    expect(under.at.z).toBeCloseTo(-8, 0);
    // a sheet is left a hairline after its edge, so the floor of the next one is met a little down its slope
    expect(biggestDrop(under.floors)).toBeLessThan(0.15);
  });

  it('walks across the hall above that passage without noticing it', () => {
    const over = walk({ x: 15, z: 3, sheet: HALL }, [[28, -3]]);
    expect(over.places).toEqual([HALL]);
    expect(new Set(over.floors)).toEqual(new Set([HALL_FLOOR]));
  });
});

describe('walls', () => {
  it('cannot be run through however long the frame', () => {
    for (const stride of [0.3, 0.8, 5]) {
      const at = places.move({ x: 20, z: 0, sheet: HALL }, 0, -stride * 4, R);
      expect(at.z).toBeGreaterThan(-5 + R - 0.01);
      expect(at.sheet).toBe(HALL);
    }
  });

  it('let a walker slide along them into the opening', () => {
    // pushing north east into the wall beside the deep stair
    const at = walk({ x: 28, z: 3, sheet: HALL }, [
      [31, 0],
      [34, 0],
    ]).at;
    expect(at.sheet).toBe(DEEP);
  });

  it('keep someone on the stair from stepping off its side', () => {
    const at = places.move({ x: 4, z: 1, sheet: STAIR }, 0, 5, R);
    expect(at.z).toBeCloseTo(2 - R - 0.05, 2);
    expect(at.sheet).toBe(STAIR);
  });

  it('fill a pillar through, but not a room', () => {
    const square = (size: number): number[] => [0, 0, size, 0, size, size, 0, size, 0, 0];
    const built = (size: number): CollisionWorld =>
      wallWorld({ walls: [square(size)], wallFloors: [[0, 0, 0, 0, 0]], headroom: 2.6 }, bounds);
    expect(built(1).isClear(0.5, 0.5, 0.1)).toBe(false);
    expect(built(8).isClear(4, 4, R)).toBe(true);
  });

  it('are thin solid strips, one per segment', () => {
    const world = wallWorld({ walls: [[0, 0, 4, 0, 4, 4]], wallFloors: [[0, 0, 0]], headroom: 2.6 }, bounds);
    expect(world.isInside(2, 0)).toBe(true);
    expect(world.isInside(4, 2)).toBe(true);
    expect(world.isInside(2, 0.2)).toBe(false);
  });

  it('stop only those whose floor is near the one they stand on', () => {
    // up a slope from -4 to 0: the flight under its upper end goes free, and so does the floor above its lower end
    const world = wallWorld({ walls: [[0, 0, 8, 0]], wallFloors: [[-4, 0]], headroom: 2.6 }, bounds);
    expect(world.isClear(1, 0, R, -3.5)).toBe(false);
    expect(world.isClear(7, 0, R, -0.5)).toBe(false);
    expect(world.isClear(7, 0, R, -3.5)).toBe(true);
    expect(world.isClear(1, 0, R, -0.5)).toBe(true);
  });

  it('are not needed to stop at the edge of the floor where nothing carries on', () => {
    const open = new Places(street(), { ...station, sheets: station.sheets.map((s) => ({ ...s, walls: [], wallFloors: [] })) });
    const at = open.move({ x: 20, z: 0, sheet: HALL }, 0, 20, R);
    expect(at.sheet).toBe(HALL);
    expect(at.z).toBeLessThan(5.6);
  });
});

describe('the stairwell in the street', () => {
  it('has a parapet that stops whoever comes at it from the side', () => {
    const at = places.move({ x: 3, z: -3, sheet: null }, 0, 6, R);
    expect(at.sheet).toBeNull();
    expect(at.z).toBeCloseTo(-0.2 - R, 2);
  });

  it('refuses a drop: without a floor a step away, nobody walks into it', () => {
    const bare = new Places(new CollisionWorld([], bounds), station);
    const at = bare.move({ x: 4, z: -2, sheet: null }, 0, 4, R);
    expect(at.sheet).toBeNull();
    expect(at.z).toBeLessThan(0.01);
  });

  it('is not stood over in the street by whoever steps off a floor just below it', () => {
    const points = [0, -0.2, 0, 3, -0.2, 0, 3, -0.2, 2, 0, -0.2, 2];
    const landing = { id: 'landing', points, triangles: [0, 1, 2, 0, 2, 3], walls: [], wallFloors: [], headroom: 2.6 };
    const at = new Places(new CollisionWorld([], bounds), { ...station, sheets: [landing] }).move({ x: 2, z: 1, sheet: 0 }, 3, 0, R);
    expect(at.sheet).toBe(0);
    expect(at.x).toBeLessThan(3.6);
  });

  it('is what the game knows as near', () => {
    expect(places.holeNear(3, 1, 1)).toBe(true);
    expect(places.holeNear(20, 1, 15)).toBe(true);
    expect(places.holeNear(40, 1, 15)).toBe(false);
  });
});

describe('arriving on a sheet', () => {
  it('finds floor for a spot beyond the walls', () => {
    const at = places.findFree(12, 7, HALL, R);
    expect(places.sheets[HALL].floorAt(at.x, at.z)).toBe(HALL_FLOOR);
    expect(places.sheets[HALL].collision.isClear(at.x, at.z, R - 0.01)).toBe(true);
  });

  it('forgives a hairline gap in the floor, but no more', () => {
    const hall = places.sheets[HALL];
    expect(hall.floorAt(20, 5.1)).toBe(HALL_FLOOR);
    expect(hall.floorAt(20, 5.3)).toBeNull();
    expect(hall.floorAt(20, 5.3, 0.5)).toBe(HALL_FLOOR);
    expect(places.sheets[STAIR].floorAt(4, 1)).toBeCloseTo(-2);
  });

  it('knows which hall it is', () => {
    expect(places.areaAt(20, 0)?.name).toBe('Test Hall');
    expect(places.areaAt(5, 1)).toBeUndefined();
  });
});

describe('arriving in the street', () => {
  it('never finds a spot over an open stairwell', () => {
    const at = places.findFree(5, 1, null, R);
    expect(places.inHole(at.x, at.z)).toBe(false);
    expect(Math.hypot(at.x - 5, at.z - 1)).toBeLessThan(4);
  });

  it('does not step into one to make room for the camera', () => {
    // a building at the back, and the mouth of the stair in front
    const blocked = new Places(new CollisionWorld([...parapet, [10, -3, -2, -1, -2, -1, 4, -3, 4]], bounds), station);
    const spot = { x: -0.5, z: 1, sheet: null };
    expect(blocked.withRoomBehind(spot, -Math.PI / 2, 4.5, R)).toEqual(spot);
    // looking the other way there is room
    expect(blocked.withRoomBehind({ x: -9, z: 1, sheet: null }, -Math.PI / 2, 4.5, R).x).toBe(-9);
  });
});

describe('what the camera is given below ground', () => {
  it('keeps it under the ceiling of the hall and out from under no street', () => {
    const around = places.surroundings(HALL, { x: 20, z: 0 }, HALL_FLOOR);
    expect(around.floor(18, 0)).toBe(HALL_FLOOR);
    expect(around.ceiling(18, 0)).toBeCloseTo(HALL_FLOOR + 2.6 - 0.4);
    expect(around.reach).toBeCloseTo(3.6);
    expect(around.raycast(20, -2.5, 0, 20, -2.5, -10)).toBeCloseTo(0.495, 2);
  });

  it('is stopped by the walls of a sheet beside the one stood on', () => {
    // at the foot of the stair: out of the hall through the opening, and on across the side wall of the stair
    const around = places.surroundings(HALL, { x: 12, z: 1 }, HALL_FLOOR);
    expect(around.raycast(12, -2.5, 1, 7, -2.5, -1)).toBeCloseTo(0.475, 2);
  });

  it('follows a stair up onto the flight of another sheet', () => {
    // down eastward at 35 degrees, the upper half on one sheet and the lower half on another
    const flight = (id: string, x: number, y: number) => ({
      id,
      points: [x, y, 0, x + 4, y - 2.8, 0, x + 4, y - 2.8, 2, x, y, 2],
      triangles: [0, 1, 2, 0, 2, 3],
      walls: [],
      wallFloors: [],
      headroom: 2.6,
    });
    const sheets = [flight('upper', 0, -2), flight('lower', 4, -4.8)];
    const split = new Places(new CollisionWorld([], bounds), { ...station, sheets, holes: [] });
    // 3.5 m up behind someone at x 7, the upper flight stands 2.45 m higher
    expect(split.surroundings(1, { x: 7, z: 1 }, -6.9).floor(3.5, 1)).toBeCloseTo(-4.45 + 0.35);
  });

  it('follows the stair up to the open sky', () => {
    const around = places.surroundings(STAIR, { x: 7.5, z: 1 }, -3.75);
    // the floor behind, up the stair, is given with the drawn steps on it
    expect(around.floor(4, 1)).toBeCloseTo(-2 + 0.35);
    expect(around.floor(9, 1)).toBeCloseTo(-4);
    expect(around.ceiling(4, 1)).toBe(Infinity);
    expect(around.ceiling(9, 1)).toBeCloseTo(-4 + 2.2);
  });

  it('knows the street beyond the head of a stair from what lies behind a wall deeper down', () => {
    const halfway = places.surroundings(STAIR, { x: 4, z: 1 }, -2);
    expect(halfway.floor(-1, 1)).toBeCloseTo(0.35);
    expect(halfway.ceiling(-1, 1)).toBe(Infinity);
    // right beside the mouth too
    expect(halfway.ceiling(-0.2, 1)).toBe(Infinity);
    const deep = places.surroundings(HALL, { x: 20, z: 0 }, HALL_FLOOR);
    expect(deep.floor(20, -6)).toBe(HALL_FLOOR);
    expect(deep.ceiling(20, -6)).toBeCloseTo(HALL_FLOOR + 2.6 - 0.4);
  });

  it('is stopped by a building before the mouth of a stair', () => {
    // its front stands at x -1, across the way out of the stair
    const blocked = new Places(new CollisionWorld([...parapet, [10, -3, -2, -1, -2, -1, 4, -3, 4]], bounds), station);
    const around = blocked.surroundings(STAIR, { x: 3, z: 1 }, -1.5);
    expect(around.raycast(3, -0.2, 1, -3, 1, 1)).toBeCloseTo(4 / 6);
    expect(around.raycast(-3, 1, 1, 3, -0.2, 1)).toBeCloseTo(0);
    expect(places.surroundings(STAIR, { x: 3, z: 1 }, -1.5).raycast(3, -0.2, 1, -3, 1, 1)).toBe(1);
  });

  it('never lets it into the slab under the street', () => {
    const points = [0, -0.5, 0, 3, -0.5, 0, 3, -0.5, 2, 0, -0.5, 2];
    const passage = { id: 'passage', points, triangles: [0, 1, 2, 0, 2, 3], walls: [], wallFloors: [], headroom: 2.6 };
    const shallow = new Places(new CollisionWorld([], bounds), { ...station, sheets: [passage], holes: [] });
    expect(shallow.surroundings(0, { x: 1, z: 1 }, -0.5).ceiling(2, 1)).toBeCloseTo(-0.8);
  });

  it('is the street as it was outdoors', () => {
    const around = places.surroundings(null, { x: -3, z: 1 }, 0);
    expect(around.floor(0, 0)).toBe(0);
    expect(around.cap).toBe(Infinity);
    expect(around.pivot).toBe(1.6);
  });
});

describe('in and before a store', () => {
  const box = (x0: number, x1: number, z0: number, z1: number): number[] => [8, x0, z0, x1, z0, x1, z1, x0, z1];
  /** A store facing +z, cut out of its building: side and back walls, and the front beside the door. */
  const walls = [box(-4.2, -4, -8, 0), box(4, 4.2, -8, 0), box(-4.2, 4.2, -8.2, -8), box(-4, 1, -0.14, 0), box(2.6, 4, -0.14, 0)];
  const rooms = new StoreRooms({
    kinds: { konbini: { size: [8, 8, 2.9], door: [1, 2.6], spots: [], labels: [] } },
    sites: [{ kind: 'konbini', name: 'shop', x: 0, z: 0, yaw: 0 }],
  });
  const around = { sheets: [], holes: [], walks: [], signs: [], areas: [] };
  const shopping = new Places(new CollisionWorld(walls, bounds), around, new CoverMask(), rooms);
  const at = (x: number, z: number) => shopping.surroundings(null, { x, z }, 0);
  /** Under the rail over the door, and what hangs from the ceiling. */
  const CAP = 2.2;

  it('gives the camera what it has indoors, under the ceiling wherever it stands', () => {
    const inside = at(0, -6);
    expect(inside.reach).toBe(3.6);
    // near the front it trails less far, so that it is inside before a step to the side puts the wall in its way
    expect(at(0, -3).reach).toBeCloseTo(2.55);
    expect(at(0, -0.5).reach).toBe(2);
    expect(inside.pivot).toBe(1.45);
    expect(inside.shoulder).toBe(0);
    expect(inside.cap).toBe(CAP);
    expect(inside.ceiling(0, -2)).toBe(CAP);
  });

  it('keeps the camera under what hangs in a higher room too', () => {
    const high = new StoreRooms({
      kinds: { donki: { size: [8, 8, 3.4], door: [1, 2.6], spots: [], labels: [] } },
      sites: [{ kind: 'donki', name: 'shop', x: 0, z: 0, yaw: 0 }],
    });
    const places = new Places(new CollisionWorld(walls, bounds), around, new CoverMask(), high);
    expect(places.surroundings(null, { x: 0, z: -6 }, 0).cap).toBe(CAP);
    expect(places.surroundings(null, { x: 1.8, z: 0.001 }, 0).cap).toBeCloseTo(CAP, 2);
    // and a camera still in the room behind someone who has just walked out
    expect(places.surroundings(null, { x: 1.8, z: 1.5 }, 0).ceiling(1.8, -4)).toBe(CAP);
  });

  // Don Quijote's bargain bins with their price boards, and the boards over the ends of a 100-yen shop's shelves
  it.each([
    {
      kind: 'donki',
      x: -0.35,
      z: -5.8,
      yaw: 0,
      pitch: -0.06,
      stand: [-0.85, 0.15, -3.1, -2.3, 0.75],
      label: { x: -0.35, y: 1.42, z: -2.68, w: 0.8, h: 0.52 },
    },
    {
      kind: 'yen100',
      x: -1.22,
      z: -4.6,
      yaw: -0.41,
      pitch: -0.06,
      stand: [-2.9, -2, -6.6, -1.6, 1.45],
      label: { x: -2.45, y: 1.74, z: -1.75, w: 0.8, h: 0.5 },
    },
    // and from in there at someone who is out of the door and past its doorstep
    {
      kind: 'yen100',
      x: 0.1,
      z: 3.2,
      yaw: Math.PI,
      pitch: -0.06,
      stand: [-0.45, 0.45, -6.6, -1.6, 1.45],
      label: { x: 0, y: 1.74, z: -1.75, w: 0.8, h: 0.5 },
    },
    // nor just over its edge, at no more than their head
    {
      kind: 'yen100',
      x: -0.2,
      z: 0.8,
      yaw: Math.PI,
      pitch: -0.25,
      stand: [-0.45, 0.45, -6.6, -1.6, 1.45],
      label: { x: 0, y: 1.74, z: -1.75, w: 0.8, h: 0.5 },
    },
  ])(
    'does not look at the player at $x, $z through a price board of $kind',
    ({ kind, x, z, yaw, pitch, stand: [x0, x1, z0, z1, top], label }) => {
      const site = { kind, name: 'shop', x: 0, z: 0, yaw: 0 };
      const labels = [{ ...label, t: '¥110', yaw: 0, bg: '#fff', fg: '#000' }];
      const shop = new StoreRooms({
        kinds: { [kind]: { size: [12, 11, 3.4], door: [1, 2.6], spots: [], labels } },
        sites: [site],
      } as StoresData);
      const stand = [top, x0, z0, x1, z0, x1, z1, x0, z1];
      const places = new Places(new CollisionWorld([stand], bounds), around, new CoverMask(), shop);
      const rig = new CameraRig();
      [rig.yaw, rig.pitch] = [yaw, pitch];
      const player = new Vector3(x, 0, z);
      for (let i = 0; i < 200; i++) rig.update(1 / 60, player, 0, places.surroundings(null, player, 0));
      const camera = rig.camera.position;
      for (const height of [0.9, 1.5, 1.75]) {
        const part = (label.z - camera.z) / (z - camera.z);
        const [atX, atY] = [camera.x + (x - camera.x) * part, camera.y + (height - camera.y) * part];
        const crossed = part > 0 && part < 1 && Math.abs(atX - label.x) < label.w / 2 && Math.abs(atY - label.y) < label.h / 2;
        expect(crossed).toBe(false);
      }
      // it still trails the player
      expect(camera.distanceTo(player)).toBeGreaterThan(2);
    },
  );

  it('leaves the street as it is, but for a camera over a room and on the doorstep', () => {
    const far = at(20, 20);
    expect([far.reach, far.pivot, far.shoulder, far.cap]).toEqual([18, 1.6, 0.55, Infinity]);
    expect(far.ceiling(20, 20)).toBe(Infinity);
    expect(far.ceiling(0, -2)).toBe(CAP);
    // the view comes down as the door gets near, without a jump
    let last = at(1.8, 2.59).cap;
    expect(last).toBeGreaterThan(20);
    for (let z = 2.54; z > 0; z -= 0.05) {
      const { cap, reach } = at(1.8, z);
      expect(cap).toBeLessThan(last);
      expect(reach).toBe(18);
      last = cap;
    }
    expect(at(1.8, 0.001).cap).toBeCloseTo(CAP, 2);
  });

  it('does not jump as the player steps aside from the way in', () => {
    const rig = new CameraRig();
    const player = new Vector3(1.8, 0, 7);
    const step = (): void => rig.update(1 / 60, player, 0, shopping.surroundings(null, player, 0));
    for (let i = 0; i < 200; i++) step();
    let last = rig.camera.position.clone();
    for (const [x, z] of [
      [1.8, -3],
      [3.4, -3],
      [-1, -3],
    ]) {
      while (Math.hypot(x - player.x, z - player.z) > 0.05) {
        const way = new Vector3(x - player.x, 0, z - player.z);
        player.add(way.clampLength(0, 3.5 / 60));
        step();
        // at most a hop, though the view is still coming in: trailing its full length it would be thrown 1.9 m
        expect(rig.camera.position.distanceTo(last)).toBeLessThan(0.7);
        last = rig.camera.position.clone();
      }
    }
  });

  it('goes under the letters over a door behind someone on their way out', () => {
    const letters = [1.3, 1.8, 2.3].map((x) => ({ x, y: 2.13, z: -0.03, w: 0.4, h: 0.4, t: 'ら', yaw: 0, bg: '#246', fg: '#fff' }));
    const ramen = new StoreRooms({
      kinds: { ramen: { size: [8, 8, 2.9], door: [1, 2.6], spots: [], labels: letters } },
      sites: [{ kind: 'ramen', name: 'shop', x: 0, z: 0, yaw: 0 }],
    } as StoresData);
    const places = new Places(new CollisionWorld(walls, bounds), around, new CoverMask(), ramen);
    const rig = new CameraRig();
    rig.yaw = Math.PI;
    const player = new Vector3(1.8, 0, -3);
    const step = (): void => rig.update(1 / 60, player, 0, places.surroundings(null, player, 0));
    for (let i = 0; i < 200; i++) step();
    let last = rig.camera.position.clone();
    for (; player.z < 6; player.z += 1.7 / 60) {
      step();
      const camera = rig.camera.position;
      expect(camera.distanceTo(last)).toBeLessThan(0.3);
      // in the plane of the letters it is below them
      if (Math.abs(camera.z + 0.03) < 0.1) expect(camera.y).toBeLessThan(1.93);
      last = camera.clone();
    }
  });

  // through the middle of the door and along either side of it, where the wall is right beside the view
  const ways = [1.8, 1.36, 2.24].flatMap((x) => [-0.06, -0.35, -0.65].map((pitch) => ({ x, pitch })));
  it.each(ways)('walks in and out at x $x with the camera gliding, at a pitch of $pitch', ({ x, pitch }) => {
    const rig = new CameraRig();
    rig.pitch = pitch;
    const player = new Vector3(x, 0, 7);
    const step = (): void => rig.update(1 / 60, player, 0, shopping.surroundings(null, player, 0));
    for (let i = 0; i < 200; i++) step();
    for (const to of [-5, 7]) {
      let last = rig.camera.position.clone();
      while (Math.abs(player.z - to) > 0.05) {
        player.z += (Math.sign(to - player.z) * 3.5) / 60;
        step();
        const camera = rig.camera.position;
        expect(camera.distanceTo(last)).toBeLessThan(0.35);
        if (rooms.at(camera.x, camera.z) !== null) expect(camera.y).toBeLessThanOrEqual(CAP + 1e-6);
        last = camera.clone();
      }
    }
  });
});

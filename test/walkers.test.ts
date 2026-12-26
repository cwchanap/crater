import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { clamp } from '../src/math';
import { Traffic, type Car } from '../src/traffic';
import { Walkers, type Walker } from '../src/walkers';
import { densityFor, lane } from './roads';

const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
// a short line with two bends, so that everyone takes the corners and turns round at its ends over and over
const line = [-20, 0, 0, 0, 0, 20, 25, 30];
// a building in the elbow of the first bend, for those who swing wide of the line to run into
const corner = [10, -5, 0.6, -0.6, 0.6, -0.6, 5, -5, 5];
// someone standing on the line, so that others also have to step round them, with the camera at their eyes
const player = { x: 0, z: 10 };
const view = { ...player, fx: 1, fz: 0, cosHalf: 0.5 };
const DT = 1 / 60;

describe('pedestrians on the move', () => {
  it('nobody jumps sideways at a bend, on turning round or on meeting a wall, and nobody stays in one', () => {
    const collision = new CollisionWorld([corner], bounds);
    const walkers = new Walkers([line], collision, 20);
    const inside = walkers.list.map(() => 0);
    let furthest = 0;
    let longest = 0;
    let bends = 0;
    let turns = 0;
    let knocks = 0;
    for (let frame = 0; frame < 180 / DT; frame++) {
      const before = walkers.list.map(({ walk, x, z, at, dir }) => ({ walk, x, z, at, dir }));
      walkers.update(DT, view, player);
      walkers.list.forEach((w, i) => {
        const was = before[i];
        // the line is well within range, so whoever had a place still has the same one
        if (!was.walk) return;
        furthest = Math.max(furthest, Math.hypot(w.x - was.x, w.z - was.z));
        if (w.dir !== was.dir) turns++;
        else if (w.at !== was.at) bends++;
        if (inside[i] === 0 && collision.isInside(w.x, w.z)) knocks++;
        inside[i] = collision.isInside(w.x, w.z) ? inside[i] + 1 : 0;
        longest = Math.max(longest, inside[i]);
      });
    }
    expect(bends).toBeGreaterThan(50);
    expect(turns).toBeGreaterThan(50);
    expect(knocks).toBeGreaterThan(5);
    expect(furthest).toBeLessThan(0.3);
    expect(longest * DT).toBeLessThan(0.5);
  });

  it('nobody jumps out of a wall when the player shoves them the same way', () => {
    const wall = [10, 1, -70, 9, -70, 9, 70, 1, 70];
    const walkers = new Walkers([[0, -60, 0, 60]], new CollisionWorld([wall], bounds), 1);
    const [w] = walkers.list;
    const middle = { x: 0, z: 0, fx: 1, fz: 0, cosHalf: 0.5 };
    walkers.update(1 / 30, middle, { x: -90, z: 90 });
    // deep in the wall, with the player further in: both the shove and the wall send them back to their line
    w.dx += 2.2 - w.x;
    w.x = 2.2;
    for (let frame = 0; frame < 3; frame++) {
      const { x, z } = w;
      walkers.update(1 / 30, middle, { x: x + 0.1, z });
      expect(Math.hypot(w.x - x, w.z - z)).toBeLessThan(0.45);
      expect(w.x).toBeLessThan(x);
    }
  });
});

describe('pedestrians at a kerb', () => {
  // a straight walk north to south over a carriageway 20 m wide
  const walk = [0, -60, 0, 60];
  const span = { from: 50, to: 70 };
  const road = { crossings: [0, span.from, span.to, -1], mayCross: () => false };
  const open = new CollisionWorld([], bounds);
  const nobody = { x: 90, z: 90 };
  const looking = { x: 0, z: 0, fx: 1, fz: 0, cosHalf: 0.5 };
  const onRoad = (z: number): boolean => Math.abs(z) < 10;

  it('waits for leave to cross, without stepping into the road or onto each other', () => {
    const walkers = new Walkers([walk], open, 30, undefined, road);
    let onIt = 0;
    for (let frame = 0; frame < 40 / DT; frame++) {
      walkers.update(DT, looking, nobody);
      for (const w of walkers.list) if (w.walk && onRoad(w.z)) onIt++;
    }
    expect(onIt).toBe(0);
    const waiting = walkers.list.filter((w) => w.walk && w.waited > 5);
    expect(waiting.length).toBeGreaterThan(3);
    for (const w of waiting) expect(w.pace).toBeLessThan(0.05);
    for (const a of waiting) {
      for (const b of waiting) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.45);
    }
  });

  it('crosses briskly once it may, and gives up on a crossing that never comes', () => {
    let may = false;
    const walkers = new Walkers([walk], open, 12, undefined, { ...road, mayCross: () => may });
    const run = (seconds: number, each: () => void = () => {}): void => {
      for (let frame = 0; frame < seconds / DT; frame++) {
        walkers.update(DT, looking, nobody);
        each();
      }
    };
    run(40);
    may = true;
    // s each has spent over the carriageway since coming onto it at one side
    const over = walkers.list.map(() => ({ from: 0, time: 0 }));
    const crossings: number[] = [];
    run(60, () => {
      walkers.list.forEach((w, i) => {
        const o = over[i];
        if (w.walk && onRoad(w.z)) {
          o.from ||= Math.sign(w.z);
          o.time += DT;
          return;
        }
        if (o.from && Math.sign(w.z) === -o.from) crossings.push(o.time);
        o.from = o.time = 0;
      });
    });
    expect(crossings.length).toBeGreaterThan(3);
    // 20 m at no less than 1.3 m/s all told, whatever the jostling
    expect(Math.max(...crossings)).toBeLessThan(20 / 1.3);
    may = false;
    run(150);
    expect(walkers.list.every((w) => w.waited < 121)).toBe(true);
  });

  it('turns back from a kerb without a jump', () => {
    const walkers = new Walkers([walk], open, 30, undefined, road);
    let turns = 0;
    let furthest = 0;
    for (let frame = 0; frame < 200 / DT; frame++) {
      const before = walkers.list.map(({ walk, x, z, dir }) => ({ walk, x, z, dir }));
      walkers.update(DT, looking, nobody);
      walkers.list.forEach((w, i) => {
        if (!before[i].walk) return;
        if (w.dir !== before[i].dir && Math.abs(w.z) < 20) turns++;
        furthest = Math.max(furthest, Math.hypot(w.x - before[i].x, w.z - before[i].z));
      });
    }
    expect(turns).toBeGreaterThan(10);
    expect(furthest).toBeLessThan(0.15);
  });

  it('asks again before going back over a crossing that the line ends right behind', () => {
    let may = true;
    const walkers = new Walkers([[0, -60, 0, 10.2]], open, 12, undefined, { ...road, mayCross: () => may });
    let ends = 0;
    let caught = 0;
    for (let frame = 0; frame < 400 / DT; frame++) {
      // 20 s in every 80, and 15 more to get across in
      const phase = (frame * DT) % 80;
      may = phase < 20;
      const before = walkers.list.map(({ walk, dir }) => ({ walk, dir }));
      walkers.update(DT, looking, nobody);
      walkers.list.forEach((w, i) => {
        if (!w.walk || !before[i].walk) return;
        if (w.dir !== before[i].dir && w.z > 9) ends++;
        if (phase > 35 && onRoad(w.z)) caught++;
      });
    }
    expect(ends).toBeGreaterThan(5);
    expect(caught).toBe(0);
  });

  it('stays finite where the walk itself is on the road and no time has passed', () => {
    let touching = false; // nobody appears on the road
    const walkers = new Walkers([walk], open, 1, undefined, road, { covers: () => touching });
    walkers.update(DT, looking, nobody);
    const [w] = walkers.list;
    expect(w.walk).not.toBeNull();
    Object.assign(w, { side: 0, dx: 0, dz: 0 });
    touching = true;
    walkers.update(0, looking, nobody);
    expect([w.x, w.z, w.side, w.dx, w.dz].every(Number.isFinite)).toBe(true);
  });

  it('takes leave again to go back over a crossing after giving up at the next one', () => {
    // two crossings with a median between them: the first is open until someone is over it, the second never
    let first = true;
    const crossings = [0, 50, 60, -1, 0, 70, 80, -1];
    const surface = { covers: (_: number, z: number) => (z > -10 && z < 0) || (z > 10 && z < 20) };
    const walkers = new Walkers([walk], open, 12, undefined, { crossings, mayCross: (id) => id === 0 && first }, surface);
    let over: Walker | undefined;
    for (let frame = 0; frame < 120 / DT && !over; frame++) {
      const out = walkers.list.filter((w) => w.walk && w.dir === 1 && surface.covers(w.x, w.z));
      walkers.update(DT, looking, nobody);
      over = out.find((w) => !surface.covers(w.x, w.z));
    }
    first = false;
    let back = false;
    for (let frame = 0; frame < 240 / DT && !back; frame++) {
      walkers.update(DT, looking, nobody);
      expect(surface.covers(over!.x, over!.z)).toBe(false);
      back = over!.dir === -1 && over!.waited > 3;
    }
    expect(back).toBe(true);
    expect(over!.z).toBeLessThan(2);
  });

  it('holds back in the road rather than walking into a car', () => {
    // one stands across the walk, over the near half of the carriageway
    const car = (z: number): boolean => Math.abs(z + 4) < 1.5;
    const walkers = new Walkers([walk], open, 12, undefined, { ...road, mayCross: () => true, inWay: (_, z) => car(z) });
    let into = 0;
    for (let frame = 0; frame < 40 / DT; frame++) {
      walkers.update(DT, looking, nobody);
      // those from the south reach it and wait; only jostling may nudge them a little way in
      for (const w of walkers.list) if (w.walk && w.road && w.dir === 1 && Math.abs(w.z + 4) < 1) into++;
    }
    expect(into).toBe(0);
  });
});

describe('pedestrians and the drawn road', () => {
  const open = new CollisionWorld([], bounds);
  const looking = { x: 0, z: 0, fx: 1, fz: 0, cosHalf: 0.5 };

  it('nobody appears on it, though the walk runs close by the kerb', () => {
    const surface = { covers: (_: number, z: number) => z > 0.4 };
    const walkers = new Walkers([[-60, 0, 60, 0]], open, 30, undefined, undefined, surface);
    let appeared = 0;
    let aside = 0;
    for (let again = 0; again < 40; again++) {
      walkers.reset();
      walkers.update(0, looking, { x: 90, z: 90 });
      for (const w of walkers.list) {
        if (!w.walk) continue;
        appeared++;
        if (Math.abs(w.z) > 0.6) aside++;
        expect(surface.covers(w.x, w.z)).toBe(false);
      }
    }
    expect(appeared).toBeGreaterThan(400);
    // they still use the room on the other side
    expect(aside).toBeGreaterThan(100);
  });

  it('nobody appears on a strip of it narrower than their shoulders', () => {
    const surface = { covers: (_: number, z: number) => z > 0.4 && z < 0.6 };
    let beyond = 0;
    const onSpawn = (index: number): void => {
      const { x, z } = walkers.list[index];
      if (z >= 0.6) beyond++;
      expect(surface.covers(x, z)).toBe(false);
    };
    const walkers = new Walkers([[-60, 0, 60, 0]], open, 30, onSpawn, undefined, surface);
    for (let again = 0; again < 40; again++) {
      walkers.reset();
      walkers.update(0, looking, { x: 90, z: 90 });
    }
    expect(beyond).toBeGreaterThan(20);
  });

  it('nobody is jostled onto it, from a narrow pavement, by the player or by each other', () => {
    const surface = { covers: (_: number, z: number) => z > 0.4 || z < -0.6 };
    const walkers = new Walkers([[-60, 0, 0, 0, 30, 0, 60, 0]], open, 40, undefined, undefined, surface);
    let knocked = 0;
    let furthest = 0;
    for (let frame = 0; frame < 120 / DT; frame++) {
      const t = frame * DT;
      // someone who weaves about, from kerb to kerb
      const player = { x: 14 * Math.sin(t / 9), z: 0.5 * Math.sin(t * 2) };
      const before = walkers.list.map(({ walk, x, z }) => ({ walk, x, z }));
      walkers.update(DT, looking, player);
      walkers.list.forEach((w, i) => {
        if (!w.walk) return;
        expect(surface.covers(w.x, w.z)).toBe(false);
        if (Math.hypot(w.x - player.x, w.z - player.z) < 0.8) knocked++;
        if (before[i].walk) furthest = Math.max(furthest, Math.hypot(w.x - before[i].x, w.z - before[i].z));
      });
    }
    expect(knocked).toBeGreaterThan(100);
    expect(furthest).toBeLessThan(0.3);
  });

  it('nobody jumps over a corner of the road that lies between them and their line, nor is stuck behind it', () => {
    // the line turns south round a corner of the road, and someone has been jostled wide of it, to the west
    const walk = [-20, 0, 0, 0, 0, 20];
    const covers = (x: number, z: number): boolean => x < -0.3 && z > 0.5;
    const walkers = new Walkers([walk], open, 1, undefined, undefined, { covers });
    const [w] = walkers.list;
    const nobody = { x: 90, z: 90 };
    walkers.update(DT, looking, nobody);
    Object.assign(w, { at: 2, dir: 1, s: 0.4, side: 0, x: -1.6, z: 0.4, dx: -1.6, dz: 0, road: false, waited: 0 });
    for (let frame = 0; frame < 10 / DT; frame++) {
      const { x, z } = w;
      walkers.update(DT, looking, nobody);
      expect(Math.hypot(w.x - x, w.z - z)).toBeLessThan(0.1);
      expect(covers(w.x, w.z)).toBe(false);
    }
    expect(Math.hypot(w.x + 1.6, w.z - 0.4)).toBeGreaterThan(3);
  });

  it('is never shoved far from a crossing, however long the player keeps at it', () => {
    // over a road 20 m wide, with a step of 4 m on the median
    const walk = [0, -60, 0, 0, 4, 0, 4, 60];
    const surface = { covers: (_: number, z: number) => Math.abs(z) < 10 };
    const road = { crossings: [0, 50, 74, -1], mayCross: () => true };
    const walkers = new Walkers([walk], open, 30, undefined, road, surface);
    const fromWalk = (x: number, z: number): number =>
      Math.min(Math.hypot(x, z - clamp(z, -60, 0)), Math.hypot(x - clamp(x, 0, 4), z), Math.hypot(x - 4, z - clamp(z, 0, 60)));
    const player = { x: 90, z: 90 };
    let chased: Walker | undefined;
    let shoved = 0;
    let strayed = 0;
    let furthest = 0;
    for (let frame = 0; frame < 180 / DT; frame++) {
      // the player makes for someone on the median and shoves them eastwards, along the step, for as long as they are out
      if (!chased?.walk || !surface.covers(chased.x, chased.z)) {
        chased = walkers.list.find((w) => w.walk && w.road && Math.abs(w.z) < 0.5 && w.x < 2);
        if (chased) Object.assign(player, { x: chased.x - 1, z: chased.z });
        else Object.assign(player, { x: 90, z: 90 });
      } else {
        player.x += clamp(chased.x - player.x, -4 * DT, 4 * DT);
        player.z += clamp(chased.z - player.z, -4 * DT, 4 * DT);
      }
      const before = walkers.list.map(({ walk, x, z }) => ({ walk, x, z }));
      walkers.update(DT, looking, player);
      walkers.list.forEach((w, i) => {
        if (!w.walk || !before[i].walk) return;
        furthest = Math.max(furthest, Math.hypot(w.x - before[i].x, w.z - before[i].z));
        if (Math.hypot(w.x - player.x, w.z - player.z) < 0.8) shoved++;
        if (surface.covers(w.x, w.z)) strayed = Math.max(strayed, fromWalk(w.x, w.z));
      });
    }
    expect(shoved).toBeGreaterThan(100);
    // half the paint to the side and as far ahead as anyone is shoved
    expect(strayed).toBeLessThan(2.5);
    expect(furthest).toBeLessThan(0.3);
  });

  it('shoved from the middle of a crossing, nobody is drawn back towards the player', () => {
    const surface = { covers: (_: number, z: number) => Math.abs(z) < 10 };
    const road = { crossings: [0, 50, 70, -1], mayCross: () => true };
    const walkers = new Walkers([[0, -60, 0, 60]], open, 1, undefined, road, surface);
    const [w] = walkers.list;
    for (let frame = 0; frame < 120 / DT && !(w.walk && w.road && Math.abs(w.z) < 5); frame++) {
      walkers.update(DT, looking, { x: 90, z: 90 });
    }
    expect(w.road).toBe(true);
    // just inside the edge of the paint, with the player right beside them
    w.dx = 1.35 - (w.x - w.dx);
    walkers.update(DT, looking, { x: 90, z: 90 });
    const x = w.x;
    expect(x).toBeGreaterThan(1.3);
    walkers.update(DT, looking, { x: x - 0.1, z: w.z });
    expect(w.x).toBeGreaterThan(x - 0.03);
  });

  it.each([10.2, 10.6])('gets off a skewed road before turning round at the end of a line, %d m out', (end) => {
    // the line ends just past the kerb, so whoever walks to one side of it is still on the road there
    const surface = { covers: (x: number, z: number) => Math.abs(z - 1.1 * x) < 10 };
    const dt = 1 / 30;
    let t = 0;
    const road = { crossings: [0, 50, 70, -1], mayCross: () => t % 80 < 20 };
    const walkers = new Walkers([[0, -60, 0, end]], open, 12, undefined, road, surface);
    let turns = 0;
    let furthest = 0;
    let unasked = 0;
    for (; t < 600; t += dt) {
      const before = walkers.list.map(({ walk, x, z, dir, crossing }) => ({ walk, x, z, dir, crossing }));
      walkers.update(dt, looking, { x: 90, z: 90 });
      walkers.list.forEach((w, i) => {
        if (!w.walk || !before[i].walk) return;
        furthest = Math.max(furthest, Math.hypot(w.x - before[i].x, w.z - before[i].z));
        if (w.dir === -1 && before[i].dir === 1) {
          turns++;
          expect(surface.covers(before[i].x, before[i].z)).toBe(false);
        }
        if (w.crossing !== -1 && before[i].crossing === -1 && !road.mayCross()) unasked++;
      });
    }
    expect(turns).toBeGreaterThan(5);
    expect(unasked).toBe(0);
    expect(furthest).toBeLessThan(0.3);
  });

  it('waits on the pavement at a skewed kerb, and crosses it within the paint without a jump', () => {
    // a road 20 m wide running at some 40 degrees to the walk, which is on it from 50 m to 70 m along
    const surface = { covers: (x: number, z: number) => Math.abs(z - 0.8 * x) < 10 };
    let may = false;
    const road = { crossings: [0, 50, 70, -1], mayCross: () => may };
    const walkers = new Walkers([[0, -60, 0, 60]], open, 30, undefined, road, surface);
    let onIt = 0;
    let widest = 0;
    let furthest = 0;
    let crossed = 0;
    const run = (seconds: number): void => {
      for (let frame = 0; frame < seconds / DT; frame++) {
        const before = walkers.list.map(({ walk, x, z, road }) => ({ walk, x, z, road }));
        walkers.update(DT, looking, { x: 90, z: 90 });
        walkers.list.forEach((w, i) => {
          if (!w.walk || !before[i].walk) return;
          furthest = Math.max(furthest, Math.hypot(w.x - before[i].x, w.z - before[i].z));
          if (before[i].road && !w.road) crossed++;
          if (!surface.covers(w.x, w.z)) return;
          onIt++;
          expect(w.road).toBe(true);
          widest = Math.max(widest, Math.abs(w.x));
        });
      }
    };
    run(50);
    expect(onIt).toBe(0);
    expect(walkers.list.filter((w) => w.walk && w.waited > 5).length).toBeGreaterThan(3);
    may = true;
    run(90);
    expect(onIt).toBeGreaterThan(0);
    expect(crossed).toBeGreaterThan(10);
    expect(widest).toBeLessThan(1.5);
    expect(furthest).toBeLessThan(0.15);
  });
});

describe('pedestrians and cars', () => {
  const open = new CollisionWorld([], bounds);
  const nobody = { x: 90, z: 90 };
  const looking = { x: 0, z: 0, fx: 1, fz: 0, cosHalf: 0.5 };
  /** Runs both, and returns how long a car stood still at worst, the times one touched somebody and the crossings made. */
  const together = (walk: number[], crossings: number[], count: number): { stood: number; struck: number; crossed: number } => {
    const road = { lanes: [lane([-90, 0, 90, 0])], groups: [], signals: [], pedSignals: [], crossings };
    const traffic = new Traffic(road, [walk], densityFor(road, 5));
    // the road is as wide as the crossings take it to be
    const walkers = new Walkers([walk], open, count, undefined, traffic, { covers: (_, z) => Math.abs(z) < 1.6 });
    const since = new Map<Car, number>();
    let stood = 0;
    let struck = 0;
    let crossed = 0;
    for (let frame = 0; frame < 300 / DT; frame++) {
      const before = walkers.list.map((w) => w.road);
      for (const w of walkers.list) if (w.walk) traffic.person(w.x, w.z);
      traffic.update(DT, frame * DT, looking);
      walkers.update(DT, looking, nobody);
      crossed += walkers.list.filter((w, i) => before[i] && !w.road).length;
      traffic.cars.forEach((car) => {
        since.set(car, car.speed < 0.5 ? (since.get(car) ?? 0) + DT : 0);
        stood = Math.max(stood, since.get(car)!);
        if (car.speed < 0.5) return;
        for (const w of walkers.list) {
          const along = (w.x - car.x) * car.dx + (w.z - car.z) * car.dz;
          const across = (w.z - car.z) * car.dx - (w.x - car.x) * car.dz;
          if (w.walk && Math.abs(along) < car.length / 2 && Math.abs(across) < car.width / 2) struck++;
        }
      });
    }
    return { stood, struck, crossed };
  };

  it('take turns at a crossing without lights, also where it runs aslant', () => {
    for (const x of [0, 25]) {
      const length = Math.hypot(2 * x, 100);
      const half = (1.6 * length) / 100;
      const { stood, struck, crossed } = together([-x, -50, x, 50], [0, length / 2 - half, length / 2 + half, -1], 40);
      expect(struck).toBe(0);
      expect(stood).toBeLessThan(15);
      expect(crossed).toBeGreaterThan(20);
    }
  });

  it('keep apart where a walk runs right beside the road', () => {
    const { stood, struck } = together([-60, 1.9, 60, 1.9], [], 40);
    expect(struck).toBe(0);
    expect(stood).toBeLessThan(20);
  });
});

describe('how many pedestrians there are', () => {
  const open = new CollisionWorld([], { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 });
  // two quarters a kilometre apart, each of parallel walks 200 m long: a busy one at x = 0, a quiet one at x = 1000
  const walks = [0, 1000].flatMap((x) => Array.from({ length: 6 }, (_, i) => [x - 100, i * 8 - 20, x + 100, i * 8 - 20]));
  const busy = walks.map((walk) => (walk[0] < 500 ? 1 : 0.1));
  const around = (walkers: Walkers, x: number): number => {
    const view = { x, z: 0, fx: 1, fz: 0, cosHalf: 0.5 };
    for (let frame = 0; frame < 5 / DT; frame++) walkers.update(DT, view, view);
    return walkers.list.filter((w) => w.walk && Math.abs(w.x - x) < 200).length;
  };

  it('follows from how busy the walks near by are, up to as many as there may be', () => {
    const walkers = new Walkers(walks, open, 300, undefined, undefined, undefined, busy);
    const there = around(walkers, 0);
    expect(there).toBeGreaterThan(250);
    const quiet = around(walkers, 1000);
    expect(quiet).toBeGreaterThan(30);
    expect(quiet).toBeLessThan(there / 3);
    expect(around(walkers, 0)).toBeGreaterThan(250);
    expect(new Walkers(walks, open, 100, undefined, undefined, undefined, busy).list).toHaveLength(100);
  });

  it('is everyone there is where nothing says how busy it is', () => {
    const walkers = new Walkers(walks, open, 100);
    expect(around(walkers, 1000)).toBe(100);
  });

  it('puts more of them on a busy walk than on a quiet one beside it', () => {
    const two = [
      [-100, -10, 100, -10],
      [-100, 10, 100, 10],
    ];
    const walkers = new Walkers(two, open, 200, undefined, undefined, undefined, [1, 0.1]);
    around(walkers, 0);
    const on = (walk: number[]): number => walkers.list.filter((w) => w.walk === walk).length;
    expect(on(two[0])).toBeGreaterThan(3 * on(two[1]));
  });
});

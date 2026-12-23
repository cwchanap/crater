import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { Walkers } from '../src/walkers';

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
    run(80);
    expect(walkers.list.every((w) => w.waited < 61)).toBe(true);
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

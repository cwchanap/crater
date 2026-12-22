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

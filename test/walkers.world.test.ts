/**
 * The crowd and the traffic around every place of the built city, with the player standing by and then running at people:
 * nobody is on the drawn road off a crossing.
 */
import { existsSync, readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { forwardFromYaw } from '../src/math';
import { RoadSurface } from '../src/roadSurface';
import { FLEET, Traffic } from '../src/traffic';
import { Walkers, type Walker } from '../src/walkers';
import type { WorldData } from '../src/world';

const WORLD = 'public/world/world.json';
const DT = 1 / 30;
/** s at each place; the lights run on from one to the next. */
const STAY = 30;
/** As many as main.ts has on a desktop. */
const COUNT = 260;
/** m/s the player runs. */
const RUN = 8;

/** Metres from (x, z) to the stretch of `walk` between `from` and `to` metres along it. */
function distance(walk: number[], from: number, to: number, x: number, z: number): number {
  let along = 0;
  let best = Infinity;
  for (let i = 0; i + 3 < walk.length; i += 2) {
    const [ax, az] = [walk[i], walk[i + 1]];
    const length = Math.hypot(walk[i + 2] - ax, walk[i + 3] - az);
    const ux = (walk[i + 2] - ax) / length;
    const uz = (walk[i + 3] - az) / length;
    const lo = Math.max(from - along, 0);
    const hi = Math.min(to - along, length);
    if (lo <= hi) {
      const s = Math.min(Math.max((x - ax) * ux + (z - az) * uz, lo), hi);
      best = Math.min(best, Math.hypot(x - ax - ux * s, z - az - uz * s));
    }
    along += length;
  }
  return best;
}

describe.skipIf(!existsSync(WORLD))('pedestrians in the built city', () => {
  it('are on the drawn road only on crossings', { timeout: 120_000 }, async () => {
    const data = JSON.parse(readFileSync(WORLD, 'utf8')) as WorldData;
    const { polygons } = JSON.parse(readFileSync('public/world/collision.json', 'utf8')) as { polygons: number[][] };
    const model = readFileSync('public/world/city.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const surface = RoadSurface.of((await loader.parseAsync(new Uint8Array(model).buffer, '')).scene);
    const traffic = new Traffic(data.traffic, FLEET, data.walks);
    const fresh = new Set<number>();
    const collision = new CollisionWorld(polygons, data.bounds);
    const walkers = new Walkers(data.walks, collision, COUNT, (index) => fresh.add(index), traffic, surface);
    const index = new Map(data.walks.map((walk, i) => [walk, i]));
    const crossings = data.walks.map((): [from: number, to: number][] => []);
    const c = data.traffic.crossings;
    for (let k = 0; k < c.length; k += 4) crossings[c[k]].push([c[k + 1], c[k + 2]]);

    let time = 0;
    let onCrossings = 0;
    let shoved = 0;
    let sampled = 0;
    let edging = 0;
    const strays: string[] = [];
    let furthest = 0;
    let fewest = Infinity;
    // the places below ground have a crowd of their own, away from any road
    for (const { id, spawn } of data.landmarks.filter((l) => l.sheet === undefined)) {
      const [x, z, yaw] = spawn;
      const [fx, fz] = forwardFromYaw(yaw);
      const view = { x, z, fx, fz, cosHalf: 0.5 };
      walkers.reset();
      let chased: Walker | undefined;
      for (let frame = 0; frame < STAY / DT; frame++) {
        time += DT;
        // for the second half the player runs at people out on a crossing, or waiting at one, and keeps at them
        if (frame >= STAY / DT / 2) {
          if (frame % 90 === 0 || !chased?.walk || (!chased.road && !chased.waited)) {
            const near = walkers.list.filter((w) => w.walk && (w.road || w.waited > 0) && Math.hypot(w.x - view.x, w.z - view.z) < 40);
            const out = near.filter((w) => w.road);
            const among = out.length ? out : near;
            chased = among[Math.floor(frame / 90) % among.length];
          }
          if (chased) {
            const gap = Math.hypot(chased.x - view.x, chased.z - view.z);
            const step = Math.min((RUN * DT) / (gap || 1), 1);
            view.x += (chased.x - view.x) * step;
            view.z += (chased.z - view.z) * step;
          }
        }
        for (const w of walkers.list) if (w.walk) traffic.person(w.x, w.z);
        traffic.person(view.x, view.z);
        traffic.update(DT, time, view);
        const before = walkers.list.map((w) => [w.x, w.z]);
        fresh.clear();
        walkers.update(DT, view, view);
        walkers.list.forEach((w, i) => {
          if (!w.walk) return;
          if (frame && !fresh.has(i)) furthest = Math.max(furthest, Math.hypot(w.x - before[i][0], w.z - before[i][1]));
          const pushed = Math.hypot(w.x - view.x, w.z - view.z) < 0.8;
          if (!surface.covers(w.x, w.z)) {
            if (w.road || pushed || frame % 15) return;
            sampled++;
            if ([0, 1, 2, 3].some((k) => surface.covers(w.x + 0.2 * Math.cos((k * Math.PI) / 2), w.z + 0.2 * Math.sin((k * Math.PI) / 2))))
              edging++;
            return;
          }
          if (pushed) shoved++;
          // the paint, 3.6 m wide, or as far as the player may shove them, and a little past either end of it where the
          // kerb is askew
          const walk = w.walk;
          if (crossings[index.get(walk)!].some(([from, to]) => distance(walk, from - 2, to + 3.5, w.x, w.z) < (pushed ? 2.01 : 1.8)))
            onCrossings++;
          else strays.push(`${id}: ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`);
        });
      }
      fewest = Math.min(fewest, walkers.list.filter((w) => w.walk && Math.hypot(w.x - x, w.z - z) < 60).length);
    }
    expect([strays.length, ...strays.slice(0, 5)]).toEqual([0]);
    // they do cross, and no place is left empty
    expect(onCrossings).toBeGreaterThan(1000);
    expect(shoved).toBeGreaterThan(200);
    // hardly anyone walks along with a foot over the kerb
    expect(edging / sampled).toBeLessThan(0.01);
    // nobody jumps: the most that moves them in one step is a stride with a shove, a step back off a kerb and one in from
    // it, or a wall pushing back
    expect(furthest).toBeLessThan(0.6);
    expect(fewest).toBeGreaterThan(20);
  });
});

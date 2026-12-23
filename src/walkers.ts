/** The pedestrians as plain numbers: where they appear on the walk lines and how they move. crowd.ts draws them. */
import type { CollisionWorld, Point } from './collision';
import { angleDelta, clamp, damp, mulberry32, yawFromDirection } from './math';

const RANGE = 125;
/** Room between people where they appear, on open pavement and in the narrowest alleys. */
const SPACING = 2.8;
const ALLEY_SPACING = 6;
/** Walkers who drift closer than this step apart. */
const ELBOW_ROOM = 1.3;
/** How fast (per second) someone who has strayed into a wall returns to their line. */
const RETREAT = 5;
/** m short of a carriageway where people wait, and how briskly they cross it. */
const KERB = 0.5;
const BRISK = 1.5;
/** How fast (m/s) someone jostled over a kerb steps back, and someone off the pavement hurries back onto it. */
const STEP_BACK = 4;
const HURRY = 2;
/** m that people go out of their way round a car. */
const DETOUR = 4;
/** s at a kerb after which someone gives up and turns back. */
const GIVE_UP = 60;

/** Where walk lines run over carriageways, and whether one may set off over them: traffic.ts is one. */
export interface Road {
  /** walk, from, to (metres along the walk), light group: four numbers each */
  crossings: readonly number[];
  mayCross(crossing: number, duration: number): boolean;
  /** Whether a car is in the way at (x, z). For one that stands still, `aside` is set to the way round its nose. */
  inWay?(x: number, z: number, aside?: Point): boolean;
  /** Whether (x, z) is where cars drive, for those who have no business there. */
  onLane?(x: number, z: number): boolean;
}

/** A walk's points measured along it, and the carriageways it runs over. */
interface Line {
  along: number[];
  spans: { id: number; from: number; to: number }[];
}

export interface Walker {
  /** Null while there is nowhere uncrowded to put them. */
  walk: number[] | null;
  line: Line;
  /** Point index the current segment starts at, and which way along the line we go. */
  at: number;
  dir: 1 | -1;
  s: number;
  speed: number;
  side: number;
  x: number;
  z: number;
  yaw: number;
  phase: number;
  pace: number;
  /** Displacement from stepping around the player and each other. */
  dx: number;
  dz: number;
  /** Height relative to the model, and metres walked per gait cycle. */
  size: number;
  stride: number;
  /** The crossing they have set out on (-1: none), whether that has them on the road, and s waited at a kerb. */
  crossing: number;
  road: boolean;
  waited: number;
}

interface SpawnPoint {
  walk: number[];
  line: Line;
  at: number;
  /** Metres along the segment. */
  s: number;
  x: number;
  z: number;
  /** 0 in a narrow alley .. 1 on open pavement. */
  room: number;
}

export interface Viewer {
  x: number;
  z: number;
  /** Horizontal view direction and the cosine of half the field of view, to spawn unseen. */
  fx: number;
  fz: number;
  cosHalf: number;
}

/** The segment of `walk` from point index `at` towards `dir`: its start, unit direction and length. */
function segment(walk: number[], at: number, dir: 1 | -1): { ax: number; az: number; ux: number; uz: number; length: number } {
  const ax = walk[at];
  const az = walk[at + 1];
  const dx = walk[at + 2 * dir] - ax;
  const dz = walk[at + 2 * dir + 1] - az;
  const length = Math.hypot(dx, dz);
  return { ax, az, ux: length > 0 ? dx / length : 0, uz: length > 0 ? dz / length : 1, length };
}

/** What keeps walkers where they belong. */
export type Obstacles = Pick<CollisionWorld, 'isInside' | 'raycast'>;

/** How open a walk line is at (x, z) heading (ux, uz), from the walls on either side. */
function openness(collision: Obstacles, x: number, z: number, ux: number, uz: number): number {
  const probe = 5;
  const wall = (side: number): number => probe * collision.raycast(x, 1, z, x + uz * side, 1, z - ux * side);
  return clamp((wall(probe) + wall(-probe) - 3) / 5, 0, 1);
}

/** Recycled as the player moves, so there are always some around. */
export class Walkers {
  readonly list: Walker[] = [];
  private readonly points: SpawnPoint[] = [];
  private nearby: SpawnPoint[] = [];
  private nearbyFrom = { x: Infinity, z: Infinity };
  private readonly random = mulberry32(2024);
  private populated = false;
  private readonly boundsOf: (walk: number[]) => Obstacles;
  private readonly aside: Point = { x: 0, z: 0 };

  /**
   * `collision` may differ from line to line, as between the levels of the station. `onSpawn` is told the index of
   * whoever has just appeared.
   */
  constructor(
    walks: readonly number[][],
    collision: Obstacles | ((walk: number[]) => Obstacles),
    count: number,
    private readonly onSpawn: (index: number) => void = () => {},
    private readonly road: Road = { crossings: [], mayCross: () => true },
  ) {
    this.boundsOf = typeof collision === 'function' ? collision : () => collision;
    const lines: Line[] = walks.map(() => ({ along: [0], spans: [] }));
    const c = road.crossings;
    for (let k = 0; k + 3 < c.length; k += 4) lines[c[k]]?.spans.push({ id: k / 4, from: c[k + 1], to: c[k + 2] });
    for (const [index, walk] of walks.entries()) {
      const line = lines[index];
      const bounds = this.boundsOf(walk);
      for (let at = 0; at + 3 < walk.length; at += 2) {
        const length = Math.hypot(walk[at + 2] - walk[at], walk[at + 3] - walk[at + 1]);
        const ux = (walk[at + 2] - walk[at]) / length;
        const uz = (walk[at + 3] - walk[at + 1]) / length;
        const before = line.along[at / 2];
        line.along.push(before + length);
        for (let s = 0; s < length; s += 2.5) {
          // nobody appears in the road
          if (line.spans.some((span) => before + s > span.from - 2 * KERB && before + s < span.to + 2 * KERB)) continue;
          const x = walk[at] + ux * s;
          const z = walk[at + 1] + uz * s;
          this.points.push({ walk, line, at, s, x, z, room: openness(bounds, x, z, ux, uz) });
        }
      }
    }

    if (this.points.length) {
      for (let i = 0; i < count; i++) {
        this.list.push({
          walk: null,
          line: lines[0],
          at: 0,
          dir: 1,
          s: 0,
          speed: 1.2,
          side: 0,
          x: 0,
          z: 0,
          yaw: 0,
          phase: 0,
          pace: 1,
          dx: 0,
          dz: 0,
          size: 1,
          stride: 1.35,
          crossing: -1,
          road: false,
          waited: 0,
        });
      }
    }
  }

  /** Forget everyone, so the next update fills the streets around the new position. */
  reset(): void {
    this.populated = false;
  }

  private spawn(w: Walker, index: number, view: Viewer, anywhere: boolean): void {
    const list = this.nearby;
    w.walk = null;
    for (let attempt = 0; list.length && attempt < 14; attempt++) {
      const p = list[Math.floor(this.random() * list.length)];
      const distance = Math.hypot(p.x - view.x, p.z - view.z);
      // favour the neighbourhood of the player so the street feels busy, but keep alleys quiet
      if (this.random() > (0.15 + 0.85 * p.room) / (1 + distance / 35)) continue;
      if (distance < 6) continue;
      const ahead = ((p.x - view.x) * view.fx + (p.z - view.z) * view.fz) / distance;
      // the opening view is left clear; later on nobody appears where they would be seen to
      if (anywhere ? distance < 14 && ahead > view.cosHalf : distance <= 75 && (distance <= 12 || ahead >= view.cosHalf)) continue;
      const dir = this.random() < 0.5 ? 1 : -1;
      const side = (this.random() - 0.5) * 2.6 * p.room;
      const dx = p.walk[p.at + 2] - p.walk[p.at];
      const dz = p.walk[p.at + 3] - p.walk[p.at + 1];
      const length = Math.hypot(dx, dz);
      const x = p.x + ((dz * dir) / length) * side;
      const z = p.z - ((dx * dir) / length) * side;
      if (this.road.onLane?.(x, z)) continue;
      const spacing = ALLEY_SPACING + (SPACING - ALLEY_SPACING) * p.room;
      if (this.list.some((other) => other.walk && Math.hypot(other.x - x, other.z - z) < spacing)) continue;

      w.walk = p.walk;
      w.line = p.line;
      w.crossing = -1;
      w.road = false;
      w.waited = 0;
      w.dir = dir;
      w.at = dir === 1 ? p.at : p.at + 2;
      w.s = dir === 1 ? p.s : length - p.s;
      w.x = x;
      w.z = z;
      w.side = side;
      w.speed = 0.75 + this.random() * 0.9;
      w.size = 0.9 + this.random() * 0.17;
      w.stride = w.size * (1.2 + this.random() * 0.3);
      w.phase = this.random() * Math.PI * 2;
      w.dx = w.dz = 0;
      w.pace = 1;
      w.yaw = NaN;
      this.onSpawn(index);
      return;
    }
  }

  /**
   * Takes `step` metres or as far as the kerb, where one waits for leave to cross. Sets `road` from kerb to kerb and
   * returns the metres to the next kerb not yet left, Infinity if there is none.
   */
  private heed(w: Walker, step: number, speed: number): number {
    const here = w.line.along[w.at / 2] + w.dir * w.s;
    let kerb = Infinity;
    w.road = false;
    for (const span of w.line.spans) {
      const ahead = ((w.dir === 1 ? span.from - KERB : span.to + KERB) - here) * w.dir;
      const left = ahead + span.to - span.from + 2 * KERB;
      if (left <= 0) continue;
      // well past the kerb, one is out there already and had better get across
      if (ahead <= step + 0.05 && w.crossing !== span.id && (ahead < -KERB || this.road.mayCross(span.id, left / speed))) {
        w.crossing = span.id;
      }
      if (w.crossing === span.id) w.road = true;
      else kerb = Math.min(kerb, Math.max(ahead, 0));
    }
    if (!w.road) w.crossing = -1;
    return kerb;
  }

  /** Advances one walker along `walk`, stepping round the player. */
  private advance(w: Walker, walk: number[], dt: number, player: Point): void {
    let on = segment(walk, w.at, w.dir);
    const speed = w.road ? Math.max(w.speed, BRISK) : w.speed;
    let step = speed * w.pace * dt;
    let kerb = this.heed(w, step, Math.max(w.speed, BRISK));
    // out on the road, nobody walks into a car or out in front of one
    const { road, aside } = this;
    aside.x = aside.z = 0;
    const held = w.road && !!road.inWay?.(w.x + on.ux * 0.5, w.z + on.uz * 0.5, aside) && !road.inWay(w.x, w.z);
    if (held && Math.hypot(w.dx, w.dz) < DETOUR) {
      // a car that has stopped may be waiting for them: they go round in front of it rather than wait for each other
      w.dx += aside.x * BRISK * dt;
      w.dz += aside.z * BRISK * dt;
    }
    const waiting = held || kerb <= step + 0.05;
    step = held ? 0 : Math.min(step, kerb);
    w.waited = waiting ? w.waited + dt : 0;
    if (w.waited > GIVE_UP) {
      w.at += 2 * w.dir;
      w.s = on.length - w.s;
      w.dir = w.dir === 1 ? -1 : 1;
      w.side = -w.side;
      w.waited = 0;
      on = segment(walk, w.at, w.dir);
      kerb = this.heed(w, 0, BRISK);
    }
    w.s += step;
    if (w.s > on.length) {
      w.s -= on.length;
      // where the offset to the side pointed, to reach the next segment without a jump
      const ox = on.uz * w.side;
      const oz = -on.ux * w.side;
      w.at += 2 * w.dir;
      // turning round at the end of the line, stay on the same side of the street
      if (w.at + 2 * w.dir < 0 || w.at + 2 * w.dir + 1 >= walk.length) {
        w.dir = w.dir === 1 ? -1 : 1;
        w.side = -w.side;
      }
      on = segment(walk, w.at, w.dir);
      w.s = Math.min(w.s, on.length);
      // dx and dz ease back to nothing
      w.dx += ox - on.uz * w.side;
      w.dz += oz + on.ux * w.side;
    }
    const { ax, az, ux, uz } = on;
    let x = ax + ux * w.s + uz * w.side + w.dx;
    let z = az + uz * w.s - ux * w.side + w.dz;

    // jostled from behind or not, nobody is pushed over a kerb
    const over = Math.min(w.dx * ux + w.dz * uz - (kerb - step), STEP_BACK * dt);
    if (over > 0) {
      w.dx -= ux * over;
      w.dz -= uz * over;
      x -= ux * over;
      z -= uz * over;
    }

    // step round the player on whichever side they are already on, without stopping
    const rx = x - player.x;
    const rz = z - player.z;
    const gap = Math.hypot(rx, rz);
    let pace = 1;
    if (gap < 2.4 && rx * ux + rz * uz < 0.5) {
      const across = rx * uz - rz * ux;
      const short = 0.9 - Math.abs(across);
      if (short > 0) {
        const step = (across < 0 ? -1 : 1) * Math.min(short, dt * 1.6);
        w.dx += uz * step;
        w.dz -= ux * step;
        if (gap < 1.4) pace = 0.6;
      }
    } else if (gap > 1.6 && !waiting) {
      w.dx = damp(w.dx, 0, 0.8, dt);
      w.dz = damp(w.dz, 0, 0.8, dt);
    }
    // and never overlap them
    if (gap < 0.7) {
      const push = (0.7 - gap) / Math.max(gap, 0.05);
      w.dx += rx * push;
      w.dz += rz * push;
    }
    // standing at a kerb, and no dawdling on the road
    w.pace = damp(w.pace, waiting ? 0 : w.road ? 1 : pace, 8, dt);
    // nor jostled into a car
    if (w.road && road.inWay?.(x, z) && !road.inWay(w.x, w.z)) {
      w.dx += w.x - x;
      w.dz += w.z - z;
      x = w.x;
      z = w.z;
    }
    // nobody stays in a wall, or strays off the pavement: close in on the line, fast but not in one jump
    const walled = this.boundsOf(walk).isInside(x, z);
    const off = Math.hypot(w.dx, w.dz) + Math.abs(w.side);
    if (off > 0 && (walled || (!w.road && road.onLane?.(x, z)))) {
      const keep = Math.max(Math.exp(-RETREAT * dt), walled ? 0 : 1 - (HURRY * dt) / off);
      w.side *= keep;
      w.dx *= keep;
      w.dz *= keep;
      x = ax + ux * w.s + uz * w.side + w.dx;
      z = az + uz * w.s - ux * w.side + w.dz;
    }
    const moved = Math.hypot(x - w.x, z - w.z);
    // face the way they really go, so that easing past somebody is a step to the side and not a slide
    const heading = !waiting && moved > 0.3 * dt ? yawFromDirection(x - w.x, z - w.z) : yawFromDirection(ux, uz);
    w.x = x;
    w.z = z;
    w.phase += (Math.min(moved, 3 * dt) / w.stride) * Math.PI * 2;
    w.yaw = Number.isNaN(w.yaw) ? heading : w.yaw + angleDelta(w.yaw, heading) * (1 - Math.exp(-6 * dt));
  }

  /** Those who have drifted together ease apart, so the crowd does not collect into knots. */
  private separate(dt: number): void {
    const step = dt * 0.8;
    for (let i = 0; i < this.list.length; i++) {
      const a = this.list[i];
      if (!a.walk) continue;
      for (let j = i + 1; j < this.list.length; j++) {
        const b = this.list[j];
        const x = b.x - a.x;
        const z = b.z - a.z;
        if (!b.walk || Math.abs(x) >= ELBOW_ROOM || Math.abs(z) >= ELBOW_ROOM) continue;
        const gap = Math.hypot(x, z);
        if (gap >= ELBOW_ROOM) continue;
        // away from each other, and a little round, so people meeting head on can get past
        const nx = gap > 1e-3 ? x / gap : 1;
        const nz = gap > 1e-3 ? z / gap : 0;
        const px = (nx - nz) * step;
        const pz = (nz + nx) * step;
        a.dx -= px;
        a.dz -= pz;
        b.dx += px;
        b.dz += pz;
      }
    }
  }

  update(dt: number, view: Viewer, player: Point): void {
    if (Math.hypot(view.x - this.nearbyFrom.x, view.z - this.nearbyFrom.z) > 15) {
      this.nearbyFrom = { x: view.x, z: view.z };
      this.nearby = this.points.filter((p) => Math.hypot(p.x - view.x, p.z - view.z) < RANGE - 15);
    }
    const anywhere = !this.populated;
    if (anywhere) for (const w of this.list) w.walk = null;

    this.list.forEach((w, index) => {
      // those left without a place try again about once a second
      const gone = w.walk ? Math.hypot(w.x - view.x, w.z - view.z) > RANGE : this.random() < dt;
      if (anywhere || gone) this.spawn(w, index, view, anywhere);
      if (w.walk) this.advance(w, w.walk, dt, player);
    });
    this.separate(dt);
    this.populated = true;
  }
}

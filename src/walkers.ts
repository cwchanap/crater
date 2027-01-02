/** The pedestrians as plain numbers: where they appear on the walk lines and how they move. crowd.ts draws them. */
import type { CollisionWorld, Point } from './collision';
import { angleDelta, cellKey, clamp, damp, mulberry32, yawFromDirection } from './math';
import type { RoadSurface } from './roadSurface';

const RANGE = 125;
/** m: the cells the places where people appear are filed under. */
const BLOCK = 100;
/** People around the player for each metre of walk line near by, on lines as busy as they get. */
const PER_METRE = 0.45;
/** Room between people where they appear, on open pavement and in the narrowest alleys, and how much less where busy. */
const SPACING = 2.8;
const ALLEY_SPACING = 6;
const CRUSH = 0.4;
/** Walkers who drift closer than this step apart. */
const ELBOW_ROOM = 1.3;
const SHOULDERS = 0.6;
/** How fast (per second) someone who has strayed into a wall returns to their line. */
const RETREAT = 5;
/** m short of a crossing where people wait, and how briskly they cross it. */
const KERB = 0.5;
const BRISK = 1.5;
/** m to either side of the walk line that the paint of a crossing reaches, less a shoulder. */
const PAINT = 1.4;
/** How fast (m/s) someone jostled over a kerb or off the paint steps back. */
const STEP_BACK = 4;
/** How fast (m/s) the player, who runs more slowly than this, can shove someone. */
const SHOVE = 10;
/** m that anyone is shoved, or goes out of their way round a car, from where their line has got them: at most. */
const ADRIFT = 2;
/** m that anyone who can stand where they are is moved in one frame to keep them off the road: at most. */
const LEAP = 0.3;
/** Half the width of someone, whom only a step in from the kerb keeps clear of the road, and how fast (m/s) they take it. */
const SHOULDER = 0.25;
const EASE_IN = 0.8;
/** s at a kerb after which someone gives up and turns back: longer than any lights keep them. */
const GIVE_UP = 120;

/** Where walk lines run over carriageways, and whether one may set off over them: traffic.ts is one. */
export interface Road {
  /** walk, from, to (metres along the walk), light group: four numbers each */
  crossings: readonly number[];
  mayCross(crossing: number, duration: number): boolean;
  /** Whether a car is in the way at (x, z). For one that stands still, `aside` is set to the way round its nose. */
  inWay?(x: number, z: number, aside?: Point): boolean;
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
  /** Past the far kerb of it, but, askew as it may be, still on the road. */
  late: boolean;
}

interface SpawnPoint {
  walk: number[];
  line: Line;
  at: number;
  /** Metres along the segment. */
  s: number;
  x: number;
  z: number;
  /** 0 .. 1: how busy the walk is. */
  busy: number;
  /** 0 in a narrow alley .. 1 on open pavement; -1 until someone wants to know. */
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

/** Sends `w` back the way they came along their segment, `length` m long, from where they are and on the same side of it. */
function turnRound(w: Walker, length: number): void {
  w.at += 2 * w.dir;
  w.s = length - w.s;
  w.dir = w.dir === 1 ? -1 : 1;
  w.side = -w.side;
}

/** What keeps walkers where they belong. */
export type Obstacles = Pick<CollisionWorld, 'isInside' | 'raycast'>;

/** How open a walk line is at (x, z) heading (ux, uz), from the walls on either side. */
function openness(collision: Obstacles, x: number, z: number, ux: number, uz: number): number {
  const probe = 5;
  const wall = (side: number): number => probe * collision.raycast(x, 1, z, x + uz * side, 1, z - ux * side);
  return clamp((wall(probe) + wall(-probe) - 3) / 5, 0, 1);
}

/** Recycled as the player moves, so that there are always as many around as the streets there ask for. */
export class Walkers {
  readonly list: Walker[] = [];
  private readonly lines: Line[];
  /** Of each block of the city the pieces of walks in it: the number of the walk and the index of the point they start at, in turn. */
  private readonly blocks = new Map<number, number[]>();
  /** The places in the blocks within reach. Those of the whole city would be over a million. */
  private places = new Map<number, SpawnPoint[]>();
  private nearby: SpawnPoint[] = [];
  private nearbyFrom = { x: Infinity, z: Infinity };
  /** How many the walks near by ask for, and how busy the busiest of those is. */
  private wanted = 0;
  private busiest = 0;
  private readonly random = mulberry32(2024);
  private populated = false;
  private readonly boundsOf: (walk: number[]) => Obstacles;
  private readonly aside: Point = { x: 0, z: 0 };

  /**
   * `collision` may differ from line to line, as between the levels of the station. `onSpawn` is told the index of
   * whoever has just appeared. Nobody is on the drawn road, `surface`, except on one of the crossings of `road`. There
   * are at most `count` people: all of them everywhere without `busy` (0 .. 1 for each walk), else as many as the walks
   * near by ask for.
   */
  constructor(
    private readonly walks: readonly number[][],
    collision: Obstacles | ((walk: number[]) => Obstacles),
    count: number,
    private readonly onSpawn: (index: number) => void = () => {},
    private readonly road: Road = { crossings: [], mayCross: () => true },
    private readonly surface: Pick<RoadSurface, 'covers'> = { covers: () => false },
    private readonly busy?: readonly number[],
  ) {
    this.boundsOf = typeof collision === 'function' ? collision : () => collision;
    const lines: Line[] = walks.map(() => ({ along: [0], spans: [] }));
    this.lines = lines;
    const c = road.crossings;
    for (let k = 0; k + 3 < c.length; k += 4) lines[c[k]]?.spans.push({ id: k / 4, from: c[k + 1], to: c[k + 2] });
    for (const [index, walk] of walks.entries()) {
      const { along } = lines[index];
      for (let at = 0; at + 3 < walk.length; at += 2) {
        along.push(along[at / 2] + Math.hypot(walk[at + 2] - walk[at], walk[at + 3] - walk[at + 1]));
        let last = NaN;
        this.alongPiece(index, at, (_, x, z) => {
          const key = cellKey(Math.floor(x / BLOCK), Math.floor(z / BLOCK));
          if (key === last) return;
          last = key;
          const block = this.blocks.get(key);
          if (block) block.push(index, at);
          else this.blocks.set(key, [index, at]);
        });
      }
    }

    if (this.blocks.size) {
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
          late: false,
        });
      }
    }
  }

  /** Every 2.5 m of a piece of a walk where somebody may appear: s along it and where that is. */
  private alongPiece(index: number, at: number, visit: (s: number, x: number, z: number) => void): void {
    const { along, spans } = this.lines[index];
    const { ax, az, ux, uz, length } = segment(this.walks[index], at, 1);
    const before = along[at / 2];
    for (let s = 0; s < length; s += 2.5) {
      // nobody appears in the road
      if (spans.some((span) => before + s > span.from - 2 * KERB && before + s < span.to + 2 * KERB)) continue;
      visit(s, ax + ux * s, az + uz * s);
    }
  }

  private placesIn(key: number): SpawnPoint[] {
    const places: SpawnPoint[] = [];
    const block = this.blocks.get(key) ?? [];
    for (let k = 0; k < block.length; k += 2) {
      const [index, at] = [block[k], block[k + 1]];
      this.alongPiece(index, at, (s, x, z) => {
        if (cellKey(Math.floor(x / BLOCK), Math.floor(z / BLOCK)) !== key) return;
        places.push({ walk: this.walks[index], line: this.lines[index], at, s, x, z, busy: this.busy?.[index] ?? 1, room: -1 });
      });
    }
    return places;
  }

  /** Gathers the places within reach of (x, z), and how many people they ask for. */
  private lookAround(x: number, z: number): void {
    const reach = RANGE - 15;
    this.nearbyFrom = { x, z };
    this.nearby = [];
    const places = new Map<number, SpawnPoint[]>();
    for (let i = Math.floor((x - reach) / BLOCK); i <= Math.floor((x + reach) / BLOCK); i++) {
      for (let j = Math.floor((z - reach) / BLOCK); j <= Math.floor((z + reach) / BLOCK); j++) {
        const key = cellKey(i, j);
        const block = this.places.get(key) ?? this.placesIn(key);
        places.set(key, block);
        for (const p of block) if (Math.hypot(p.x - x, p.z - z) < reach) this.nearby.push(p);
      }
    }
    this.places = places;
    this.busiest = this.nearby.reduce((most, p) => Math.max(most, p.busy), 0);
    // each place stands for 2.5 m of its walk
    const metres = this.nearby.reduce((sum, p) => sum + 2.5 * p.busy, 0);
    this.wanted = this.busy ? Math.min(this.list.length, Math.round(PER_METRE * metres)) : this.list.length;
  }

  /** Whether someone at (ox, oz) from (x, z) on their line has a foot over the kerb on that side. */
  private overKerb(x: number, z: number, ox: number, oz: number): boolean {
    const out = 1 + SHOULDER / Math.max(Math.hypot(ox, oz), 0.01);
    return this.surface.covers(x + ox, z + oz) || this.surface.covers(x + ox * out, z + oz * out);
  }

  /** Forget everyone, so the next update fills the streets around the new position. */
  reset(): void {
    this.populated = false;
  }

  private roomAt(p: SpawnPoint): number {
    if (p.room < 0) {
      const { ux, uz } = segment(p.walk, p.at, 1);
      p.room = openness(this.boundsOf(p.walk), p.x, p.z, ux, uz);
    }
    return p.room;
  }

  /** Puts `w` somewhere near by, if there is a free spot. */
  private spawn(w: Walker, index: number, view: Viewer, anywhere: boolean): boolean {
    const list = this.nearby;
    for (let attempt = 0; list.length && attempt < 14; attempt++) {
      const p = list[Math.floor(this.random() * list.length)];
      // more of them on the busier walks
      if (this.random() * this.busiest > p.busy) continue;
      const distance = Math.hypot(p.x - view.x, p.z - view.z);
      if (distance < 6 || this.surface.covers(p.x, p.z)) continue;
      const room = this.roomAt(p);
      // favour the neighbourhood of the player so the street feels busy, but keep alleys quiet
      if (this.random() > (0.15 + 0.85 * room) / (1 + distance / 35)) continue;
      const ahead = ((p.x - view.x) * view.fx + (p.z - view.z) * view.fz) / distance;
      // the opening view is left clear; later on nobody appears where they would be seen to
      if (anywhere ? distance < 14 && ahead > view.cosHalf : distance <= 75 && (distance <= 12 || ahead >= view.cosHalf)) continue;
      const dir = this.random() < 0.5 ? 1 : -1;
      let side = (this.random() - 0.5) * 2.6 * room;
      const dx = p.walk[p.at + 2] - p.walk[p.at];
      const dz = p.walk[p.at + 3] - p.walk[p.at + 1];
      const length = Math.hypot(dx, dz);
      const nx = (dz * dir) / length;
      const nz = (-dx * dir) / length;
      // off to one side of the line, but not in the road: to the other side then, or on the line itself
      if (this.overKerb(p.x, p.z, nx * side, nz * side)) {
        side = this.overKerb(p.x, p.z, -nx * side, -nz * side) ? 0 : -side;
      }
      const x = p.x + nx * side;
      const z = p.z + nz * side;
      const crush = this.busy ? 1 - CRUSH * p.busy : 1;
      const spacing = (ALLEY_SPACING + (SPACING - ALLEY_SPACING) * room) * crush;
      if (this.list.some((other) => other.walk && Math.hypot(other.x - x, other.z - z) < spacing)) continue;

      w.walk = p.walk;
      w.line = p.line;
      w.crossing = -1;
      w.road = w.late = false;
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
      return true;
    }
    return false;
  }

  /**
   * Takes `step` metres or as far as the kerb, where one waits for leave to cross. Sets `road` from kerb to kerb and
   * returns the metres to the next kerb not yet left, Infinity if there is none.
   */
  private heed(w: Walker, step: number, speed: number): number {
    const here = w.line.along[w.at / 2] + w.dir * w.s;
    let kerb = Infinity;
    w.road = w.late = false;
    for (const span of w.line.spans) {
      const ahead = ((w.dir === 1 ? span.from - KERB : span.to + KERB) - here) * w.dir;
      const left = ahead + span.to - span.from + 2 * KERB;
      if (left <= 0) {
        if (w.crossing === span.id && this.surface.covers(w.x, w.z)) w.road = w.late = true;
        continue;
      }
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
    if (held) {
      // a car that has stopped may be waiting for them: they go round in front of it rather than wait for each other
      w.dx += aside.x * BRISK * dt;
      w.dz += aside.z * BRISK * dt;
    }
    const waiting = held || kerb <= step + 0.05;
    step = held ? 0 : Math.min(step, kerb);
    w.waited = waiting ? w.waited + dt : 0;
    if (w.waited > GIVE_UP) {
      turnRound(w, on.length);
      w.waited = 0;
      on = segment(walk, w.at, w.dir);
      kerb = this.heed(w, 0, BRISK);
    }
    w.s += step;
    const end = w.at + 2 * w.dir;
    const last = end + 2 * w.dir < 0 || end + 2 * w.dir >= walk.length;
    if (w.s > on.length && last && w.road && this.surface.covers(w.x, w.z) && !this.surface.covers(walk[end], walk[end + 1])) {
      // the line ends behind a kerb that runs aslant and they, off to one side, are still on the road: they draw in to
      // the line first, and only then turn round
      w.s = on.length;
      w.late = true;
    } else if (w.s > on.length) {
      w.s -= on.length;
      // where the offset to the side pointed, to reach the next segment without a jump
      const ox = on.uz * w.side;
      const oz = -on.ux * w.side;
      w.at = end;
      // turning round at the end of the line, stay on the same side of the street
      if (last) {
        w.dir = w.dir === 1 ? -1 : 1;
        w.side = -w.side;
        // the line may end right behind a crossing, and going back over it takes leave again
        w.crossing = -1;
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
    // however long they are shoved or go round something, they stay near their line, and so near any crossing they
    // are on; where the line has turned and left them further out, they come back a step at a time
    const limit = Math.max(ADRIFT, Math.hypot(uz * w.side + w.dx, w.dz - ux * w.side) - STEP_BACK * dt);
    // and never overlap them: someone who had no room to get out of the way is not flung out once there is some
    if (gap < 0.7) {
      const push = Math.min(0.7 - gap, SHOVE * dt) / Math.max(gap, 0.05);
      w.dx += rx * push;
      w.dz += rz * push;
    }
    const adrift = Math.hypot(uz * w.side + w.dx, w.dz - ux * w.side);
    if (adrift > limit) {
      const back = 1 - limit / adrift;
      w.dx -= (uz * w.side + w.dx) * back;
      w.dz -= (w.dz - ux * w.side) * back;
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
    const cx = ax + ux * w.s;
    const cz = az + uz * w.s;
    // what follows moves them from where they are now: a shove from this frame shows from the next one on.
    // nobody stays in a wall: close in on the line, fast but not in one jump, and all the less if shoved that way
    if (this.boundsOf(walk).isInside(x, z)) {
      const nearer = Math.hypot(w.x - cx, w.z - cz) * Math.exp(-RETREAT * dt);
      const keep = Math.min(nearer / Math.max(Math.hypot(x - cx, z - cz), 0.01), 1);
      w.side *= keep;
      w.dx *= keep;
      w.dz *= keep;
      x = cx + (x - cx) * keep;
      z = cz + (z - cz) * keep;
    }
    // nor walks along with a foot over the kerb
    const off = Math.hypot(x - cx, z - cz);
    if (!w.road && off > 0.01 && this.overKerb(cx, cz, x - cx, z - cz)) {
      const keep = Math.max(1 - (EASE_IN * dt) / off, 0);
      w.side *= keep;
      w.dx *= keep;
      w.dz *= keep;
      x = cx + (x - cx) * keep;
      z = cz + (z - cz) * keep;
    }
    // over a crossing they keep to the paint, and draw in to their line where the far kerb leaves them in the road
    const across = (x - cx) * uz - (z - cz) * ux;
    const width = w.late ? 0 : PAINT;
    if (w.road && Math.abs(across) > width) {
      const back = Math.sign(across) * Math.min(Math.abs(across) - width, STEP_BACK * dt);
      w.dx -= uz * back;
      w.dz += ux * back;
      x -= uz * back;
      z += ux * back;
    }
    // where they would be on the road they have no business on, whatever pushed them is dropped: they carry on as they
    // were, drawing in to their line (which keeps off it) as far as need be
    // the paint, or, for one out there whom a turn of the line has left beside it, a step nearer to it than they are
    const reach = this.surface.covers(w.x, w.z) ? Math.max(PAINT, Math.abs((w.x - cx) * uz - (w.z - cz) * ux) - STEP_BACK * dt) : PAINT;
    const allowed = (px: number, pz: number): boolean =>
      !this.surface.covers(px, pz) || (w.road && Math.abs((px - cx) * uz - (pz - cz) * ux) <= reach);
    if (!allowed(x, z)) {
      const ox = w.x + ux * step - cx;
      const oz = w.z + uz * step - cz;
      let keep = 1;
      if (!allowed(cx + ox, cz + oz)) {
        keep = 0;
        for (let half = 0.5; half > 0.01; half /= 2) if (allowed(cx + ox * (keep + half), cz + oz * (keep + half))) keep += half;
      }
      if (Math.hypot(cx + ox * keep - w.x, cz + oz * keep - w.z) > LEAP && allowed(w.x, w.z)) {
        // a corner of the road lies between them and their line: they stop short of it and go back
        x = w.x;
        z = w.z;
        w.dx = x - cx - uz * w.side;
        w.dz = z - cz + ux * w.side;
        turnRound(w, on.length);
      } else {
        w.dx = (ox - uz * w.side) * keep;
        w.dz = (oz + ux * w.side) * keep;
        w.side *= keep;
        x = cx + ox * keep;
        z = cz + oz * keep;
      }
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
        // faster where they would otherwise walk into each other, as where streams cross at a scramble
        const by = gap < SHOULDERS ? step * 2.5 : step;
        const px = (nx - nz) * by;
        const pz = (nz + nx) * by;
        a.dx -= px;
        a.dz -= pz;
        b.dx += px;
        b.dz += pz;
      }
    }
  }

  update(dt: number, view: Viewer, player: Point): void {
    if (Math.hypot(view.x - this.nearbyFrom.x, view.z - this.nearbyFrom.z) > 15) this.lookAround(view.x, view.z);
    const anywhere = !this.populated;
    let around = 0;
    for (const w of this.list) {
      if (w.walk && (anywhere || Math.hypot(w.x - view.x, w.z - view.z) > RANGE)) w.walk = null;
      if (w.walk) around++;
    }
    // where the streets are full, a few failures a frame are enough to try
    let failures = anywhere ? -Infinity : 0;
    for (let index = 0; index < this.list.length; index++) {
      const w = this.list[index];
      if (!w.walk && around < this.wanted && failures < 4) {
        if (this.spawn(w, index, view, anywhere)) around++;
        else failures++;
      }
      if (w.walk) this.advance(w, w.walk, dt, player);
    }
    this.separate(dt);
    this.populated = true;
  }
}

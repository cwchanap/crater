/** 2.5D collision against footprints (of buildings, or of the station's walls): circle movement and camera rays. */
import { cellKey, forwardFromYaw } from './math';

export interface Point {
  x: number;
  z: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The bounds of a whole, and of its parts where it has gaps between them. */
export type Extent = Bounds & { strips?: Bounds[] };

/** The box round points given as x, z, x, z, ..., or as x, y, z, ... with a `size` of 3. */
export function boxAround(points: ArrayLike<number>, size: 2 | 3 = 2): Bounds {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let i = 0; i < points.length; i += size) {
    const [x, z] = [points[i], points[i + size - 1]];
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z);
    box.maxZ = Math.max(box.maxZ, z);
  }
  return box;
}

/** Whether (x, z) is in the box made wider by `reach` on every side. */
export const within = (b: Bounds, x: number, z: number, reach: number): boolean =>
  b.minX - x <= reach && b.minZ - z <= reach && b.maxX - x >= -reach && b.maxZ - z >= -reach;

export function distanceToBounds(b: Bounds, x: number, z: number): number {
  return Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
}

/** The lowest and highest floor along the foot of a footprint. */
export type Levels = readonly [from: number, to: number];

/** A footprint stops those whose floor is this near the one it stands on, so that a flight over or under it goes free. */
const LEVEL_REACH = 1;

interface Footprint {
  height: number;
  levels: Levels;
  /** x0, z0, x1, z1, ... */
  pts: number[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Stamp of the last query that visited it, so a footprint spanning many cells is tested once. */
  seen: number;
}

const EPS = 1e-4;
const ALL_LEVELS: Levels = [-Infinity, Infinity];

function contains(p: Footprint, x: number, z: number): boolean {
  if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) return false;
  const pts = p.pts;
  let inside = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const zi = pts[i + 1];
    const zj = pts[j + 1];
    if (zi > z !== zj > z && x < ((pts[j] - pts[i]) * (z - zi)) / (zj - zi) + pts[i]) inside = !inside;
  }
  return inside;
}

/** Closest point of the footprint outline to (x, z), with the normal of that edge for degenerate cases. */
function closestOnOutline(p: Footprint, x: number, z: number): { x: number; z: number; d: number; ex: number; ez: number } {
  const pts = p.pts;
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  let ex = 0;
  let ez = 0;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const ax = pts[j];
    const az = pts[j + 1];
    const dx = pts[i] - ax;
    const dz = pts[i + 1] - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const d = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d < best) {
      best = d;
      bx = cx;
      bz = cz;
      ex = dx;
      ez = dz;
    }
  }
  return { x: bx, z: bz, d: Math.sqrt(best), ex, ez };
}

/** Queries take the floor height `level` of whoever asks, and ignore what is not in their way; none means all is. */
export class CollisionWorld {
  private readonly cells = new Map<number, Footprint[]>();
  private stamp = 0;
  private readonly found: Footprint[] = [];

  constructor(
    polygons: readonly (readonly number[])[],
    readonly bounds: Extent,
    private readonly cell = 16,
    /** Of each polygon in turn; without them they are in everyone's way, and reach down for ever. */
    levels: readonly Levels[] = [],
  ) {
    for (const [n, polygon] of polygons.entries()) {
      const height = polygon[0];
      // a copy by `slice` is no larger than it has to be, which counts with a whole city of them
      const pts = polygon.slice(1);
      if (pts.length < 6) continue;
      const xs = pts.filter((_, i) => i % 2 === 0);
      const zs = pts.filter((_, i) => i % 2 === 1);
      const f: Footprint = {
        height,
        levels: levels[n] ?? ALL_LEVELS,
        pts,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minZ: Math.min(...zs),
        maxZ: Math.max(...zs),
        seen: 0,
      };
      for (let i = Math.floor(f.minX / cell); i <= Math.floor(f.maxX / cell); i++) {
        for (let j = Math.floor(f.minZ / cell); j <= Math.floor(f.maxZ / cell); j++) {
          const key = cellKey(i, j);
          const list = this.cells.get(key);
          if (list) list.push(f);
          else this.cells.set(key, [f]);
        }
      }
    }
  }

  /** Footprints whose cells overlap the rectangle. The returned array is reused by the next call. */
  private near(minX: number, minZ: number, maxX: number, maxZ: number, level?: number): Footprint[] {
    const c = this.cell;
    this.stamp++;
    this.found.length = 0;
    for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++) {
      for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) {
        for (const f of this.cells.get(cellKey(i, j)) ?? []) {
          if (f.seen === this.stamp) continue;
          f.seen = this.stamp;
          if (level !== undefined && (level < f.levels[0] - LEVEL_REACH || level > f.levels[1] + LEVEL_REACH)) continue;
          this.found.push(f);
        }
      }
    }
    return this.found;
  }

  isInside(x: number, z: number, level?: number): boolean {
    return this.near(x, z, x, z, level).some((f) => contains(f, x, z));
  }

  /** True when a circle of radius r at (x, z) touches no footprint. */
  isClear(x: number, z: number, r: number, level?: number): boolean {
    return this.near(x - r, z - r, x + r, z + r, level).every((f) => !contains(f, x, z) && closestOnOutline(f, x, z).d >= r - EPS);
  }

  /** Distance from (x, z) to the nearest wall, at most `reach`. Posts, pillars and kerbs are not walls. */
  wallDistance(x: number, z: number, reach: number): number {
    let best = reach;
    for (const f of this.near(x - reach, z - reach, x + reach, z + reach)) {
      if (f.height < 3.5 || Math.max(f.maxX - f.minX, f.maxZ - f.minZ) < 2) continue;
      best = Math.min(best, closestOnOutline(f, x, z).d);
    }
    return best;
  }

  private clampToBounds(p: Point, r: number): void {
    // A shared edge is open only where the neighbouring tile has room for the whole player.
    const strips = this.bounds.strips ?? [this.bounds];
    const beside = (a: Bounds) => p.z >= a.minZ + r && p.z <= a.maxZ - r;
    const across = (a: Bounds) => p.x >= a.minX + r && p.x <= a.maxX - r;
    // Most moves stay within one tile. Only look for neighbouring edges near a seam.
    if (strips.some((b) => across(b) && beside(b))) return;
    // Where four tiles meet, each has room for its own quarter of the player.
    const open = (x: number, z: number) => strips.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
    if (open(p.x - r, p.z - r) && open(p.x + r, p.z - r) && open(p.x - r, p.z + r) && open(p.x + r, p.z + r)) return;
    // The edge to stay behind is that of one of the nearest: the rest need no look at their neighbours.
    const off = (b: Bounds) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
    const reach = Math.min(...strips.map(off)) + 2 * r;
    let best = Infinity;
    let x = p.x,
      z = p.z;
    for (const b of strips.filter((strip) => off(strip) <= reach)) {
      const left = p.x < b.minX + r && strips.some((a) => a.maxX === b.minX && beside(a));
      const right = p.x > b.maxX - r && strips.some((a) => a.minX === b.maxX && beside(a));
      const top = p.z < b.minZ + r && strips.some((a) => a.maxZ === b.minZ && across(a));
      const bottom = p.z > b.maxZ - r && strips.some((a) => a.minZ === b.maxZ && across(a));
      const cx = Math.min(Math.max(p.x, b.minX + (left ? 0 : r)), b.maxX - (right ? 0 : r));
      const cz = Math.min(Math.max(p.z, b.minZ + (top ? 0 : r)), b.maxZ - (bottom ? 0 : r));
      const d = (cx - p.x) ** 2 + (cz - p.z) ** 2;
      if (d === 0) return;
      if (d < best) {
        best = d;
        x = cx;
        z = cz;
      }
    }
    p.x = x;
    p.z = z;
  }

  /** Pushes a circle out of footprints. Returns false if it could not be freed. */
  private resolve(p: Point, r: number, level?: number): boolean {
    for (let iteration = 0; iteration < 8; iteration++) {
      let moved = false;
      this.clampToBounds(p, r);
      for (const f of this.near(p.x - r, p.z - r, p.x + r, p.z + r, level)) {
        const inside = contains(f, p.x, p.z);
        const c = closestOnOutline(f, p.x, p.z);
        if (!inside && c.d >= r - EPS) continue;
        // direction from the wall towards where the circle centre should be
        let nx = inside ? c.x - p.x : p.x - c.x;
        let nz = inside ? c.z - p.z : p.z - c.z;
        let len = Math.hypot(nx, nz);
        if (len < 1e-6) {
          nx = -c.ez;
          nz = c.ex;
          len = Math.hypot(nx, nz) || 1;
          if (contains(f, c.x + (nx / len) * 0.01, c.z + (nz / len) * 0.01)) {
            nx = -nx;
            nz = -nz;
          }
        }
        p.x = c.x + (nx / len) * r;
        p.z = c.z + (nz / len) * r;
        moved = true;
      }
      if (!moved) return true;
    }
    return false;
  }

  /**
   * Moves a circle by (dx, dz), sliding along walls. Substeps are at most half the radius, so the
   * centre can never cross a wall however long the frame was.
   */
  move(from: Point, dx: number, dz: number, r: number, level?: number): Point {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    let at = { x: from.x, z: from.z };
    for (let i = 0; i < steps; i++) {
      const next = { x: at.x + dx / steps, z: at.z + dz / steps };
      if (this.resolve(next, r, level)) at = next;
      else if (!this.isClear(at.x, at.z, r, level)) at = this.findFree(at.x, at.z, r, level);
      else break;
    }
    return at;
  }

  /** Nearest usable spot: the point itself, pushed out if needed, otherwise a widening ring search. */
  findFree(x: number, z: number, r: number, level?: number): Point {
    const p = { x, z };
    if (this.resolve(p, r, level)) return p;
    for (let ring = 1; ring <= 200; ring++) {
      const radius = ring * 1.5;
      const n = Math.ceil((Math.PI * 2 * radius) / 1.5);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const q = { x: x + Math.cos(a) * radius, z: z + Math.sin(a) * radius };
        this.clampToBounds(q, r);
        if (this.isClear(q.x, q.z, r, level)) return q;
      }
    }
    return p;
  }

  /**
   * Where to stand so that a camera trailing `room` metres behind is not squashed against a wall:
   * the point itself, or a short walk forward from it.
   */
  withRoomBehind(x: number, z: number, yaw: number, room: number, r: number, level?: number): Point {
    const [fx, fz] = forwardFromYaw(yaw);
    const floor = level ?? 0;
    const short = room * (1 - this.raycast(x, floor + 1.6, z, x - fx * room, floor + 1.9, z - fz * room));
    return short > 0 ? this.move({ x, z }, fx * short, fz * short, r, level) : { x, z };
  }

  /**
   * Fraction (0..1) of the segment a->b that is unobstructed. Footprints are prisms from their floor to their height,
   * so a ray may pass over a low building but not through its roof or walls.
   */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    let best = 1;
    const candidates = this.near(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    for (const f of candidates) {
      if (f.height <= Math.min(ay, by)) continue;
      const pts = f.pts;
      for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
        const ex = pts[i] - pts[j];
        const ez = pts[i + 1] - pts[j + 1];
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((pts[j] - ax) * ez - (pts[j + 1] - az) * ex) / det;
        const s = ((pts[j] - ax) * dz - (pts[j + 1] - az) * dx) / det;
        const y = ay + dy * t;
        if (t >= 0 && t < best && s >= 0 && s <= 1 && y < f.height && y >= f.levels[0]) best = t;
      }
      if (dy < 0 && ay > f.height) {
        const roof = (f.height - ay) / dy;
        if (roof >= 0 && roof < best && contains(f, ax + dx * roof, az + dz * roof)) best = roof;
      }
    }
    return best;
  }
}

/** Which ground cells lie under a horizontal structure (the rail deck), rasterised from its triangles. */
export class CoverMask {
  private readonly cells = new Set<number>();

  constructor(private readonly cell = 1.5) {}

  addTriangle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void {
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-6) return;
    const c = this.cell;
    for (let i = Math.floor(Math.min(ax, bx, cx) / c); i <= Math.floor(Math.max(ax, bx, cx) / c); i++) {
      for (let j = Math.floor(Math.min(az, bz, cz) / c); j <= Math.floor(Math.max(az, bz, cz) / c); j++) {
        const x = (i + 0.5) * c;
        const z = (j + 0.5) * c;
        const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area;
        const v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
        if (u >= 0 && v >= 0 && u + v <= 1) this.cells.add(cellKey(i, j));
      }
    }
  }

  covers(x: number, z: number): boolean {
    return this.cells.has(cellKey(Math.floor(x / this.cell), Math.floor(z / this.cell)));
  }
}

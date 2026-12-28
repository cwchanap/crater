/**
 * What the station's shaders need to know about its triangles beyond their positions: how high above the floor a wall
 * stands and where along it, and where steps have their edges.
 */
import { within } from './collision';
import type { Places, Sheet } from './places';

/** The unit normal of the triangle starting at vertex v, towards the side it winds counter-clockwise from. */
function normalAt(p: Float32Array, v: number): [number, number, number] {
  const i = v * 3;
  const ux = p[i + 3] - p[i];
  const uy = p[i + 4] - p[i + 1];
  const uz = p[i + 5] - p[i + 2];
  const vx = p[i + 6] - p[i];
  const vy = p[i + 7] - p[i + 1];
  const vz = p[i + 8] - p[i + 2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/** An upright triangle: where it is and the way it faces in plan. */
interface Upright {
  mesh: number;
  vertex: number;
  /** x, y, z of the corners. */
  corners: [number, number, number][];
  nx: number;
  nz: number;
  area: number;
  /** The cells of the plan its foot passes through. */
  cells: number[];
  /** Marks it as listed already by the search under way. */
  seen: number;
}

/** m of the cells by which triangles near one another are found, and the gap over which two still touch. */
const CELL = 0.5;
const TOUCH = 0.06;

/** The cells under the plan line from a to b, with those right beside it. */
function cellsUnder(a: readonly number[], b: readonly number[]): number[] {
  const out = new Set<number>();
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / CELL) || 1;
  for (let i = 0; i <= steps; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / steps;
    const z = a[2] + ((b[2] - a[2]) * i) / steps;
    for (const dx of [-TOUCH, TOUCH]) {
      for (const dz of [-TOUCH, TOUCH]) out.add((Math.floor((x + dx) / CELL) + 8192) * 16384 + Math.floor((z + dz) / CELL) + 8192);
    }
  }
  return [...out];
}

/** The upright triangles of the meshes and, for each, those that stand near it in plan. */
function uprights(meshes: readonly Float32Array[]): { all: Upright[]; near: (a: Upright) => Upright[] } {
  const all: Upright[] = [];
  const cells = new Map<number, Upright[]>();
  meshes.forEach((p, mesh) => {
    for (let vertex = 0; vertex < p.length / 3; vertex += 3) {
      const [nx, ny, nz] = normalAt(p, vertex);
      const flat = Math.hypot(nx, nz);
      if (Math.abs(ny) > 0.5 || flat < 1e-6) continue;
      const corners = [0, 1, 2].map((k): [number, number, number] => [
        p[(vertex + k) * 3],
        p[(vertex + k) * 3 + 1],
        p[(vertex + k) * 3 + 2],
      ]);
      const [a, b, c] = corners;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      // the foot runs between the corners furthest apart along the face
      const along = corners.map((q) => q[0] * nz - q[2] * nx);
      const foot = cellsUnder(corners[along.indexOf(Math.min(...along))], corners[along.indexOf(Math.max(...along))]);
      const triangle = { mesh, vertex, corners, nx: nx / flat, nz: nz / flat, area, cells: foot, seen: -1 };
      all.push(triangle);
      for (const key of foot) {
        const list = cells.get(key);
        if (list) list.push(triangle);
        else cells.set(key, [triangle]);
      }
    }
  });
  let search = 0;
  const near = (a: Upright): Upright[] => {
    search++;
    const out: Upright[] = [];
    for (const key of a.cells) {
      for (const b of cells.get(key)!) {
        if (b.seen !== search) out.push(b);
        b.seen = search;
      }
    }
    return out;
  };
  return { all, near };
}

/** Do the corners of `b` lie within `within` of the plane of `a`? */
function inPlane(a: Upright, b: Upright, within: number): boolean {
  const [x, , z] = a.corners[0];
  return b.corners.every((c) => Math.abs((c[0] - x) * a.nx + (c[2] - z) * a.nz) < within);
}

/** How far the extents of two triangles overlap, rightwards along the face of `a`; negative for a gap. */
function overlap(a: Upright, b: Upright): number {
  const along = (t: Upright) => t.corners.map((c) => c[0] * a.nz - c[2] * a.nx);
  const [u, v] = [along(a), along(b)];
  return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v));
}

/** Do two triangles reach the same height, and not lie one above the other as the walls of two levels do? */
function level(a: Upright, b: Upright): boolean {
  const [u, v] = [a, b].map((t) => t.corners.map((c) => c[1]));
  return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v)) > -TOUCH;
}

/**
 * For every upright triangle of the meshes, per corner: (0, metres along its flat face, that face's length, a number
 * of the face's own). Triangles in one plane that touch are one face, so that nothing laid out on it is cut off. The
 * positions are coarse, so planes are compared from one triangle to the next and not by where they lie.
 */
export function measureFaces(meshes: readonly Float32Array[]): Float32Array[] {
  const out = meshes.map((p) => new Float32Array((p.length / 3) * 4));
  const { all, near } = uprights(meshes);
  const taken = new Set<Upright>();
  let number = 0;
  // the largest triangle tells the direction of its face best
  for (const seed of [...all].sort((a, b) => b.area - a.area)) {
    if (taken.has(seed)) continue;
    taken.add(seed);
    const face = [seed];
    for (let head = 0; head < face.length; head++) {
      const a = face[head];
      for (const b of near(a)) {
        if (taken.has(b) || seed.nx * b.nx + seed.nz * b.nz < 0.99) continue;
        if (!inPlane(a, b, 0.05) || overlap(a, b) < -TOUCH || !level(a, b)) continue;
        taken.add(b);
        face.push(b);
      }
    }
    // rightwards, seen from the front
    const along = face.map((t) => t.corners.map((c) => c[0] * seed.nz - c[2] * seed.nx));
    const from = along.reduce((low, u) => Math.min(low, ...u), Infinity);
    const to = along.reduce((high, u) => Math.max(high, ...u), -Infinity);
    number = (number + 0.618034) % 1;
    face.forEach(({ mesh, vertex }, i) => along[i].forEach((u, k) => out[mesh].set([0, u - from, to - from, number], (vertex + k) * 4)));
  }
  return out;
}

/** Vertical faces up to this tall are risers. */
const RISER = 0.45;
/** The height of one step, for the nosing's share of a riser. */
const RISE = 0.17;
/** Where there is no edge to mark. */
const NO_EDGE = 10;
/** A tread this near a riser's top, in metres, has its front there. */
const NOSED = 0.8;

/**
 * For every corner of the steps, the distance in metres to the edge that gets the yellow nosing: down from the top of
 * a riser, and in from the front of a tread, which is the top of the riser below it.
 */
export function measureSteps(p: Float32Array): Float32Array {
  const out = new Float32Array((p.length / 3) * 4);
  interface Edge {
    ax: number;
    ay: number;
    az: number;
    bx: number;
    by: number;
    bz: number;
  }
  const edges = new Map<string, Edge[]>();
  const treads: number[] = [];
  const risers: number[] = [];
  /** The riser corners, by where they stand in plan. */
  const stood = new Map<string, number[]>();
  const spot = (x: number, z: number): string => `${Math.floor(x * 10)},${Math.floor(z * 10)}`;
  /** Whether a riser corner stands (all but) straight over corner `v`. */
  const covered = (v: number): boolean => {
    const [x, y, z] = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
    for (const dx of [-0.1, 0, 0.1]) {
      for (const dz of [-0.1, 0, 0.1]) {
        for (const o of stood.get(spot(x + dx, z + dz)) ?? []) {
          if (p[o * 3 + 1] > y + 0.05 && p[o * 3 + 1] < y + RISER && Math.hypot(p[o * 3] - x, p[o * 3 + 2] - z) < 0.06) return true;
        }
      }
    }
    return false;
  };
  for (let v = 0; v < p.length / 3; v += 3) {
    const ny = Math.abs(normalAt(p, v)[1]);
    const ys = [p[v * 3 + 1], p[v * 3 + 4], p[v * 3 + 7]];
    for (let k = 0; k < 3; k++) out[(v + k) * 4] = NO_EDGE;
    if (ny > 0.7) treads.push(v);
    if (ny >= 0.4 || Math.max(...ys) - Math.min(...ys) >= RISER) continue;
    risers.push(v);
    for (let k = 0; k < 3; k++) {
      const key = spot(p[(v + k) * 3], p[(v + k) * 3 + 2]);
      const list = stood.get(key);
      if (list) list.push(v + k);
      else stood.set(key, [v + k]);
    }
  }
  for (const v of risers) {
    // a stair may lean across its width with the street, even by more than a step is high, so a riser's upper
    // corners are the ones with nothing over them rather than the ones above some height
    const up = [0, 1, 2].map((k) => !covered(v + k));
    up.forEach((high, k) => (out[(v + k) * 4] = high ? 0 : RISE));
    for (let k = 0; k < 3; k++) {
      const a = (v + k) * 3;
      const b = (v + ((k + 1) % 3)) * 3;
      if (!up[k] || !up[(k + 1) % 3] || Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]) < 0.1) continue;
      const edge = { ax: p[a], ay: p[a + 1], az: p[a + 2], bx: p[b], by: p[b + 1], bz: p[b + 2] };
      // listed in every cell a tread within NOSED of it could be looked up in
      const cells = (from: number, to: number): [number, number] => [
        Math.floor((Math.min(from, to) - NOSED) / 2),
        Math.floor((Math.max(from, to) + NOSED) / 2),
      ];
      const [i0, i1] = cells(edge.ax, edge.bx);
      const [j0, j1] = cells(edge.az, edge.bz);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const list = edges.get(`${i},${j}`);
          if (list) list.push(edge);
          else edges.set(`${i},${j}`, [edge]);
        }
      }
    }
  }
  for (const v of treads) {
    const x = (p[v * 3] + p[v * 3 + 3] + p[v * 3 + 6]) / 3;
    const y = (p[v * 3 + 1] + p[v * 3 + 4] + p[v * 3 + 7]) / 3;
    const z = (p[v * 3 + 2] + p[v * 3 + 5] + p[v * 3 + 8]) / 3;
    let nearest = NOSED;
    let found: Edge | null = null;
    for (const edge of edges.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? []) {
      const dx = edge.bx - edge.ax;
      const dz = edge.bz - edge.az;
      const t = Math.max(0, Math.min(1, ((x - edge.ax) * dx + (z - edge.az) * dz) / (dx * dx + dz * dz)));
      if (Math.abs(edge.ay + (edge.by - edge.ay) * t - y) > 0.06) continue;
      const d = Math.hypot(x - edge.ax - dx * t, z - edge.az - dz * t);
      if (d < nearest) {
        nearest = d;
        found = edge;
      }
    }
    if (!found) continue;
    const length = Math.hypot(found.bx - found.ax, found.bz - found.az);
    for (let k = 0; k < 3; k++) {
      // the distance to a line is linear across the triangle, so the corners are enough
      const dx = p[(v + k) * 3] - found.ax;
      const dz = p[(v + k) * 3 + 2] - found.az;
      out[(v + k) * 4] = Math.abs(dx * (found.bz - found.az) - dz * (found.bx - found.ax)) / length;
    }
  }
  return out;
}

/** m in front of a wall where the floor it stands on is looked up, and how far from there it may be. */
const AHEAD = 0.15;
const BESIDE = 0.3;
/** m between the looks along a wall, and the most its floor line may be off by. */
const LOOK = 0.2;
const TRUE = 0.03;
/** The steepest a floor line runs, as rise over run: a floor that changes faster drops there. */
const STEEPEST = 1;
/** A floor this much too low marks a part of a wall that no floor line is to be drawn along. */
export const PLAIN = 1000;

/**
 * The floor that a wall reaching from `bottom` to `top` stands on, at (x, z). Where floors lie over one another: the
 * highest one the wall starts from, else the lowest one it reaches above.
 */
function floorBelow(sheets: readonly Sheet[], x: number, z: number, bottom: number, top: number): number | null {
  let from: number | null = null;
  let lowest: number | null = null;
  for (const sheet of sheets) {
    const floor = sheet.floorAt(x, z, BESIDE);
    if (floor === null || floor > top - 0.1) continue;
    if (floor <= bottom + 0.6 && (from === null || floor > from)) from = floor;
    if (lowest === null || floor < lowest) lowest = floor;
  }
  return from ?? lowest;
}

/** A corner while a triangle is cut up: x, y, z and metres rightwards along its face. */
type Corner = [number, number, number, number];

/** The part of a convex polygon on one side of `at` metres along. */
function cut(polygon: Corner[], at: number, side: 1 | -1): Corner[] {
  const out: Corner[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const [from, to] = [(a[3] - at) * side, (b[3] - at) * side];
    if (from >= 0) out.push(a);
    if (from * to < 0) out.push(a.map((v, k) => v + (b[k] - v) * (from / (from - to))) as Corner);
  });
  return out;
}

/**
 * The floor under each corner of upright triangles. It is looked up along the foot of the wall, in front of it, so that
 * it is the same at every height, and triangles are cut where that line bends, as at the head of a stair: heights
 * above the floor are then true in between too. Where the floor drops away or there is none, the corners are marked
 * PLAIN. Returns the new positions and each corner's floor.
 */
export function followFloor(places: Places, positions: Float32Array): { positions: Float32Array; floors: number[] } {
  const out: number[] = [];
  const floors: number[] = [];
  for (let v = 0; v < positions.length / 3; v += 3) {
    const [nx, , nz] = normalAt(positions, v);
    const flat = Math.hypot(nx, nz) || 1;
    const [fx, fz] = [nx / flat, nz / flat];
    const corners = [0, 1, 2].map((k): Corner => {
      const [x, y, z] = positions.subarray((v + k) * 3, (v + k) * 3 + 3);
      return [x, y, z, x * fz - z * fx];
    });
    const offset = corners[0][0] * fx + corners[0][2] * fz;
    const bottom = Math.min(...corners.map((c) => c[1]));
    const top = Math.max(...corners.map((c) => c[1]));
    const from = Math.min(...corners.map((c) => c[3]));
    const to = Math.max(...corners.map((c) => c[3]));
    // the floors that come near this triangle: the city has over a hundred
    const reach = to - from + AHEAD + BESIDE;
    const near = places.sheets.filter(({ box }) => within(box, corners[0][0], corners[0][2], reach));
    const under = (s: number): number | null => {
      const look = (ahead: number) => floorBelow(near, fz * s + fx * (offset + ahead), -fx * s + fz * (offset + ahead), bottom, top);
      // a survey face may be wound the wrong way round
      return look(AHEAD) ?? look(-AHEAD);
    };

    // looks at fixed places along the face, so that triangles side by side see the same floor
    const at = [from];
    for (let k = Math.floor(from / LOOK) + 1; k * LOOK < to - 1e-3; k++) if (k * LOOK > from + 1e-3) at.push(k * LOOK);
    at.push(to);
    const seen = at.map(under);
    const drops = (i: number): boolean => {
      const [a, b] = [seen[i], seen[i + 1]];
      return a === null || b === null || Math.abs(b - a) > STEEPEST * (at[i + 1] - at[i]) + 0.05;
    };
    /** Do the looks between i and j lie on the straight line from one to the other? */
    const straight = (i: number, j: number): boolean => {
      for (let k = i + 1; k < j; k++) {
        const line = seen[i]! + ((seen[j]! - seen[i]!) * (at[k] - at[i])) / (at[j] - at[i]);
        if (Math.abs(seen[k]! - line) > TRUE) return false;
      }
      return true;
    };
    for (let i = 0; i < at.length - 1;) {
      const plain = drops(i);
      let j = i + 1;
      while (j < at.length - 1 && drops(j) === plain && (plain || straight(i, j + 1))) j++;
      const strip = cut(cut(corners, at[i], 1), at[j], -1);
      for (let k = 2; k < strip.length; k++) {
        for (const [x, y, z, s] of [strip[0], strip[k - 1], strip[k]]) {
          out.push(x, y, z);
          const share = (s - at[i]) / (at[j] - at[i] || 1);
          floors.push(plain ? (seen[i] ?? seen[j] ?? bottom) - PLAIN : seen[i]! + (seen[j]! - seen[i]!) * share);
        }
      }
      i = j;
    }
  }
  return { positions: Float32Array.from(out), floors };
}

/** The steepest floor under a face that still has level things, such as posters, laid out on it. */
const LEVEL = 0.08;

/**
 * Puts each corner's floor into the faces that measureFaces found. A face whose floor climbs has its number turned
 * negative: what is laid out on it would lean with the stair.
 */
export function setFloors(faces: readonly Float32Array[], floors: readonly (readonly number[])[]): void {
  const climbing = new Set<number>();
  faces.forEach((face, i) => {
    floors[i].forEach((floor, v) => (face[v * 4] = floor));
    for (let v = 0; v < floors[i].length; v += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [v + k, v + ((k + 1) % 3)];
        const run = Math.abs(face[a * 4 + 1] - face[b * 4 + 1]);
        if (run > 0.3 && Math.abs(floors[i][a] - floors[i][b]) > LEVEL * run) climbing.add(face[a * 4 + 3]);
      }
    }
  });
  for (const face of faces) {
    for (let at = 3; at < face.length; at += 4) if (climbing.has(face[at])) face[at] = -1 - face[at];
  }
}

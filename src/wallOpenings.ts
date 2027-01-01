/** Openings cut into the city's own meshes as they load: doorways in a wall, and the ground over an escalator that goes down. */
import { BufferAttribute, BufferGeometry, type Matrix4, Vector3 } from 'three';
import { boxAround, type Bounds } from './collision';
import { toWorld } from './storeRooms';

/** An upright box to take out of whatever is in it: `w` wide and `d` deep round (x, z), its depth along `yaw`. */
export interface Cut {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  /** Whether what is taken out is still wanted by itself. */
  keep?: boolean;
}

/** A corner of a triangle as shares of its three corners. */
type Share = readonly [number, number, number];

const reachOf = (cut: Cut): Bounds =>
  boxAround([-1, 1].flatMap((i) => [-1, 1].flatMap((j) => toWorld(cut, (i * cut.w) / 2, (j * cut.d) / 2))));

/**
 * Takes the boxes out of a mesh whose place in the city is `matrix`. What is cut is made anew from shares of the corners
 * it had, so every attribute goes on as it was. Returns what was in the boxes to `keep`, or null if nothing was.
 */
export function carve(geometry: BufferGeometry, matrix: Matrix4, cuts: readonly Cut[]): BufferGeometry | null {
  const position = geometry.getAttribute('position');
  const { index } = geometry;
  if (!index) return null;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone().applyMatrix4(matrix);
  const near = cuts.flatMap((cut) => {
    const reach = reachOf(cut);
    const apart = reach.maxX < box.min.x || reach.minX > box.max.x || reach.maxZ < box.min.z || reach.minZ > box.max.z;
    return apart || cut.y1 < box.min.y || cut.y0 > box.max.y ? [] : [{ cut, reach }];
  });
  if (!near.length) return null;

  const left: number[] = [];
  const taken: number[] = [];
  /** New corners: the triangle they are of, and their shares in it. */
  const added: { of: readonly number[]; share: Share }[] = [];
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  let cutAny = false;
  for (let i = 0; i < index.count; i += 3) {
    const of = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, of[k]).applyMatrix4(matrix));
    let pieces: Share[][] = [
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    ];
    /** What of it is in a box to keep. */
    const inside: Share[][] = [];
    let whole = true;
    for (const { cut, reach } of near) {
      const [xs, ys, zs] = [corners.map(({ x }) => x), corners.map(({ y }) => y), corners.map(({ z }) => z)];
      if (Math.max(...xs) < reach.minX || Math.min(...xs) > reach.maxX || Math.max(...zs) < reach.minZ || Math.min(...zs) > reach.maxZ)
        continue;
      if (Math.max(...ys) <= cut.y0 || Math.min(...ys) >= cut.y1) continue;
      pieces = pieces.flatMap((piece) => {
        const { out, rest } = split(piece, corners, cut);
        if (!rest) return [piece];
        whole = false;
        if (cut.keep) inside.push(rest);
        return out;
      });
    }
    if (whole) {
      left.push(...of);
      continue;
    }
    cutAny = true;
    const lay = (piece: Share[], into: number[]): void => {
      const first = position.count + added.length;
      for (const share of piece) added.push({ of, share });
      for (let k = 2; k < piece.length; k++) into.push(first, first + k - 1, first + k);
    };
    for (const piece of pieces) lay(piece, left);
    for (const piece of inside) lay(piece, taken);
  }
  if (!cutAny) return null;
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize, count } = attribute;
    const values = new Float32Array((count + added.length) * itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) values[i * itemSize + k] = attribute.getComponent(i, k);
    added.forEach(({ of, share }, i) => {
      for (let k = 0; k < itemSize; k++) {
        values[(count + i) * itemSize + k] = share.reduce((sum, part, c) => sum + part * attribute.getComponent(of[c], k), 0);
      }
    });
    geometry.setAttribute(name, new BufferAttribute(values, itemSize));
  }
  geometry.setIndex(left);
  if (!taken.length) return null;
  const rest = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) rest.setAttribute(name, attribute);
  return rest.setIndex(taken);
}

/** The parts of a piece of a triangle outside a box, cut off side by side, and the `rest` that is in it, if any is. */
function split(piece: Share[], corners: readonly Vector3[], cut: Cut): { out: Share[][]; rest: Share[] | null } {
  const [cos, sin] = [Math.cos(cut.yaw), Math.sin(cut.yaw)];
  const local = corners.map(({ x, y, z }) => {
    const [dx, dz] = [x - cut.x, z - cut.z];
    return [dx * cos - dz * sin, y, dx * sin + dz * cos] as const;
  });
  const sides: [axis: 0 | 1 | 2, sign: 1 | -1, at: number][] = [
    [0, -1, cut.w / 2],
    [0, 1, cut.w / 2],
    [2, -1, cut.d / 2],
    [2, 1, cut.d / 2],
    [1, -1, -cut.y0],
    [1, 1, cut.y1],
  ];
  const parts: Share[][] = [];
  let rest = piece;
  for (const [axis, sign, at] of sides) {
    /** How far a corner is beyond this side. */
    const beyond = rest.map((share) => sign * share.reduce((sum, part, c) => sum + part * local[c][axis], 0) - at);
    const half = (keep: 1 | -1): Share[] =>
      rest.flatMap((share, i) => {
        const j = (i + 1) % rest.length;
        const [a, b] = [beyond[i] * keep, beyond[j] * keep];
        const out: Share[] = a >= 0 ? [share] : [];
        if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
          const t = a / (a - b);
          out.push([0, 1, 2].map((c) => share[c] + (rest[j][c] - share[c]) * t) as unknown as Share);
        }
        return out;
      });
    if (beyond.every((b) => b <= 1e-6)) continue;
    // all of what was left is out on this side: nothing of this piece is in the box
    if (beyond.every((b) => b >= -1e-6)) return { out: [piece], rest: null };
    const off = half(1);
    if (off.length > 2) parts.push(off);
    rest = half(-1);
  }
  return { out: parts, rest };
}

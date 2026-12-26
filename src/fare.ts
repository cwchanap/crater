/**
 * The fare (docs/railway.md): the gates stand open, and whoever walks out through one after a ride that began at another
 * station pays for it. A ride runs from the first train got on to the gate gone out by, however often one changes.
 */
import type { Point } from './collision';
import type { Gate } from './world';

/** Whether a step from `from` to `to` goes out through the gate: across its line, the way out. */
export function goesOut({ line: [x0, z0, x1, z1], out }: Pick<Gate, 'line' | 'out'>, from: Point, to: Point): boolean {
  if ((to.x - from.x) * out[0] + (to.z - from.z) * out[1] <= 0) return false;
  /** Which side of the line through (ax, az) and (bx, bz) a point is on. */
  const side = (ax: number, az: number, bx: number, bz: number, p: Point): boolean => (bx - ax) * (p.z - az) - (bz - az) * (p.x - ax) > 0;
  return (
    side(x0, z0, x1, z1, from) !== side(x0, z0, x1, z1, to) &&
    side(from.x, from.z, to.x, to.z, { x: x0, z: z0 }) !== side(from.x, from.z, to.x, to.z, { x: x1, z: z1 })
  );
}

export class Ticket {
  /** The station the ride began at, or null if none has. */
  from: number | null = null;

  constructor(private readonly fares: readonly (readonly number[])[]) {}

  /** A train is got on at that station. */
  board(station: number): void {
    this.from ??= station;
  }

  /** The ride is off: the player was moved away from the line. */
  drop(): void {
    this.from = null;
  }

  /** Walking out at `station` ends the ride. Returns what that costs, if anything: from where, and yen. */
  leave(station: number): { from: number; yen: number } | null {
    const { from } = this;
    this.from = null;
    return from === null || from === station ? null : { from, yen: this.fares[from][station] };
  }
}

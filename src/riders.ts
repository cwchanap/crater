/**
 * Who rides a car: the same people in the same places for as long as its run lasts, told by the line, the run and the
 * car alone. Some sit, some stand holding on by the rails (passengers.ts draws them, and a taken seat is not offered).
 */
import type { Consist } from './consist';
import { mulberry32 } from './math';

/** The share of the seats that are taken, and the most who stand in a car. */
const SAT = 0.4;
const STOOD = 5;
/** m from the middle line to the straps, and between two who stand. */
const STRAP = 0.55;
const APART = 0.7;

export interface Rider {
  /** In the frame of consist.ts, and the yaw of it that they face. */
  x: number;
  z: number;
  yaw: number;
  /** Index into the consist's seats, or null for one who stands. */
  seat: number | null;
  /** To pick a figure and clothes by. */
  seed: number;
}

export function riders(consist: Consist, line: number, run: number, car: number): Rider[] {
  const random = mulberry32(line * 7919 + run * 101 + car + 1);
  const found: Rider[] = [];
  for (const [i, seat] of consist.seats.entries()) {
    if (seat.car === car && random() < SAT) found.push({ x: seat.x, z: seat.z, yaw: seat.yaw, seat: i, seed: random() });
  }
  const doors = consist.doors.filter((door) => door.car === car);
  const standing = Math.floor(random() * (STOOD + 1));
  const middle = -consist.middle(car);
  for (let i = 0, tries = 0; i < standing && tries < 40; tries++) {
    const side = random() < 0.5 ? -1 : 1;
    // short of the ends, where the cabs and the gangways are
    const z = middle + (random() - 0.5) * (consist.spec.length - 5);
    // nobody stands in a doorway, nor in another's place
    if (doors.some((door) => Math.abs(door.z - z) < consist.spec.doorWidth / 2 + 0.25)) continue;
    if (found.some((r) => r.seat === null && Math.sign(r.x) === side && Math.abs(r.z - z) < APART)) continue;
    // facing out of the window on their side: -x is a yaw of +90 degrees
    found.push({ x: side * STRAP, z, yaw: (-side * Math.PI) / 2, seat: null, seed: random() });
    i++;
  }
  return found;
}

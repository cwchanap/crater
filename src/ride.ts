/** How a rental bike moves: its speed, where it heads and how it leans. Nothing here knows of walls or models. */
import { angleDelta, clamp, damp } from './math';

/** m/s: pedalling along, flat out, and walking it backwards. */
export const CRUISE = 9;
export const FAST = 13.5;
const REVERSE = 1.6;
/** m/s²: pushing off, letting it roll, and on the brakes. */
const PUSH = 4.5;
const COAST = 1.6;
const BRAKE = 10;
/** rad/s: how quickly it comes round at most, and how quickly A and D turn the view that it follows. */
const TURN = 2.6;
const STEER = 1.7;
/** m/s²: at speed the tyres hold only this much, which makes the curves wider. */
const GRIP = 13;
/** rad */
const MAX_LEAN = 0.42;
/** m the bike rolls for one turn of the wheels and of the cranks. */
const WHEEL_ROUND = 2 * Math.PI * 0.26;
const CRANK_ROUND = 4.6;

export interface RideIntent {
  /** -1 (left) .. 1 (right) */
  x: number;
  /** -1 (brake, then back) .. 1 (pedal) */
  y: number;
  run: boolean;
}

export class Ride {
  /** m/s, below 0 going backwards. */
  speed = 0;
  /** rad, to the right. */
  lean = 0;
  /** rad the wheels and the cranks have turned. */
  wheel = 0;
  crank = 0;

  constructor(public yaw: number) {}

  /** rad that A and D turn the view, or the bike without one, in `dt`: no faster than the bike can follow. */
  steer(x: number, dt: number): number {
    return -x * Math.min(STEER, this.nimble * 0.8) * dt;
  }

  /** rad/s it can turn at this speed. */
  private get nimble(): number {
    return Math.min(TURN, GRIP / Math.max(Math.abs(this.speed), 0.1));
  }

  /**
   * Rides for `dt` towards where the view looks, or with none as A and D steer. Returns how far that goes, in metres
   * along `yaw`.
   */
  update(dt: number, { x, y, run }: RideIntent, view: number | null): number {
    const wanted = y > 0 ? y * (run ? FAST : CRUISE) : y < 0 ? -REVERSE : 0;
    const rate = y < 0 && this.speed > 0 ? BRAKE : y !== 0 && Math.abs(wanted) > Math.abs(this.speed) ? PUSH : COAST;
    this.speed += clamp(wanted - this.speed, -rate * dt, rate * dt);

    const turn = view === null ? this.steer(x, 1) : clamp(angleDelta(this.yaw, view) * 7, -this.nimble, this.nimble);
    this.yaw += turn * dt;
    this.lean = damp(this.lean, clamp((-turn * this.speed) / 9.8, -MAX_LEAN, MAX_LEAN), 7, dt);

    const metres = this.speed * dt;
    this.wheel += (metres / WHEEL_ROUND) * Math.PI * 2;
    // the feet rest while it rolls
    if (y > 0 && this.speed > 0) this.crank += (metres / CRANK_ROUND) * Math.PI * 2;
    return metres;
  }

  /** Something was in the way: `share` of the last stretch was ridden. Glancing off a wall costs little. */
  held(share: number): void {
    if (share < 0.95) this.speed *= Math.max(share, 0);
  }
}

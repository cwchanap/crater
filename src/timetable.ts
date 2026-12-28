/**
 * The timetable of the line (docs/railway.md): where every train is and what its doors do, worked out from the clock
 * alone, so that nothing has to be simulated and what is out of sight costs nothing. A train is told by its run: run n
 * of a track sets out n headways after run 0, and all runs of a track go the same way. Metres are along the track, at
 * the middle of the train.
 */

/** s from one train to the next. */
export const HEADWAY = 120;
/** s a train stands at a platform. */
export const DWELL = 20;
/** m/s, unless the train says otherwise, and m/s², both ways. */
const TOP = 25;
const PULL = 0.85;
/** m before and past the ends of its track that a train is followed: the whole of it is off the map there. */
const BEYOND = 300;
/** s after stopping that the doors start to open, s they take either way, and s they are shut before it starts. */
export const OPENS = 1;
export const SWING = 1.4;
export const SHUT = 1.5;

export interface Run {
  /** Which run of the track this is. */
  n: number;
  /** m along the track to the middle of the train, and m/s. */
  s: number;
  v: number;
  /** How far its doors are open, 0 to 1. */
  doors: number;
  /** The stop it is standing at, or null. */
  at: number | null;
  /** The stop it is coming to, the one it stands at included, or null once it has left the last. */
  next: number | null;
  /** s until it gets there, 0 while it stands. */
  eta: number;
  /** s until it starts again, only while it stands. */
  leaves: number;
}

/** From `t` on: `s0 + v0 τ + a τ²/2`. */
interface Leg {
  t: number;
  s: number;
  v: number;
  a: number;
}

/** How the trains of a track run, where that is not the usual. */
export interface Service {
  /** s on the clock at which run 0 sets out. */
  offset?: number;
  /** The most they do, m/s. */
  top?: number;
  /**
   * Whether they start out standing at the first stop with their doors open, for they came in on another track, and s they
   * still stand there; and whether they are gone from the last like that.
   */
  begins?: number;
  ends?: boolean;
}

export class Timetable {
  private readonly legs: Leg[] = [];
  /** s after setting out that a run arrives at each stop. */
  private readonly arrives: number[] = [];
  /** s a run stands at each stop. */
  private readonly dwells: number[];
  /** s a run takes from one end to the other. */
  readonly duration: number;
  private readonly offset: number;

  constructor(
    length: number,
    /** Metres along the track to each place a train stops, in the order it comes to them. */
    stops: readonly number[],
    private readonly service: Service = {},
  ) {
    const { offset = 0, top = TOP, begins, ends = false } = service;
    this.offset = offset;
    this.dwells = stops.map((_, i) => (i === 0 && begins) || DWELL);
    let t = 0;
    let s = -BEYOND;
    let v = 0;
    /** A stretch at one rate of change of the speed, for `lasts` seconds. */
    const leg = (a: number, lasts: number): void => {
      if (lasts <= 0) return;
      this.legs.push({ t, s, v, a });
      t += lasts;
      s += v * lasts + (a * lasts * lasts) / 2;
      v += a * lasts;
    };
    const braking = (top * top) / (2 * PULL);
    if (!begins) {
      // it comes in at speed, or if the first stop is that near, already slowing
      const lead = stops[0] - s;
      v = Math.min(top, Math.sqrt(2 * PULL * lead));
      leg(0, (lead - braking) / top);
      leg(-PULL, v / PULL);
    }
    for (let i = 0; i < stops.length; i++) {
      this.arrives.push(t);
      // exactly, whatever the sums above came to
      [s, v] = [stops[i], 0];
      leg(0, this.dwells[i]);
      if (i + 1 < stops.length) {
        const way = stops[i + 1] - s;
        const peak = Math.min(top, Math.sqrt(PULL * way));
        leg(PULL, peak / PULL);
        leg(0, (way - (peak * peak) / PULL) / peak);
        leg(-PULL, peak / PULL);
      }
    }
    if (!ends) {
      leg(PULL, top / PULL);
      leg(0, (length + BEYOND - s) / top);
    }
    this.duration = t;
  }

  /** When run n sets out, s on the clock. */
  private sets(n: number): number {
    return this.offset + n * HEADWAY;
  }

  /** Where run n is at `clock`, or null if it is not on the line then. */
  run(n: number, clock: number): Run | null {
    const t = clock - this.sets(n);
    if (t < 0 || t >= this.duration) return null;
    let i = this.legs.length - 1;
    while (this.legs[i].t > t) i--;
    const leg = this.legs[i];
    const since = t - leg.t;
    // Use the same absolute departure time as the audio cues at the boundary between stops.
    const next = this.arrives.findIndex((_, stop) => clock < this.departs(stop, n));
    const stood = next < 0 ? -1 : t - this.arrives[next];
    const at = stood >= 0 ? next : null;
    const leaves = at === null ? 0 : this.dwells[at] - stood;
    // a train that goes back has its doors open all the while
    const opened = at === 0 && this.service.begins ? 1 : (stood - OPENS) / SWING;
    const closing = at === this.arrives.length - 1 && this.service.ends ? 1 : (leaves - SHUT) / SWING;
    return {
      n,
      s: leg.s + leg.v * since + (leg.a * since * since) / 2,
      v: leg.v + leg.a * since,
      doors: at === null ? 0 : Math.min(1, Math.max(0, Math.min(opened, closing))),
      at,
      next: next < 0 ? null : next,
      eta: at === null && next >= 0 ? this.arrives[next] - t : 0,
      leaves,
    };
  }

  /** Every train on the line at `clock`, the one furthest along first. */
  runs(clock: number): Run[] {
    const runs: Run[] = [];
    for (let n = Math.ceil((clock - this.offset - this.duration) / HEADWAY); this.sets(n) <= clock; n++) {
      const run = this.run(n, clock);
      if (run) runs.push(run);
    }
    return runs;
  }

  /** The time on the clock at which run `n` arrives at stop `stop`. */
  when(stop: number, n: number): number {
    return this.sets(n) + this.arrives[stop];
  }

  /** The time on the clock at which run `n` leaves stop `stop`. */
  departs(stop: number, n: number): number {
    return this.when(stop, n) + this.dwells[stop];
  }

  /** s until each of the next `count` trains is at stop `stop`: 0 for one standing there now. */
  arrivals(stop: number, clock: number, count: number): number[] {
    // the first run that has not left that stop yet
    const first = Math.floor((clock - this.offset - this.arrives[stop] - this.dwells[stop]) / HEADWAY) + 1;
    return Array.from({ length: count }, (_, i) => Math.max(0, this.sets(first + i) + this.arrives[stop] - clock));
  }
}

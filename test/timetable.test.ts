import { describe, expect, it } from 'vitest';
import { DWELL, HEADWAY, Timetable, type Run } from '../src/timetable';

// as the line's inner track is: the first stop 1 km in, then 580 m, 1562 m and 1360 m
const STOPS = [1000, 1580, 3142, 4502];
const LENGTH = 5300;
const TRAIN = 220;

/** Run 0 of the timetable every `step` seconds from one end of the map to the other. */
function follow(timetable: Timetable, step: number): Run[] {
  const seen: Run[] = [];
  for (let t = 0; t < timetable.duration; t += step) seen.push(timetable.run(0, t)!);
  return seen;
}

describe('the timetable', () => {
  const timetable = new Timetable(LENGTH, STOPS);
  const step = 0.02;
  const way = follow(timetable, step);

  it('takes a train from before the track to past it without a jump in place or speed', () => {
    expect(way[0].s).toBeLessThan(-TRAIN);
    expect(way.at(-1)!.s).toBeGreaterThan(LENGTH + TRAIN);
    for (let i = 1; i < way.length; i++) {
      const moved = way[i].s - way[i - 1].s;
      expect(moved).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.abs(moved - ((way[i].v + way[i - 1].v) / 2) * step)).toBeLessThan(0.001);
      expect(Math.abs(way[i].v - way[i - 1].v)).toBeLessThanOrEqual(0.85 * step + 1e-9);
      expect(way[i].v).toBeLessThanOrEqual(25 + 1e-9);
      expect(way[i].v).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it('stops dead at each stop, for its dwell, and nowhere else', () => {
    for (const [i, s] of STOPS.entries()) {
      const there = way.filter((run) => run.at === i);
      expect(there.length * step).toBeCloseTo(DWELL, 1);
      for (const run of there) {
        expect(run.s).toBe(s);
        expect(run.v).toBe(0);
      }
    }
    for (const run of way) if (run.at === null) expect(run.v).toBeGreaterThan(0);
  });

  it('opens the doors only while it stands, and has them shut again before it starts', () => {
    for (const run of way) {
      if (run.v > 0) expect(run.doors).toBe(0);
      if (run.at !== null && run.leaves < 1) expect(run.doors).toBe(0);
    }
    for (let i = 0; i < STOPS.length; i++) {
      const doors = way.filter((run) => run.at === i).map((run) => run.doors);
      expect(doors[0]).toBe(0);
      expect(doors.at(-1)).toBe(0);
      // wide open for most of the stop
      expect(doors.filter((open) => open === 1).length * step).toBeGreaterThan(DWELL * 0.7);
    }
    // they slide: no step from shut to open
    for (let i = 1; i < way.length; i++) expect(Math.abs(way[i].doors - way[i - 1].doors)).toBeLessThan(step);
  });

  it('knows which stop comes next and how long that is', () => {
    let stop: number | null = 0;
    for (const [i, run] of way.entries()) {
      if (run.next !== stop) {
        expect(run.next).toBe(stop === null || stop + 1 === STOPS.length ? null : stop + 1);
        stop = run.next;
      }
      if (run.next === null || run.at !== null) expect(run.eta).toBe(0);
      else expect(way[Math.round((i * step + run.eta) / step) + 1].at).toBe(run.next);
    }
    expect(stop).toBeNull();
  });

  it('keeps the trains a train apart, one every headway', () => {
    for (let clock = 0; clock < 1200; clock += 0.5) {
      const runs = timetable.runs(clock);
      for (let i = 1; i < runs.length; i++) {
        expect(runs[i].n).toBe(runs[i - 1].n + 1);
        expect(runs[i - 1].s - runs[i].s).toBeGreaterThan(TRAIN + 100);
      }
      expect(runs.length).toBeGreaterThanOrEqual(Math.floor(timetable.duration / HEADWAY));
      expect(runs).toEqual(runs.map((run) => timetable.run(run.n, clock)));
    }
    expect(timetable.run(1, 0)).toBeNull();
    expect(timetable.run(0, timetable.duration + 1)).toBeNull();
  });

  it('sets the runs of a track off by its offset', () => {
    const late = new Timetable(LENGTH, STOPS, 45);
    expect(late.run(3, 500)).toEqual(timetable.run(3, 455));
  });

  it('tells when the next trains are due at a stop, the standing one first', () => {
    for (let clock = 0; clock < 900; clock += 0.25) {
      for (let stop = 0; stop < STOPS.length; stop++) {
        const [first, second] = timetable.arrivals(stop, clock, 2);
        const standing = timetable.runs(clock).some((run) => run.at === stop);
        expect(first === 0).toBe(standing);
        if (!standing) expect(first).toBeLessThanOrEqual(HEADWAY - DWELL);
        else expect(second).toBeGreaterThan(HEADWAY - DWELL - 1);
        if (first > 0) expect(timetable.runs(clock + first + 0.01).some((run) => run.at === stop)).toBe(true);
        expect(second - first).toBeLessThanOrEqual(HEADWAY + 1e-6);
      }
    }
  });

  it('comes in already braking when the first stop is near the end of the track', () => {
    const short = new Timetable(1000, [20]);
    const run = short.run(0, 0)!;
    expect(run.s).toBe(-300);
    expect(run.v).toBeLessThan(25);
    expect(follow(short, 0.1).some((r) => r.at === 0 && r.s === 20)).toBe(true);
  });
});

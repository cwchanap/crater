import { describe, expect, it } from 'vitest';
import { AMBER, BLINK, DONT_WALK, GREEN, pedState, RED, redFor, signalState, untilGreen, WALK } from '../src/lights';
import type { LightGroup } from '../src/world';

/** The state in the middle of each second of one cycle. */
const states = (group: LightGroup): number[] => Array.from({ length: group[2] }, (_, t) => signalState(t + 0.5, group));

describe('the traffic lights', () => {
  it('are green for as long as their group says, amber for 3 s and red for the rest of the cycle', () => {
    expect(states([0, 20, 52])).toEqual([...Array(20).fill(GREEN), ...Array(3).fill(AMBER), ...Array(29).fill(RED)]);
    expect(states([0, 24, 104])).toEqual([...Array(24).fill(GREEN), ...Array(3).fill(AMBER), ...Array(77).fill(RED)]);
  });

  it('turn green where their group starts, so that two half a cycle apart are never both let go', () => {
    const [first, second] = [states([0, 20, 52]), states([26, 20, 52])];
    expect(second.slice(26)).toEqual(first.slice(0, 26));
    expect(first.every((state, t) => state === RED || second[t] === RED)).toBe(true);
  });

  it('are the same every cycle, before the start as after it', () => {
    expect(signalState(7, [7, 20, 52])).toBe(GREEN);
    expect(signalState(6.9, [7, 20, 52])).toBe(RED);
    expect(signalState(52 * 100 + 27.5, [7, 20, 52])).toBe(AMBER);
    expect(signalState(104 * 100 + 28, [27.9, 57, 104])).toBe(GREEN);
  });

  it('tell how long the red has lasted and will last', () => {
    expect(redFor(24, [0, 20, 52])).toBeCloseTo(1);
    expect(redFor(10, [0, 20, 52])).toBeLessThan(0);
    expect(untilGreen(24, [0, 20, 52])).toBeCloseTo(28);
    expect(untilGreen(24, [26, 20, 52])).toBeCloseTo(2);
    expect(untilGreen(90, [27.9, 57, 104])).toBeCloseTo(41.9);
  });
});

describe('the pedestrian lights', () => {
  const states = (group: LightGroup): number[] => Array.from({ length: group[2] }, (_, t) => pedState(t + 0.5, group));

  it('walk from 1 s into the red of the cars they stop, blink from 10 s before their green and stop 2 s before it', () => {
    expect(states([0, 20, 52])).toEqual([
      ...Array(24).fill(DONT_WALK),
      ...Array(18).fill(WALK),
      ...Array(8).fill(BLINK),
      ...Array(2).fill(DONT_WALK),
    ]);
    // at a scramble: all the cars' greens are one, and its red is the walkers'
    expect(states([0, 57, 104])).toEqual([
      ...Array(61).fill(DONT_WALK),
      ...Array(33).fill(WALK),
      ...Array(8).fill(BLINK),
      ...Array(2).fill(DONT_WALK),
    ]);
  });

  it('never let anyone walk or blink while those cars have green or amber', () => {
    for (const [green, cycle] of [
      [20, 52],
      [57, 104],
    ]) {
      for (const start of [0, 7.3, 33.1, 51.9]) {
        const group: LightGroup = [start, green, cycle];
        for (let time = 0; time < 2 * cycle; time += 0.05) {
          if (signalState(time, group) !== RED) expect(pedState(time, group)).toBe(DONT_WALK);
        }
      }
    }
  });

  it('turn with their group', () => {
    expect(states([7, 20, 52]).slice(7)).toEqual(states([0, 20, 52]).slice(0, 45));
  });
});

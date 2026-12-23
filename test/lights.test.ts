import { describe, expect, it } from 'vitest';
import { AMBER, BLINK, DONT_WALK, GREEN, pedState, RED, redFor, signalState, untilGreen, WALK } from '../src/lights';

const states = (offset: number, phase: number): number[] => Array.from({ length: 52 }, (_, t) => signalState(t + 0.5, offset, phase));

describe('the traffic lights', () => {
  it('are green for 20 s, amber for 3 and red for the rest of 52', () => {
    expect(states(0, 0)).toEqual([...Array(20).fill(GREEN), ...Array(3).fill(AMBER), ...Array(29).fill(RED)]);
  });

  it('turn half a cycle later in phase 1, so that crossing roads are never both let go', () => {
    const [first, second] = [states(0, 0), states(0, 1)];
    expect(second.slice(26)).toEqual(first.slice(0, 26));
    expect(first.every((state, t) => state === RED || second[t] === RED)).toBe(true);
  });

  it('are shifted by the offset, before the start of the walk as after it', () => {
    expect(signalState(7, 7, 0)).toBe(GREEN);
    expect(signalState(6.9, 7, 0)).toBe(RED);
    expect(signalState(52 * 100 + 27.5, 7, 0)).toBe(AMBER);
  });

  it('tell how long the red has lasted and will last', () => {
    expect(redFor(24, 0, 0)).toBeCloseTo(1);
    expect(redFor(10, 0, 0)).toBeLessThan(0);
    expect(untilGreen(24, 0, 0)).toBeCloseTo(28);
    expect(untilGreen(24, 0, 1)).toBeCloseTo(2);
  });
});

describe('the pedestrian lights', () => {
  const states = (offset: number, phase: number): number[] => Array.from({ length: 52 }, (_, t) => pedState(t + 0.5, offset, phase));

  it('walk from 1 s into the red of the cars they stop, blink from 10 s before their green and stop 2 s before it', () => {
    expect(states(0, 0)).toEqual([
      ...Array(24).fill(DONT_WALK),
      ...Array(18).fill(WALK),
      ...Array(8).fill(BLINK),
      ...Array(2).fill(DONT_WALK),
    ]);
  });

  it('never let anyone walk or blink while those cars have green or amber', () => {
    for (const phase of [0, 1]) {
      for (const offset of [0, 7.3, 33.1, 51.9]) {
        for (let time = 0; time < 104; time += 0.05) {
          if (signalState(time, offset, phase) !== RED) expect(pedState(time, offset, phase)).toBe(DONT_WALK);
        }
      }
    }
  });

  it('turn with their group: shifted by its offset, and half a cycle later in phase 1', () => {
    expect(states(7, 0).slice(7)).toEqual(states(0, 0).slice(0, 45));
    expect(states(0, 1).slice(26)).toEqual(states(0, 0).slice(0, 26));
  });
});

import { describe, expect, it } from 'vitest';
import { AMBER, GREEN, RED, redFor, signalState, untilGreen } from '../src/lights';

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

import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from '../src/quality';

/** Runs for `seconds` at a steady frame rate. */
function run(resolution: AdaptiveResolution, fps: number, seconds: number): void {
  for (let i = 0; i < fps * seconds; i++) resolution.sample(1 / fps);
}

describe('adaptive resolution', () => {
  it('starts below the maximum and climbs to it only while frames are fast', () => {
    const resolution = new AdaptiveResolution(2, 55, 1.5);
    expect(resolution.ratio).toBe(1.5);
    run(resolution, 54, 30);
    expect(resolution.ratio).toBe(1.5);
    run(resolution, 60, 30);
    expect(resolution.ratio).toBe(2);
  });

  it('backs off when slow and never returns to a ratio that was too much', () => {
    const resolution = new AdaptiveResolution(2, 55, 1.5);
    run(resolution, 30, 2.1);
    expect(resolution.ratio).toBeLessThan(1.5);
    run(resolution, 60, 60);
    expect(resolution.ratio).toBeLessThan(1.5);
  });
});

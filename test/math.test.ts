import { describe, expect, it } from 'vitest';
import { angleDelta, forwardFromYaw, rightFromYaw, yawFromDirection } from '../src/math';

const near = (v: readonly number[], w: readonly number[]): void => v.forEach((n, i) => expect(n).toBeCloseTo(w[i], 6));

describe('yaw convention', () => {
  it('has yaw 0 looking north (-Z) with east (+X) on the right', () => {
    near(forwardFromYaw(0), [0, -1]);
    near(rightFromYaw(0), [1, 0]);
  });

  it('turns towards west as yaw grows', () => {
    near(forwardFromYaw(Math.PI / 2), [-1, 0]);
    near(rightFromYaw(Math.PI / 2), [0, -1]);
  });

  it('inverts direction to yaw', () => {
    for (const yaw of [-3, -1.2, 0, 0.4, 2.9]) expect(yawFromDirection(...forwardFromYaw(yaw))).toBeCloseTo(yaw, 6);
  });

  it('turns the short way round', () => {
    expect(angleDelta(3, -3)).toBeCloseTo(Math.PI * 2 - 6, 6);
    expect(angleDelta(-3, 3)).toBeCloseTo(6 - Math.PI * 2, 6);
  });
});

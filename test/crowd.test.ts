import { describe, expect, it } from 'vitest';
import { outfit, visibility } from '../src/crowd';
import { mulberry32 } from '../src/math';

// the camera 5.5 m behind (south of) a player at the origin
const lens = { x: 0, z: 5.5 };
const player = { x: 0, z: 0 };

describe('what pedestrians wear', () => {
  it('puts the office worker in one dark cloth and leaves the others to mix', () => {
    const random = mulberry32(1);
    const suits = Array.from({ length: 40 }, () => outfit('person_a', random));
    expect(suits.every(([top, trousers]) => top === trousers && top >> 16 < 0x60)).toBe(true);
    const others = Array.from({ length: 40 }, () => outfit('person_b', random));
    expect(others.some(([top, trousers]) => top !== trousers)).toBe(true);
  });
});

describe('which pedestrians are drawn', () => {
  it('hides anyone close to the camera, on either side of it', () => {
    for (const [x, z] of [
      [1.5, 5.5],
      [-2, 5],
      [0, 7],
    ])
      expect(visibility(x, z, lens, player)).toBe(0);
  });

  it('hides anyone standing between the camera and the player, fading at the edges', () => {
    expect(visibility(0, 2, lens, player)).toBe(0);
    expect(visibility(0.5, 1.5, lens, player)).toBe(0);
    const edge = visibility(0.95, 2, lens, player);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it('draws people to the side, level with the player or beyond', () => {
    for (const [x, z] of [
      [2, 2],
      [0.8, 0],
      [0, -0.7],
      [0, -20],
      [3, 6],
    ])
      expect(visibility(x, z, lens, player)).toBe(1);
  });

  it('in first person, where the lens is the eyes, only hides those about to fill the screen', () => {
    for (const [x, z] of [
      [0, -1],
      [0, -1.5],
      [1, 0],
      [0, 1.2],
    ])
      expect(visibility(x, z, player, player, true)).toBe(1);
    expect(visibility(0, -0.5, player, player, true)).toBe(0);
    const edge = visibility(0, -0.75, player, player, true);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });
});

import { describe, expect, it } from 'vitest';
import { boundsOf, CITIES, cityAt, cityOf, farOff } from '../src/cities';
import { guides } from './eastern';

const [tokyo, osaka] = CITIES;
const box = (minX: number, minZ: number, maxX: number, maxZ: number) => ({ minX, minZ, maxX, maxZ });

describe('the cities', () => {
  it('have each section in one of them, whole', () => {
    for (const [name, { district, landmarks }] of Object.entries(guides)) {
      const city = name.startsWith('osaka/') ? osaka : tokyo;
      expect(cityOf(district), name).toBe(city);
      expect(cityAt({ x: district.box[2] }), name).toBe(city);
      expect(
        landmarks.every((l) => cityAt(l) === city),
        name,
      ).toBe(true);
    }
  });

  it('have bounds of their own', () => {
    const strips = [box(0, 0, 10, 20), box(10, -5, 30, 10), box(-20_500, 0, -20_000, 50), box(-20_000, 50, -19_000, 90)];
    const whole = { ...box(-20_500, -5, 30, 90), strips };
    expect(boundsOf(tokyo, whole)).toEqual(box(0, -5, 30, 20));
    expect(boundsOf(osaka, whole)).toEqual(box(-20_500, 0, -19_000, 90));
    expect(boundsOf(tokyo, box(0, 0, 10, 20))).toEqual(box(0, 0, 10, 20));
  });

  it('say how far off a place is, and of one in the other city which that is', () => {
    expect(farOff({ x: 0, z: 0 }, { x: 300, z: 400 })).toBe('500 m');
    expect(farOff({ x: -20_000, z: 0 }, { x: -20_000, z: 1500 })).toBe('1.5 km');
    expect(farOff({ x: -20_000, z: 0 }, { x: 0, z: 0 })).toBe('Tokyo');
    expect(farOff({ x: 0, z: 0 }, { x: -20_000, z: 0 })).toBe('Osaka');
  });
});

import { Color, Matrix3 } from 'three';
import { describe, expect, it } from 'vitest';
import { beforeToneMapping } from '../src/filmic';

/** three's ACESFilmicToneMapping at exposure 1, from its tonemapping_pars_fragment chunk. */
function toneMapped(color: Color): Color {
  const input = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
  const output = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
  const fit = (v: number): number => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const c = color
    .clone()
    .multiplyScalar(1 / 0.6)
    .applyMatrix3(input);
  return c.setRGB(fit(c.r), fit(c.g), fit(c.b)).applyMatrix3(output);
}

describe('a colour drawn for the tone mapping', () => {
  it.each([
    [0.78, 0.78, 0.78],
    [0.02, 0.02, 0.02],
    [0.1, 0.4, 0.35],
    [0.6, 0.3, 0.1],
  ])('comes out on the screen as wanted: %f, %f, %f', (r, g, b) => {
    const seen = toneMapped(beforeToneMapping(new Color().setRGB(r, g, b)));
    expect(seen.r).toBeCloseTo(r, 3);
    expect(seen.g).toBeCloseTo(g, 3);
    expect(seen.b).toBeCloseTo(b, 3);
  });

  it('is that of full light for anything brighter', () => {
    const full = beforeToneMapping(new Color(1, 1, 1));
    const over = beforeToneMapping(new Color(3, 3, 3));
    expect(full.toArray().every((v) => Number.isFinite(v) && v > 1)).toBe(true);
    // white stays white under the mapping, give or take its rounding
    expect(over.r / full.r).toBeCloseTo(1, 1);
  });

  it('is never negative, however pure', () => {
    const { r, g, b } = beforeToneMapping(new Color().setRGB(0, 0, 0.8));
    expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(0.8);
  });
});

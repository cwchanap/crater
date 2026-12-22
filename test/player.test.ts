import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { hinge } from '../src/player';

/** A leg hanging from the hip: a vertex above the knee, one well below it, both facing forwards. */
function leg(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.2, 0, 0, -0.8, 0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 3));
  return geometry;
}

describe('knees and elbows', () => {
  it('folds only what hangs below the joint, backwards for a positive angle', () => {
    const geometry = leg();
    hinge(geometry, -0.4)(Math.PI / 2);
    const position = geometry.getAttribute('position');
    expect([position.getY(0), position.getZ(0)]).toEqual([expect.closeTo(-0.2), expect.closeTo(0)]);
    expect([position.getY(1), position.getZ(1)]).toEqual([expect.closeTo(-0.4), expect.closeTo(-0.4)]);
    expect(geometry.getAttribute('normal').getY(1)).toBeCloseTo(-1);
  });

  it('bends from the rest pose every time', () => {
    const geometry = leg();
    const bend = hinge(geometry, -0.4);
    bend(1);
    bend(0);
    expect(geometry.getAttribute('position').getY(1)).toBeCloseTo(-0.8);
    expect(geometry.getAttribute('position').getZ(1)).toBeCloseTo(0);
  });
});

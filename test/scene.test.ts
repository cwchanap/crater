import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { CoverMask } from '../src/collision';
import { addCover } from '../src/scene';

/** A level 6 m triangle at height y, seen from below when `down`. */
function slab(x: number, y: number, down: boolean): Mesh {
  const corners = [x, y, 0, x + 6, y, 0, x, y, 6];
  if (!down) corners.splice(3, 6, ...corners.slice(6), ...corners.slice(3, 6));
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3)));
}

describe('low ceilings for the camera', () => {
  it('marks undersides at clearance height, not roofs or high overhangs', () => {
    const mask = new CoverMask();
    addCover(mask, slab(0, 5, true));
    addCover(mask, slab(20, 5, false));
    addCover(mask, slab(40, 9, true));
    expect(mask.covers(1, 1)).toBe(true);
    expect(mask.covers(21, 1)).toBe(false);
    expect(mask.covers(41, 1)).toBe(false);
  });
});

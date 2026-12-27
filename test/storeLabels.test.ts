// @vitest-environment happy-dom
import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeLabels } from '../src/storeLabels';
import type { StoreLabel } from '../src/world';
import { fakeCanvas } from './canvas.fixture';

afterEach(() => vi.restoreAllMocks());

const board = (more: Partial<StoreLabel> = {}): StoreLabel => ({
  ...{ t: '激安\n¥398', x: 1, y: 2, z: -3, yaw: 0, w: 1, h: 0.5, bg: '#ffd400', fg: '#d8101a' },
  ...more,
});

describe('the boards inside a store', () => {
  it('are none for a store without', () => {
    expect(storeLabels([], 4)).toBeNull();
  });

  it('are lettered once for all that look the same, line by line and apart from each other', () => {
    const canvases = fakeCanvas();
    const labels = [board(), board({ x: 4, yaw: 90 }), board({ t: 'レジ', w: 6, h: 0.4 }), board({ t: '免税', h: 0.3 })];
    const { material } = storeLabels(labels, 4)!;
    const [ctx] = canvases.all;
    expect(material.map).toMatchObject({ image: ctx.canvas, anisotropy: 4 });
    expect(ctx.of('fillText').map((c) => c.args[0])).toEqual(['激安', '¥398', 'レジ', '免税']);
    const [first, second] = ctx.of('fillText');
    expect(second.at[1]).toBeGreaterThan(first.at[1]);
    // each has its rim, and the next one starts clear of it: beside it, or in a row below
    const rims = ctx.of('fillRect').filter((_, i) => i % 2 === 0);
    const boxes = rims.map((c) => c.args as [number, number, number, number]);
    for (const [i, [x, y, w, h]] of boxes.entries()) {
      expect(x + w).toBeLessThanOrEqual(ctx.canvas.width);
      expect(y + h).toBeLessThanOrEqual(ctx.canvas.height);
      for (const [x2, y2, w2, h2] of boxes.slice(i + 1)) expect(x + w < x2 || x2 + w2 < x || y + h < y2 || y2 + h2 < y).toBe(true);
    }
  });

  it('hang where they are to, and read from left to right from either side', () => {
    fakeCanvas();
    const { geometry } = storeLabels([board({ yaw: -90 })], 1)!;
    const [position, uv, index] = [geometry.getAttribute('position'), geometry.getAttribute('uv'), geometry.getIndex()!];
    expect([position.count, index.count]).toEqual([8, 12]);
    const at = (i: number): Vector3 => new Vector3().fromBufferAttribute(position, i);
    const normals = [0, 6].map((i) => {
      const [a, b, c] = [0, 1, 2].map((k) => at(index.getX(i + k)));
      return b.clone().sub(a).cross(c.sub(a)).normalize();
    });
    // the front faces -x, into the shop from a wall on the right
    expect(normals[0].x).toBeCloseTo(-1);
    expect(normals[1].x).toBeCloseTo(1);
    normals.forEach((normal, side) => {
      const [left, right] = [at(side * 4), at(side * 4 + 1)];
      expect(uv.getX(side * 4)).toBeLessThan(uv.getX(side * 4 + 1));
      // to the right, for someone looking at it
      const rightward = new Vector3(0, 1, 0).cross(normal);
      expect(right.clone().sub(left).normalize().dot(rightward)).toBeCloseTo(1);
      expect(left.distanceTo(right)).toBeCloseTo(1);
      expect([left.x, left.y]).toEqual([1, 1.75]);
    });
  });

  it('says so where there is no 2D canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() => storeLabels([board()], 1)).toThrow('2D canvas');
  });
});

// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWordAtlas } from '../src/boards';
import { fakeCanvas } from './canvas.fixture';

afterEach(() => vi.restoreAllMocks());

describe('the words on shopfronts and billboards', () => {
  it('are lettered white on black, two to a row, each in a cell of its own, food and drink first', () => {
    const canvases = fakeCanvas();
    const texture = createWordAtlas(4);
    const [ctx] = canvases.all;
    expect(texture.image).toBe(ctx.canvas);
    expect([texture.anisotropy, ctx.canvas.width, ctx.canvas.height]).toEqual([4, 512, 768]);
    expect(ctx.of('fillRect').map((c) => [c.fillStyle, c.args])).toEqual([['#000', [0, 0, 512, 768]]]);

    const words = ctx.of('fillText');
    expect(words.every((c) => c.fillStyle === '#fff')).toBe(true);
    // the shader counts on where they are: the first fourteen are the eateries
    expect([0, 13, 14].map((i) => words[i].args[0])).toEqual(['居酒屋', 'COFFEE', '薬']);
    const cells = words.map((c) => `${Math.floor(c.at[0] / 256)},${Math.floor(c.at[1] / 64)}`);
    expect(cells).toEqual(words.map((_, i) => `${i % 2},${Math.floor(i / 2)}`));
    // and no word may run into the next cell
    expect(words.every((c) => (c.args[3] as number) < 256)).toBe(true);
  });

  it('says so where there is no 2D canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() => createWordAtlas(1)).toThrow('2D canvas');
  });
});

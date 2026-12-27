// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StationPlan } from '../src/plan';
import type { SheetData } from '../src/world';
import { fakeCanvas, type FakeContext } from './canvas.fixture';
import { station } from './station.fixture';

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (canvases = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

/** Twice the signed area of each triangle path: moveTo then two lineTo, before the walls begin. */
function windings(ctx: FakeContext): number[] {
  const fill = ctx.calls.findIndex((c) => c.op === 'fill');
  const points = ctx.calls.slice(0, fill).filter((c) => c.op === 'moveTo' || c.op === 'lineTo');
  return Array.from({ length: points.length / 3 }, (_, i) => {
    const [a, b, c] = points.slice(i * 3, i * 3 + 3).map((p) => p.at);
    return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  });
}

describe('the plan of the station', () => {
  it('draws each sheet once, up front, at three pixels to the metre with a margin of two', () => {
    new StationPlan(station.sheets);
    expect(canvases.all).toHaveLength(3);
    // the hall spans x 10..30 and z -5..5
    const hall = canvases.all[1];
    expect([hall.canvas.width, hall.canvas.height]).toEqual([72, 42]);
    // its west wall starts at (10, 0), which is 2 m and 7 m from the corner of the drawing
    const stroke = hall.calls.findIndex((c) => c.op === 'fill');
    expect(hall.calls.slice(stroke).find((c) => c.op === 'lineTo')!.at).toEqual([6, 21]);
    expect(hall.of('stroke')).toHaveLength(station.sheets[1].walls.length);
  });

  it('leaves out what stays over the street, whose places among the sheets stay the same', () => {
    const [stair, hall, other] = station.sheets;
    const platform: SheetData = { ...hall, points: hall.points.map((v, i) => (i % 3 === 1 ? 7 : v)) };
    const plan = new StationPlan([stair, platform, other]);
    expect(canvases.all).toHaveLength(2);
    const ctx = canvases.of(document.createElement('canvas'));
    plan.draw(ctx as unknown as CanvasRenderingContext2D, 2, 0, 0, 1);
    expect(ctx.of('drawImage').map((c) => [c.args[0], c.alpha])).toEqual([
      [canvases.all[0].canvas, 0.3],
      [canvases.all[1].canvas, 1],
    ]);
  });

  it('winds every triangle the same way, so that shared edges do not cancel', () => {
    const [sheet] = station.sheets;
    // the same floor with its second quad wound the other way round
    const flipped: SheetData = { ...sheet, triangles: [...sheet.triangles.slice(0, 6), 4, 6, 5, 4, 7, 6] };
    new StationPlan([flipped]);
    const turns = windings(canvases.all[0]);
    expect(turns).toHaveLength(4);
    expect(turns.every((t) => t > 0)).toBe(true);
  });

  it('draws the other sheets dim and the current one bright on top, placed about the player', () => {
    const plan = new StationPlan(station.sheets);
    const screen = document.createElement('canvas');
    const ctx = canvases.of(screen);
    plan.draw(ctx as unknown as CanvasRenderingContext2D, 1, 10, 0, 2);
    const drawn = ctx.of('drawImage');
    expect(drawn.map((c) => [c.args[0], c.alpha])).toEqual([
      [canvases.all[0].canvas, 0.3],
      [canvases.all[2].canvas, 0.3],
      [canvases.all[1].canvas, 1],
    ]);
    // the hall's corner is 2 m west and 7 m north of a player at its door
    expect(drawn[2].args.slice(1)).toEqual([-4, -14, 48, 28]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it('draws them all dim from a sheet it does not know', () => {
    const plan = new StationPlan(station.sheets);
    const ctx = canvases.of(document.createElement('canvas'));
    plan.draw(ctx as unknown as CanvasRenderingContext2D, 7, 0, 0, 1);
    expect(ctx.of('drawImage').map((c) => c.alpha)).toEqual([0.3, 0.3, 0.3]);
  });

  it('says so where there is no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => new StationPlan(station.sheets)).toThrow('2D canvas');
  });
});

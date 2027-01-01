import { describe, expect, it } from 'vitest';
import { RailMap, type MapLine } from '../src/railMap';
import { FakeContext } from './canvas.fixture';
import { isBuilt, read } from './builtCity';
import { addEast } from './eastern';
import { railway } from './rail.fixture';
import { fixtureWorld } from './world.fixture';
import type { RailwayData } from '../src/world';

const rail = new RailMap(railway);
const [blue, red] = rail.lines;
const named = (name: string) => rail.stations.find((station) => station.name === name)!;

/** What is drawn at this scale, with (0, 0) of the ground at that of the canvas. */
function draw(scale: number, only: MapLine | null = null) {
  const ctx = new FakeContext({} as HTMLCanvasElement);
  const at = ({ x, z }: { x: number; z: number }) => ({ x: x * scale, y: z * scale });
  const places = rail.draw(ctx as unknown as CanvasRenderingContext2D, at, scale, only);
  return { ctx, places, of: (name: string) => places.get(named(name))!.flat() };
}

describe('the railways on the map', () => {
  it('have each line once, there and back, with its stations in the order of the ride', () => {
    expect(rail.lines.map(({ code, color }) => [code, color])).toEqual([
      ['B', '#0000ff'],
      ['R', '#ff0000'],
    ]);
    expect(rail.lines.map((line) => line.stations.map(({ name }) => name))).toEqual([
      ['West', 'Middle', 'East'],
      ['West', 'Middle', 'South'],
    ]);
  });

  it('take what two lines call by one name for one station, with its number on each', () => {
    expect(rail.stations).toHaveLength(4);
    expect(named('Middle').stops).toEqual([
      { code: 'B2', line: blue, x: 0, z: 0 },
      // where its own platform is
      { code: 'R2', line: red, x: 0, z: 10 },
    ]);
    // a number of its own on a line that is not the first there
    expect(named('West').stops.map(({ code }) => code)).toEqual(['B1', 'R1']);
    expect([named('East').x, named('East').z]).toEqual([1000, 0]);
  });

  it('keep apart stations of one name that are far from each other', () => {
    const far = structuredClone(railway);
    far.stations[4].nameJa = '東';
    expect(new RailMap(far).stations.filter(({ nameJa }) => nameJa === '東')).toHaveLength(2);
  });

  it('run from the first stop to the last, not on over the ends of the track', () => {
    const across = draw(1)
      .ctx.of('lineTo')
      .map(({ at }) => at[0]);
    expect([Math.min(...across), Math.max(...across)]).toEqual([-1000, 1000]);
  });

  it('are where their tracks are from close by, and from afar as wide apart as they can be told', () => {
    const close = draw(1).of('West');
    expect(close.map(({ x, y, stop }) => [x, y, stop.code])).toEqual([
      [expect.closeTo(-1000), expect.closeTo(0), 'B1'],
      [expect.closeTo(-1000), expect.closeTo(10), 'R1'],
    ]);
    // 10 m would be a pixel here
    const [a, b] = draw(0.1).of('West');
    expect(Math.abs(a.y - b.y)).toBeLessThan(1.1);
    const lanes = structuredClone(railway);
    lanes.tracks[2].line!.code = 'JC';
    const beside = new RailMap(lanes);
    const ctx = new FakeContext({} as HTMLCanvasElement) as unknown as CanvasRenderingContext2D;
    const [c, d] = beside
      .draw(ctx, ({ x, z }) => ({ x: x / 10, y: z / 10 }), 0.1, null)
      .get(beside.stations[0])!
      .flat();
    expect(Math.hypot(c.x - d.x, c.y - d.y)).toBeCloseTo(6);
  });

  it('have one mark for a station whose platforms are close together, and one each from so close by that they are not', () => {
    const marks = (scale: number): string[][] =>
      draw(scale)
        .places.get(named('West'))!
        .map((platforms) => platforms.map(({ stop }) => stop.code));
    expect(marks(1)).toEqual([['B1', 'R1']]);
    // the platforms are 10 m apart
    expect(marks(3.6)).toEqual([['B1', 'R1']]);
    expect(marks(3.7)).toEqual([['B1'], ['R1']]);
  });

  it('are drawn smaller where the whole city is on a small phone', () => {
    const widths = (scale: number): number[] =>
      draw(scale)
        .ctx.of('arc')
        .map(({ args }) => args[2] as number);
    expect(Math.max(...widths(0.1))).toBe(7);
    expect(Math.max(...widths(0.0125))).toBe(3.5);
    expect(Math.max(...widths(0.001))).toBeCloseTo(2.8);
  });

  it('have the one asked for stand out, with its stations alone', () => {
    const { ctx, places } = draw(0.1, blue);
    const strokes = ctx.of('stroke').map(({ alpha }) => alpha);
    // the other's edge and colour first, then its own
    expect(strokes.slice(0, 4)).toEqual([0.25, 0.25, 1, 1]);
    expect([...places.keys()].map(({ name }) => name)).toEqual(['West', 'Middle', 'East']);
    // not on the other's track as well
    expect([...places.values()].map((at) => at.length)).toEqual([1, 1, 1]);
  });

  it('each has a lane where it runs beside another in Tokyo', async () => {
    const { data, polygons, railway: small } = await fixtureWorld();
    const city = isBuilt ? read<RailwayData>('railway.json') : small;
    addEast(data, polygons, city);
    const all = new RailMap(city);
    /** Where a line is drawn at ten metres to the pixel, every 2.5 pixels. */
    const drawn = all.lines.map((line) => {
      const ctx = new FakeContext({} as HTMLCanvasElement);
      all.draw(ctx as unknown as CanvasRenderingContext2D, ({ x, z }) => ({ x: x / 10, y: z / 10 }), 0.1, line);
      // the others are faint
      return ctx.of('lineTo').flatMap(({ at, alpha }) => (alpha === 1 ? [at] : []));
    });
    for (const [i, line] of all.lines.entries()) {
      for (const [j, other] of all.lines.entries()) {
        if (i === j) continue;
        let [run, longest] = [0, 0];
        for (const [x, y] of drawn[i]) {
          run = drawn[j].some(([u, v]) => Math.hypot(u - x, v - y) < 4) ? run + 1 : 0;
          longest = Math.max(longest, run);
        }
        // they may cross, and come together where one ends
        expect(longest, `${line.code} on ${other.code}`).toBeLessThan(10);
      }
    }
  });
});

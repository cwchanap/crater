import { describe, expect, it } from 'vitest';
import { axisOf, pavingAlong, zoneOf } from '../src/station';
import { followFloor, measureFaces, measureSteps, PLAIN, setFloors } from '../src/stationFaces';
import { mirrored, shelve } from '../src/stationSigns';
import { Places } from '../src/places';
import { station, street } from './station.fixture';

/** Two triangles of a quad from corners in order round it. */
const quad = (a: number[], b: number[], c: number[], d: number[]): number[] => [...a, ...b, ...c, ...a, ...c, ...d];
/** A wall facing south along z = 0, from x0 to x1. */
const wall = (x0: number, x1: number): number[] => quad([x0, 0, 0], [x1, 0, 0], [x1, 3, 0], [x0, 3, 0]);

describe('what the station is measured for', () => {
  it('takes touching triangles in one plane as one face, measured from its left end', () => {
    const [first, second] = measureFaces([Float32Array.from(wall(0, 2)), Float32Array.from([...wall(2, 5), ...wall(9, 10)])]);
    // corner 0 is at x 0, and corner 0 of the second mesh at x 2 of the same face
    expect([first[1], first[2]]).toEqual([0, 5]);
    expect([second[1], second[2]]).toEqual([2, 5]);
    // the far wall has its own
    expect([second[6 * 4 + 1], second[6 * 4 + 2]]).toEqual([0, 1]);
  });

  it('keeps a face whole where its coarse positions make it bend a little', () => {
    const bent = quad([2, 0, 0], [5, 0, 0.006], [5, 3, 0.006], [2, 3, 0]);
    const [first, second] = measureFaces([Float32Array.from(wall(0, 2)), Float32Array.from(bent)]);
    expect(first[3]).toBe(second[3]);
    expect([second[1], second[2]]).toEqual([expect.closeTo(2), expect.closeTo(5)]);
  });

  it('keeps walls of two levels apart that stand in one plane', () => {
    const above = quad([1, 4, 0], [6, 4, 0], [6, 7, 0], [1, 7, 0]);
    const [lower, upper] = measureFaces([Float32Array.from(wall(0, 2)), Float32Array.from(above)]);
    expect([lower[2], upper[2]]).toEqual([2, 5]);
    expect(lower[3]).not.toBe(upper[3]);
  });

  it('follows the floor along the foot of a wall, at every height of it', () => {
    // the north wall of the fixture's stair, which falls 4 m in 8 and then runs level
    const beside = quad([0, -4.5, 0], [10, -4.5, 0], [10, 3, 0], [0, 3, 0]);
    const { positions, floors } = followFloor(new Places(street(), station), Float32Array.from(beside));
    floors.forEach((floor, v) => expect(floor).toBeCloseTo(Math.max(-positions[v * 3] / 2, -4), 1));
    // cut at the foot of the stair, so that the line holds between the corners too
    expect(positions.filter((x, i) => i % 3 === 0 && Math.abs(x - 8) < 0.21).length).toBeGreaterThan(0);
    const faces = measureFaces([positions]);
    setFloors(faces, [floors]);
    // nothing level is laid out beside a stair
    expect(faces[0][3]).toBeLessThan(0);
  });

  it('draws no floor line along a wall where the floor ends', () => {
    // along the hall's south wall and on past its east end, where there is nothing to stand on
    const past = quad([20, -4, 5], [36, -4, 5], [36, -1, 5], [20, -1, 5]);
    const { positions, floors } = followFloor(new Places(street(), station), Float32Array.from(past));
    floors.forEach((floor, v) => {
      if (positions[v * 3] < 29) expect(floor).toBeCloseTo(-4);
      if (positions[v * 3] > 31) expect(floor).toBeLessThan(-PLAIN / 2);
    });
    expect(floors.some((floor) => floor < -PLAIN / 2)).toBe(true);
  });

  it('gives steps the distance to their front edge', () => {
    // a riser 0.17 high facing south, and the tread above it running 0.3 north
    const riser = quad([0, 0, 0], [1, 0, 0], [1, 0.17, 0], [0, 0.17, 0]);
    const tread = quad([0, 0.17, 0], [1, 0.17, 0], [1, 0.17, -0.3], [0, 0.17, -0.3]);
    const distance = measureSteps(Float32Array.from([...riser, ...tread]));
    const at = (vertex: number): number => distance[vertex * 4];
    expect([at(0), at(2)]).toEqual([expect.closeTo(0.17), expect.closeTo(0)]);
    expect([at(6), at(8), at(11)]).toEqual([expect.closeTo(0), expect.closeTo(0.3), expect.closeTo(0.3)]);
  });

  it('marks the front of a step that leans across its width', () => {
    // it rises further from end to end than from foot to top
    const riser = quad([0, 0, 0], [3, 0.2, 0], [3, 0.37, 0], [0, 0.17, 0]);
    const tread = quad([0, 0.17, 0], [3, 0.37, 0], [3, 0.37, -0.3], [0, 0.17, -0.3]);
    const distance = measureSteps(Float32Array.from([...riser, ...tread]));
    expect([0, 1, 2, 5].map((v) => distance[v * 4])).toEqual([0.17, 0.17, 0, 0].map((d) => expect.closeTo(d, 2)));
    expect([6, 7, 8, 11].map((v) => distance[v * 4])).toEqual([0, 0, 0.3, 0.3].map((d) => expect.closeTo(d, 2)));
  });

  it('paves the walks on level floor only', () => {
    const places = new Places(street(), station);
    const level = pavingAlong(places, [{ sheet: 1, points: [12, 0, 28, 0] }]);
    expect(level.positions.length).toBeGreaterThan(0);
    expect(level.positions.filter((_, i) => i % 3 === 1).every((y) => Math.abs(y + 4) < 0.02)).toBe(true);
    expect(pavingAlong(places, [{ sheet: 0, points: [1, 1, 7, 1] }]).positions).toEqual([]);
  });

  it('tells the three parts of the station apart and which way a passage runs', () => {
    expect(['East-West Free Passage', 'Metro Promenade', 'Shinjuku Subnade'].map(zoneOf)).toEqual([0, 1, 2]);
    expect(axisOf([0, 0, 40, 0, 40, 6, 0, 6])).toBeCloseTo(0);
    expect(Math.abs(axisOf([0, 0, 6, 0, 6, 40, 0, 40]))).toBeCloseTo(Math.PI / 2);
  });
});

describe('station signs', () => {
  it('point the other way from behind', () => {
    expect([mirrored('left'), mirrored('right'), mirrored('up'), mirrored(undefined)]).toEqual(['right', 'left', 'up', undefined]);
  });

  it('are shelved without overlap, on as many pages as it takes', () => {
    const art = Array.from({ length: 40 }, () => ({ x: 0, y: 0, w: 600, h: 140, page: 0 }));
    const pages = shelve(art);
    expect(pages).toBeGreaterThan(1);
    for (const a of art) {
      expect(a.x + a.w).toBeLessThanOrEqual(2048);
      expect(a.y + a.h).toBeLessThanOrEqual(2048);
      expect(art.some((b) => b !== a && b.page === a.page && Math.abs(a.x - b.x) < a.w && Math.abs(a.y - b.y) < a.h)).toBe(false);
    }
  });
});

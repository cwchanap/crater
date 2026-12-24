import { describe, expect, it } from 'vitest';
import { distanceText, districtAt, locate, mapView } from '../src/wayfinding';
import type { Area, District } from '../src/world';

const NORTH: District = { id: 'north', code: 'NN', name: 'North', nameJa: '北', box: [-500, -1000, 500, 0] };
const SOUTH: District = { id: 'south', code: 'SS', name: 'South', nameJa: '南', box: [-500, 0, 500, 1000] };
const area = (name: string, x: number, z: number, r: number): Area => ({ name, nameJa: name, x, z, r });
const CITY = {
  districts: [NORTH, SOUTH],
  areas: [area('Gate', 0, -500, 100), area('Market', 0, 500, 200), area('Alley', 50, 500, 60), area('Edge', 0, 30, 100)],
};

describe('the district of a point', () => {
  it('is the one whose box it is in', () => {
    expect(districtAt(CITY.districts, 10, -1)).toBe(NORTH);
    expect(districtAt(CITY.districts, 10, 1)).toBe(SOUTH);
  });

  it('is the nearest one outside them all', () => {
    expect(districtAt(CITY.districts, 900, 400)).toBe(SOUTH);
    expect(districtAt(CITY.districts, 0, -2000)).toBe(NORTH);
  });
});

describe('the area of a point', () => {
  it('is numbered among the areas of its district', () => {
    expect(locate(CITY, 0, -480)).toMatchObject({ district: NORTH, area: { name: 'Gate' }, number: 1 });
    expect(locate(CITY, -100, 500)).toMatchObject({ district: SOUTH, area: { name: 'Market' }, number: 1 });
  });

  it('is the one the point is deepest inside', () => {
    expect(locate(CITY, 55, 500)).toMatchObject({ area: { name: 'Alley' }, number: 2 });
  });

  it('is none away from them all, and the district then the one the point is in', () => {
    expect(locate(CITY, 400, 900)).toEqual({ district: SOUTH, area: null, number: 0 });
    expect(locate(CITY, 400, -900)).toEqual({ district: NORTH, area: null, number: 0 });
  });

  it('may be a neighbour’s across a border, and brings its district with it', () => {
    // Edge is centred in the south and reaches into the north
    expect(locate(CITY, 0, -10)).toMatchObject({ district: SOUTH, area: { name: 'Edge' }, number: 3 });
  });

  it('is the deeper one where areas of two districts meet', () => {
    const areas = [area('North end', 0, -40, 100), area('South end', 0, 40, 100)];
    const city = { ...CITY, areas };
    expect(locate(city, 0, -10)).toMatchObject({ district: NORTH, area: { name: 'North end' }, number: 1 });
    expect(locate(city, 0, 10)).toMatchObject({ district: SOUTH, area: { name: 'South end' }, number: 1 });
  });
});

describe('a distance', () => {
  it('reads in metres below a kilometre and in kilometres from there on', () => {
    expect(distanceText(0)).toBe('0 m');
    expect(distanceText(999.4)).toBe('999 m');
    expect(distanceText(999.6)).toBe('1.0 km');
    expect(distanceText(1234)).toBe('1.2 km');
  });
});

describe('the part of the map to show', () => {
  /** A city far larger than any view of it here. */
  const WIDE = { minX: -10_000, maxX: 10_000, minZ: -10_000, maxZ: 10_000 };
  const CITY_BOUNDS = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 4000 };

  /** How many metres a canvas of this size shows across and down. */
  const shown = (points: { x: number; z: number }[], width: number, height: number): [number, number] => {
    const { scale } = mapView(points, width, height, WIDE);
    return [width / scale, height / scale];
  };

  it('is centred on the points', () => {
    expect(
      mapView(
        [
          { x: -100, z: 200 },
          { x: 300, z: 1000 },
        ],
        400,
        300,
        WIDE,
      ),
    ).toMatchObject({ x: 100, z: 600 });
  });

  it('shows nothing beyond the city, from a place near its edge', () => {
    // 1200 m across and 900 m down, against the western and the southern edge
    expect(mapView([{ x: -990, z: 0 }], 400, 300, CITY_BOUNDS)).toMatchObject({ x: -400, z: 0 });
    expect(mapView([{ x: 0, z: 3990 }], 400, 300, CITY_BOUNDS)).toMatchObject({ x: 0, z: 3550 });
  });

  it('is centred on a city that is smaller than it across, and still keeps within it down', () => {
    const view = mapView(
      [
        { x: 900, z: 100 },
        { x: 900, z: 3900 },
      ],
      400,
      300,
      CITY_BOUNDS,
    );
    // 4040 m down, so 5387 m across
    expect(view.x).toBe(0);
    expect(view.z).toBeCloseTo(1980);
  });

  it('holds them with 120 m round them, in the shape of the canvas', () => {
    const [across, down] = shown(
      [
        { x: 0, z: 0 },
        { x: 1760, z: 100 },
      ],
      400,
      300,
    );
    expect(across).toBeCloseTo(2000);
    expect(down).toBeCloseTo(1500);
  });

  it('is at least 900 m across and down', () => {
    expect(shown([{ x: 5, z: 5 }], 400, 300)).toEqual([1200, 900]);
    expect(shown([{ x: 5, z: 5 }], 300, 600)).toEqual([900, 1800]);
  });
});

import { describe, expect, it } from 'vitest';
import { isBuilt, read } from './builtCity';
import { distanceText, districtAt, locate, mapView } from '../src/wayfinding';
import type { Area, District, WorldData } from '../src/world';
import { applyWestGuide } from '../src/west';
import { arrivalPitch } from '../src/travel';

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

  it('uses the individual tiles of a strip and keeps the first district on a shared edge', () => {
    const strip: District = {
      ...NORTH,
      tiles: [
        [-500, -1000, -100, 0],
        [100, -1000, 500, 0],
      ],
    };
    expect(districtAt([strip, SOUTH], 0, -10)).toBe(SOUTH);
    expect(districtAt([strip, SOUTH], 200, 0)).toBe(strip);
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

  it('keeps an adjoining district’s sight from taking over a mapped neighbourhood', () => {
    const block = { ...area('Block', 0, -50, 100), rings: [[-40, -90, 40, -90, 40, 0, -40, 0]] };
    const city = { ...CITY, areas: [...CITY.areas, block] };
    expect(locate(city, 0, -10)).toEqual({ district: NORTH, area: block, number: 2 });
    expect(locate(city, 45, -10).area?.name).toBe('Edge');
  });

  it('uses a circle after the outlined areas only as a fallback', () => {
    const block = { ...area('Market', 0, 450, 100), rings: [[-40, 400, 40, 400, 40, 500, -40, 500]] };
    const city = { ...CITY, areas: [block, area('Town', 0, 480, 200)] };
    expect(locate(city, 0, 480).area).toBe(block);
    expect(locate(city, 80, 480).area?.name).toBe('Town');
  });

  it('is the deeper one where areas of two districts meet', () => {
    const areas = [area('North end', 0, -40, 100), area('South end', 0, 40, 100)];
    const city = { ...CITY, areas };
    expect(locate(city, 0, -10)).toMatchObject({ district: NORTH, area: { name: 'North end' }, number: 1 });
    expect(locate(city, 0, 10)).toMatchObject({ district: SOUTH, area: { name: 'South end' }, number: 1 });
  });
});

describe('Shibuya wayfinding', () => {
  // The published map points at Q-FRONT, with a separate area at the crossing.
  const city: Pick<WorldData, 'districts' | 'areas' | 'attribution' | 'landmarks' | 'signs' | 'streets'> = {
    districts: [NORTH, { id: 'shibuya', code: 'SB', name: 'Shibuya', nameJa: '渋谷', box: [-1130, 2700, 860, 4000] }],
    areas: [area('Gate', 0, -500, 100), area('Aoyama', 700, 3160, 330)],
    attribution: [],
    signs: [],
    streets: [],
    landmarks: [
      {
        id: 'scramble',
        name: 'Shibuya Scramble Crossing',
        nameJa: '渋谷スクランブル交差点',
        district: 'shibuya',
        x: -12,
        z: 3345,
        spawn: [24, 3406, 0.533],
        height: 40,
      },
    ],
  };
  applyWestGuide(city);

  it('keeps other districts intact and adds the station and its credits only once', () => {
    const built = structuredClone(city);
    applyWestGuide(built);
    expect(built).toEqual(city);
    expect(locate(city, 0, -500).area?.name).toBe('Gate');
    expect(city.attribution).toHaveLength(1);
  });

  it('marks the junction while keeping Q-FRONT in view on arrival', () => {
    const crossing = city.landmarks.find((l) => l.id === 'scramble')!;
    expect(crossing).toMatchObject({ x: 5, z: 3383 });
    const [x, z, yaw] = crossing.spawn;
    expect(arrivalPitch(crossing)).toBeCloseTo(Math.atan2(18, Math.hypot(36, 61) + 10), 5);
    expect(yaw).toBeCloseTo(Math.atan2(x + 12, z - 3345), 3);
    expect(crossing.viewDistance).toBeCloseTo(Math.hypot(x + 12, z - 3345));
    expect(distanceText(Math.hypot(x - crossing.x, z - crossing.z))).toBe('30 m');
  });

  it('pins Hachiko on the planter and leaves the dog visible beside the player', () => {
    const mark = city.landmarks.find((l) => l.id === 'hachiko')!;
    expect([mark.x, mark.z]).toEqual([14, 3436]);
    const [x, z, yaw] = mark.spawn;
    const offAxis = Math.abs(Math.atan2(x - mark.x, z - mark.z) - yaw);
    expect(offAxis).toBeGreaterThan(0.2);
    expect(offAxis).toBeLessThan(0.32);
    expect(locate(city, x, z).area?.name).toBe('Hachiko Square');
  });

  it('keeps the two Tomigaya blocks distinct at the edge of Shibuya', () => {
    const points = [
      [-1127.5, 2702.5],
      [-1125, 2702.5],
      [-867.5, 2712.5],
    ];
    expect(points.map(([x, z]) => locate(city, x, z).area?.name)).toEqual(['Tomigaya 2-chome', 'Tomigaya 1-chome', 'Kamiyamacho']);
  });

  it('gives the right neighborhood at the disputed points and both stations', () => {
    const name = (x: number, z: number) => locate(city, x, z).area?.nameJa;
    expect(name(700, 3160)).toBe('渋谷二丁目');
    expect(name(-330, 3960)).toBe('南平台町');
    expect(name(-133.9, 3804.1)).toBe('桜丘町');
    expect(name(-200, 3620)).toBe('道玄坂一丁目');
    expect(name(484.1, 3229.4)).toBe('渋谷一丁目');
    expect(name(735.2, 3310.4)).toBe('渋谷二丁目');
    expect(name(-440, 3440)).toBe('道玄坂');
    expect(name(-150, 3374)).toBe('道玄坂'); // Shibuya 109
    expect(name(-30.4, 3350.9)).toBe('センター街');
    expect(name(60.2, 3435.4)).toBe('渋谷駅ハチ公改札');
    expect(name(-852, 3347)).toBe('鍋島松濤公園');
    expect(name(-600, 3560)).toBe('円山町');
    expect(name(112, 3567)).toBe('渋谷駅');
    expect(name(-647, 3641)).toBe('神泉');
    expect(name(-616, 3655)).toBe('円山町'); // Across the boundary, a short walk from the station.
    expect(name(482, 3765)).toBe('渋谷三丁目');
    expect(name(-810, 3741)).toBe('神泉');
    expect(name(-939, 3735)).toBe('駒場');
    expect(name(-1010, 3899)).toBe('大橋');
    expect(name(-948, 3369)).toBe('松濤二丁目');
    expect(name(137, 2957)).toBe('神宮前六丁目');
    expect(name(94.6, 3306)).toBe('のんべい横丁');
    const station = city.landmarks.find((l) => l.id === 'shinsen_station')!;
    expect(arrivalPitch(station)).toBeCloseTo(Math.atan2(13 * 0.45, Math.hypot(3, 6.5) + 10), 5);
    expect(arrivalPitch({ ...station, sheet: 0 })).toBe(-0.06);
    expect(name(station.spawn[0], station.spawn[1])).toBe('神泉');
    expect(city.signs.some((s) => s.t === '神泉駅' && Math.hypot(s.x - station.x, s.z - station.z) < 3)).toBe(true);
  });
});

describe('the western guide', () => {
  const city: Pick<WorldData, 'districts' | 'areas' | 'attribution' | 'landmarks' | 'signs' | 'streets'> = {
    districts: [
      { id: 'shinjuku', code: 'SJ', name: 'Shinjuku', nameJa: '新宿', box: [-1130, -1000, 860, 800] },
      { id: 'harajuku', code: 'HR', name: 'Harajuku', nameJa: '原宿', box: [-1130, 800, 860, 2700] },
      { id: 'shibuya', code: 'SB', name: 'Shibuya', nameJa: '渋谷', box: [-1130, 2700, 860, 4000] },
    ],
    areas: [area('Yoyogi Park', -430, 2090, 400), area('Old label', 390, -400, 90)],
    attribution: ['Other credit'],
    landmarks: [
      {
        id: 'kabukicho_gate',
        name: 'Gate',
        nameJa: '歌舞伎町一番街',
        district: 'shinjuku',
        x: 48,
        z: -428,
        spawn: [37, -393, -0.3],
        height: 8,
      },
      { id: 'scramble', name: 'Crossing', nameJa: '交差点', district: 'shibuya', x: 5, z: 3383, spawn: [24, 3406, 0.533], height: 40 },
    ],
    signs: [],
    streets: [],
  };
  applyWestGuide(city);

  it('keeps the gate first, the neighbouring district intact and a second load identical', () => {
    const copy = structuredClone(city);
    applyWestGuide(copy);
    expect(copy).toEqual(city);
    expect(city.landmarks[0].id).toBe('kabukicho_gate');
    expect(city.attribution).toContain('Other credit');
    expect(locate(city, -430, 2090).area?.name).toBe('Yoyogi Park');
    expect(city.areas.some((a) => a.name === 'Old label')).toBe(false);
  });

  it('distinguishes stations and parks from nearby blocks on both sides of the tracks', () => {
    const name = (x: number, z: number) => locate(city, x, z).area?.nameJa;
    expect(name(456.9, -386.6)).toBe('花園神社');
    expect(name(-109.1, -142)).toBe('新宿駅西口');
    expect(name(-12.8, 77.8)).toBe('新宿駅南口');
    expect(name(-32.8, -425.6)).toBe('西武新宿駅');
    expect(name(13, -652)).toBe('歌舞伎町一丁目');
    expect(name(-1061, -318)).toBe('西新宿六丁目');
    expect(name(-935, 45)).toBe('新宿中央公園');
    expect(name(754, 194)).toBe('新宿御苑');
    expect(name(372, 252)).toBe('千駄ヶ谷六丁目');
    expect(name(237, 622)).toBe('千駄ヶ谷五丁目');
    expect(name(139, 799)).toBe('代々木駅');
  });

  it('keeps one badge for the three sections of Central Park without including the road between them', () => {
    const park = locate(city, -985, 31);
    expect(park.area?.nameJa).toBe('新宿中央公園');
    expect(locate(city, -958, 309)).toEqual(park);
    expect(locate(city, -869, 297)).toEqual(park);
    expect(locate(city, -905, 300).area?.nameJa).toBe('西新宿二丁目');
  });

  it('names the slopes and shopping streets in both languages', () => {
    const names = new Map(city.streets.map((s) => [s.name, s.nameEn]));
    for (const name of ['道玄坂', '宮益坂', '渋谷センター街', 'スペイン坂', '新宿中央通り', 'うまや道'])
      expect(names.get(name)).toBeTruthy();
    expect(names.has('Dogen-zaka Street')).toBe(false);
    expect(names.get('武蔵野通り')).toBe('Musashino-dori');
  });

  it.runIf(isBuilt)('gives every mapped walking route in both districts a local name', () => {
    const data = read<WorldData>('world.json');
    const missed = [];
    for (const path of data.walks) {
      for (let i = 0; i < path.length; i += 2) {
        const x = path[i],
          z = path[i + 1];
        const district = districtAt(data.districts, x, z);
        if (district.id === 'harajuku') continue;
        const here = locate(data, x, z);
        if (!here.area || here.district !== district) missed.push([x, z]);
      }
    }
    expect(missed).toEqual([]);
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

  it('can keep the stops centred near a city edge without changing their scale', () => {
    const stops = [{ x: -990, z: 3990 }];
    const { scale } = mapView(stops, 400, 300, CITY_BOUNDS);
    expect(mapView(stops, 400, 300)).toEqual({ x: -990, z: 3990, scale });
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

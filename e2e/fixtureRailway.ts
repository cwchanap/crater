/**
 * The fixture world's line (docs/railway.md): two straight tracks down the east edge and two stations, the northern one
 * with a platform between the tracks (doors left both ways), the southern one with a platform either side of them (doors
 * right), each with a flight down to the street at its north end; and a boxy train. Another line, without trains, passes
 * the far side of the southern one's first platform.
 */
import type { Gate, RailSign, RailwayData, SheetData, TrainSpec } from '../src/world';
import { box, glb, part, quad, type Part, type Shape, type Vec } from './glb';

const RAIL = 6.16;
const FLOOR = 1.13;
const TOP = RAIL + FLOOR;
const WIDTH = 2.95;
/** The tracks' x: the inner goes south, the outer north. */
export const INNER = 66;
export const OUTER = 74;
/** Where the middle of a train stops at the two stations. */
export const NORTH = 180;
export const SOUTH = 780;
/** Half the length of a platform, and how long the flight down from its north end is. */
const HALF = 115;
export const FLIGHT = 14;
const EDGE = WIDTH / 2 + 0.1;

const DOORS = [-7.41, -2.47, 2.47, 7.41];
const DOOR = 1.3;
/** The benches between the doors, from z to z. */
const BENCHES: [number, number][] = [
  [-6.6, -3.3],
  [-1.65, 1.65],
  [3.3, 6.6],
];
/** The inner face of the sides. */
const SIDE = 1.375;
/** Where the leading car's cab begins. */
export const CAB = 8.3;

const walls: number[][] = [];
const seats: TrainSpec['seats'] = [];
for (const sx of [-1, 1]) {
  const edges = [-9.75, ...DOORS.flatMap((d) => [d - DOOR / 2, d + DOOR / 2]), 9.75];
  for (let i = 0; i < edges.length; i += 2) walls.push([sx * SIDE, edges[i], sx * SIDE, edges[i + 1]]);
  for (const [z0, z1] of BENCHES) {
    walls.push([sx * SIDE, z0, sx * 0.85, z0, sx * 0.85, z1, sx * SIDE, z1]);
    for (const part of [0.25, 0.75]) seats.push([sx * 1.1, z0 + (z1 - z0) * part, (sx * Math.PI) / 2]);
  }
  // the ends of the car, open in the middle for the gangway
  for (const z of [-9.75, 9.75]) {
    walls.push([sx * SIDE, z, sx * 0.55, z], [sx * 0.55, z, sx * 0.55, Math.sign(z) * 10]);
  }
}

const train: TrainSpec = {
  cars: 11,
  length: 20,
  width: WIDTH,
  height: 3.62,
  floor: FLOOR,
  doors: DOORS,
  doorWidth: DOOR,
  cab: CAB,
  walls,
  seats,
};

interface Platform {
  id: string;
  x0: number;
  x1: number;
  /** Where the middle of a train stops beside it. */
  s: number;
  /** The number of each of its sides. */
  numbers: string[];
}

const PLATFORMS: Platform[] = [
  { id: 'north', x0: INNER + EDGE, x1: OUTER - EDGE, s: NORTH, numbers: ['1', '2'] },
  { id: 'south_inner', x0: INNER - EDGE - 4, x1: INNER - EDGE, s: SOUTH, numbers: ['3'] },
  { id: 'south_outer', x0: OUTER + EDGE, x1: OUTER + EDGE + 4, s: SOUTH, numbers: ['4'] },
];

/** The flight's x: 2.4 m in the middle of its platform. */
const flight = ({ x0, x1 }: Platform): [number, number] => [(x0 + x1) / 2 - 1.2, (x0 + x1) / 2 + 1.2];
/** The z of a platform's north end, where its flight starts down, and of the flight's foot. */
const head = ({ s }: Pick<Platform, 's'>): number => s - HALF;
export const foot = (platform: Pick<Platform, 's'>): number => head(platform) - FLIGHT;

function sheet(platform: Platform): SheetData {
  const { id, x0, x1, s } = platform;
  const [f0, f1] = flight(platform);
  const [north, south, low] = [head(platform), s + HALF, foot(platform)];
  const points = [
    [x0, TOP, north],
    [x1, TOP, north],
    [x1, TOP, south],
    [x0, TOP, south],
    [f0, 0, low],
    [f1, 0, low],
    [f1, TOP, north],
    [f0, TOP, north],
  ].flat();
  const run = (...corners: [number, number, number][]): { wall: number[]; floors: number[] } => ({
    wall: corners.flatMap(([x, z]) => [x, z]),
    floors: corners.map(([, , y]) => y),
  });
  const outline = [
    run([f0, north, TOP], [x0, north, TOP], [x0, south, TOP], [x1, south, TOP], [x1, north, TOP], [f1, north, TOP]),
    run([f0, north, TOP], [f0, low, 0]),
    run([f1, north, TOP], [f1, low, 0]),
  ];
  return {
    id,
    points,
    triangles: [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6],
    walls: outline.map((o) => o.wall),
    wallFloors: outline.map((o) => o.floors),
    headroom: 3.6,
  };
}

/** Of each flight: its foot takes the street's place as far up as heads would reach into it. */
const feet = PLATFORMS.map((p) => {
  const [f0, f1] = flight(p);
  const low = foot(p);
  const over = low + FLIGHT * (2.3 / TOP);
  return [f0, low - 0.2, f1, low - 0.2, f1, over, f0, over];
});

const STATION = [0, 1, 1];
const gates: Gate[] = PLATFORMS.map((p, i) => {
  const [f0, f1] = flight(p);
  const z = foot(p) + 1.5;
  return { station: STATION[i], ja: '試験改札', en: 'Test Gate', line: [f0, z, f1, z], out: [0, -1] };
});

/** Where the trains of each platform go. */
const BOUND: Record<string, [ja: string, en: string]> = {
  1: ['下方面', 'for Lower & Beyond'],
  2: ['上方面', 'for Upper & Beyond'],
  3: ['下方面', 'for Lower & Beyond'],
  4: ['上方面', 'for Upper & Beyond'],
};

const signs: RailSign[] = PLATFORMS.flatMap((p, i) => {
  const station = STATION[i];
  const x = (p.x0 + p.x1) / 2;
  const board = { station, platform: p.numbers[0], x, nx: 0, nz: -1 };
  return [
    { ...board, kind: 'name' as const, y: TOP + 2.2, z: p.s - 30, nx: -1, nz: 0, w: 2.4, h: 0.7 },
    ...p.numbers.map((platform, k) => ({
      ...board,
      kind: 'departures' as const,
      platform,
      x: x + (k - (p.numbers.length - 1) / 2) * 1.9,
      y: TOP + 2.8,
      z: p.s - 12,
      w: 1.8,
      h: 0.6,
    })),
    ...p.numbers.map((platform, k) => ({
      ...board,
      kind: 'platform' as const,
      platform,
      ja: `${platform}番線 試験線 ${BOUND[platform][0]}`,
      en: `${platform}  ${BOUND[platform][1]}`,
      x: x + (k - (p.numbers.length - 1) / 2) * 1.9,
      y: TOP + 2.8,
      z: p.s + 12,
      w: 1.8,
      h: 0.45,
    })),
    ...p.numbers.map((platform, k) => ({
      ...board,
      kind: 'way' as const,
      platform,
      ja: BOUND[platform][0],
      en: BOUND[platform][1],
      y: 2.6 + k * 0.45,
      z: foot(p) - 0.1,
      w: 2,
      h: 0.4,
      arrow: 'up' as const,
    })),
    { ...board, kind: 'gate' as const, ja: '試験改札', en: 'Test Gate', y: 3.4, z: foot(p) + 1.5, w: 2, h: 0.45 },
    {
      ...board,
      kind: 'way' as const,
      ja: '出口',
      en: 'Exit',
      y: TOP + 2.6,
      z: head(p) + 0.5,
      platform: undefined,
      nz: 1,
      w: 1.6,
      h: 0.4,
      arrow: 'up' as const,
    },
  ];
});

const track = (x: number, from: number, to: number): number[] => [x, from, x, to];
/** Metres along a track to a z: the inner starts in the north, the outer in the south. */
const [FROM, TO] = [-600, 2600];

/** The other line's track, and what hangs over its side of the platform. */
export const OTHER = PLATFORMS[1].x0 - EDGE;
const other = { station: 1, platform: '5', color: '#a82030' };
const at = { x: PLATFORMS[1].x0 + 1.3, z: SOUTH + 40, nx: 0, nz: -1 };
signs.push(
  { ...other, ...at, kind: 'platform', ja: '5番線 別線 海方面', en: '5  for the Sea', y: TOP + 2.8, w: 1.8, h: 0.45 },
  { ...other, ...at, kind: 'name', y: TOP + 2.2, w: 2.4, h: 0.7, code: 'JC05', left: '山 Hills', right: '海 Sea' },
);

export const railway: RailwayData = {
  line: { code: 'JY', name: 'Test Line', nameJa: '試験線', color: '#80c241' },
  stations: [
    { id: 'north', code: 'JY17', name: 'Test Upper', nameJa: '試験上' },
    { id: 'south', code: 'JY18', name: 'Test Lower', nameJa: '試験下' },
  ],
  fares: [
    [0, 155],
    [155, 0],
  ],
  rail: RAIL,
  train,
  tracks: [
    {
      id: 'inner',
      name: 'for Lower & Beyond',
      nameJa: '下方面',
      points: track(INNER, FROM, TO),
      stops: [
        { station: 0, platform: '1', sheet: 0, s: NORTH - FROM, doors: -1 },
        { station: 1, platform: '3', sheet: 1, s: SOUTH - FROM, doors: 1 },
      ],
    },
    {
      id: 'outer',
      name: 'for Upper & Beyond',
      nameJa: '上方面',
      points: track(OUTER, TO, FROM),
      stops: [
        { station: 1, platform: '4', sheet: 2, s: TO - SOUTH, doors: 1 },
        { station: 0, platform: '2', sheet: 0, s: TO - NORTH, doors: -1 },
      ],
    },
  ],
  others: [
    {
      station: 1,
      platform: '5',
      sheet: 1,
      name: 'for the Sea',
      nameJa: '別線 海方面',
      code: 'JC05',
      color: '#a82030',
      points: track(OTHER, SOUTH - HALF, SOUTH + HALF),
    },
  ],
  sheets: PLATFORMS.map(sheet),
  walks: PLATFORMS.map((p, i) => ({
    sheet: i,
    points: [(p.x0 + p.x1) / 2 + 0.6, p.s - 90, (p.x0 + p.x1) / 2 + 0.6, p.s + 90],
  })),
  feet,
  gates,
  signs,
};

/** The platforms and flights as they are drawn, into a tile. */
export function platformParts(from: number, to: number): Part[] {
  const concrete: Vec = [0.45, 0.45, 0.43];
  const here = PLATFORMS.filter((p) => p.s >= from && p.s < to);
  if (!here.length) return [];
  return [
    part('concourse', 'concourse', (shape) => {
      for (const p of here) {
        const [f0, f1] = flight(p);
        box(shape, [p.x0, head(p), p.x1, p.s + HALF], TOP - 0.3, TOP, concrete);
        for (let i = 0; i < FLIGHT * 2; i++) {
          const z = foot(p) + i / 2;
          const y = (TOP * (i + 1)) / (FLIGHT * 2);
          box(shape, [f0, z, f1, z + 0.5], Math.max(0, y - 0.3), y, concrete);
        }
      }
    }),
  ];
}

const WHITE: Vec = [0.7, 0.7, 0.68];
const STEEL: Vec = [0.5, 0.52, 0.55];
const GREEN: Vec = [0.1, 0.35, 0.05];
/** The height of a car's ceiling inside, and of its doorways, over the floor. */
const [CEILING, LINTEL] = [2.3, 1.95];

/** The inside and outside of a car, and in a leading one the partition of the cab. */
function shell(shape: Shape, cab: boolean): void {
  const half = WIDTH / 2;
  box(shape, [-half, -9.75, half, 9.75], FLOOR - 0.1, FLOOR, [0.2, 0.2, 0.2]);
  box(shape, [-half, -9.75, half, 9.75], FLOOR + CEILING, 3.62, STEEL);
  // seen from inside: the underside of the ceiling
  quad(
    shape,
    [
      [-SIDE, FLOOR + CEILING, -9.75],
      [SIDE, FLOOR + CEILING, -9.75],
      [SIDE, FLOOR + CEILING, 9.75],
      [-SIDE, FLOOR + CEILING, 9.75],
    ],
    [0, -1, 0],
    WHITE,
  );
  for (const sx of [-1, 1]) {
    const [x0, x1] = [sx * SIDE, sx * half].sort((a, b) => a - b);
    const edges = [-9.75, ...DOORS.flatMap((d) => [d - DOOR / 2, d + DOOR / 2]), 9.75];
    for (let i = 0; i < edges.length; i += 2) box(shape, [x0, edges[i], x1, edges[i + 1]], FLOOR, FLOOR + CEILING, WHITE);
    for (const d of DOORS) box(shape, [x0, d - DOOR / 2, x1, d + DOOR / 2], FLOOR + LINTEL, FLOOR + CEILING, WHITE);
    for (const [z0, z1] of BENCHES) {
      const [a, b] = [sx * 0.85, sx * SIDE].sort((p, q) => p - q);
      box(shape, [a, z0, b, z1], FLOOR + 0.3, FLOOR + 0.46, GREEN);
    }
  }
  for (const z of [-9.75, 9.7]) {
    for (const [x0, x1] of [
      [-half, -0.55],
      [0.55, half],
    ])
      box(shape, [x0, z, x1, z + 0.05], FLOOR, FLOOR + CEILING, WHITE);
  }
  if (cab) box(shape, [-SIDE, CAB, SIDE, CAB + 0.06], FLOOR, FLOOR + CEILING, STEEL);
}

/** A quad on the plane x = `x` from z0 to z1 and y0 to y1, seen from the side `facing`. */
function panel(shape: Shape, x: number, z0: number, z1: number, y0: number, y1: number, facing: 1 | -1): void {
  const [a, b] = facing > 0 ? [z1, z0] : [z0, z1];
  quad(
    shape,
    [
      [x, y0, a],
      [x, y0, b],
      [x, y1, b],
      [x, y1, a],
    ],
    [facing, 0, 0],
    WHITE,
  );
}

export function trainModel(): Buffer {
  const half = WIDTH / 2;
  const far = (name: string): Part[] => [
    part(name, 'paint', (s) => box(s, [-half, -9.75, half, 9.75], FLOOR - 0.1, 3.62, STEEL)),
    part(name, 'glow_window', (s) => {
      for (const sx of [-1, 1] as const) panel(s, sx * (half + 0.01), -8, 8, FLOOR + 0.9, FLOOR + 1.9, sx);
    }),
  ];
  const full = (name: string, cab: boolean): Part[] => [
    part(name, 'paint', (s) => shell(s, cab)),
    part(name, 'glow_light', (s) => {
      for (const sx of [-1, 1]) box(s, [sx * 0.45 - 0.05, -9, sx * 0.45 + 0.05, 9], FLOOR + CEILING - 0.03, FLOOR + CEILING - 0.01, WHITE);
    }),
    ...(cab
      ? [
          part(name, 'glow_head', (s) => box(s, [-1.1, 9.75, -0.8, 9.8], FLOOR + 0.3, FLOOR + 0.45, WHITE)),
          part(name, 'glow_tail', (s) => box(s, [0.8, 9.75, 1.1, 9.8], FLOOR + 0.3, FLOOR + 0.45, WHITE)),
        ]
      : []),
  ];
  const sides = [-1, 1] as const;
  return glb([
    // panels are nodes of their own: over the doors inside, on the sides and on the front of a leading car
    part('screen', 'glow_screen', (s) => {
      for (const d of DOORS) {
        for (const sx of sides) panel(s, sx * (SIDE - 0.02), d - 0.5, d + 0.5, FLOOR + 2, FLOOR + 2.25, sx > 0 ? -1 : 1);
      }
    }),
    part('dest', 'glow_dest', (s) => {
      for (const sx of sides) panel(s, sx * (half + 0.01), -0.8, 0.8, FLOOR + 2, FLOOR + 2.25, sx);
    }),
    part('dest_front', 'glow_dest', (s) =>
      quad(
        s,
        [
          [-0.7, FLOOR + 2.05, 9.81],
          [0.7, FLOOR + 2.05, 9.81],
          [0.7, FLOOR + 2.25, 9.81],
          [-0.7, FLOOR + 2.25, 9.81],
        ],
        [0, 0, 1],
        WHITE,
      ),
    ),
    ...full('car', false),
    ...full('cab', true),
    ...far('car_far'),
    ...far('cab_far'),
    part('door', 'paint', (s) => box(s, [1.4, -0.325, 1.45, 0.325], FLOOR, FLOOR + LINTEL, STEEL)),
  ]);
}

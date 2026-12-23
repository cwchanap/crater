/**
 * A tiny stand-in for public/world/ (the contract in docs/design.md), for machines that have not fetched the real
 * one, such as CI: flat ground, a few box buildings to walk into, a small station, four places, a street with cars and
 * lights, and one of most other things.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { KINDS } from '../src/traffic';
import type { LaneData, Landmark, StationData, WorldData } from '../src/world';
import { HALL_FLOOR, parapet, station as model } from '../test/station.fixture';

type Vec = [number, number, number];
type Rect = [x0: number, z0: number, x1: number, z1: number];

interface Shape {
  position: number[];
  normal: number[];
  color: number[];
  uv: number[];
  uv1: number[];
  index: number[];
}

/** A node of a model file: one mesh with one material. */
interface Part extends Shape {
  name: string;
  material: string;
  at?: Vec;
}

const emptyShape = (): Shape => ({ position: [], normal: [], color: [], uv: [], uv1: [], index: [] });

/** Corners go anticlockwise seen from the side the face looks to. */
function quad(shape: Shape, corners: Vec[], normal: Vec, color: Vec, uv = [0, 0, 0, 0, 0, 0, 0, 0], uv1 = [0, 0]): void {
  const base = shape.position.length / 3;
  for (const corner of corners) {
    shape.position.push(...corner);
    shape.normal.push(...normal);
    shape.color.push(...color);
    shape.uv1.push(...uv1);
  }
  shape.uv.push(...uv);
  shape.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A box without a floor. `uv` is per vertex for models; buildings carry metres along the wall and above ground. */
function box(shape: Shape, [x0, z0, x1, z1]: Rect, y0: number, y1: number, color: Vec, tag?: number[], uv1?: number[]): void {
  const corners: [number, number][] = [
    [x0, z1],
    [x1, z1],
    [x1, z0],
    [x0, z0],
  ];
  let along = 0;
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % 4];
    const length = Math.hypot(bx - ax, bz - az);
    const u = [along, y0, along + length, y0, along + length, y1, along, y1];
    const wall: Vec[] = [
      [ax, y0, az],
      [bx, y0, bz],
      [bx, y1, bz],
      [ax, y1, az],
    ];
    quad(shape, wall, [(az - bz) / length, 0, (bx - ax) / length], color, tag ? [...tag, ...tag, ...tag, ...tag] : u, uv1);
    along += length;
  });
  const roof: Vec[] = corners.map(([x, z]) => [x, y1, z]);
  quad(shape, roof, [0, 1, 0], color, tag ? [...tag, ...tag, ...tag, ...tag] : undefined, uv1 && [0, uv1[1]]);
}

function part(name: string, material: string, fill: (shape: Shape) => void, at?: Vec): Part {
  const shape = emptyShape();
  fill(shape);
  return { name, material, at, ...shape };
}

/** A .glb holding one node per part. */
function glb(parts: Part[]): Buffer {
  const buffers: Buffer[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let length = 0;
  const accessor = (values: number[], type: 'SCALAR' | 'VEC2' | 'VEC3', extra: object = {}): number => {
    const data = type === 'SCALAR' ? Uint32Array.from(values) : Float32Array.from(values);
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.byteLength });
    buffers.push(Buffer.from(data.buffer));
    length += data.byteLength;
    const componentType = type === 'SCALAR' ? 5125 : 5126;
    return accessors.push({ bufferView: bufferViews.length - 1, componentType, count: values.length / size, type, ...extra }) - 1;
  };
  const materials = [...new Set(parts.map((p) => p.material))];
  const meshes = parts.map((p) => {
    const axis = (k: number): number[] => p.position.filter((_, i) => i % 3 === k);
    const attributes = {
      POSITION: accessor(p.position, 'VEC3', {
        min: [0, 1, 2].map((k) => Math.min(...axis(k))),
        max: [0, 1, 2].map((k) => Math.max(...axis(k))),
      }),
      NORMAL: accessor(p.normal, 'VEC3'),
      COLOR_0: accessor(p.color, 'VEC3'),
      TEXCOORD_0: accessor(p.uv, 'VEC2'),
      TEXCOORD_1: accessor(p.uv1, 'VEC2'),
    };
    return { primitives: [{ attributes, indices: accessor(p.index, 'SCALAR'), material: materials.indexOf(p.material) }] };
  });
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: parts.map((_, i) => i) }],
      nodes: parts.map((p, i) => ({ name: p.name, mesh: i, translation: p.at })),
      meshes,
      materials: materials.map((name) => ({ name })),
      accessors,
      bufferViews,
      buffers: [{ byteLength: length }],
    }),
  );
  const chunk = (type: string, data: Buffer, pad: string): Buffer => {
    const filler = Buffer.alloc((4 - (data.length % 4)) % 4, pad);
    const header = Buffer.alloc(8);
    header.writeUInt32LE(data.length + filler.length, 0);
    header.write(type, 4, 'latin1');
    return Buffer.concat([header, data, filler]);
  };
  const body = Buffer.concat([chunk('JSON', json, ' '), chunk('BIN\0', Buffer.concat(buffers), '\0')]);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([header, body]);
}

// no test looks at the two images' pixels: one dark 1 x 1 PNG serves as both
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQUzECAADYAHVwMpUoAAAAAElFTkSuQmCC', 'base64');

const BOUNDS = { minX: -80, maxX: 80, minZ: -80, maxZ: 80 };
/** The street that the lanes run on, from kerb to kerb. All the rest of the ground is pavement. */
const STREET = { north: 53, south: 66 };
/** Footprints and heights: a long shop building north of the start, a side block and a tower. */
const BUILDINGS: [Rect, height: number][] = [
  [[-24, -24, 24, -12], 12],
  [[-42, -5, -30, 20], 8],
  [[40, 30, 55, 50], 95],
];

const GREY: Vec = [0.3, 0.3, 0.32];
const SKIN: Vec = [0.5, 0.35, 0.25];
const GREEN: Vec = [0.08, 0.2, 0.06];

function city(): Buffer {
  const ground = (name: string, ...rects: Rect[]): Part =>
    part(name, name, (s) => {
      for (const [x0, z0, x1, z1] of rects) {
        const corners: Vec[] = [
          [x0, 0, z1],
          [x1, 0, z1],
          [x1, 0, z0],
          [x0, 0, z0],
        ];
        quad(s, corners, [0, 1, 0], GREY);
      }
    });
  const buildings = part('buildings_0_0', 'building', (s) => {
    // style + seed, floor height: shops below a tower of glass offices
    for (const [rect, height] of BUILDINGS) box(s, rect, 0, height, [0.35, 0.3, 0.28], undefined, [height > 30 ? 1.3 : 4.3, 3.5]);
  });
  const { minX, maxX, minZ, maxZ } = BOUNDS;
  // open over the station's stairwell
  const [x0, z0, , , x1, z1] = station.holes[0];
  return glb([
    buildings,
    ground('road', [minX, STREET.north, maxX, STREET.south]),
    ground(
      'sidewalk',
      [minX, minZ, maxX, z0],
      [minX, z0, x0, z1],
      [x1, z0, maxX, z1],
      [minX, z1, maxX, STREET.north],
      [minX, STREET.south, maxX, maxZ],
    ),
  ]);
}

function props(): Buffer {
  const tree = (name: string): Part =>
    part(name, 'paint', (s) => {
      box(s, [-0.15, -0.15, 0.15, 0.15], 0, 2, GREY, [0, 0]);
      box(s, [-1.2, -1.2, 1.2, 1.2], 2, 4, GREEN, [0, 0]);
    });
  // TEXCOORD_0 of a person is (limb, clothing): a torso in a top and two legs in trousers
  const person = part('person_a', 'paint', (s) => {
    box(s, [-0.2, -0.1, 0.2, 0.1], 0.9, 1.7, GREY, [0, 1]);
    box(s, [0.02, -0.08, 0.18, 0.08], 0, 0.9, GREY, [3, 2]);
    box(s, [-0.18, -0.08, -0.02, 0.08], 0, 0.9, GREY, [4, 2]);
  });
  return glb([
    tree('tree_a'),
    tree('tree_a_far'),
    tree('tree_b'),
    tree('tree_b_far'),
    part('lamp', 'glow_lamp', (s) => box(s, [-0.1, -0.1, 0.1, 0.1], 0, 4, [1, 0.8, 0.5], [0, 0])),
    part('vending', 'paint', (s) => box(s, [-0.5, -0.35, 0.5, 0.35], 0, 1.8, [0.8, 0.8, 0.8], [0, 0])),
    // TEXCOORD_0.x of a signal's lamps: 0 green, 1 amber, 2 red; 3 the walking and 4 the standing figure
    part('signal', 'glow_signal', (s) => [0, 1, 2].forEach((lamp) => box(s, [lamp - 0.15, 0, lamp + 0.15, 0.2], 5, 5.3, GREEN, [lamp, 0]))),
    part('signal_ped', 'glow_signal', (s) =>
      [3, 4].forEach((lamp) => box(s, [-0.2, -0.1, 0.2, 0.1], lamp - 1, lamp - 0.6, GREEN, [lamp, 0])),
    ),
    person,
    ...KINDS.flatMap(({ name, length, width, height }) =>
      [`car_${name}`, `car_${name}_far`].map((node) =>
        part(node, 'paint', (s) => box(s, [-width / 2, -length / 2, width / 2, length / 2], 0.3, height, [0.8, 0.8, 0.8], [0, 0])),
      ),
    ),
  ]);
}

function character(): Buffer {
  const limb = (name: string, at: Vec, [width, top, bottom]: Vec, color: Vec): Part =>
    part(name, 'paint', (s) => box(s, [-width / 2, -0.09, width / 2, 0.09], bottom, top, color, [0, 0]), at);
  return glb([
    limb('body', [0, 0.9, 0], [0.4, 0.55, 0], GREY),
    limb('head', [0, 1.5, 0], [0.24, 0.24, 0], SKIN),
    limb('arm_l', [0.27, 1.39, 0], [0.11, 0, -0.55], GREY),
    limb('arm_r', [-0.27, 1.39, 0], [0.11, 0, -0.55], GREY),
    limb('leg_l', [0.11, 0.9, 0], [0.16, 0, -0.9], GREY),
    limb('leg_r', [-0.11, 0.9, 0], [0.16, 0, -0.9], GREY),
  ]);
}

/** The unit tests' small station, moved north of the shops. */
const STATION_Z = -50;
const moved = (points: number[]): number[] => points.map((v, i) => (i % 2 ? v + STATION_Z : v));
const station: StationData = {
  ...model,
  sheets: model.sheets.map((s) => ({
    ...s,
    points: s.points.map((v, i) => (i % 3 === 2 ? v + STATION_Z : v)),
    walls: s.walls.map(moved),
  })),
  holes: model.holes.map(moved),
  walks: [{ sheet: 1, points: moved([12, -3, 28, -3]) }],
  signs: [
    { ja: '試験口', en: 'Test Exit', x: 14, y: HALL_FLOOR + 2.3, z: STATION_Z, nx: 1, nz: 0, w: 2, h: 0.45, style: 'exit', arrow: 'up' },
  ],
  areas: model.areas.map((a) => ({ ...a, ring: moved(a.ring) })),
};
const PARAPET = parapet.map(([height, ...ring]) => [height, ...moved(ring)]);

function stationModel(): Buffer {
  const floor = emptyShape();
  const ceiling = emptyShape();
  const wall = emptyShape();
  for (const { points, triangles, walls, wallFloors, headroom } of station.sheets) {
    const corner = (i: number, up: number): Vec => [points[3 * i], points[3 * i + 1] + up, points[3 * i + 2]];
    // two triangles of a sheet make a quad: 0 1 2, 0 2 3
    for (let t = 0; t < triangles.length; t += 6) {
      const [a, b, c, d] = [triangles[t], triangles[t + 1], triangles[t + 2], triangles[t + 5]];
      quad(floor, [corner(d, 0), corner(c, 0), corner(b, 0), corner(a, 0)], [0, 1, 0], GREY);
      if (points[3 * a + 1] + headroom > -0.4) continue;
      quad(ceiling, [corner(a, headroom), corner(b, headroom), corner(c, headroom), corner(d, headroom)], [0, -1, 0], GREY);
    }
    walls.forEach((ring, w) => {
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const [x0, z0, x1, z1] = ring.slice(i, i + 4);
        const [y0, y1] = wallFloors[w].slice(i / 2, i / 2 + 2);
        const face: Vec[] = [
          [x0, y0, z0],
          [x1, y1, z1],
          [x1, y1 + headroom, z1],
          [x0, y0 + headroom, z0],
        ];
        quad(wall, face, [0, 0, 1], GREY);
        quad(wall, [...face].reverse(), [0, 0, -1], GREY);
      }
    });
  }
  return glb([
    { name: 'station_floor_0_0', material: 'station_floor', ...floor },
    { name: 'station_ceiling_0_0', material: 'station_ceiling', ...ceiling },
    { name: 'station_wall_0_0', material: 'station_wall', ...wall },
    part('stairwell_0_0', 'stairwell', (s) => {
      for (const [height, x0, z0, , , x1, z1] of PARAPET) box(s, [x0, z0, x1, z1], 0, height, GREY);
    }),
  ]);
}

function place(id: string, x: number, z: number, height: number, spawn: Vec): Landmark {
  return { id, name: `Test ${id}`, nameJa: '試験', x, z, height, spawn };
}

/** A lane up to a stop line, on across the junction and away from it, all along `z`. `first` is its place in the list. */
function lanes(first: number, z: number, from: number): LaneData[] {
  const stop = Math.sign(from) * 6;
  return [
    { p: [from, z, stop, z], v: 11, next: [first + 1], group: 0 },
    { p: [stop, z, -stop, z], v: 11, next: [first + 2], turn: 0 },
    { p: [-stop, z, -from, z], v: 11, next: [] },
  ];
}

const world: WorldData = {
  bounds: BOUNDS,
  attribution: ['Generated test fixture, not Shinjuku'],
  // yaw 0 faces north, PI / 2 west. The first is where the walk starts
  landmarks: [
    place('shops', 0, -18, 12, [0, 4, 0]),
    place('block', -36, 8, 8, [-18, 8, Math.PI / 2]),
    place('tower', 47, 40, 95, [22, 40, -Math.PI / 2]),
    { ...place('hall', 20, STATION_Z, 0, [24, STATION_Z, Math.PI / 2]), sheet: 1 },
  ],
  streets: [{ name: '試験通り', nameEn: 'Test Street', points: [-60, 4, 60, 4] }],
  areas: [{ name: 'Test Area', nameJa: '試験', x: 0, z: 0, r: 80 }],
  signs: [
    { t: '喫茶 テスト', x: 0, y: 3.5, z: -12, nx: 0, nz: 1, w: 4, h: 0.8, v: 0, c: 0 },
    { t: 'カラオケ', x: 8, y: 6, z: -12, nx: 0, nz: 1, w: 0.9, h: 3, v: 1, c: 4 },
  ],
  props: {
    tree: [-10, 14, 1, 12, 16, 1],
    lamp: [-7, 10, 0],
    vending: [10, -11.5, 0],
    signal: [16, 2, 0],
    signal_ped: [2.3, STREET.north - 0.5, 0, -2.3, STREET.south + 0.5, Math.PI],
  },
  // the last one crosses the street, at its lights
  walks: [
    [-28, 10, 28, 10],
    [-28, -9, 28, -9],
    // over the street, between the stop lines
    [0, 40, 0, 76],
  ],
  // along the south edge, away from where the other tests walk; traffic keeps left
  traffic: {
    lanes: [...lanes(0, 58, BOUNDS.minX), ...lanes(3, 61, BOUNDS.maxX)],
    groups: [[0, 0]],
    signals: [0],
    pedSignals: [0, 0],
    // the third walk, from 13 m to 26 m along it, by the lights
    crossings: [2, STREET.north - 40, STREET.south - 40, 0],
  },
};

export function writeFixtureWorld(dir: string): void {
  mkdirSync(dir, { recursive: true });
  const footprints = BUILDINGS.map(([[x0, z0, x1, z1], height]) => [height, x0, z0, x1, z0, x1, z1, x0, z1]);
  const files = {
    'world.json': JSON.stringify(world),
    'collision.json': JSON.stringify({ polygons: [...footprints, ...PARAPET] }),
    'station.json': JSON.stringify(station),
    'station.glb': stationModel(),
    'city.glb': city(),
    'props.glb': props(),
    'character.glb': character(),
    'glow.png': PNG,
    'minimap.png': PNG,
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(`${dir}/${name}`, data);
}

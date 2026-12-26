/**
 * A tiny stand-in for public/world/ (the contract in docs/design.md), for machines that have not fetched the real
 * one, such as CI: a strip of four tiles of flat ground with a few box buildings to walk into, a convenience store in
 * one, their skyline, a small station, five places, a street with cars and lights, and one of most other things.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEPTH, PITCH, SIGN } from '../src/rental';
import { toWorld } from '../src/storeRooms';
import { KINDS } from '../src/traffic';
import type { BikeStation, LaneData, Landmark, StationData, StoresData, WorldData } from '../src/world';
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

/** One material's share of a node of a model file; parts with one name make one node. */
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

/**
 * A box without a floor. `uv` is per vertex for models; buildings carry metres along the wall and above ground.
 * `open` leaves out the south wall.
 */
function box(shape: Shape, [x0, z0, x1, z1]: Rect, y0: number, y1: number, color: Vec, tag?: number[], uv1?: number[], open = false): void {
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
    if (i > 0 || !open)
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
  const names = [...new Set(parts.map((p) => p.name))];
  const primitives = parts.map((p) => {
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
    return { attributes, indices: accessor(p.index, 'SCALAR'), material: materials.indexOf(p.material) };
  });
  const meshes = names.map((name) => ({ primitives: primitives.filter((_, i) => parts[i].name === name) }));
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: names.map((_, i) => i) }],
      nodes: names.map((name, i) => ({ name, mesh: i, translation: parts.find((p) => p.name === name)!.at })),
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

// long enough for the far end to be out of range of the near one
const BOUNDS = { minX: -80, maxX: 80, minZ: -80, maxZ: 1920 };
const TILE = 500;
/** The street that the lanes run on, from kerb to kerb. All the rest of the ground is pavement. */
const STREET = { north: 53, south: 66 };
type Building = [Rect, height: number];
/** A long shop building north of the start, with the store in it. */
const SHOPS: Building = [[-24, -24, 24, -12], 12];
/** Footprints and heights, tile by tile: first the shops, a side block and a tower. */
const BUILDINGS: Building[][] = [
  [SHOPS, [[-42, -5, -30, 20], 8], [[40, 30, 55, 50], 95]],
  [[[20, 600, 50, 640], 10]],
  [[[-50, 1100, -20, 1150], 14]],
  [[[-24, 1760, 24, 1780], 30]],
];
/** What is tall enough to be in the skyline. */
const SKYLINE = 18;

/** The store cut into the shops, facing the street. */
const STORE: StoresData = {
  size: [7, 8, 2.9],
  door: [1, 2.6],
  spots: [
    { id: 'rice', kind: 'shelf', x: -2.45, z: -3, w: 0, d: 0 },
    { id: 'bakery', kind: 'shelf', x: -2.45, z: -5, w: 0, d: 0 },
    { id: 'drinks', kind: 'shelf', x: -0.5, z: -6.8, w: 0, d: 0 },
    { id: 'snacks', kind: 'shelf', x: -0.65, z: -3, w: 0, d: 0 },
    { id: 'noodles', kind: 'shelf', x: -0.65, z: -5, w: 0, d: 0 },
    { id: 'magazines', kind: 'shelf', x: -0.45, z: -1.1, w: 0, d: 0 },
    { id: 'till', kind: 'till', x: 1.6, z: -3.2, w: 0, d: 0 },
    { id: 'atm', kind: 'atm', x: -2.45, z: -0.9, w: 0, d: 0 },
  ],
  sites: [{ name: 'テストマート 試験店', x: -8, z: -12, yaw: 0 }],
};
/** Its footprints in its own frame: the front beside the door, as high as the building, and the fittings. */
const FITTINGS: [Rect, height: number, colour: Vec][] = [
  // shelves along the left wall and two down the middle
  [[-3.5, -5.8, -3, -1.6], 1.35, [0.7, 0.7, 0.68]],
  [[-1.9, -5.8, -1.4, -2], 1.35, [0.7, 0.7, 0.68]],
  [[0.1, -5.8, 0.6, -2], 1.35, [0.7, 0.7, 0.68]],
  // magazines in the window, fridges at the back, the counter and the cash machine
  [[-1.5, -0.55, 0.6, -0.15], 1, [0.5, 0.5, 0.52]],
  [[-3.5, -8, 3.5, -7.4], 2.1, [0.4, 0.55, 0.62]],
  [[2.2, -4.6, 2.9, -2], 1, [0.02, 0.27, 0.26]],
  [[-3.5, -1.2, -2.9, -0.6], 1.6, [0.3, 0.33, 0.38]],
];
const FRONT: Rect[] = [
  [-3.5, -0.15, STORE.door[0], 0],
  [STORE.door[1], -0.15, 3.5, 0],
];
/** The shopfront is this high. */
const FRONT_HEIGHT = 3.1;
/** The x of the store's side walls. */
const storeSides = (): [left: number, right: number] => {
  const [{ x }] = STORE.sites;
  return [x - STORE.size[0] / 2, x + STORE.size[0] / 2];
};
const PACKS: Vec[] = [
  [0.55, 0.06, 0.04],
  [0.8, 0.45, 0.02],
  [0.12, 0.4, 0.06],
  [0.03, 0.2, 0.55],
  [0.75, 0.2, 0.06],
  [0.25, 0.04, 0.35],
];

const GREY: Vec = [0.3, 0.3, 0.32];
const SKIN: Vec = [0.5, 0.35, 0.25];
const GREEN: Vec = [0.08, 0.2, 0.06];

/** A chunk of buildings: style + seed, floor height: shops below towers of glass offices. */
const buildings = (name: string, list: Building[]): Part =>
  part(name, 'building', (s) => {
    const tint: Vec = [0.35, 0.3, 0.28];
    for (const building of list) {
      const [rect, height] = building;
      const look = [height > 30 ? 1.3 : 4.3, 3.5];
      box(s, rect, 0, height, tint, undefined, look, building === SHOPS);
      if (building !== SHOPS) continue;
      // their south wall is open over the shopfront
      const [x0, , x1, z] = rect;
      const piece = (a: number, b: number, from: number): void => {
        const corners: Vec[] = [
          [a, from, z],
          [b, from, z],
          [b, height, z],
          [a, height, z],
        ];
        quad(s, corners, [0, 0, 1], tint, [a - x0, from, b - x0, from, b - x0, height, a - x0, height], look);
      };
      const [left, right] = storeSides();
      piece(x0, left, 0);
      piece(left, right, FRONT_HEIGHT);
      piece(right, x1, 0);
    }
  });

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

function tile(j: number): Buffer {
  const { minX, maxX } = BOUNDS;
  const from = BOUNDS.minZ + j * TILE;
  const to = Math.min(from + TILE, BOUNDS.maxZ);
  const shops = buildings(`buildings_0_${j}`, BUILDINGS[j]);
  if (j > 0) return glb([shops, ground('sidewalk', [minX, from, maxX, to])]);
  // open over the station's stairwell
  const [x0, z0, , , x1, z1] = station.holes[0];
  return glb([
    shops,
    ground('road', [minX, STREET.north, maxX, STREET.south]),
    ground(
      'sidewalk',
      [minX, from, maxX, z0],
      [minX, z0, x0, z1],
      [x1, z0, maxX, z1],
      [minX, z1, maxX, STREET.north],
      [minX, STREET.south, maxX, to],
    ),
  ]);
}

function skyline(): Buffer {
  return glb(
    BUILDINGS.flatMap((list, j) => {
      const tall = list.filter(([, height]) => height >= SKYLINE);
      return tall.length ? [buildings(`skyline_0_${j}`, tall)] : [];
    }),
  );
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
    // the parts of a bike; TEXCOORD_0.x is 1 on what keeps its own colour
    part('bike', 'paint', (s) => {
      box(s, [-0.04, -0.5, 0.04, 0.5], 0.3, 0.6, [0.9, 0.9, 0.9], [0, 0]);
      box(s, [-0.27, 0.1, 0.27, 0.3], 0.95, 1, GREY, [1, 0]);
    }),
    part('bike_wheel', 'paint', (s) => box(s, [-0.02, -0.26, 0.02, 0.26], -0.26, 0.26, GREY, [1, 0])),
    part('bike_crank', 'paint', (s) => box(s, [-0.15, -0.16, 0.15, 0.16], -0.02, 0.02, GREY, [1, 0])),
    part('bike_far', 'paint', (s) => box(s, [-0.05, -0.8, 0.05, 0.8], 0, 0.9, [0.9, 0.9, 0.9], [0, 0])),
    part('bike_dock', 'paint', (s) => box(s, [-0.1, -1.75, 0.1, -1.6], 0, 0.5, [0.9, 0.9, 0.9], [0, 0])),
    part('bike_sign', 'paint', (s) => box(s, [-0.25, -0.03, 0.25, 0.03], 0, 2.05, [0.9, 0.9, 0.9], [0, 0])),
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

/** Two bike stations of one service a ride apart, and one of the other. All face north, towards the street. */
const BIKES: BikeStation[] = [
  { service: 'docomo', name: '試験通り', x: 4, z: 20, yaw: Math.PI, docks: 4, bikes: 2 },
  { service: 'hello', name: '試験公園', x: -20, z: 26, yaw: Math.PI, docks: 3, bikes: 1 },
  { service: 'docomo', name: '試験駅前', x: 4, z: 90, yaw: Math.PI, docks: 5, bikes: 3 },
];

/** collision.json's share of them: low enough for the camera to see over. */
const racks = (): number[][] =>
  BIKES.map((station) => {
    const half = (station.docks * PITCH + SIGN) / 2;
    const corners = [
      [-half, -DEPTH],
      [-half, 0],
      [half, 0],
      [half, -DEPTH],
    ];
    return [1, ...corners.flatMap(([x, z]) => toWorld(station, x, z))];
  });

/** A level rectangle seen from above, or from below. */
function level(shape: Shape, [x0, z0, x1, z1]: Rect, y: number, color: Vec, down = false): void {
  const corners: Vec[] = [
    [x0, y, z1],
    [x1, y, z1],
    [x1, y, z0],
    [x0, y, z0],
  ];
  quad(shape, down ? corners.reverse() : corners, [0, down ? -1 : 1, 0], color);
}

/** store.glb, with the nodes of docs/stores.md. */
function store(): Buffer {
  const [width, depth, height] = STORE.size;
  const [door0, door1] = STORE.door;
  const half = width / 2;
  const paint = part('store', 'paint', (s) => {
    level(s, [-half, -depth, half, 0], 0.04, [0.55, 0.57, 0.58]);
    level(s, [-half, -depth, half, 0], height, [0.6, 0.6, 0.6], true);
    const wall: Vec = [0.66, 0.64, 0.6];
    for (const side of [-half, half - 0.04]) box(s, [side, -depth, side + 0.04, 0], 0, height, wall);
    box(s, [-half, -depth, half, -depth + 0.04], 0, height, wall);
    // the band round the walls under the ceiling
    for (const side of [-half + 0.04, half - 0.06]) box(s, [side, -depth, side + 0.02, -0.1], 2.4, 2.7, [0.01, 0.27, 0.26]);
    FITTINGS.forEach(([[x0, z0, x1, z1], top, colour], n) => {
      box(s, [x0, z0, x1, z1], 0, top < 1.3 || n > 2 ? top : 0.15, colour);
      if (n > 2) return;
      // packs in three rows
      const count = Math.floor((z1 - z0) / 0.3);
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < count; i++) {
          const z = z0 + ((z1 - z0) * i) / count;
          box(
            s,
            [x0 + 0.03, z + 0.03, x1 - 0.03, z + (z1 - z0) / count - 0.03],
            0.15 + row * 0.42,
            0.45 + row * 0.42,
            PACKS[(i + row + n) % 6],
          );
          level(s, [x0, z, x1, z + (z1 - z0) / count], 0.14 + row * 0.42, colour);
        }
      }
    });
    // drinks in the fridges, the till, the back shelves and the cash machine's screen
    for (let i = 0; i < 22; i++) {
      for (let row = 0; row < 4; row++) {
        const x = -half + 0.15 + i * 0.31;
        box(s, [x, -depth + 0.6, x + 0.18, -depth + 0.66], 0.3 + row * 0.45, 0.62 + row * 0.45, PACKS[(i + row) % 6]);
      }
    }
    box(s, [2.3, -3.9, 2.65, -3.45], 1, 1.3, [0.04, 0.04, 0.05]);
    level(s, [2.15, -4.65, 2.95, -1.95], 1.01, [0.7, 0.7, 0.68]);
    box(s, [-2.9, -1.1, -2.87, -0.7], 1.05, 1.4, [0.02, 0.2, 0.5]);
  });
  const lamps = part('store', 'glow_lamp', (s) => {
    for (const x of [-2.4, -0.2, 2]) level(s, [x, -6.8, x + 0.4, -0.8], height - 0.02, [1, 1, 1], true);
  });
  const lightbox = part('store', 'glow_sign', (s) => {
    box(s, [-half, 0, half, 0.08], 2.65, FRONT_HEIGHT, [0.85, 0.85, 0.85]);
    box(s, [-half, 0.08, half, 0.09], 2.72, 2.86, [0.0, 0.45, 0.42]);
  });
  const pane = (s: Shape, x0: number, x1: number, y0: number, y1: number): void =>
    quad(
      s,
      [
        [x0, y0, -0.05],
        [x1, y0, -0.05],
        [x1, y1, -0.05],
        [x0, y1, -0.05],
      ],
      [0, 0, 1],
      [0.6, 0.8, 0.85],
    );
  const window = part('store_glass', 'store_glass', (s) => {
    pane(s, -half, door0, 0.1, 2.65);
    pane(s, door1, half, 0.1, 2.65);
    pane(s, door0, door1, 2.4, 2.65);
  });
  const leaf = (name: string, x0: number, x1: number): Part[] => [
    part(name, 'paint', (s) => {
      for (const x of [x0, x1 - 0.06]) box(s, [x, -0.1, x + 0.06, -0.06], 0, 2.4, [0.25, 0.27, 0.3]);
      for (const y of [0.05, 2.34]) box(s, [x0, -0.1, x1, -0.06], y, y + 0.06, [0.25, 0.27, 0.3]);
    }),
    part(name, 'store_glass', (s) => pane(s, x0, x1, 0.1, 2.4)),
  ];
  const clerk = part(
    'store_clerk',
    'paint',
    (s) => {
      box(s, [-0.15, -0.23, 0.15, 0.23], 0, 1.45, [0.02, 0.09, 0.16]);
      box(s, [-0.12, -0.12, 0.12, 0.12], 1.45, 1.72, SKIN);
      // the face looks across the counter
      box(s, [-0.14, -0.05, -0.12, 0.05], 1.55, 1.6, [0.05, 0.02, 0.02]);
    },
    [3.2, 0, -3.2],
  );
  const far = [
    part('store_far', 'paint', (s) => {
      level(s, [-half, -depth, half, 0], 0.04, [0.55, 0.57, 0.58]);
      box(s, [-half, -depth, half, -depth + 0.04], 0, height, [0.66, 0.64, 0.6]);
      for (const [rect, top] of FITTINGS) box(s, rect, 0, top, PACKS[1]);
    }),
    part('store_far', 'glow_sign', (s) => box(s, [-half, 0, half, 0.08], 2.65, FRONT_HEIGHT, [0.85, 0.85, 0.85])),
  ];
  const middle = (door0 + door1) / 2;
  return glb([
    paint,
    lamps,
    lightbox,
    window,
    ...leaf('store_door_l', door0, middle),
    ...leaf('store_door_r', middle, door1),
    clerk,
    ...far,
  ]);
}

/** collision.json's share of the store: the front beside the door and the fittings, as footprints in the world. */
function storeFootprints(): number[][] {
  const [site] = STORE.sites;
  return [...FRONT.map((rect) => [rect, SHOPS[1]] as const), ...FITTINGS].map(([[x0, z0, x1, z1], height]) => [
    height,
    ...[
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ].flatMap(([x, z]) => toWorld(site, x, z)),
  ]);
}

/** The buildings' footprints, the shops with the store's room cut out of their south side. */
function footprints(): number[][] {
  const [left, right] = storeSides();
  return BUILDINGS.flat().map((building) => {
    const [[x0, z0, x1, z1], height] = building;
    const back = z1 - STORE.size[1];
    const room = building === SHOPS ? [right, z1, right, back, left, back, left, z1] : [];
    return [height, x0, z0, x1, z0, x1, z1, ...room, x0, z1];
  });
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
  return { id, district: z < 700 ? 'north' : 'south', name: `Test ${id}`, nameJa: `試験 ${id}`, x, z, height, spawn };
}

/**
 * A lane up to a stop line, on across the junction and away from it, all along `z`. `first` is its place in the list.
 * Its speed is an avenue's: the game puts three times as many cars on those, enough for a short street to have some.
 */
function lanes(first: number, z: number, from: number): LaneData[] {
  const stop = Math.sign(from) * 6;
  return [
    { p: [from, z, stop, z], v: 14, next: [first + 1], group: 0 },
    { p: [stop, z, -stop, z], v: 14, next: [first + 2], turn: 0 },
    { p: [-stop, z, -from, z], v: 14, next: [] },
  ];
}

const world: WorldData = {
  bounds: BOUNDS,
  attribution: ['Generated test fixture, not Shinjuku'],
  tiles: { size: TILE, names: BUILDINGS.map((_, j) => `0_${j}`) },
  districts: [
    { id: 'north', code: 'TN', name: 'Test North', nameJa: '試験北', box: [BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX, 700] },
    { id: 'south', code: 'TS', name: 'Test South', nameJa: '試験南', box: [BOUNDS.minX, 700, BOUNDS.maxX, BOUNDS.maxZ] },
  ],
  // yaw 0 faces north, PI / 2 west. The first is where the walk starts
  landmarks: [
    place('shops', 0, -18, 12, [0, 4, 0]),
    place('block', -36, 8, 8, [-18, 8, Math.PI / 2]),
    place('tower', 47, 40, 95, [22, 40, -Math.PI / 2]),
    { ...place('hall', 20, STATION_Z, 0, [24, STATION_Z, Math.PI / 2]), sheet: 1 },
    // yaw PI faces south
    place('park', 0, 1770, 30, [0, 1730, Math.PI]),
  ],
  streets: [{ name: '試験通り', nameEn: 'Test Street', points: [-60, 4, 60, 4] }],
  // one in either district
  areas: [
    { name: 'Test Area', nameJa: '試験', x: 0, z: 0, r: 80 },
    { name: 'Test Gardens', nameJa: '試験公園', x: 0, z: 1730, r: 60 },
  ],
  boards: [],
  signs: [
    { t: '喫茶 テスト', x: 0, y: 3.5, z: -12, nx: 0, nz: 1, w: 4, h: 0.8, v: 0, c: 0 },
    { t: 'カラオケ', x: 8, y: 6, z: -12, nx: 0, nz: 1, w: 0.9, h: 3, v: 1, c: 4 },
    { t: '南の店', x: 0, y: 3.5, z: 1760, nx: 0, nz: -1, w: 4, h: 0.8, v: 0, c: 2 },
  ],
  props: {
    tree: [-10, 14, 1, 12, 16, 1],
    lamp: [-7, 10, 0],
    vending: [10, -11.5, 0],
    signal: [16, 2, 0],
    signal_ped: [2.3, STREET.north - 0.5, 0, -2.3, STREET.south + 0.5, Math.PI],
  },
  walks: [
    [-28, 10, 28, 10],
    [-28, -9, 28, -9],
    // over the street at its lights, between the stop lines
    [0, 40, 0, 76],
  ],
  busy: [0.5, 0.8, 0.5],
  // two lanes each way along the south edge, away from where the other tests walk; traffic keeps left
  traffic: {
    lanes: [...lanes(0, 55, BOUNDS.minX), ...lanes(3, 58, BOUNDS.minX), ...lanes(6, 61, BOUNDS.maxX), ...lanes(9, 64, BOUNDS.maxX)],
    groups: [[0, 20, 40]],
    signals: [0],
    pedSignals: [0, 0],
    // the third walk, from 13 m to 26 m along it, by the lights
    crossings: [2, STREET.north - 40, STREET.south - 40, 0],
  },
  stores: STORE,
  bikes: BIKES,
};

export function writeFixtureWorld(dir: string): void {
  mkdirSync(`${dir}/tiles`, { recursive: true });
  const files = {
    'world.json': JSON.stringify(world),
    'collision.json': JSON.stringify({ polygons: [...footprints(), ...storeFootprints(), ...racks(), ...PARAPET] }),
    'station.json': JSON.stringify(station),
    'station.glb': stationModel(),
    ...Object.fromEntries(world.tiles.names.map((name, j) => [`tiles/${name}.glb`, tile(j)])),
    'skyline.glb': skyline(),
    'props.glb': props(),
    'store.glb': store(),
    'character.glb': character(),
    'glow.png': PNG,
    'minimap.png': PNG,
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(`${dir}/${name}`, data);
}

/**
 * A tiny stand-in for public/world/ (the contract in docs/design.md), for machines that have not fetched the real
 * one, such as CI: flat ground, a few box buildings to walk into, three places and one of most other things.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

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

/** A plain one-colour PNG. */
function png(size: number, rgb: Vec): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8);
  // every row: no filter, then the pixels
  const row = [0, ...Array.from({ length: size }, () => rgb).flat()];
  const pixels = Buffer.from(Array.from({ length: size }, () => row).flat());
  const signature = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

const BOUNDS = { minX: -80, maxX: 80, minZ: -80, maxZ: 80 };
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
  const ground = (name: string, [x0, z0, x1, z1]: Rect, y: number): Part =>
    part(name, name, (s) => {
      const corners: Vec[] = [
        [x0, y, z1],
        [x1, y, z1],
        [x1, y, z0],
        [x0, y, z0],
      ];
      quad(s, corners, [0, 1, 0], GREY);
    });
  const buildings = part('buildings_0_0', 'building', (s) => {
    // style + seed, floor height: shops below a tower of glass offices
    for (const [rect, height] of BUILDINGS) box(s, rect, 0, height, [0.35, 0.3, 0.28], undefined, [height > 30 ? 1.3 : 4.3, 3.5]);
  });
  return glb([
    buildings,
    ground('road', [BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX, BOUNDS.maxZ], 0),
    ground('sidewalk', [-30, -12, 30, 0], 0.02),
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
    part('signal', 'paint', (s) => box(s, [-0.1, -0.1, 0.1, 0.1], 0, 5, GREY, [0, 0])),
    person,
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

function place(id: string, x: number, z: number, height: number, spawn: Vec): object {
  return { id, name: `Test ${id}`, nameJa: '試験', x, z, height, spawn };
}

const world = {
  bounds: BOUNDS,
  attribution: ['Generated test fixture, not Shinjuku'],
  // yaw 0 faces north, PI / 2 west. The first is where the walk starts
  landmarks: [
    place('shops', 0, -18, 12, [0, 4, 0]),
    place('block', -36, 8, 8, [-18, 8, Math.PI / 2]),
    place('tower', 47, 40, 95, [22, 40, -Math.PI / 2]),
  ],
  streets: [{ name: '試験通り', nameEn: 'Test Street', points: [-60, 4, 60, 4] }],
  areas: [{ name: 'Test Area', nameJa: '試験', x: 0, z: 0, r: 80 }],
  signs: [
    { t: '喫茶 テスト', x: 0, y: 3.5, z: -12, nx: 0, nz: 1, w: 4, h: 0.8, v: 0, c: 0 },
    { t: 'カラオケ', x: 8, y: 6, z: -12, nx: 0, nz: 1, w: 0.9, h: 3, v: 1, c: 4 },
  ],
  props: { tree: [-10, 14, 1, 12, 16, 1], lamp: [-7, 10, 0], vending: [10, -11.5, 0], signal: [16, 2, 0] },
  walks: [
    [-28, 10, 28, 10],
    [-28, -9, 28, -9],
  ],
};

export function writeFixtureWorld(dir: string): void {
  mkdirSync(dir, { recursive: true });
  const footprints = BUILDINGS.map(([[x0, z0, x1, z1], height]) => [height, x0, z0, x1, z0, x1, z1, x0, z1]);
  const files = {
    'world.json': JSON.stringify(world),
    'collision.json': JSON.stringify({ polygons: footprints }),
    'city.glb': city(),
    'props.glb': props(),
    'character.glb': character(),
    'glow.png': png(8, [70, 45, 30]),
    'minimap.png': png(64, [30, 36, 50]),
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(`${dir}/${name}`, data);
}

/** Writes the small model files of the fixture world. */
export type Vec = [number, number, number];
export type Rect = [x0: number, z0: number, x1: number, z1: number];

export interface Shape {
  position: number[];
  normal: number[];
  color: number[];
  uv: number[];
  uv1: number[];
  index: number[];
}

/** One material's share of a node of a model file; parts with one name make one node. */
export interface Part extends Shape {
  name: string;
  material: string;
  at?: Vec;
}

export const emptyShape = (): Shape => ({ position: [], normal: [], color: [], uv: [], uv1: [], index: [] });

/** Corners go anticlockwise seen from the side the face looks to. */
export function quad(shape: Shape, corners: Vec[], normal: Vec, color: Vec, uv = [0, 0, 0, 0, 0, 0, 0, 0], uv1 = [0, 0]): void {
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
export function box(
  shape: Shape,
  [x0, z0, x1, z1]: Rect,
  y0: number,
  y1: number,
  color: Vec,
  tag?: number[],
  uv1?: number[],
  open = false,
): void {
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

export function part(name: string, material: string, fill: (shape: Shape) => void, at?: Vec): Part {
  const shape = emptyShape();
  fill(shape);
  return { name, material, at, ...shape };
}

/** A .glb holding one node per part. */
export function glb(parts: Part[]): Buffer {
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

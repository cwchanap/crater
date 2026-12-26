/**
 * What an apartment looks like from inside: the shell of the room with its window, and its furniture, in one mesh. No lamp
 * of three.js lights it. How much of the ceiling lamps and of the window reaches each corner is worked out when it is
 * built, and the two are mixed by the time of day.
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type IUniform } from 'three';
import { COLOURS, LAYOUTS, type Apartment, type Colours, type Layout } from './apartments';
import { furnish, type Solid, type Vec3 } from './furniture';
import { patchMaterial, type SharedUniforms } from './shading';

/** The light on people in an apartment, by night and by day. */
export const LAMPLIT = new Color(0.86, 0.66, 0.45);
export const DAYLIT = new Color(0.78, 0.76, 0.72);

/** m: the longest edge left whole, as the light is worked out at corners only. */
const FINE = 0.28;
const PLANK = 0.16;
const CEILING = 0xf1ede4;
const FRAME = 0x3a3d40;
const TILE = 0xa9a49a;

/** What lies between two points: only what is large enough to throw a shadow. */
export class Shade {
  private constructor(private readonly boxes: Float32Array) {}

  static of(solids: readonly Solid[]): Shade {
    const casts = solids.filter(({ glow, min, max }) => {
      const [w, h, d] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
      return glow === 0 && w * h * d > 1.5e-3;
    });
    // what is round throws the shadow of the box within it, so that its own outside is clear of that
    const within = (shape: Solid['shape'], low: number, high: number): [number, number] => {
      const trim = shape === 'box' ? 0 : (high - low) * 0.17;
      return [low + trim, high - trim];
    };
    const boxes = casts.map(({ shape, min, max }) => {
      const [x, y, z] = [0, 1, 2].map((k) => within(k === 1 && shape === 'drum' ? 'box' : shape, min[k], max[k]));
      return [x[0], y[0], z[0], x[1], y[1], z[1]];
    });
    return new Shade(new Float32Array(boxes.flat()));
  }

  private thin(i: number): boolean {
    const { boxes } = this;
    return Math.min(boxes[i + 3] - boxes[i], boxes[i + 4] - boxes[i + 1], boxes[i + 5] - boxes[i + 2]) < 0.05;
  }

  /** Only what comes within `reach` of a box. */
  near(min: Vec3, max: Vec3, reach: number): Shade {
    const { boxes } = this;
    const kept: number[] = [];
    for (let i = 0; i < boxes.length; i += 6) {
      const close = [0, 1, 2].every((k) => boxes[i + k] < max[k] + reach && boxes[i + 3 + k] > min[k] - reach);
      if (close) kept.push(...boxes.subarray(i, i + 6));
    }
    return new Shade(new Float32Array(kept));
  }

  /** Whether anything stands between a and b. */
  between(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const { boxes } = this;
    const [ix, iy, iz] = [1 / (bx - ax || 1e-9), 1 / (by - ay || 1e-9), 1 / (bz - az || 1e-9)];
    for (let i = 0; i < boxes.length; i += 6) {
      const x0 = (boxes[i] - ax) * ix;
      const x1 = (boxes[i + 3] - ax) * ix;
      const y0 = (boxes[i + 1] - ay) * iy;
      const y1 = (boxes[i + 4] - ay) * iy;
      const z0 = (boxes[i + 2] - az) * iz;
      const z1 = (boxes[i + 5] - az) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      const far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), 1);
      // a spot on the wall behind a door or a picture would be black, and darken the wall round it: it does without them
      if (near < far && !(near === 0 && this.thin(i))) return true;
    }
    return false;
  }
}

/** m: what is this near keeps light off a corner. */
const OPEN = 0.7;
/** Directions all round, for how open a spot is. */
const AROUND: readonly Vec3[] = Array.from({ length: 26 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 26;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r];
});

/** How much of the lamps' light and of the day through the window falls on a spot; `close` is what is within OPEN of it. */
export function lightAt(layout: Layout, shade: Shade, [px, py, pz]: Vec3, [nx, ny, nz]: Vec3, close = shade): [lamps: number, day: number] {
  const [x, y, z] = [px + nx * 0.012, py + ny * 0.012, pz + nz * 0.012];
  const [width, , height] = layout.size;
  // what comes back off the walls and the ceiling: less in corners and under things
  let open = 0;
  let facing = 0;
  for (const [dx, dy, dz] of AROUND) {
    const cos = dx * nx + dy * ny + dz * nz;
    if (cos <= 0.05) continue;
    facing += cos;
    if (!close.between(x, y, z, x + dx * OPEN, y + dy * OPEN, z + dz * OPEN)) open += cos;
  }
  open = facing > 0 ? open / facing : 1;

  let lamps = 0.1 + 0.24 * open;
  for (const [lx, lz] of layout.lamps) {
    for (const [ox, oz] of [
      [-0.2, -0.2],
      [0.2, 0.2],
    ]) {
      const [dx, dy, dz] = [lx + ox - x, height - 0.14 - y, lz + oz - z];
      const d2 = dx * dx + dy * dy + dz * dz;
      const cos = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2);
      if (cos > 0 && !shade.between(x, y, z, x + dx, y + dy, z + dz)) lamps += (1.5 * cos) / (1.8 + d2);
    }
  }

  const [x0, x1, sill, top] = layout.window;
  let day = (0.07 + 0.19 * open) * (0.55 + 0.45 * Math.exp(z / (width * 0.6)));
  for (let i = 0; i < 6; i++) {
    const [dx, dy, dz] = [x0 + ((x1 - x0) * ((i % 3) + 0.5)) / 3 - x, sill + (top - sill) * (i < 3 ? 0.3 : 0.75) - y, 0.02 - z];
    const d2 = Math.max(dx * dx + dy * dy + dz * dz, 0.04);
    const cos = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2);
    if (cos > 0 && !shade.between(x, y, z, x + dx, y + dy, z + dz * 0.98)) {
      day += (((x1 - x0) * (top - sill)) / 6) * 0.62 * cos * (Math.max(dz, 0) / Math.sqrt(d2)) * (1 / (0.7 + d2));
    }
  }
  return [lamps, day];
}

/** Gathers faces, each cut fine enough to be lit at its corners. */
class Faces {
  private readonly position: number[] = [];
  private readonly albedo: number[] = [];
  private readonly light: number[] = [];
  private readonly index: number[] = [];
  private readonly tint = new Color();
  /** What stands near the face in hand. */
  private close: Shade;

  constructor(
    private readonly layout: Layout,
    private readonly shade: Shade,
  ) {
    this.close = shade;
  }

  private point(at: Vec3, normal: Vec3, glow: number): void {
    const [lamps, day] = glow > 0 ? [0, 0] : lightAt(this.layout, this.shade, at, normal, this.close);
    this.position.push(...at);
    this.albedo.push(this.tint.r, this.tint.g, this.tint.b);
    this.light.push(lamps, day, glow);
  }

  /** The parallelogram from `a` along `s` and `t`, seen from the side s x t points to. */
  quad(a: Vec3, s: Vec3, t: Vec3, colour: number, glow = 0): void {
    const across = Math.max(1, Math.ceil(Math.hypot(...s) / FINE));
    const up = Math.max(1, Math.ceil(Math.hypot(...t) / FINE));
    const n: Vec3 = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const length = Math.hypot(...n) || 1;
    const normal = n.map((value) => value / length) as Vec3;
    this.tint.setHex(colour);
    const b = a.map((value, k) => value + s[k] + t[k]);
    this.close = this.shade.near(
      a.map((value, k) => Math.min(value, b[k])) as Vec3,
      a.map((value, k) => Math.max(value, b[k])) as Vec3,
      OPEN,
    );
    const first = this.position.length / 3;
    for (let j = 0; j <= up; j++) {
      for (let i = 0; i <= across; i++) {
        const at = a.map((value, k) => value + (s[k] * i) / across + (t[k] * j) / up) as Vec3;
        this.point(at, normal, glow);
      }
    }
    for (let j = 0; j < up; j++) {
      for (let i = 0; i < across; i++) {
        const k = first + j * (across + 1) + i;
        this.index.push(k, k + 1, k + across + 2, k, k + across + 2, k + across + 1);
      }
    }
  }

  solid({ shape, min, max, colour, glow }: Solid): void {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    if (shape === 'ball') return this.ball(min, max, colour, glow);
    if (shape === 'drum') return this.drum(min, max, colour, glow);
    this.quad([x0, y0, z1], [w, 0, 0], [0, h, 0], colour, glow);
    this.quad([x1, y0, z0], [-w, 0, 0], [0, h, 0], colour, glow);
    this.quad([x1, y0, z1], [0, 0, -d], [0, h, 0], colour, glow);
    this.quad([x0, y0, z0], [0, 0, d], [0, h, 0], colour, glow);
    this.quad([x0, y1, z1], [w, 0, 0], [0, 0, -d], colour, glow);
    if (y0 > 0.01) this.quad([x0, y0, z0], [w, 0, 0], [0, 0, d], colour, glow);
  }

  /** Rings of corners from the bottom up, each `r` of the full width at `y`, with the way its corners face up. */
  private rings(min: Vec3, max: Vec3, rings: readonly (readonly [r: number, y: number, up: number])[], colour: number, glow: number): void {
    const sides = 14;
    const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
    const [rx, rz] = [(max[0] - min[0]) / 2, (max[2] - min[2]) / 2];
    this.tint.setHex(colour);
    this.close = this.shade.near(min, max, OPEN);
    const first = this.position.length / 3;
    for (const [r, y, up] of rings) {
      const out = Math.sqrt(1 - up * up);
      for (let i = 0; i <= sides; i++) {
        const [cos, sin] = [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)];
        const at: Vec3 = [cx + cos * rx * r, min[1] + (max[1] - min[1]) * y, cz + sin * rz * r];
        this.point(at, [cos * out, up, sin * out], glow);
      }
    }
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let i = 0; i < sides; i++) {
        const k = first + j * (sides + 1) + i;
        this.index.push(k, k + sides + 1, k + sides + 2, k, k + sides + 2, k + 1);
      }
    }
  }

  private drum(min: Vec3, max: Vec3, colour: number, glow: number): void {
    const [bottom, sides, top] = [
      [
        [0, 0, -1],
        [1, 0, -1],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
      ],
      [
        [1, 1, 1],
        [0, 1, 1],
      ],
    ] as const;
    for (const part of [bottom, sides, top]) this.rings(min, max, part, colour, glow);
  }

  private ball(min: Vec3, max: Vec3, colour: number, glow: number): void {
    const rings = Array.from({ length: 7 }, (_, i) => {
      const turn = (i / 6) * Math.PI;
      return [Math.sin(turn), (1 - Math.cos(turn)) / 2, -Math.cos(turn)] as const;
    });
    this.rings(min, max, rings, colour, glow);
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('albedo', new BufferAttribute(new Float32Array(this.albedo), 3));
    geometry.setAttribute('light', new BufferAttribute(new Float32Array(this.light), 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** A colour so many times as bright. */
const toned = (colour: number, by: number): number => new Color(colour).multiplyScalar(by).getHex();

/** What hangs on the walls and frames the window and the door. */
function fittings(layout: Layout, colours: Colours): Solid[] {
  const [width, depth, height] = layout.size;
  const [x0, x1, sill, top] = layout.window;
  const half = width / 2;
  const solids: Solid[] = [];
  const box = (min: Vec3, max: Vec3, colour: number, glow = 0): void => void solids.push({ shape: 'box', min, max, colour, glow });

  // the window: its frame, a bar between every two panes, and a curtain drawn back to either side
  box([x0, sill, -0.05], [x1, sill + 0.05, 0.02], FRAME);
  box([x0, top - 0.05, -0.05], [x1, top, 0.02], FRAME);
  const panes = Math.round((x1 - x0) / 1.7);
  for (let i = 0; i <= panes; i++) {
    const x = x0 + ((x1 - x0 - 0.05) * i) / panes;
    box([x, sill, -0.05], [x + 0.05, top, 0.02], FRAME);
  }
  box([x0 - 0.12, top + 0.04, -0.13], [x1 + 0.12, top + 0.07, -0.1], colours.wood);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = side < 0 ? x0 - 0.12 + i * 0.07 : x1 + 0.12 - i * 0.07;
      const out = i % 2 === 0 ? 0.07 : 0.1;
      box([x - 0.035, 0.03, -0.06 - out], [x + 0.035, top + 0.05, -0.06], toned(colours.cloth, i % 2 === 0 ? 0.92 : 1.08));
    }
  }

  // the front door in its frame, a mat before it, and a picture beside it
  const [d0, d1] = layout.door;
  box([d0 - 0.06, 0, -depth], [d1 + 0.06, 2.1, -depth + 0.03], colours.wood);
  box([d0, 0, -depth + 0.03], [d1, 2.04, -depth + 0.045], FRAME);
  box([d0 + 0.07, 0.95, -depth + 0.045], [d0 + 0.1, 1.2, -depth + 0.09], 0xc9ced1);
  box([(d0 + d1) / 2 - 0.02, 1.48, -depth + 0.045], [(d0 + d1) / 2 + 0.02, 1.52, -depth + 0.05], 0xe8edf0);
  box([d0 - 0.1, 0, -depth + 0.05], [d1 + 0.1, 0.012, -depth + 0.95], TILE);
  box([d0 + 0.05, 0.012, -depth + 0.15], [d1 - 0.05, 0.022, -depth + 0.65], toned(colours.feature, 0.7));

  // skirting along both sides and the back
  for (const side of [-1, 1]) box([side * half - 0.012, 0, -depth], [side * half + 0.012, 0.07, 0], colours.wood);
  box([-half, 0, -depth], [d0 - 0.06, 0.07, -depth + 0.012], colours.wood);
  box([d1 + 0.06, 0, -depth], [half, 0.07, -depth + 0.012], colours.wood);

  // the air conditioner high on the right by the window
  box([half - 0.22, height - 0.42, -1.35], [half, height - 0.12, -0.5], 0xeef0ee);
  box([half - 0.225, height - 0.4, -1.3], [half - 0.2, height - 0.37, -0.55], 0x9aa0a0);

  for (const [x, z] of layout.lamps) {
    solids.push({ shape: 'drum', min: [x - 0.24, height - 0.1, z - 0.24], max: [x + 0.24, height, z + 0.24], colour: 0xffe6bd, glow: 1.6 });
  }

  // a picture on the wall the bed stands against
  const art = [colours.accent, colours.feature, colours.cloth] as const;
  const bed = layout.furniture.find(({ kind }) => kind === 'bed')!.at;
  const [px, pz] = [half, (bed[2] + bed[3]) / 2];
  box([px - 0.03, 1.2, pz - 0.36], [px, 1.85, pz + 0.36], colours.wood);
  box([px - 0.034, 1.24, pz - 0.32], [px - 0.03, 1.81, pz + 0.32], 0xf4f0e6);
  for (const [i, colour] of art.entries())
    box([px - 0.038, 1.3 + i * 0.15, pz - 0.25 + i * 0.08], [px - 0.034, 1.42 + i * 0.15, pz + 0.12 + i * 0.05], colour);
  return solids;
}

/** Everything solid in an apartment, in the room's frame. */
export function solidsOf(layout: Layout, colours: Colours): Solid[] {
  return [...fittings(layout, colours), ...layout.furniture.flatMap((piece, i) => furnish(piece, colours, layout.size[2], i))];
}

function shell(faces: Faces, layout: Layout, colours: Colours): void {
  const [width, depth, height] = layout.size;
  const [x0, x1, sill, top] = layout.window;
  const half = width / 2;
  // floor boards along the room, no two next to each other quite alike, over a floor that closes the seams
  faces.quad([-half, -0.01, 0], [width, 0, 0], [0, 0, -depth], toned(colours.floor, 0.9));
  const boards = Math.ceil(width / PLANK);
  for (let i = 0; i < boards; i++) {
    const x = -half + (width * i) / boards;
    let z = -depth;
    for (let k = 0; z < 0; k++) {
      const long = Math.min(k === 0 ? 0.5 + ((i * 7) % 5) * 0.28 : 1.7, -z);
      const tone = 0.88 + (((i * 13 + k * 29) % 11) / 11) * 0.22;
      faces.quad([x, 0, z + long], [width / boards, 0, 0], [0, 0, -long], toned(colours.floor, tone));
      z += long;
    }
  }
  faces.quad([-half, height, -depth], [width, 0, 0], [0, 0, depth], CEILING);
  faces.quad([-half, 0, -depth], [width, 0, 0], [0, height, 0], colours.wall);
  faces.quad([-half, 0, 0], [0, 0, -depth], [0, height, 0], colours.feature);
  faces.quad([half, 0, -depth], [0, 0, depth], [0, height, 0], colours.wall);
  // the wall round the window, seen from inside, and the reveal between it and the glass
  const wall = (from: number, to: number, low: number, high: number): void =>
    faces.quad([to, low, -0.002], [from - to, 0, 0], [0, high - low, 0], colours.wall);
  wall(-half, x0, 0, height);
  wall(x1, half, 0, height);
  wall(x0, x1, 0, sill);
  wall(x0, x1, top, height);
}

export function interiorMaterial(uniforms: Record<string, IUniform> & SharedUniforms): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ fog: false });
  patchMaterial(material, uniforms, {
    key: 'apartment',
    vertexPars: 'attribute vec3 albedo;\nattribute vec3 light;\nvarying vec3 vAlbedo;\nvarying vec3 vLight;',
    vertex: 'vAlbedo = albedo;\nvLight = light;',
    fragmentPars: 'varying vec3 vAlbedo;\nvarying vec3 vLight;',
    after: {
      map_fragment: /* glsl */ `
      vec3 lamps = vec3(1.0, 0.77, 0.52) * vLight.x * mix(0.22, 1.0, uNight);
      // at night the window lets in the glow of the city instead
      vec3 sky = vLight.y * mix(vec3(1.5, 1.52, 1.5), vec3(0.05, 0.05, 0.1), uNight);
      diffuseColor.rgb = vAlbedo * (lamps + sky + vLight.z * mix(0.75, 1.0, uNight));`,
    },
  });
  return material;
}

/** The inside of an apartment, drawn only while one is in it. */
export class Interior {
  readonly group = new Group();
  private readonly room: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly glass: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private shown: string | null = null;

  constructor(uniforms: SharedUniforms) {
    this.room = new Mesh(new BufferGeometry(), interiorMaterial(uniforms));
    this.glass = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ color: 0xa9c4d6, transparent: true, opacity: 0.05, depthWrite: false, side: DoubleSide }),
    );
    this.group.add(this.room, this.glass);
    this.group.visible = false;
  }

  /** Shows an apartment, built when one first comes to it, in the frame its room has in the city; or none. */
  show(home: Apartment | null, frame?: { x: number; y: number; z: number; yaw: number }): void {
    this.group.visible = home !== null;
    if (!home || !frame || home.id === this.shown) return;
    this.shown = home.id;
    const layout: Layout = LAYOUTS[home.layout];
    this.room.geometry.dispose();
    this.room.geometry = buildInterior(layout, COLOURS[home.colours]);
    const [x0, x1, sill, top] = layout.window;
    this.glass.position.set((x0 + x1) / 2, (sill + top) / 2, 0);
    this.glass.scale.set(x1 - x0, top - sill, 1);
    this.group.position.set(frame.x, frame.y, frame.z);
    this.group.rotation.y = frame.yaw;
  }
}

export function buildInterior(layout: Layout, colours: Colours): BufferGeometry {
  const solids = solidsOf(layout, colours);
  const faces = new Faces(layout, Shade.of(solids));
  shell(faces, layout, colours);
  for (const solid of solids) faces.solid(solid);
  return faces.geometry();
}

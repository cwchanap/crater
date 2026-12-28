/**
 * Draws the trains of one kind from their model, such as train.glb (docs/railway.md): the cars near the camera in full, with their insides,
 * sliding doors, screens and destination panels, those further off as stand-ins, and none that is out of view. A car's
 * inside is lit by its own lamps, by day and by night.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Consist } from './consist';
import { carPosters } from './railSigns';
import { ARRIVING, type Line, type Train } from './railway';
import { patchMaterial, ROOM_GLSL, type SharedUniforms } from './shading';
import { FONT } from './signs';
import type { RailTrack, RailwayData } from './world';
import type { Viewer } from './walkers';

/** m from the camera: cars in full within NEAR, their stand-ins to FAR. */
const NEAR = 75;
const FAR = 900;
/** Cars this close are drawn even out of view. */
const ALWAYS = 25;
/** How many cars may be drawn in full, and as stand-ins, at once. */
const NEAR_CARS = 40;
const FAR_CARS = 110;
/** The white of a car's lamps. */
export const LAMPLIGHT = new Color(1, 0.98, 0.95);
/** The screens and destinations are cells of one canvas. */
const [CELL_W, CELL_H, COLUMNS] = [384, 96, 4];
const STATES = ['next', 'arriving', 'now'] as const;

export type Kind = 'paint' | 'cabin' | 'glass' | 'glow' | 'window' | 'head' | 'tail';

/** What the material of a part of train.glb is called decides how it is drawn. */
function kindOf(material: string): Kind {
  if (material.includes('glass')) return 'glass';
  if (material === 'cabin') return 'cabin';
  if (!material.startsWith('glow_')) return 'paint';
  return (['window', 'head', 'tail'] as const).find((kind) => material.includes(kind)) ?? 'glow';
}

function meshesUnder(node: Object3D): Mesh[] {
  const found: Mesh[] = [];
  node.traverse((child) => {
    if (child instanceof Mesh) found.push(child);
  });
  return found;
}

/**
 * The triangles of `meshes` in the frame of `root`, three corners of their own each, by kind, with their colours in the
 * vertices.
 */
export function trianglesOf(root: Object3D): Map<Kind, BufferGeometry> {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const parts = new Map<Kind, BufferGeometry[]>();
  const v = new Vector3();
  for (const mesh of meshesUnder(root)) {
    const material = mesh.material as MeshStandardMaterial;
    const kind = kindOf(material.name);
    const source = (mesh.geometry as BufferGeometry).index ? (mesh.geometry as BufferGeometry).toNonIndexed() : mesh.geometry;
    const position = source.getAttribute('position');
    const painted = source.getAttribute('color');
    const glowing = material.name.startsWith('glow_');
    const own = glowing && material.emissive.getHex() !== 0 ? material.emissive : material.color;
    const points = new Float32Array(position.count * 3);
    const color = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).toArray(points, i * 3);
      color[i * 3] = own.r * (painted && !glowing ? painted.getX(i) : 1);
      color[i * 3 + 1] = own.g * (painted && !glowing ? painted.getY(i) : 1);
      color[i * 3 + 2] = own.b * (painted && !glowing ? painted.getZ(i) : 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(points, 3));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld));
    geometry.computeVertexNormals();
    parts.set(kind, [...(parts.get(kind) ?? []), geometry]);
  }
  return new Map([...parts].map(([kind, list]) => [kind, mergeGeometries(list)]));
}

/** Says of each triangle whether it is lit by the car's lamps (1) rather than by the sky (0). */
function lit(geometry: BufferGeometry, inside: (first: number) => boolean): BufferGeometry {
  const position = geometry.getAttribute('position');
  const mark = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 3) if (inside(i)) mark.fill(1, i, i + 3);
  return geometry.setAttribute('aInside', new BufferAttribute(mark, 1));
}

/**
 * The quads under `root` as one geometry, each laid over the whole of a picture: across from the left and up, as who
 * looks at its front sees it. A quad is the triangles that share corners, in whatever order the file has them.
 */
export function panelsOf(root: Object3D): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const found: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  for (const mesh of meshesUnder(root)) {
    const source = mesh.geometry as BufferGeometry;
    const flat = (source.index ? source.toNonIndexed() : source.clone()).applyMatrix4(
      new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld),
    );
    const position = flat.getAttribute('position');
    /** The quads by their corners: each is the list of the corners of its triangles. */
    const quads: { keys: Set<string>; corners: Vector3[] }[] = [];
    for (let first = 0; first + 3 <= position.count; first += 3) {
      const corners = [0, 1, 2].map((i) => new Vector3().fromBufferAttribute(position, first + i));
      const keys = corners.map((c) => `${Math.round(c.x * 100)},${Math.round(c.y * 100)},${Math.round(c.z * 100)}`);
      // the two halves of a quad share a side
      const half = quads.find((q) => keys.filter((key) => q.keys.has(key)).length >= 2);
      if (half) {
        half.corners.push(...corners);
        keys.forEach((key) => half.keys.add(key));
      } else {
        quads.push({ keys: new Set(keys), corners });
      }
    }
    for (const { corners } of quads) {
      const facing = new Vector3().subVectors(corners[1], corners[0]).cross(new Vector3().subVectors(corners[2], corners[0])).normalize();
      const right = new Vector3().crossVectors(up, facing);
      const across = corners.map((c) => c.dot(right));
      const height = corners.map((c) => c.y);
      const share = (values: number[], i: number): number => {
        const [low, high] = [Math.min(...values), Math.max(...values)];
        return (values[i] - low) / (high - low || 1);
      };
      const quad = new BufferGeometry();
      quad.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap((c) => [c.x, c.y, c.z])), 3));
      quad.setAttribute('uv', new BufferAttribute(new Float32Array(corners.flatMap((_, i) => [share(across, i), share(height, i)])), 2));
      found.push(quad);
    }
  }
  return mergeGeometries(found);
}

/** The cell of the canvas with what a screen of the train on `track`, one of `tracks`, says of `stop`. */
const screenCell = (tracks: readonly RailTrack[], track: number, stop: number, state: (typeof STATES)[number]): number =>
  tracks.slice(0, track).reduce((sum, t) => sum + t.stops.length * STATES.length, 0) + stop * STATES.length + STATES.indexOf(state);

/** Every screen and destination there can be on `tracks`, drawn once: the screens first, then each track's destination. */
function panelAtlas(
  data: RailwayData,
  tracks: readonly RailTrack[],
  anisotropy: number,
): { map: CanvasTexture; rows: number; dest: number } {
  const screens = tracks.reduce((sum, t) => sum + t.stops.length * STATES.length, 0);
  const rows = Math.ceil((screens + tracks.length) / COLUMNS);
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * COLUMNS;
  canvas.height = CELL_H * rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  const cell = (i: number, back: string): void => {
    ctx.setTransform(1, 0, 0, 1, (i % COLUMNS) * CELL_W, Math.floor(i / COLUMNS) * CELL_H);
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, CELL_W, CELL_H);
  };
  const text = (words: string, x: number, y: number, size: number, colour: string, width: number): void => {
    ctx.fillStyle = colour;
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.fillText(words, x, y, width);
  };
  ctx.textBaseline = 'middle';
  for (const [i, track] of tracks.entries()) {
    const line = track.line ?? data.line;
    for (const [s, stop] of track.stops.entries()) {
      const { name, nameJa } = data.stations[stop.station];
      for (const state of STATES) {
        cell(screenCell(tracks, i, s, state), '#0d1420');
        ctx.fillStyle = line.color;
        ctx.fillRect(0, 0, CELL_W, 10);
        ctx.textAlign = 'left';
        const lead = state === 'next' ? ['次は', 'Next: '] : state === 'arriving' ? ['まもなく', 'Arriving: '] : ['ただいま', ''];
        // clear of the way out beside it
        text(`${lead[0]} ${nameJa}`, 14, 45, 36, '#ffffff', 214);
        text(`${lead[1]}${name}`, 14, 78, 20, '#b9c2cf', 236);
        ctx.textAlign = 'right';
        const left = stop.doors < 0;
        text(left ? '← 出口 左' : '出口 右 →', CELL_W - 12, 45, 24, '#ffd400', 120);
        text(left ? 'Doors: left' : 'Doors: right', CELL_W - 12, 78, 18, '#ffd400', 120);
      }
    }
    cell(screens + i, '#05070a');
    ctx.textAlign = 'center';
    text(`${line.nameJa} ${track.nameJa}`, CELL_W / 2, 38, 36, '#ffffff', CELL_W - 20);
    text(track.name, CELL_W / 2, 76, 22, '#9fe36a', CELL_W - 20);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = anisotropy;
  return { map, rows, dest: screens };
}

function lamp(uniforms: SharedUniforms, key: string, day: number, night: number): Material {
  const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  patchMaterial(material, uniforms, {
    key: `train-${key}`,
    after: { color_fragment: `diffuseColor.rgb *= mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);` },
  });
  return material;
}

function materials(uniforms: SharedUniforms): Record<Kind, Material> {
  const paint = new MeshLambertMaterial({ vertexColors: true });
  patchMaterial(
    paint,
    { ...uniforms, uRoom: { value: LAMPLIGHT } },
    {
      key: 'train',
      vertexPars: 'attribute float aInside;\nvarying float vInside;',
      vertex: 'vInside = aInside;',
      fragmentPars: `varying float vInside;\n${ROOM_GLSL}`,
      after: {
        emissivemap_fragment:
          'totalEmissiveRadiance += diffuseColor.rgb * lifted(glowAt(vWorld.xz) * 2.6 * exp(-max(vWorld.y, 0.0) / 9.0) + 0.04, 1.0) * uNight;',
        // vInside is all or nothing across a face
        envmap_fragment: 'outgoingLight = mix(outgoingLight, roomLit(diffuseColor.rgb), vInside);',
      },
    },
  );
  return {
    paint,
    cabin: paint,
    glass: new MeshBasicMaterial({ color: 0x9fc4d4, transparent: true, opacity: 0.12, depthWrite: false, side: DoubleSide }),
    glow: lamp(uniforms, 'glow', 0.95, 1.15),
    window: lamp(uniforms, 'window', 0.45, 1.05),
    head: lamp(uniforms, 'head', 1, 2.6),
    tail: lamp(uniforms, 'tail', 0.8, 2.2),
  };
}

/** One part of a model, drawn for however many cars have it now. */
class Batch {
  readonly mesh: InstancedMesh;
  count = 0;

  constructor(geometry: BufferGeometry, material: Material, capacity: number) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  add(matrix: Matrix4): number {
    if (this.count === this.mesh.instanceMatrix.count) return -1;
    this.mesh.setMatrixAt(this.count, matrix);
    return this.count++;
  }

  done(): void {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.count = 0;
  }
}

/** The batches of a model by kind. */
type Parts = [Kind, Batch][];

/** A batch of panels, and which picture each instance shows. */
class Panels extends Batch {
  private readonly cell: InstancedBufferAttribute;

  constructor(geometry: BufferGeometry, material: Material, capacity: number) {
    // a geometry of its own, as the attribute is
    const own = geometry.clone();
    super(own, material, capacity);
    this.cell = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    own.setAttribute('aCell', this.cell);
  }

  show(matrix: Matrix4, cell: number): void {
    const at = this.add(matrix);
    if (at < 0) return;
    this.cell.setX(at, cell);
    this.cell.needsUpdate = true;
  }
}

export class Trains {
  readonly group = new Group();
  /** A middle car and a leading one, in full and as they are from far off. */
  private readonly near: { car: Parts; cab: Parts };
  private readonly far: { car: Parts; cab: Parts };
  private readonly leaves: Parts;
  /** Over the doors inside, on the sides, and on the front of a leading car. */
  private readonly screens: Panels;
  private readonly dests: Panels;
  private readonly fronts: Panels;
  private readonly destCell: number;
  private readonly tracks: readonly RailTrack[];
  private readonly matrix = new Matrix4();
  /** The last car as it goes, which its model is turned round from. */
  private readonly travel = new Matrix4();
  private readonly leaf = new Matrix4();
  private readonly pitch = new Matrix4();
  private readonly turn = new Matrix4().makeRotationY(Math.PI);
  /** m from the middle line to the door leaves, as modelled. */
  private readonly leafSide: number;
  /** How many cars were drawn in full and as stand-ins, for tests. */
  drawn: [near: number, far: number] = [0, 0];

  constructor(
    model: Object3D,
    data: RailwayData,
    /** All of the railway's. This draws the trains of those that `consist` runs on. */
    private readonly lines: readonly Line[],
    private readonly consist: Consist,
    uniforms: SharedUniforms,
    anisotropy: number,
    posters?: Texture,
  ) {
    const { spec } = consist;
    this.tracks = lines.filter((line) => line.consist === consist).map((line) => line.data);
    const node = (name: string): Object3D => {
      const found = model.getObjectByName(name);
      if (!found) throw new Error(`The train's model has no node "${name}"`);
      return found;
    };
    const paints = materials(uniforms);
    const batches = (geometries: Map<Kind, BufferGeometry>, capacity: number): Parts =>
      [...geometries].map(([kind, geometry]) => {
        if (paints[kind] === paints.paint && !geometry.getAttribute('aInside')) lit(geometry, () => kind === 'cabin');
        const batch = new Batch(geometry, paints[kind], capacity);
        batch.mesh.castShadow = kind === 'paint';
        this.group.add(batch.mesh);
        return [kind, batch];
      });
    const cars = (car: string, cab: string, capacity: number): { car: Parts; cab: Parts } => ({
      car: batches(trianglesOf(node(car)), capacity),
      cab: batches(trianglesOf(node(cab)), capacity),
    });
    this.near = cars('car', 'cab', NEAR_CARS);
    this.far = cars('car_far', 'cab_far', FAR_CARS);
    if (posters) {
      const material = new MeshBasicMaterial({ map: posters });
      for (const name of ['car', 'cab'] as const) {
        const batch = new Batch(carPosters(name === 'cab'), material, NEAR_CARS);
        this.near[name].push(['cabin', batch]);
        this.group.add(batch.mesh);
      }
    }

    // one leaf, moved to the middle of its doorway: each place gets it from there
    const leaf = trianglesOf(node('door'));
    const first = leaf.values().next().value;
    if (!first) throw new Error('train.glb: the door has nothing in it');
    first.computeBoundingBox();
    const middle = first.boundingBox!.getCenter(new Vector3());
    this.leafSide = Math.abs(middle.x) > 0.5 ? Math.abs(middle.x) : spec.width / 2 - 0.05;
    for (const geometry of leaf.values()) {
      geometry.translate(-middle.x, 0, -middle.z);
      // +x of a leaf is turned outwards in every doorway: what looks the other way is seen from inside
      const normal = geometry.getAttribute('normal');
      lit(geometry, (i) => normal.getX(i) < -0.5);
    }
    this.leaves = batches(leaf, NEAR_CARS * spec.doors.length * 4);

    const atlas = panelAtlas(data, this.tracks, anisotropy);
    this.destCell = atlas.dest;
    const picture = new MeshBasicMaterial({ map: atlas.map });
    // how many rows there are is written into the shader below, so each line's has its own
    patchMaterial(picture, uniforms, { key: `train-panel-${atlas.rows}`, after: {} });
    const compile = picture.onBeforeCompile.bind(picture);
    // every instance shows its own cell of the canvas
    picture.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell;').replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
          vMapUv = (vMapUv + vec2(mod(aCell, ${COLUMNS}.0), ${atlas.rows}.0 - 1.0 - floor(aCell / ${COLUMNS}.0))) / vec2(${COLUMNS}.0, ${atlas.rows}.0);`,
      );
    };
    const panels = (name: string, capacity: number): Panels => {
      const batch = new Panels(panelsOf(node(name)), picture, capacity);
      this.group.add(batch.mesh);
      return batch;
    };
    this.screens = panels('screen', NEAR_CARS);
    this.dests = panels('dest', NEAR_CARS);
    this.fronts = panels('dest_front', NEAR_CARS);
  }

  /** Puts every car that is to be seen from `camera` where it is now. */
  update(trains: readonly Train[], view: Viewer, camera: Vector3): void {
    const { consist, tracks } = this;
    const { length } = consist.spec;
    let near = 0;
    let far = 0;
    const lens = Math.hypot(view.fx, view.fz) || 1;
    for (const train of trains) {
      const { run, stop, side } = train;
      const { track, data, consist: own } = this.lines[train.line];
      if (own !== consist) continue;
      const line = tracks.indexOf(data);
      const state = run.at !== null ? 'now' : run.eta <= ARRIVING ? 'arriving' : 'next';
      const cell = screenCell(tracks, line, stop, state);
      for (let car = 0; car < consist.cars; car++) {
        const pose = track.car(run.s + consist.middle(car));
        const [dx, dz] = [pose.x - view.x, pose.z - view.z];
        const distance = Math.hypot(dx, dz, pose.y - camera.y);
        const flat = Math.hypot(dx, dz);
        // in view, give or take the length of a car
        const ahead = (dx * view.fx + dz * view.fz) / (flat * lens || 1);
        if (distance > FAR || (flat > ALWAYS && Math.acos(Math.min(1, ahead)) > Math.acos(view.cosHalf) + Math.atan2(length, flat))) {
          continue;
        }
        const lead = car === 0;
        const tail = car === consist.cars - 1;
        const full = distance < NEAR && near < NEAR_CARS;
        const which = lead || tail ? 'cab' : 'car';
        this.matrix.makeRotationY(Math.atan2(pose.fx, pose.fz)).setPosition(pose.x, pose.y, pose.z);
        if (pose.climb) this.matrix.multiply(this.pitch.makeRotationX(-Math.atan(pose.climb)));
        this.travel.copy(this.matrix);
        if (tail) this.matrix.multiply(this.turn);
        for (const [kind, batch] of (full ? this.near : this.far)[which]) {
          // head lamps lead and tail lamps trail, though both ends are the same model
          if ((kind === 'head' && !lead) || (kind === 'tail' && !tail)) continue;
          batch.add(this.matrix);
        }
        if (!full) {
          far++;
          continue;
        }
        near++;
        this.screens.show(this.matrix, cell);
        this.dests.show(this.matrix, this.destCell + line);
        if (which === 'cab') this.fronts.show(this.matrix, this.destCell + line);
        // the doors go with the way the train goes, whichever way the model of the last car is turned
        this.doors(this.travel, run.doors, side);
      }
    }
    for (const parts of [this.near.car, this.near.cab, this.far.car, this.far.cab, this.leaves]) {
      for (const [, batch] of parts) batch.done();
    }
    for (const batch of [this.screens, this.dests, this.fronts]) batch.done();
    this.drawn = [near, far];
  }

  /** Two leaves in every doorway of one car, those of the side `opening` slid apart by `open`. */
  private doors(car: Matrix4, open: number, opening: -1 | 1): void {
    const { doors, doorWidth } = this.consist.spec;
    for (const side of [1, -1]) {
      // +x of a car is its left, which is side -1
      const slid = side === -opening ? (open * doorWidth) / 2 : 0;
      for (const z of doors) {
        for (const half of [-1, 1]) {
          this.leaf.makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * this.leafSide, 0, z + half * (doorWidth / 4 + slid));
          this.leaf.premultiply(car);
          for (const [, batch] of this.leaves) batch.add(this.leaf);
        }
      }
    }
  }
}

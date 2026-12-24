/** Loads everything under public/world/ (the contract with the asset pipeline). */
import { LinearFilter, SRGBColorSpace, Texture, type Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Bounds } from './collision';

export interface Landmark {
  id: string;
  name: string;
  nameJa: string;
  x: number;
  z: number;
  /** x, z, yaw */
  spawn: [number, number, number];
  height: number;
  /** For a spawn below ground: the sheet of station.json it is on. */
  sheet?: number;
}

export interface Street {
  name: string;
  nameEn?: string;
  points: number[];
}

export interface Area {
  name: string;
  nameJa: string;
  x: number;
  z: number;
  r: number;
}

export interface Sign {
  t: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  h: number;
  v: 0 | 1;
  c: number;
}

export interface LaneData {
  /** x, z, ... in driving direction */
  p: number[];
  /** m/s */
  v: number;
  next: number[];
  /** Only on the ways across a junction: -1 left, 0 straight on, 1 right. */
  turn?: -1 | 0 | 1;
  group?: number;
  cross?: number[];
  yield?: number[];
}

export interface TrafficData {
  lanes: LaneData[];
  groups: [offset: number, phase: number][];
  /** The group each pole of props.signal shows, -1 for none. */
  signals: number[];
  /** For each post of props.signal_ped, the group of the cars its crossing stops. */
  pedSignals: number[];
  /** walk, from, to, group: four numbers each */
  crossings: number[];
}

/** A place in a store to use: a shelf of goods.ts by its id, the till or the cash machine. */
export interface StoreSpot {
  id: string;
  kind: 'shelf' | 'till' | 'atm';
  /** The middle of the strip of floor to use it from, in the store's own frame, and its size along x and z. */
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface StoreSite {
  name: string;
  /** The middle of the front, on the wall line. */
  x: number;
  z: number;
  /** About Y: local +Z, out to the street, becomes (sin yaw, cos yaw). */
  yaw: number;
}

/** The convenience stores, see docs/stores.md. */
export interface StoresData {
  /** Width, depth and height of the room inside, m. */
  size: [number, number, number];
  /** The way in, x0 to x1 on z = 0. */
  door: [number, number];
  spots: StoreSpot[];
  sites: StoreSite[];
}

export interface WorldData {
  bounds: Bounds;
  attribution: string[];
  landmarks: Landmark[];
  streets: Street[];
  areas: Area[];
  signs: Sign[];
  props: Record<'tree' | 'lamp' | 'vending' | 'signal' | 'signal_ped', number[]>;
  walks: number[][];
  traffic: TrafficData;
  stores: StoresData;
}

/** A walkable floor of the underground station, see docs/station.md. */
export interface SheetData {
  id: string;
  /** x, y, z */
  points: number[];
  triangles: number[];
  /** Solid outlines: x, z, x, z, ... */
  walls: number[][];
  /** For each wall, the floor height it stands on at each of its points. */
  wallFloors: number[][];
  /** Lowest usual ceiling above the floor. */
  headroom: number;
}

export interface StationSign {
  ja: string;
  en: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  h: number;
  style: 'jr' | 'metro' | 'subnade' | 'exit' | 'entrance';
  arrow?: 'left' | 'right' | 'up';
}

export interface StationArea {
  name: string;
  nameJa: string;
  level: string;
  /** x, z, x, z, ... */
  ring: number[];
}

export interface StationData {
  sheets: SheetData[];
  /** Open stairwells in the street: x, z, x, z, ... */
  holes: number[][];
  walks: { sheet: number; points: number[] }[];
  signs: StationSign[];
  areas: StationArea[];
}

export interface World {
  data: WorldData;
  station: StationData;
  stationModel: Group;
  polygons: number[][];
  city: Group;
  props: Object3D;
  store: Object3D;
  character: Object3D;
  glow: Texture;
  minimap: ImageBitmap;
}

// rough share of the download, so the bar moves evenly before sizes are known
const FILES = {
  'world.json': 4,
  'city.glb': 70,
  'station.json': 2,
  'station.glb': 8,
  'collision.json': 8,
  'props.glb': 3,
  'store.glb': 2,
  'character.glb': 1,
  'glow.png': 6,
  'minimap.png': 3,
} as const;

type FileName = keyof typeof FILES;

class LoadError extends Error {
  constructor(file: string, cause: unknown) {
    super(`${file}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

async function download(url: string, onFraction: (f: number) => void): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !total) {
    const buffer = await response.arrayBuffer();
    onFraction(1);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onFraction(Math.min(1, received / total));
  }
  onFraction(1);
  return new Blob(chunks).arrayBuffer();
}

// the Claude build stores each model as base64 in a one-item JSON array, see scripts/pack-claude.mjs
const PACKED = import.meta.env.MODE === 'claude';

function unpack(buffer: ArrayBuffer): ArrayBuffer {
  const [text] = JSON.parse(new TextDecoder().decode(buffer)) as [string];
  const binary = atob(text);
  // a plain loop: Uint8Array.from with a callback takes several times as long on megabytes
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function loadWorld(base: string, onProgress: (fraction: number) => void): Promise<World> {
  const names = Object.keys(FILES) as FileName[];
  const weightSum = names.reduce((s, n) => s + FILES[n], 0);
  const done = new Map<FileName, number>();
  const report = (name: FileName, f: number): void => {
    done.set(name, f);
    // keep the last few percent for parsing
    onProgress((names.reduce((s, n) => s + FILES[n] * (done.get(n) ?? 0), 0) / weightSum) * 0.92);
  };

  const get = async <T>(name: FileName, parse: (buffer: ArrayBuffer) => Promise<T> | T): Promise<T> => {
    try {
      const packed = PACKED && name.endsWith('.glb');
      const file = await download(base + name + (packed ? '.json' : ''), (f) => report(name, f));
      return await parse(packed ? unpack(file) : file);
    } catch (error) {
      throw new LoadError(name, error);
    }
  };

  const json = <T>(buffer: ArrayBuffer): T => JSON.parse(new TextDecoder().decode(buffer)) as T;
  const image = (buffer: ArrayBuffer): Promise<ImageBitmap> => createImageBitmap(new Blob([buffer], { type: 'image/png' }));
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const model = async (buffer: ArrayBuffer): Promise<Group> => (await gltf.parseAsync(buffer, base)).scene;

  const [data, city, station, stationModel, collision, props, store, character, glowImage, minimap] = await Promise.all([
    get('world.json', json<WorldData>),
    get('city.glb', model),
    get('station.json', json<StationData>),
    get('station.glb', model),
    get('collision.json', json<{ polygons: number[][] }>),
    get('props.glb', model),
    get('store.glb', model),
    get('character.glb', model),
    get('glow.png', image),
    get('minimap.png', image),
  ]);

  const glow = new Texture(glowImage);
  glow.colorSpace = SRGBColorSpace;
  glow.flipY = false;
  glow.generateMipmaps = false;
  glow.minFilter = LinearFilter;
  glow.needsUpdate = true;

  return { data, station, stationModel, polygons: collision.polygons, city, props, store, character, glow, minimap };
}

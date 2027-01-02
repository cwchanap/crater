/** Loads everything under public/world/ (the contract with the asset pipeline). */
import { type Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import westernBuildings from '../data/west/buildings.glb?url';
import footprints from '../data/west/footprints.json';
import { APARTMENTS, type Apartment } from './apartments';
import type { Bounds, Extent } from './collision';
import { applyWestGuide } from './west';
import { nextTask } from './task';
import { START_FILES } from './worldFiles';

/** minX, minZ, maxX, maxZ */
type Box = [number, number, number, number];

export interface District {
  id: string;
  /** Two letters, as on a station sign. */
  code: string;
  name: string;
  nameJa: string;
  box: Box;
  /** The parts of the box that are its own, where another district has the rest. */
  tiles?: Box[];
  /** The open water there, over which one sees far. */
  bay?: Box;
  /** A through walk also lists the station in each neighbouring district. */
  route?: {
    name: string;
    caption: string;
    points: number[];
    stops: { id: string; label: string; metres: number }[];
  };
}

export interface Landmark {
  id: string;
  /** The id of its district. */
  district: string;
  name: string;
  nameJa: string;
  x: number;
  z: number;
  /** x, z, yaw */
  spawn: [number, number, number];
  height: number;
  /** Distance to the subject when the map pin differs from the camera target. */
  viewDistance?: number;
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
  /** Radius of the local area, or a quick bound for an irregular footprint. */
  r: number;
  /** Separate outlines for a neighbourhood or a park split by roads. */
  rings?: number[][];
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
  /** Its look, 0..7 as in signs.ts; without one the text picks it. */
  k?: number;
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

/** Green from `start` for `green` seconds of every `cycle`, see lights.ts. */
export type LightGroup = [start: number, green: number, cycle: number];

export interface TrafficData {
  lanes: LaneData[];
  groups: LightGroup[];
  /** The group each pole of props.signal shows, -1 for none. */
  signals: number[];
  /** For each post of props.signal_ped, the group of the cars its crossing stops. */
  pedSignals: number[];
  /** walk, from, to, group: four numbers each */
  crossings: number[];
}

/** A place in a store to use: a shelf of goods.ts by its id, the till, the cash machine or the staff door (jobs.ts). */
export interface StoreSpot {
  id: string;
  /** At `crew`, where a restaurant's dishes and its staff come out, there is nothing for a customer. */
  kind: 'shelf' | 'till' | 'atm' | 'staff' | 'ticket' | 'seat' | 'crew';
  /** The middle of the strip of floor to use it from, in the store's own frame, and its size along x and z. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** How one sits there, if it is a seat. */
  seat?: StoreSeat;
}

/** In the store's own frame, like the rest: the top of the seat, and where one's dish is put. */
export interface StoreSeat {
  x: number;
  y: number;
  z: number;
  /** Degrees: the way one faces on it, 0 in from the street and -90 to the right. */
  yaw: number;
  dish: [x: number, y: number, z: number];
}

export interface StoreSite {
  /** Its kind, by the id in `kinds`. */
  kind: string;
  name: string;
  /** The middle of the front, on the wall line. */
  x: number;
  z: number;
  /** About Y: local +Z, out to the street, becomes (sin yaw, cos yaw). */
  yaw: number;
}

/** A rental bike station, see docs/bikes.md. */
export interface BikeStation {
  service: 'docomo' | 'hello';
  /** Its real name. */
  name: string;
  /** The middle of its front, on the ground, and which way that faces: as a store's. */
  x: number;
  z: number;
  yaw: number;
  /** How many bikes there is room for, and how many stand there at first. */
  docks: number;
  bikes: number;
}

/** A board with words inside a store, in the store's own frame. */
export interface StoreLabel {
  /** Its lines. */
  t: string;
  /** The middle of it, and which way it faces: degrees about Y, 0 out to the street. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  /** Ground and ink. */
  bg: string;
  fg: string;
}

/** What all stores of a kind share, see docs/stores.md. */
export interface StoreKind {
  /** Width, depth and height of the room inside, m. */
  size: [number, number, number];
  /** The way in, x0 to x1 on z = 0. */
  door: [number, number];
  spots: StoreSpot[];
  labels: StoreLabel[];
}

/** The stores one can walk into, see docs/stores.md. */
export interface StoresData {
  kinds: Record<string, StoreKind>;
  sites: StoreSite[];
}

export interface WorldData {
  bounds: Extent;
  attribution: string[];
  /** The city model's squares, `size` metres wide: the files under tiles/. */
  tiles: { size: number; names: string[]; strips?: Record<string, Bounds>; under?: Record<string, Bounds> };
  /** In the order shown on the line. */
  districts: District[];
  landmarks: Landmark[];
  streets: Street[];
  areas: Area[];
  signs: Sign[];
  /** What hangs low over a way, for the camera to stay under: x and z of its two ends and the height of its lower edge. */
  boards: number[][];
  /** The high halls that the street goes on into, for the camera: how high the roof is, then x, z, x, z, ... round it. */
  roofs?: number[][];
  /** `ginkgo` are those of an avenue in its autumn gold: x, z, scale, as the trees. */
  props: Record<'tree' | 'lamp' | 'vending' | 'signal' | 'signal_ped', number[]> & { ginkgo?: number[] };
  walks: number[][];
  /** 0 .. 1 for each walk: how many people are about on it. */
  busy: number[];
  traffic: TrafficData;
  stores: StoresData;
  bikes: BikeStation[];
  /** Those the game brings (apartments.ts), unless the file has its own. */
  apartments: readonly Apartment[];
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
  /** A way in the open, like the walk over the Rainbow Bridge, with railings that one sees over. */
  open?: true;
  /** A flight from the street that one can walk under, from where it is 4 m up. A way in the open is one, too. */
  hollow?: true;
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

/** The railway, see docs/railway.md. */
export interface RailStop {
  /** Index into stations. */
  station: number;
  /** The platform's number, as on its signs. */
  platform: string;
  /** Index into the railway's sheets: the floor of the platform. */
  sheet: number;
  /** m along the track to where the middle of a train stops. */
  s: number;
  /** The side of the train that opens: -1 left, 1 right. */
  doors: -1 | 1;
  /** The station's number on this line, "JB14", if that is not its first. */
  code?: string;
}

/** What a line is called, the letters of its stations' numbers, and its colour. */
export interface RailLine {
  code: string;
  name: string;
  nameJa: string;
  color: string;
}

export interface RailTrack {
  id: string;
  /** Where its trains go: "for Shibuya & Shinagawa". */
  name: string;
  nameJa: string;
  /** x, z, ... the way the trains go, across the whole map. */
  points: number[];
  stops: RailStop[];
  /** y of the rails' top at each of the points, where the track climbs or goes underground. */
  heights?: number[];
  /** Its line and the train that runs on it, where those are not the railway's own. */
  line?: RailLine;
  train?: TrainSpec;
  /** s on the line's clock at which a train sets out. */
  offset?: number;
  /**
   * Index of the track that its trains came in on, whose last stop is this one's first: they go back from there, `dwell` s
   * after the platform was theirs.
   */
  after?: number;
  dwell?: number;
}

/** One car of the train, in its frame: origin on the rails' top in its middle, +z the way it goes, +x to its left. */
export interface TrainSpec {
  cars: number;
  length: number;
  width: number;
  height: number;
  /** The floor over the rails. */
  floor: number;
  /** z of the middle of each doorway, the same on both sides. */
  doors: number[];
  doorWidth: number;
  /** How far ahead of its middle a leading car's driver's partition is: nobody goes past there. */
  cab: number;
  /** Solid inside: x, z, x, z, ... */
  walls: number[][];
  /** x, z and the way one sitting there faces. */
  seats: [number, number, number][];
  /** m from the middle of a car to each of its bogies, and m/s at which it runs between stations, if not the usual. */
  bogie?: number;
  top?: number;
}

/** A platform of a line that has no trains here: only its floor, signs and track. */
export interface OtherPlatform {
  station: number;
  platform: string;
  sheet: number;
  /** Where its trains go: "for Tokyo". */
  name: string;
  nameJa: string;
  /** The station's number on its line, "JC05", and the line's colour. */
  code: string;
  color: string;
  /** x, z, ... of its track, as far as the platform reaches. */
  points: number[];
  /** As a RailTrack's. */
  heights?: number[];
}

export interface RailSign {
  kind: 'name' | 'departures' | 'platform' | 'gate' | 'way';
  station: number;
  platform?: string;
  ja?: string;
  en?: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  h: number;
  arrow?: 'left' | 'right' | 'up';
  /** On another line's platform: its colour, and on a name board the station's number and the next stations. */
  color?: string;
  code?: string;
  left?: string;
  right?: string;
}

export interface Gate {
  station: number;
  ja: string;
  en: string;
  /** x, z of both ends. */
  line: [number, number, number, number];
  /** x, z of the way out. */
  out: [number, number];
  /** One of the underground station, below the street. */
  below?: boolean;
  /** One down on that of the line's own floors, or with `below` one between the two. */
  sheet?: number;
}

export interface RailwayData {
  line: RailLine;
  /** From north to south; `line` where that is another than the railway's own. */
  stations: { id: string; code: string; name: string; nameJa: string; line?: RailLine }[];
  /** Yen from one station to another. */
  fares: number[][];
  /** y of the rails' top. */
  rail: number;
  train: TrainSpec;
  tracks: RailTrack[];
  others: OtherPlatform[];
  sheets: SheetData[];
  walks: StationData['walks'];
  /** Where a flight takes the street's place: x, z, x, z, ... */
  feet: number[][];
  /** x and z of the doors between the halls under Shinjuku and a line that lies as deep. */
  doors?: number[][];
  gates: Gate[];
  signs: RailSign[];
}

export interface World {
  data: WorldData;
  station: StationData;
  stationModel: Group;
  polygons: number[][];
  /** Stands in for the tiles that are not loaded. */
  skyline: Group;
  /** Downloads and reads the model of one tile. */
  loadTile(name: string, url?: string): Promise<Group>;
  props: Object3D;
  stores: Object3D;
  character: Object3D;
  railway: RailwayData;
  train: Object3D;
  glow: ImageBitmap;
  minimap: ImageBitmap;
}

/** The share of the tiles waited for at the start, however many those are. */
const TILES = 40;

type FileName = keyof typeof START_FILES | `tiles/${string}.glb`;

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

/**
 * MeshoptDecoder, but one buffer view at a time with the event loop running in between, so that reading a model does
 * not hold up a frame for all of it. Its workers are no help: the page may run where blob: workers are forbidden.
 */
function patientDecoder(): typeof MeshoptDecoder {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    ...MeshoptDecoder,
    decodeGltfBufferAsync(count, size, source, mode, filter) {
      const decoded = queue.then(async () => {
        await nextTask();
        await MeshoptDecoder.ready;
        const target = new Uint8Array(count * size);
        MeshoptDecoder.decodeGltfBuffer(target, count, size, source, mode, filter);
        return target;
      });
      queue = decoded.catch(() => undefined);
      return decoded;
    },
  };
}

/** `firstTiles` names the tiles that are waited for and counted in the progress, once world.json is there to say. */
export async function loadWorld(
  base: string,
  onProgress: (fraction: number) => void,
  firstTiles: (data: WorldData) => readonly string[],
): Promise<World> {
  const names = Object.keys(START_FILES) as (keyof typeof START_FILES)[];
  const weightSum = names.reduce((s, n) => s + START_FILES[n], TILES);
  const done = new Map<FileName, number>();
  let tiles: FileName[] | null = null;
  let loading = true;
  const report = (name: FileName, f: number): void => {
    // the tiles that come in during the walk are not part of the start
    if (!loading) return;
    done.set(name, f);
    const files = names.reduce((s, n) => s + START_FILES[n] * (done.get(n) ?? 0), 0);
    const share = tiles ? tiles.reduce((s, n) => s + (done.get(n) ?? 0), 0) / (tiles.length || 1) : 0;
    // keep the last few percent for parsing
    onProgress(((files + TILES * share) / weightSum) * 0.92);
  };

  const get = async <T>(name: FileName, parse: (buffer: ArrayBuffer) => Promise<T> | T, url = base + name): Promise<T> => {
    try {
      return await parse(await download(url, (f) => report(name, f)));
    } catch (error) {
      throw new LoadError(name, error);
    }
  };

  const json = <T>(buffer: ArrayBuffer): T => JSON.parse(new TextDecoder().decode(buffer)) as T;
  const image = (buffer: ArrayBuffer): Promise<ImageBitmap> => createImageBitmap(new Blob([buffer], { type: 'image/png' }));
  const gltf = new GLTFLoader().setMeshoptDecoder(patientDecoder());
  const model = async (buffer: ArrayBuffer): Promise<Group> => (await gltf.parseAsync(buffer, base)).scene;
  const loadTile = (name: string): Promise<Group> => get(`tiles/${name}.glb`, model);

  const dataLoaded = get('world.json', (buffer) => {
    const data = json<WorldData>(buffer);
    applyWestGuide(data);
    data.apartments ??= APARTMENTS;
    return data;
  });
  const first = new Map<string, Promise<Group>>();
  const firstLoaded = dataLoaded.then(async (data) => {
    const wanted = firstTiles(data);
    tiles = wanted.map((name): FileName => `tiles/${name}.glb`);
    for (const name of wanted) first.set(name, loadTile(name));
    // one that fails is not the end of the walk: the skyline stands in, and it is asked for again later
    await Promise.allSettled(first.values());
  });

  const [data, skyline, station, stationModel, collision, props, stores, character, railway, train, glow, minimap, buildings] =
    await Promise.all([
      dataLoaded,
      get('skyline.glb', model),
      get('station.json', json<StationData>),
      get('station.glb', model),
      get('collision.json', json<{ polygons: number[][] }>),
      get('props.glb', model),
      get('stores.glb', model),
      get('character.glb', model),
      get('railway.json', json<RailwayData>),
      get('train.glb', model),
      get('glow.png', image),
      get('minimap.png', image),
      dataLoaded.then((city) => (city.districts.some((d) => d.id === 'shinjuku') ? get('tiles/west.glb', model, westernBuildings) : null)),
      firstLoaded,
    ]);
  if (buildings) {
    skyline.add(buildings);
    collision.polygons.push(...footprints);
    data.attribution.push('Additional western building heights adapted from PLATEAU 2020, MLIT Japan, via indigo-lab (CC BY 4.0)');
  }
  loading = false;

  return {
    data,
    station,
    stationModel,
    polygons: collision.polygons,
    skyline,
    loadTile(name, url) {
      if (url) return get(`tiles/${name}.glb`, model, url);
      const early = first.get(name);
      first.delete(name);
      return early ?? loadTile(name);
    },
    props,
    stores,
    character,
    railway,
    train,
    glow,
    minimap,
  };
}

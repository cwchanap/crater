/**
 * The convenience stores in the running game: the one shop of store.glb drawn at every site whose tile of the city is
 * there, in full near the camera and as a stand-in further off, with sliding doors and a clerk who turns to the
 * customer. Also says which store the player is in and what is within reach there.
 */
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beforeToneMapping } from './filmic';
import { angleDelta, clamp, damp } from './math';
import { toLocal, toWorld, type StoreRooms } from './storeRooms';
import { tileAt, type TileGrid } from './tiles';
import type { StoreSpot } from './world';

/** m from the camera to the middle of a store: nearer ones are drawn in full. */
const NEAR = 45;
/**
 * m from the middle of a doorway at which its leaves slide apart, and the seconds that takes: together early enough that
 * they are out of the way of someone who comes at a run.
 */
const OPENS = 3.1;
const SWING = 0.3;
/** rad: how far the clerk turns from the till to watch the customer. */
const TURN = 1.2;
/**
 * The shop is unlit, its light painted in, so it is as bright by night as by day. These are how bright painted white
 * comes out on the screen: the paint low enough for the bloom barely to touch it, what shines high enough for a soft
 * halo and not a white blob.
 */
const BRIGHTNESS = { paint: 0.78, glow: 0.83, glass: 1 };

type Kind = 'paint' | 'glow' | 'glass';

function materials(): Record<Kind, MeshBasicMaterial> {
  // the floor and the door mat lie a few cm over the pavement at the threshold, which is itself drawn nearer
  const paint = new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 });
  const glass = new MeshBasicMaterial({ color: 0xbfe4ee, transparent: true, opacity: 0.1, depthWrite: false, side: DoubleSide });
  return { paint, glow: paint, glass };
}

/** What is under a node as one geometry per kind of material, seen from `frame`, with its colours in the vertices. */
function split(node: Object3D, frame: Matrix4): [Kind, BufferGeometry][] {
  const parts = new Map<Kind, BufferGeometry[]>();
  const from = frame.clone().invert();
  const v = new Vector3();
  node.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const material = child.material as MeshStandardMaterial;
    const kind: Kind = material.name.includes('glass') ? 'glass' : material.name.startsWith('glow_') ? 'glow' : 'paint';
    const source = child.geometry as BufferGeometry;
    const position = source.getAttribute('position');
    const painted = source.getAttribute('color');
    const own = kind === 'glow' && material.emissive.getHex() !== 0 ? material.emissive : material.color;
    const points = new Float32Array(position.count * 3);
    const color = new Float32Array(position.count * 3);
    const tone = new Color();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).toArray(points, i * 3);
      tone.setRGB(own.r * (painted?.getX(i) ?? 1), own.g * (painted?.getY(i) ?? 1), own.b * (painted?.getZ(i) ?? 1));
      beforeToneMapping(tone.multiplyScalar(BRIGHTNESS[kind])).toArray(color, i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(points, 3));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    geometry.setIndex(source.index ? Array.from(source.index.array) : Array.from({ length: position.count }, (_, i) => i));
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(from, child.matrixWorld));
    parts.set(kind, [...(parts.get(kind) ?? []), geometry]);
  });
  return [...parts].map(([kind, list]) => [kind, mergeGeometries(list)]);
}

function place(mesh: InstancedMesh, matrices: Matrix4[]): void {
  mesh.count = matrices.length;
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export class Stores {
  readonly group = new Group();
  /** The store the player is in, and the spot there that is within reach. */
  inside: number | null = null;
  spot: StoreSpot | null = null;
  /** On a shift the player has the clerk's place in the store they are in, and customers come through its door. */
  relieved = false;
  atDoor = false;
  /** Where the clerk stands, in the store's frame. */
  readonly feet = new Vector3();
  private readonly sites: Matrix4[];
  private readonly middles: [x: number, z: number][];
  /** The tile of the city each site is in. */
  private readonly tileOf: string[];
  private readonly shop: InstancedMesh[];
  private readonly leaves: { side: number; meshes: InstancedMesh[] }[];
  private readonly clerk: InstancedMesh[];
  private readonly far: InstancedMesh[];
  /** The sites that are drawn, of these the ones in full, and how far open each site's door is, 0 to 1. */
  private there: number[] = [];
  private near: number[] = [];
  private nearKey: string | null = null;
  private readonly open: Float32Array;
  /** The clerk's turn, and in which store that is. */
  private turn = 0;
  private watching: number | null = null;
  private readonly matrix = new Matrix4();

  constructor(
    model: Object3D,
    private readonly rooms: StoreRooms,
    grid: TileGrid,
  ) {
    const { sites, size, door } = rooms.data;
    this.sites = sites.map((s) => new Matrix4().makeRotationY(s.yaw).setPosition(s.x, 0, s.z));
    this.middles = sites.map((s) => toWorld(s, 0, -size[1] / 2));
    this.tileOf = sites.map((s) => tileAt(grid, s.x, s.z));
    this.open = new Float32Array(sites.length);

    const material = materials();
    model.updateMatrixWorld(true);
    const part = (name: string): Object3D => {
      const node = model.getObjectByName(name);
      if (!node) throw new Error(`store.glb has no node "${name}"`);
      return node;
    };
    const instanced = (name: string, frame = new Matrix4()): InstancedMesh[] =>
      split(part(name), frame).map(([kind, geometry]) => {
        const mesh = new InstancedMesh(geometry, material[kind], sites.length);
        this.group.add(mesh);
        return mesh;
      });
    this.shop = [...instanced('store'), ...instanced('store_glass')];
    this.leaves = ['store_door_l', 'store_door_r'].map((name) => {
      // each slides towards its own side of the doorway
      const middle = new Box3().setFromObject(part(name)).getCenter(new Vector3()).x;
      return { side: Math.sign(middle - (door[0] + door[1]) / 2), meshes: instanced(name) };
    });
    this.feet.setFromMatrixPosition(part('store_clerk').matrixWorld);
    this.clerk = instanced('store_clerk', new Matrix4().makeTranslation(this.feet));
    this.far = instanced('store_far');
    // these move within their store, and there is next to nothing to cull
    for (const mesh of [...this.clerk, ...this.leaves.flatMap((leaf) => leaf.meshes)]) mesh.frustumCulled = false;
  }

  /** Draws the stores of a tile, once the city there is up: the skyline that stood in for it has no shopfronts. */
  show(tile: string): void {
    this.there.push(...this.tileOf.flatMap((name, i) => (name === tile ? [i] : [])));
    this.nearKey = null;
  }

  hide(tile: string): void {
    this.there = this.there.filter((i) => this.tileOf[i] !== tile);
    this.nearKey = null;
  }

  /** `street` is false down in the station, where no store can be entered. `lens` is where the camera is. */
  update(dt: number, player: Vector3, street: boolean, lens: Vector3): void {
    const inside = street ? this.rooms.occupied(player.x, player.z, this.inside) : null;
    if (inside !== this.inside) this.spot = null;
    this.inside = inside;
    this.spot = inside === null ? null : this.rooms.spot(inside, player.x, player.z, this.spot);
    this.gather(lens);
    this.slide(dt, player, street, lens);
    this.serve(dt, player);
  }

  /** Which sites are drawn in full and which as stand-ins. */
  private gather(lens: Vector3): void {
    const near = this.there.filter((i) => Math.hypot(this.middles[i][0] - lens.x, this.middles[i][1] - lens.z) < NEAR);
    if (near.join() === this.nearKey) return;
    this.nearKey = near.join();
    this.near = near;
    const at = (sites: number[]): Matrix4[] => sites.map((i) => this.sites[i]);
    for (const mesh of this.shop) place(mesh, at(near));
    for (const mesh of this.far) place(mesh, at(this.there.filter((i) => !near.includes(i))));
    for (const mesh of [...this.clerk, ...this.leaves.flatMap((leaf) => leaf.meshes)]) mesh.count = near.length;
  }

  /**
   * The doors open for the player from either side, and close behind them. One between the camera and the player stays
   * open too: shut leaves right in front of the lens would fill the view.
   */
  private slide(dt: number, player: Vector3, street: boolean, lens: Vector3): void {
    const [x0, x1] = this.rooms.data.door;
    const behind = this.rooms.at(lens.x, lens.z);
    this.near.forEach((site, slot) => {
      const between = (this.inside === site) !== (behind === site);
      const customer = this.atDoor && this.inside === site;
      const wanted = street && (between || customer || this.rooms.doorDistance(site, player.x, player.z) < OPENS);
      const t = (this.open[site] = clamp(this.open[site] + (wanted ? dt : -dt) / SWING, 0, 1));
      // half the doorway each, starting and stopping gently
      const apart = t * t * (3 - 2 * t) * ((x1 - x0) / 2);
      for (const { side, meshes } of this.leaves) {
        this.matrix.makeTranslation(side * apart, 0, 0).premultiply(this.sites[site]);
        for (const mesh of meshes) mesh.setMatrixAt(slot, this.matrix);
      }
    });
    for (const { meshes } of this.leaves) for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** The clerk faces the till until there is a customer to watch. */
  private serve(dt: number, player: Vector3): void {
    let wanted = 0;
    const till = this.rooms.data.spots.find((spot) => spot.kind === 'till');
    if (this.inside !== null && till) {
      this.watching = this.inside;
      const [x, z] = toLocal(this.rooms.data.sites[this.inside], player.x, player.z);
      const ahead = Math.atan2(till.x - this.feet.x, till.z - this.feet.z);
      wanted = clamp(angleDelta(ahead, Math.atan2(x - this.feet.x, z - this.feet.z)), -TURN, TURN);
    }
    this.turn = damp(this.turn, wanted, 5, dt);
    this.near.forEach((site, slot) => {
      this.matrix.makeRotationY(site === this.watching ? this.turn : 0).setPosition(this.feet);
      this.matrix.premultiply(this.sites[site]);
      if (this.relieved && site === this.inside) this.matrix.makeScale(0, 0, 0);
      for (const mesh of this.clerk) mesh.setMatrixAt(slot, this.matrix);
    });
    for (const mesh of this.clerk) mesh.instanceMatrix.needsUpdate = true;
  }
}

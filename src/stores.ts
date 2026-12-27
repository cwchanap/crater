/**
 * The stores in the running game: the shop of each kind in stores.glb drawn at every site of that kind whose tile of the
 * city is there, in full near the camera and as a stand-in further off, with sliding doors and a clerk who turns to the
 * customer. Also says which store the player is in and what is within reach there.
 */
import { Box3, type BufferGeometry, Group, InstancedMesh, Matrix4, type MeshBasicMaterial, type Object3D, Vector3 } from 'three';
import { angleDelta, clamp, damp } from './math';
import { storeLabels } from './storeLabels';
import { materials, split, type Surface } from './storeModel';
import { toLocal, toWorld, type StoreRooms } from './storeRooms';
import { tileAt, type TileGrid } from './tiles';
import type { StoreKind, StoreSpot } from './world';

/** m from the camera to the middle of a store: nearer ones are drawn in full. */
const NEAR = 45;
/**
 * m from the middle of a doorway at which its leaves slide apart, and the seconds that takes: together early enough that
 * they are out of the way of someone who comes at a run.
 */
const OPENS = 3.1;
const SWING = 0.3;
/** rad: how far the clerk turns from the till or the counter to watch the customer. */
const TURN = 1.2;

function place(mesh: InstancedMesh, matrices: Matrix4[]): void {
  mesh.count = matrices.length;
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

/** The stores of one kind: `mine` are their numbers among all the sites. */
class Chain {
  private readonly shop: InstancedMesh[];
  private readonly leaves: { side: number; meshes: InstancedMesh[] }[];
  private readonly clerk: InstancedMesh[];
  private readonly far: InstancedMesh[];
  /** Where the clerk stands, in the store's frame. */
  readonly feet = new Vector3();
  /** Those drawn in full, in the order of the instances. */
  private near: readonly number[] = [];
  private readonly matrix = new Matrix4();

  constructor(
    group: Group,
    model: Object3D,
    id: string,
    private readonly kind: StoreKind,
    private readonly mine: readonly number[],
    private readonly sites: readonly Matrix4[],
    material: Record<Surface, MeshBasicMaterial>,
    anisotropy: number,
  ) {
    const part = (name: string): Object3D => {
      const node = model.getObjectByName(name);
      if (!node) throw new Error(`stores.glb has no node "${name}"`);
      return node;
    };
    const add = (geometry: BufferGeometry, look: MeshBasicMaterial): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, look, mine.length);
      group.add(mesh);
      return mesh;
    };
    const instanced = (name: string, frame = new Matrix4()): InstancedMesh[] =>
      split(part(name), frame).map(([surface, geometry]) => add(geometry, material[surface]));
    this.shop = [...instanced(id), ...instanced(`${id}_glass`)];
    const labels = storeLabels(kind.labels, anisotropy);
    if (labels) this.shop.push(add(labels.geometry, labels.material));
    this.leaves = [`${id}_door_l`, `${id}_door_r`].map((name) => {
      // each slides towards its own side of the doorway
      const middle = new Box3().setFromObject(part(name)).getCenter(new Vector3()).x;
      return { side: Math.sign(middle - (kind.door[0] + kind.door[1]) / 2), meshes: instanced(name) };
    });
    this.feet.setFromMatrixPosition(part(`${id}_clerk`).matrixWorld);
    this.clerk = instanced(`${id}_clerk`, new Matrix4().makeTranslation(this.feet));
    this.far = instanced(`${id}_far`);
    // these move within their store, and there is next to nothing to cull
    for (const mesh of [...this.clerk, ...this.leaves.flatMap((leaf) => leaf.meshes)]) mesh.frustumCulled = false;
  }

  /** Draws those of `near` in full, and the rest of `there` as stand-ins. */
  gather(there: readonly number[], near: ReadonlySet<number>): void {
    const mine = this.mine.filter((site) => there.includes(site));
    this.near = mine.filter((site) => near.has(site));
    const at = (sites: readonly number[]): Matrix4[] => sites.map((site) => this.sites[site]);
    for (const mesh of this.shop) place(mesh, at(this.near));
    for (const mesh of this.far) place(mesh, at(mine.filter((site) => !near.has(site))));
    for (const mesh of [...this.clerk, ...this.leaves.flatMap((leaf) => leaf.meshes)]) mesh.count = this.near.length;
  }

  /** Slides the doors to where `open` has them for each site, 0 shut to 1. */
  slide(open: ArrayLike<number>): void {
    const [x0, x1] = this.kind.door;
    this.near.forEach((site, slot) => {
      const t = open[site];
      // half the doorway each, starting and stopping gently
      const apart = t * t * (3 - 2 * t) * ((x1 - x0) / 2);
      for (const { side, meshes } of this.leaves) {
        this.matrix.makeTranslation(side * apart, 0, 0).premultiply(this.sites[site]);
        for (const mesh of meshes) mesh.setMatrixAt(slot, this.matrix);
      }
    });
    for (const { meshes } of this.leaves) for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** How far the clerk has to turn from the till to watch someone at (x, z) of their store. */
  watch(x: number, z: number): number {
    const till = this.kind.spots.find((spot) => spot.kind === 'till');
    // a cook faces the counter, which is to the left of them
    const ahead = till ? Math.atan2(till.x - this.feet.x, till.z - this.feet.z) : -Math.PI / 2;
    return clamp(angleDelta(ahead, Math.atan2(x - this.feet.x, z - this.feet.z)), -TURN, TURN);
  }

  /** Turns the clerk of the store `watching` by `turn`; the others face the till, and the one of `relieved` is off. */
  serve(watching: number | null, turn: number, relieved: number | null): void {
    this.near.forEach((site, slot) => {
      this.matrix.makeRotationY(site === watching ? turn : 0).setPosition(this.feet);
      this.matrix.premultiply(this.sites[site]);
      if (site === relieved) this.matrix.makeScale(0, 0, 0);
      for (const mesh of this.clerk) mesh.setMatrixAt(slot, this.matrix);
    });
    for (const mesh of this.clerk) mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Stores {
  readonly group = new Group();
  /** The store the player is in, and the spot there that is within reach. */
  inside: number | null = null;
  spot: StoreSpot | null = null;
  /** On a shift the player has the clerk's place in the store they are in, and customers come through its door. */
  relieved = false;
  atDoor = false;
  private readonly chains: Map<string, Chain>;
  private readonly middles: [x: number, z: number][];
  /** The tile of the city each site is in. */
  private readonly tileOf: string[];
  /** The sites that are drawn, of these the ones in full, and how far open each site's door is, 0 to 1. */
  private there: number[] = [];
  private near: number[] = [];
  private nearKey: string | null = null;
  private readonly open: Float32Array;
  /** The clerk's turn, and in which store that is. */
  private turn = 0;
  private watching: number | null = null;

  constructor(
    model: Object3D,
    private readonly rooms: StoreRooms,
    grid: TileGrid,
    anisotropy = 1,
  ) {
    const { sites, kinds } = rooms.data;
    const frames = sites.map((s) => new Matrix4().makeRotationY(s.yaw).setPosition(s.x, 0, s.z));
    this.middles = sites.map((s, i) => toWorld(s, 0, -rooms.kind(i).size[1] / 2));
    this.tileOf = sites.map((s) => tileAt(grid, s.x, s.z));
    this.open = new Float32Array(sites.length);
    model.updateMatrixWorld(true);
    const material = materials();
    this.chains = new Map(
      Object.entries(kinds).map(([id, kind]) => {
        const mine = sites.flatMap((site, i) => (site.kind === id ? [i] : []));
        return [id, new Chain(this.group, model, id, kind, mine, frames, material, anisotropy)];
      }),
    );
  }

  /** The kind of store the player is in. */
  get kind(): string | null {
    return this.inside === null ? null : this.rooms.data.sites[this.inside].kind;
  }

  /** Where the clerk of a kind of store stands, in the store's frame. */
  clerk(kind: string): Vector3 {
    return this.chains.get(kind)!.feet;
  }

  /** Is it one that serves meals? */
  get serves(): boolean {
    return this.inside !== null && this.rooms.kind(this.inside).spots.some((spot) => spot.kind === 'ticket');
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
    const full = new Set(near);
    for (const chain of this.chains.values()) chain.gather(this.there, full);
  }

  /**
   * The doors open for the player from either side, and close behind them. One between the camera and the player stays
   * open too: shut leaves right in front of the lens would fill the view.
   */
  private slide(dt: number, player: Vector3, street: boolean, lens: Vector3): void {
    const behind = this.rooms.at(lens.x, lens.z);
    for (const site of this.near) {
      const between = (this.inside === site) !== (behind === site);
      const customer = this.atDoor && this.inside === site;
      const wanted = street && (between || customer || this.rooms.doorDistance(site, player.x, player.z) < OPENS);
      this.open[site] = clamp(this.open[site] + (wanted ? dt : -dt) / SWING, 0, 1);
    }
    for (const chain of this.chains.values()) chain.slide(this.open);
  }

  /** The clerk faces the till until there is a customer to watch. */
  private serve(dt: number, player: Vector3): void {
    let wanted = 0;
    if (this.inside !== null) {
      this.watching = this.inside;
      const site = this.rooms.data.sites[this.inside];
      wanted = this.chains.get(site.kind)!.watch(...toLocal(site, player.x, player.z));
    }
    this.turn = damp(this.turn, wanted, 5, dt);
    for (const chain of this.chains.values()) chain.serve(this.watching, this.turn, this.relieved ? this.inside : null);
  }
}

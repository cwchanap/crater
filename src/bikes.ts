/**
 * The rental bikes in the running game: every station near the player with the bikes that stand there, the player's own
 * where it was left, and the one being ridden with its wheels and cranks turning. What stands where is rental.ts.
 */
import {
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
  type Object3D,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { flattenModel, propMaterial } from './props';
import { DEPTH, dockAt, PITCH, SERVICES, SIGN, type Rental, type Service } from './rental';
import type { Ride } from './ride';
import { patchMaterial, type SharedUniforms } from './shading';
import { FONT } from './signs';
import { toWorld } from './storeRooms';
import type { BikeStation } from './world';

/** m from the player: stations are drawn in full up to NEAR, their signs and simple bikes up to FAR. */
const NEAR = 45;
const FAR = 260;
/** m the player moves before that is looked at again. */
const REFRESH = 4;
/** Of bicycles.py, [y, z]: the wheels' hubs and the middle of the cranks. */
const REAR = [0.26, -0.52] as const;
const FRONT = [0.26, 0.56] as const;
const CRANK = [0.28, -0.06] as const;
/** The front of a sign's board: its middle and size. */
const BOARD = { y: 1.775, z: 0.034, width: 0.46, height: 0.5 };
/** m behind the front of a station where its sign stands. */
const SIGN_BACK = 0.4;

/** z of the middle of a bike in its place, the front wheel held at the back. */
const STANDS = -DEPTH / 2 + 0.03;

/** The board of a service's signs: a bike from the side over its name. */
function board({ names: [ja, en], colour, ink }: Service): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 368;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.lineWidth = 13;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  for (const x of [112, 256]) {
    ctx.moveTo(x + 46, 156);
    ctx.arc(x, 156, 46, 0, Math.PI * 2);
  }
  // the frame, the saddle and the handlebar
  for (const line of [
    [112, 156, 150, 92, 228, 92, 184, 156, 112, 156],
    [184, 156, 144, 66],
    [124, 64, 164, 64],
    [256, 156, 220, 52, 252, 44],
  ]) {
    ctx.moveTo(line[0], line[1]);
    for (let i = 2; i < line.length; i += 2) ctx.lineTo(line[i], line[i + 1]);
  }
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [text, y, size] of [
    [ja, 276, 44],
    [en, 342, 34],
  ] as const) {
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.fillText(text, 184, y, 336);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function boardMaterial(service: Service, uniforms: SharedUniforms): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ map: board(service) });
  patchMaterial(material, uniforms, {
    key: 'bike-board',
    // lit from within after dark
    after: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * 0.75 * uNight;' },
  });
  return material;
}

/** A list of the same thing in many places, written anew each time. */
class Many {
  readonly mesh: InstancedMesh;

  constructor(geometry: BufferGeometry, material: Material, most: number) {
    this.mesh = new InstancedMesh(geometry, material, most);
    // they surround the player, so there is little to cull
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  add(matrix: Matrix4, colour?: Color): void {
    this.mesh.setMatrixAt(this.mesh.count, matrix);
    if (colour) this.mesh.setColorAt(this.mesh.count, colour);
    this.mesh.count++;
  }

  /** To be called when all are in. */
  done(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

const standing = (x: number, z: number, yaw: number): Matrix4 => new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);

export class Bikes {
  readonly group = new Group();
  /** The bike under the player: its frame, the two wheels and the cranks. */
  private readonly own = new Group();
  private readonly parts: { frame: Many; wheels: Many; crank: Many };
  private readonly full: Many;
  private readonly far: Many;
  private readonly dock: Many;
  private readonly post: Many;
  private readonly boards: Record<BikeStation['service'], Many>;
  private readonly colours: Record<BikeStation['service'], Color>;
  private seen = { x: Infinity, z: Infinity, changes: -1 };

  constructor(
    models: Object3D,
    private readonly rental: Rental,
    uniforms: SharedUniforms,
  ) {
    const material = propMaterial(uniforms);
    const part = (name: string): BufferGeometry => {
      const node = models.getObjectByName(name);
      const lit = node && flattenModel(node).lit;
      if (!lit) throw new Error(`props.glb has no "${name}"`);
      return lit;
    };
    const frame = part('bike');
    const wheel = part('bike_wheel');
    const crank = part('bike_crank');
    const at = (geometry: BufferGeometry, [y, z]: readonly [number, number]): BufferGeometry => geometry.clone().translate(0, y, z);
    const whole = mergeGeometries([frame, at(wheel, REAR), at(wheel, FRONT), at(crank, CRANK)]);

    const places = rental.stations.reduce((sum, s) => sum + s.docks, 0);
    // one more bike than there are places: the one left in the street
    const many = (geometry: BufferGeometry, most: number, shadow = true): Many => {
      const list = new Many(geometry, material, Math.max(most, 1));
      list.mesh.castShadow = shadow;
      // every one has a colour of its own, so one shader serves them all
      list.mesh.setColorAt(0, new Color());
      this.group.add(list.mesh);
      return list;
    };
    this.full = many(whole, places + 1);
    this.far = many(part('bike_far'), places + 1, false);
    this.dock = many(part('bike_dock'), places);
    this.post = many(part('bike_sign'), rental.stations.length);
    const front = new PlaneGeometry(BOARD.width, BOARD.height).translate(0, BOARD.y, BOARD.z);
    const signs = (service: BikeStation['service']): Many => {
      const list = new Many(front, boardMaterial(SERVICES[service], uniforms), Math.max(rental.stations.length, 1));
      this.group.add(list.mesh);
      return list;
    };
    this.boards = { docomo: signs('docomo'), hello: signs('hello') };
    this.colours = { docomo: new Color(SERVICES.docomo.colour), hello: new Color(SERVICES.hello.colour) };

    this.parts = { frame: many(frame, 1), wheels: many(wheel, 2), crank: many(crank, 1) };
    this.own.add(...Object.values(this.parts).map((list) => list.mesh));
    this.own.visible = false;
    this.group.add(this.own);
  }

  /** `rider` is the player's own model, whose bike goes where it goes. */
  update(player: Vector3, ride: Ride | null, rider: Object3D): void {
    const { seen, rental } = this;
    if (seen.changes !== rental.changes || Math.hypot(player.x - seen.x, player.z - seen.z) >= REFRESH) {
      this.seen = { x: player.x, z: player.z, changes: rental.changes };
      this.gather(player);
    }
    this.own.visible = ride !== null;
    if (ride) this.carry(ride, rider);
  }

  /** Which stations are drawn, and how. */
  private gather(player: Vector3): void {
    const { rental } = this;
    const lists = [this.full, this.far, this.dock, this.post, ...Object.values(this.boards)];
    for (const list of lists) list.mesh.count = 0;
    const away = (x: number, z: number): number => Math.hypot(x - player.x, z - player.z);
    rental.stations.forEach((station, i) => {
      const distance = away(station.x, station.z);
      if (distance > FAR) return;
      const colour = this.colours[station.service];
      const near = distance < NEAR;
      const inFrame = (x: number, z: number, turned = 0): Matrix4 => standing(...toWorld(station, x, z), station.yaw + turned);
      rental.docks[i].forEach((taken, dock) => {
        const x = dockAt(station, dock);
        if (near) this.dock.add(inFrame(x, 0), colour);
        if (taken) (near ? this.full : this.far).add(inFrame(x, STANDS, Math.PI), colour);
      });
      const sign = inFrame(dockAt(station, 0) - (PITCH + SIGN) / 2, -SIGN_BACK);
      this.post.add(sign, colour);
      this.boards[station.service].add(sign);
    });
    const { bike } = rental;
    if (bike && !bike.ridden && away(bike.x, bike.z) < FAR) {
      const near = away(bike.x, bike.z) < NEAR;
      (near ? this.full : this.far).add(standing(bike.x, bike.z, bike.yaw + Math.PI), this.colours[bike.service]);
    }
    for (const list of lists) list.done();
  }

  private carry(ride: Ride, rider: Object3D): void {
    this.own.position.copy(rider.position);
    this.own.rotation.copy(rider.rotation);
    const colour = this.colours[this.rental.bike?.service ?? 'docomo'];
    const turning = (angle: number, [y, z]: readonly [number, number]): Matrix4 => new Matrix4().makeRotationX(angle).setPosition(0, y, z);
    const { frame, wheels, crank } = this.parts;
    for (const list of [frame, wheels, crank]) list.mesh.count = 0;
    frame.add(new Matrix4(), colour);
    wheels.add(turning(ride.wheel, REAR), colour);
    wheels.add(turning(ride.wheel, FRONT), colour);
    crank.add(turning(ride.crank, CRANK), colour);
    for (const list of [frame, wheels, crank]) list.done();
  }
}

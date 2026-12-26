/**
 * The people of the line: those who ride, in the cars near the camera (riders.ts says who sits and who holds on), and
 * those who walk the platforms. All are the crowd's figures from props.glb; the riders are bent to sit or to reach a
 * strap, and lit by the car's lamps.
 */
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { Point } from './collision';
import { carYaw, fromCar, type Consist, type Track } from './consist';
import { blobMesh, Crowd, outfit } from './crowd';
import { clamp, mulberry32, smooth } from './math';
import { sheetObstacles, type Places } from './places';
import { flattenModel } from './props';
import type { Train } from './railway';
import { riders } from './riders';
import { patchMaterial, ROOM_GLSL, type SharedUniforms } from './shading';
import { LAMPLIGHT } from './trains';
import type { Viewer } from './walkers';
import type { RailwayData } from './world';

const VARIANTS = ['person_a', 'person_b', 'person_c', 'person_d'];
/** m from the camera: the cars that have people in them, and over how much of the end of that they fade out. */
const NEAR = 45;
const FADE = 6;
/** How fast a rider goes from the lens's way and comes back, in wholes a second. */
const CLEARING = 6;
/** How many riders of one figure can be drawn. */
const CAPACITY = 192;
/** m that one who stands leans out of the player's way, and from how near. */
const LEAN = 0.3;
const ROOM = 0.75;

interface Figure {
  x: number;
  z: number;
  yaw: number;
  variant: number;
  /** 0 sits, 1 holds on with the left hand, 2 with the right. */
  pose: number;
  top: Color;
  trousers: Color;
  /** How much of them the camera's nearness leaves, or nothing while they are not looked at. */
  clear?: number;
}

/** Where the player is in a train: of which track and run, and where in its frame. */
export interface Inside {
  line: number;
  run: number;
  at: Point;
}

/**
 * How much of someone at (x, z) in a car to draw: nothing that fills the lens or stands between it and the player,
 * closer than in the street, as the camera is.
 */
export function seenInCar(x: number, z: number, lens: Point, player: Point, firstPerson: boolean): number {
  const distance = Math.hypot(x - lens.x, z - lens.z);
  if (firstPerson) return smooth(0.35, 0.55, distance);
  const near = smooth(0.9, 1.3, distance);
  const dx = player.x - lens.x;
  const dz = player.z - lens.z;
  const reach = Math.hypot(dx, dz) || 1;
  const depth = ((x - lens.x) * dx + (z - lens.z) * dz) / reach;
  if (depth <= 0) return near;
  const beside = smooth(0.3, 0.6, Math.abs((x - lens.x) * dz - (z - lens.z) * dx) / reach);
  const beyond = smooth(reach - 0.6, reach - 0.2, depth);
  return Math.min(near, Math.max(beside, beyond));
}

/** Which hand goes up to the strap, 1 the left and 2 the right, of those whose other one carries a bag. */
const FREE_HAND: Record<string, number> = { person_a: 1, person_c: 2 };

/** The joint heights are tools/people.py's; the hips come down to a seat as the player's do (player.ts). */
const POSE_GLSL = {
  pars: /* glsl */ `
    attribute vec2 aRig;
    attribute vec3 aCloth;
    attribute vec3 aTrousers;
    attribute vec2 aPose;
    varying float vShown;
    vec2 turn(vec2 yz, float pivot, float angle) {
      vec2 q = vec2(yz.x - pivot, yz.y);
      return vec2(pivot + q.x * cos(angle) - q.y * sin(angle), q.x * sin(angle) + q.y * cos(angle));
    }
  `,
  displace: /* glsl */ `
    vShown = aPose.y;
    if (aRig.y > 0.5) vColor.rgb = aRig.y < 1.5 ? aCloth : aTrousers;
    if (aPose.x < 0.5) {
      // sits: the shins hang, the thighs lie forwards, the hands come to the lap
      if (aRig.x > 2.5) {
        float shin = 1.0 - smoothstep(0.43, 0.53, transformed.y);
        transformed.yz = turn(transformed.yz, 0.48, 1.5708 * shin);
        transformed.yz = turn(transformed.yz, 0.9, -1.5708);
      } else if (aRig.x > 0.5) {
        transformed.yz = turn(transformed.yz, 1.39, -0.5);
      }
      transformed.y -= 0.35;
    } else if (abs(aRig.x - aPose.x) < 0.5) {
      // one hand up at a strap
      transformed.yz = turn(transformed.yz, 1.39, -2.5);
    }
  `,
};

export class Passengers {
  readonly group = new Group();
  private readonly meshes: InstancedMesh[] = [];
  private readonly poses: InstancedBufferAttribute[] = [];
  private readonly cloths: InstancedBufferAttribute[] = [];
  private readonly trousers: InstancedBufferAttribute[] = [];
  private readonly blobs = blobMesh(CAPACITY);
  private readonly platforms: Crowd;
  private readonly names: string[];
  /** Who is in each car that has been looked into, by line, run and car. */
  private readonly figures = new Map<string, Figure[]>();
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly at = new Vector3();
  private readonly scale = new Vector3(1, 1, 1);
  private readonly up = new Vector3(0, 1, 0);
  /** How many riders were drawn, for tests. */
  drawn = 0;

  constructor(
    models: Object3D,
    private readonly data: RailwayData,
    private readonly consist: Consist,
    private readonly tracks: readonly Track[],
    places: Places,
    /** The index of the first of the line's sheets among those of `places`. */
    base: number,
    uniforms: SharedUniforms,
    /** How many walk the platforms. */
    people: number,
  ) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    patchMaterial(
      material,
      { ...uniforms, uRoom: { value: LAMPLIGHT } },
      {
        key: 'rider',
        vertexPars: POSE_GLSL.pars,
        displace: POSE_GLSL.displace,
        fragmentPars: `varying float vShown;\n${ROOM_GLSL}`,
        after: {
          // a screen-door fade needs no sorting
          clipping_planes_fragment: 'if (hash21(gl_FragCoord.xy) >= vShown) discard;',
          envmap_fragment: 'outgoingLight = roomLit(diffuseColor.rgb);',
        },
      },
    );
    this.names = VARIANTS.filter((name) => models.getObjectByName(name));
    for (const name of this.names) {
      const geometry = flattenModel(models.getObjectByName(name) as Object3D).lit as BufferGeometry;
      geometry.setAttribute('aRig', geometry.getAttribute('uv'));
      geometry.deleteAttribute('uv');
      const per = (size: number): InstancedBufferAttribute =>
        new InstancedBufferAttribute(new Float32Array(CAPACITY * size), size).setUsage(DynamicDrawUsage);
      const [pose, cloth, trousers] = [per(2), per(3), per(3)];
      geometry.setAttribute('aPose', pose);
      geometry.setAttribute('aCloth', cloth);
      geometry.setAttribute('aTrousers', trousers);
      const mesh = new InstancedMesh(geometry, material, CAPACITY);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes.push(mesh);
      this.poses.push(pose);
      this.cloths.push(cloth);
      this.trousers.push(trousers);
      this.group.add(mesh);
    }
    this.blobs.count = 0;

    const sheetOf = new Map(data.walks.map((walk) => [walk.points, base + walk.sheet]));
    const obstacles = places.sheets.map(sheetObstacles);
    this.platforms = new Crowd(
      models,
      data.walks.map((walk) => walk.points),
      (walk) => obstacles[sheetOf.get(walk)!],
      uniforms,
      people,
      { floor: (walk, x, z) => places.floor(sheetOf.get(walk)!, x, z) },
    );
    this.group.add(this.blobs, this.platforms.group);
  }

  /** Where those on the platforms are, for tests. */
  get waiting(): [x: number, z: number][] {
    return this.platforms.walkers.list.filter((w) => w.walk).map((w) => [w.x, w.z]);
  }

  /** Forget those on the platforms, so that they fill again around wherever the camera is now. */
  reset(): void {
    this.platforms.reset();
  }

  /**
   * `inside` is where the player is aboard, or null. `platform` is the floor under a player on a platform, whose shadow
   * the people there then draw, or null.
   */
  update(
    dt: number,
    trains: readonly Train[],
    view: Viewer,
    camera: Vector3,
    player: Vector3,
    firstPerson: boolean,
    inside: Inside | null,
    platform: number | null,
  ): void {
    this.platforms.update(dt, view, player, firstPerson, platform);
    this.ride(dt, trains, view, camera, player, firstPerson, inside);
  }

  private ride(
    dt: number,
    trains: readonly Train[],
    view: Viewer,
    camera: Vector3,
    player: Vector3,
    firstPerson: boolean,
    inside: Inside | null,
  ): void {
    const { consist, matrix, rotation, at, scale, up } = this;
    const floor = this.data.rail + this.data.train.floor;
    const counts = this.meshes.map(() => 0);
    let blobs = 0;
    for (const { run, line } of trains) {
      const track = this.tracks[line];
      for (let car = 0; car < consist.cars; car++) {
        const middle = consist.middle(car);
        const pose = track.car(run.s + middle);
        const distance = Math.hypot(pose.x - camera.x, floor + 1 - camera.y, pose.z - camera.z);
        // from half a car nearer than its middle, as its near end may be
        const shown = smooth(NEAR, NEAR - FADE, distance - this.data.train.length / 2);
        if (shown <= 0) continue;
        const yaw = carYaw(pose);
        const own = inside && inside.line === line && inside.run === run.n ? inside.at : null;
        for (const figure of this.aboard(line, run.n, car)) {
          let { x } = figure;
          if (own && figure.pose !== 0) {
            const far = Math.hypot(figure.x - own.x, figure.z - own.z);
            if (far < ROOM) x += Math.sign(x) * LEAN * Math.min(1, (ROOM - far) / LEAN);
          }
          const [wx, wz] = fromCar(pose, middle, x, figure.z);
          // nobody behind the camera
          if ((wx - view.x) * view.fx + (wz - view.z) * view.fz < -2) {
            figure.clear = undefined;
            continue;
          }
          // all there or gone, over a moment: by halves they are a haze that stays for as long as the camera does
          const wanted = seenInCar(wx, wz, view, player, firstPerson) < 0.5 ? 0 : 1;
          const before = figure.clear ?? wanted;
          figure.clear = before + clamp(wanted - before, -CLEARING * dt, CLEARING * dt);
          const seen = shown * figure.clear;
          const variant = figure.variant;
          if (seen <= 0.02 || counts[variant] === CAPACITY) continue;
          const slot = counts[variant]++;
          this.poses[variant].setXY(slot, figure.pose, seen);
          this.cloths[variant].setXYZ(slot, figure.top.r, figure.top.g, figure.top.b);
          this.trousers[variant].setXYZ(slot, figure.trousers.r, figure.trousers.g, figure.trousers.b);
          // the figures face +Z
          rotation.setFromAxisAngle(up, yaw + figure.yaw + Math.PI);
          this.meshes[variant].setMatrixAt(slot, matrix.compose(at.set(wx, floor, wz), rotation, scale.setScalar(1)));
          if (figure.pose !== 0 && blobs < CAPACITY - 1) {
            this.blobs.setMatrixAt(blobs++, matrix.compose(at.set(wx, floor + 0.02, wz), rotation, scale.set(0.8 * seen, 1, 0.8 * seen)));
          }
        }
      }
    }
    // and the player's own shadow
    if (inside && !firstPerson) {
      this.blobs.setMatrixAt(blobs++, matrix.compose(at.set(player.x, floor + 0.02, player.z), rotation.identity(), scale.set(1, 1, 1)));
    }
    this.blobs.count = blobs;
    this.blobs.instanceMatrix.needsUpdate = true;
    this.drawn = 0;
    this.meshes.forEach((mesh, v) => {
      mesh.count = counts[v];
      this.drawn += counts[v];
      mesh.instanceMatrix.needsUpdate = true;
      this.poses[v].needsUpdate = true;
      this.cloths[v].needsUpdate = true;
      this.trousers[v].needsUpdate = true;
    });
  }

  /** Who is in one car of a run, dressed. */
  private aboard(line: number, run: number, car: number): Figure[] {
    const key = `${line}:${run}:${car}`;
    let found = this.figures.get(key);
    if (found) return found;
    // runs come and go all day: what was worked out for them is not kept for ever
    if (this.figures.size > 300) this.figures.clear();
    found = this.names.length
      ? riders(this.consist, line, run, car).map((rider) => {
          const random = mulberry32(Math.floor(rider.seed * 0xffffffff));
          const variant = Math.floor(random() * this.names.length);
          const [top, trousers] = outfit(this.names[variant], random);
          const hand = FREE_HAND[this.names[variant]] ?? (random() < 0.5 ? 1 : 2);
          const pose = rider.seat !== null ? 0 : hand;
          return { x: rider.x, z: rider.z, yaw: rider.yaw, variant, pose, top: new Color(top), trousers: new Color(trousers) };
        })
      : [];
    this.figures.set(key, found);
    return found;
  }
}

/**
 * The malls in the running game (docs/malls.md): which one the player is in, what of it is drawn, who shops there and
 * what is on offer. Their plans are in mallPlan.ts and the walking in mallGround.ts.
 */
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D, Color, type Vector3 } from 'three';
import est from '../data/malls/lumine-est.json';
import flags from '../data/malls/flags.json';
import takashimaya from '../data/malls/takashimaya.json';
import { within as near, type Bounds, type Point } from './collision';
import { Crowd } from './crowd';
import { boundsOf, doorwayAt, MallGround, type Within } from './mallGround';
import { cells, clearance, doorInCity, DOOR_HIGH, flightsFrom, frameOf, streetFloor, type Mall, type Rect } from './mallPlan';
import { LevelModel, mallMaterials, Mannequins, Steps, type Materials } from './mallModel';
import { Painter } from './mallPainter';
import { damp } from './math';
import type { Words } from './language';
import type { SharedUniforms } from './shading';
import { storeLabels } from './storeLabels';
import { toLocal, toWorld } from './storeRooms';
import type { Viewer } from './walkers';
import type { Cut } from './wallOpenings';
import type { Landmark, StoreSpot } from './world';

/** As they come from JSON, where a row of numbers is of any length. */
export const MALLS = [est, flags, takashimaya] as unknown as readonly Mall[];

/** m from a doorway from where the floor behind it is drawn, and its leaves slide apart. */
const SEEN = 55;
const OPENS = 3.4;
/** m from a pair of escalators from where the floors over and under it are drawn. */
const WELL = 20;
/** ms of a frame that go into building floors. */
const BUDGET = 5;
/** The light on people in a mall. */
export const MALL_LIGHT = new Color(1, 0.97, 0.92);

/** What is cut out of the city for the malls: their doorways, the pavement that runs on under them, and the walls of the city's buildings that stand in their halls. */
export function cutsFor(malls: readonly Mall[]): Cut[] {
  return malls.flatMap((mall) => {
    const frame = frameOf(mall);
    const doors = mall.doors.map((door): Cut => {
      // a step into the street, and through what stands behind the wall
      const at = doorInCity(mall, door);
      const [x, z] = toWorld(at, 0, -0.45);
      return { x, z, yaw: at.yaw, w: door[3], d: 1.5, y0: -1, y1: DOOR_HIGH };
    });
    const rooms = (halls: readonly Rect[], y0: number, y1: number, keep: boolean): Cut[] =>
      cells(halls).map(([x0, z0, x1, z1]) => {
        const [x, z] = toWorld(frame, (x0 + x1) / 2, (z0 + z1) / 2);
        return { x, z, yaw: frame.yaw, w: x1 - x0, d: z1 - z0, y0, y1, keep };
      });
    const street = streetFloor(mall);
    const { halls } = mall.floors[street];
    // from the first floor up all of the building, whose walls inside stand behind no shop of the mall
    const upper = mall.floors.slice(street + 1).flatMap((floor) => floor.halls);
    return [
      ...doors,
      ...rooms(halls, -1, 0.3, false),
      ...rooms(halls, 0.3, clearance(mall, street), true),
      ...rooms([...mall.shell, ...upper], mall.floors[street + 1].y - 0.6, mall.top, true),
    ];
  });
}

/** The malls as places to go to: before their first door, looking at it. */
export const mallLandmarks = (malls: readonly Mall[]): Landmark[] =>
  malls.map((mall) => {
    const door = doorInCity(mall, mall.doors[0]);
    const [x, z] = toWorld(door, 0, 7);
    return {
      id: mall.id,
      district: 'shinjuku',
      name: mall.name,
      nameJa: mall.nameJa,
      x: door.x,
      z: door.z,
      spawn: [x, z, door.yaw],
      height: 12,
    };
  });

/** Whether a board of the city hangs where a mall has a doorway. */
export function inDoorway(malls: readonly Mall[], { x, y, z, h }: { x: number; y: number; z: number; h: number }): boolean {
  return malls.some((mall) =>
    mall.doors.some((door) => {
      const [across, out] = toLocal(doorInCity(mall, door), x, z);
      return Math.abs(across) < door[3] / 2 + 2 && Math.abs(out) < 2.5 && y - h / 2 < DOOR_HIGH + 1.2;
    }),
  );
}

interface Built {
  model: LevelModel | null;
  work: Generator<void, LevelModel> | null;
}

/** One mall as it is drawn. */
class Site {
  readonly ground: MallGround;
  /** The building and a little round it, to tell at once who is nowhere near. */
  readonly bounds: Bounds;
  readonly inner = new Group();
  readonly doors: { x: number; z: number; leaves: [Mesh, Mesh]; wide: number; open: number }[] = [];
  private readonly built = new Map<number, Built>();

  constructor(
    readonly mall: Mall,
    readonly outer: Group,
    private readonly materials: Materials,
    private readonly people: Mannequins,
    private readonly anisotropy: number,
  ) {
    this.ground = new MallGround(mall);
    this.bounds = boundsOf(mall, 3);
    const { x, z, yaw } = frameOf(mall);
    this.inner.position.set(x, 0, z);
    this.inner.rotation.y = yaw;
    this.inner.visible = false;
    for (const door of mall.doors) this.portal(doorInCity(mall, door), door[3]);
  }

  /** What stands round a doorway outside, with the mall's name over it, and the leaves that slide in it. */
  private portal({ x, z, yaw }: { x: number; z: number; yaw: number }, wide: number): void {
    const { mall, materials, outer } = this;
    const group = new Group();
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    const half = wide / 2;
    const paint = new Painter();
    const colour = new Color(mall.colour).getHex();
    for (const side of [-1, 1]) {
      const [a, b] = [side * half, side * (half + 0.28)];
      paint.box(Math.min(a, b), 0, -0.3, Math.max(a, b), DOOR_HIGH, 0.14, 0xd9dbdc);
    }
    paint.box(-half - 0.28, DOOR_HIGH, -0.3, half + 0.28, DOOR_HIGH + 1.1, 0.2, colour);
    paint.box(-half - 0.4, DOOR_HIGH - 0.1, 0, half + 0.4, DOOR_HIGH + 0.04, 0.95, 0xd9dbdc);
    paint.box(-half, DOOR_HIGH - 0.13, 0.35, half, DOOR_HIGH - 0.1, 0.5, 0xfff3dc, true);
    group.add(new Mesh(paint.geometry(), materials.paint));
    const sign = storeLabels(
      [
        {
          t: `${mall.name.toUpperCase()}\n${mall.nameJa}`,
          x: 0,
          y: DOOR_HIGH + 0.57,
          z: 0.22,
          yaw: 0,
          w: Math.min(wide, 4),
          h: 0.9,
          bg: mall.colour,
          fg: '#ffffff',
        },
      ],
      this.anisotropy,
    )!;
    group.add(new Mesh(sign.geometry, sign.material));
    const leaf = (side: 1 | -1): Mesh => {
      const frame = new Painter();
      const [a, b] = side < 0 ? [-half, 0] : [0, half];
      for (const at of [a, b - 0.05]) frame.box(at, 0.05, -0.34, at + 0.05, DOOR_HIGH - 0.15, -0.3, 0x3a3d40);
      for (const y of [0.05, DOOR_HIGH - 0.21]) frame.box(a, y, -0.34, b, y + 0.06, -0.3, 0x3a3d40);
      frame.box(a + 0.05, 1.05, -0.33, b - 0.05, 1.2, -0.31, colour);
      const mesh = new Mesh(frame.geometry(), materials.paint);
      const pane = new Mesh(new PlaneGeometry(half, DOOR_HIGH - 0.2).translate((a + b) / 2, DOOR_HIGH / 2, -0.32), materials.glass);
      mesh.add(pane);
      group.add(mesh);
      return mesh;
    };
    this.doors.push({ x, z, leaves: [leaf(-1), leaf(1)], wide, open: 0 });
    outer.add(group);
  }

  slide(dt: number, { x, z }: Point): void {
    for (const door of this.doors) {
      const away = Math.hypot(door.x - x, door.z - z);
      door.open = damp(door.open, away < OPENS + door.wide / 2 ? 1 : 0, 9, dt);
      door.leaves.forEach((leaf, i) => (leaf.position.x = (i ? 1 : -1) * door.open * (door.wide / 2 - 0.12)));
      // open, they stand in the wall
      door.leaves.forEach((leaf) => (leaf.visible = door.open < 0.97));
    }
  }

  private start(level: number): Built {
    let built = this.built.get(level);
    if (!built) {
      const { mall, ground, materials, people, anisotropy } = this;
      built = { model: null, work: LevelModel.build(mall, level, ground.at(level), materials, people, anisotropy) };
      this.built.set(level, built);
    }
    return built;
  }

  private go(built: Built, until: number): void {
    while (built.work && performance.now() < until) {
      const step = built.work.next();
      if (!step.done) continue;
      built.model = step.value;
      built.work = null;
      this.inner.add(step.value.group);
    }
  }

  /** Has a floor built, and those one sees through its escalators: until then the mall is not complete. */
  prepare(level: number): void {
    for (const i of [level, level - 1, level + 1]) if (this.mall.floors[i]) this.start(i);
  }

  /** Shows these floors, and builds them in as much time as there is; `now` is one that cannot wait. */
  show(levels: readonly number[], now: number | null): void {
    this.inner.visible = levels.length > 0;
    if (now !== null) this.go(this.start(now), Infinity);
    for (const level of levels) this.start(level);
    this.build(BUDGET);
    for (const [level, { model }] of this.built) if (model) model.group.visible = levels.includes(level);
  }

  /** Goes on building for `ms`. */
  build(ms: number): void {
    const until = performance.now() + ms;
    for (const built of this.built.values()) this.go(built, until);
  }

  /** Gives back what is far from where one is: all of it, or the floors more than two away. */
  drop(from: number | null): void {
    for (const [level, { model }] of this.built) {
      if (from !== null && Math.abs(level - from) <= 2) continue;
      model?.dispose();
      this.built.delete(level);
    }
  }

  get complete(): boolean {
    return [...this.built.values()].every(({ work }) => !work);
  }
}

export class Malls {
  /** Doorways, which belong to the city, and what is behind them. */
  readonly outer = new Group();
  readonly inner = new Group();
  private readonly sites: Site[];
  private readonly steps: Steps;
  private site: Site | null = null;
  private shoppers: { crowd: Crowd; site: Site; level: number } | null = null;
  private readonly room = { value: MALL_LIGHT.clone() };
  /** What is within reach. */
  at: Within | null = null;
  /** Where the player was last seen. */
  private last: Point | null = null;

  constructor(
    readonly list: readonly Mall[],
    private readonly models: Object3D,
    private readonly uniforms: SharedUniforms,
    private readonly options: { people: number; anisotropy: number },
  ) {
    const materials = mallMaterials();
    const people = new Mannequins(models);
    this.sites = list.map((mall) => new Site(mall, this.outer, materials, people, options.anisotropy));
    this.steps = new Steps(4 * Math.max(0, ...list.map(({ cores }) => cores.length)), materials.paint as MeshBasicMaterial);
    for (const { inner } of this.sites) this.inner.add(inner);
  }

  /** The mall the player is in. */
  get inside(): MallGround | null {
    return this.site?.ground ?? null;
  }

  /** Where to go on from in the street another time, which is before the nearest door. */
  get doorstep(): Point | null {
    if (!this.site || !this.last) return null;
    const { mall, ground } = this.site;
    const [x, z] = toWorld(doorInCity(mall, mall.doors[ground.nearestDoor(this.last.x, this.last.z)]), 0, 2);
    return { x, z };
  }

  leave(): void {
    this.site = null;
    this.at = null;
  }

  /** Into a mall on one of its floors, by a lift. */
  enter(id: string, level: number): MallGround {
    this.site = this.sites.find(({ mall }) => mall.id === id)!;
    this.site.ground.level = level;
    this.site.prepare(level);
    return this.site.ground;
  }

  /** Follows whoever walks: in at a doorway from the street, and out again. `street` is whether they are on foot in the street. */
  follow({ x, z }: Point, street: boolean): void {
    this.last = { x, z };
    if (this.site) {
      if (this.site.ground.isOut(x, z)) this.leave();
      else this.at = this.site.ground.within({ x, z });
      return;
    }
    if (!street) return;
    const site = this.sites.find(({ mall, bounds }) => near(bounds, x, z, 0) && doorwayAt(mall, x, z) !== null);
    if (!site) return;
    site.ground.level = streetFloor(site.mall);
    this.site = site;
  }

  /** What the view from a to b meets that goes in at a doorway; null if it goes in at none. */
  through(...ray: [number, number, number, number, number, number]): number | null {
    const site = this.sites.find(({ bounds }) => near(bounds, ray[0], ray[2], 0));
    return site?.ground.through(...ray) ?? null;
  }

  /** Draws what can be seen from where the player is; `hidden` while the city is. */
  update(dt: number, player: Point, hidden: boolean): void {
    const flights = [];
    for (const site of this.sites) {
      const { mall, ground } = site;
      const street = streetFloor(mall);
      const door = Math.min(...site.doors.map(({ x, z }) => Math.hypot(x - player.x, z - player.z)));
      if (site === this.site) {
        const { level } = ground;
        const [x, z] = toLocal(frameOf(mall), player.x, player.z);
        const well = mall.cores.some((core) => Math.hypot(core[0] + 2.8 - x, core[1] + 6 - z) < WELL);
        const levels = [level, ...(well ? [level + 1, level - 1] : [])].filter((i) => mall.floors[i]);
        site.show(levels, level);
        site.drop(level);
        flights.push(...levels.flatMap((i) => flightsFrom(mall, i)));
        if (!this.steps.mesh.parent || this.steps.mesh.parent !== site.inner) site.inner.add(this.steps.mesh);
      } else if (door < SEEN && !hidden && !this.site) {
        site.show([street], null);
      } else {
        site.show([], null);
        if (door > SEEN * 3) site.drop(null);
      }
      if (door < SEEN) site.slide(dt, player);
    }
    this.steps.update(dt, flights);
  }

  /** Lets the shoppers of the floor the player is on walk; `ground` is the floor under the player, whose shadow they draw. */
  walk(dt: number, view: Viewer, player: Vector3, firstPerson: boolean, ground: number): void {
    const { site, shoppers } = this;
    if (shoppers && (shoppers.site !== site || shoppers.level !== site.ground.level)) {
      this.inner.remove(shoppers.crowd.group);
      shoppers.crowd.dispose();
      this.shoppers = null;
    }
    if (!site) return;
    if (!this.shoppers) {
      const { level } = site.ground;
      const y = site.ground.floorAt(level);
      const crowd = new Crowd(this.models, site.ground.walks(level), site.ground.obstacles(level), this.uniforms, this.options.people, {
        below: { floor: () => y, room: this.room },
      });
      this.inner.add(crowd.group);
      this.shoppers = { crowd, site, level };
    }
    this.shoppers!.crowd.update(dt, view, player, firstPerson, ground);
  }

  /** Goes on building what is to be seen for `ms`, where a long frame does no harm. */
  build(ms: number): void {
    for (const site of this.sites) site.build(ms);
  }

  /** Whether all of it is there. */
  get complete(): boolean {
    return this.sites.every((site) => site.complete);
  }

  /** A number for the shop the player is in, that no other shop or store has, and what kind it is. */
  get shop(): { id: number; kind: string; name: string; spot: StoreSpot } | null {
    const { site, at } = this;
    if (!site || !at || 'lift' in at) return null;
    const { level } = site.ground;
    const [name, kind] = site.mall.floors[level].shops[at.shop];
    const id = 100_000 * (1 + this.sites.indexOf(site)) + level * 1000 + at.shop;
    const spot: StoreSpot = { id: at.till ? 'till' : 'counter', kind: at.till ? 'till' : 'shelf', x: 0, z: 0, w: 1, d: 1 };
    return { id, kind: `mall-${kind}`, name, spot };
  }

  get prompt(): Words | null {
    return this.at && 'lift' in this.at ? ['エレベーターに乗る', 'Take the lift', '搭乘電梯'] : null;
  }
}

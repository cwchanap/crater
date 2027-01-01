/**
 * The station in the running game: its model, signs and pedestrians, and which of it and of the city is worth
 * drawing from where the player and the camera are.
 */
import { Color, Group, type Object3D, type Scene, type Texture, type Vector3 } from 'three';
import { Crowd } from './crowd';
import { clamp, damp } from './math';
import { sheetObstacles, type Places } from './places';
import type { SharedUniforms } from './shading';
import type { Sky } from './sky';
import { buildStation, LAMPS, zoneOf } from './station';
import { buildStationSigns } from './stationSigns';
import type { Viewer } from './walkers';
import type { World } from './world';

/** m from an open stairwell within which the station is drawn for someone in the street, and the city from below. */
const STATION_FROM_STREET = 32;
const CITY_FROM_BELOW = 30;
/** The same for a door between its halls and a line's. */
const THROUGH_DOOR = 45;
/** m under the street from where the line is in its tunnel, and nothing is to be seen of the sky. */
const TUNNEL = 4.5;
/** How brightly the room's lamps light people, relative to their colour. */
const ON_PEOPLE = 0.72;
/** What is seen where nothing is drawn, down below. */
const DARK = new Color(0x0c0b0a);

export class Underground {
  /** The halls, their signs and crowd. */
  readonly inside = new Group();
  /** Parapets and entrance signs, which belong to the city. */
  readonly street = new Group();
  private readonly crowd: Crowd;
  private readonly room = { value: new Color(...LAMPS[0]).multiplyScalar(ON_PEOPLE) };
  private crowdShown = false;

  constructor(
    world: World,
    private readonly places: Places,
    uniforms: SharedUniforms,
    words: Texture,
    options: { people: number; anisotropy: number },
  ) {
    const { station } = world;
    const model = buildStation(world.stationModel, station, places, uniforms, words);
    const signs = buildStationSigns(station.signs, options.anisotropy);
    const sheetOf = new Map(station.walks.map((walk) => [walk.points, walk.sheet]));
    const bounds = places.sheets.map(sheetObstacles);
    this.crowd = new Crowd(
      world.props,
      station.walks.map((walk) => walk.points),
      (walk) => bounds[sheetOf.get(walk)!],
      uniforms,
      options.people,
      { below: { floor: (walk, x, z) => places.floor(sheetOf.get(walk)!, x, z), room: this.room } },
    );
    this.inside.add(model.inside, signs.inside, this.crowd.group);
    this.street.add(model.street, signs.street);
  }

  reset(): void {
    this.crowd.reset();
  }

  /**
   * The colour of the lamps where the player stands, for lighting characters. It is eased from hall to hall; a `dt` of
   * Infinity takes the hall's own at once.
   */
  light(dt: number, x: number, z: number, into: Color): void {
    const hall = this.places.areaAt(x, z);
    const room = this.room.value;
    if (hall) {
      const [r, g, b] = LAMPS[zoneOf(hall.name)];
      room.setRGB(damp(room.r, r * ON_PEOPLE, 3, dt), damp(room.g, g * ON_PEOPLE, 3, dt), damp(room.b, b * ON_PEOPLE, 3, dt));
    }
    into.copy(room);
  }

  /**
   * Draws the station from in it or near a stairwell, and `city` (with the sky) from the street or near one.
   * `sheet` and `ground` are where the player is, `sheet` null aboard a train too; `lens` is where the camera is. Returns whether the city is shown.
   */
  show(scene: Scene, sky: Sky, city: Object3D, sheet: number | null, ground: number, lens: Vector3): boolean {
    const { places } = this;
    // the line's platforms and tunnels are drawn with the city: nothing of the station shows from them
    const below = sheet !== null && !places.onLine(sheet);
    // but through the doors of a line that lies beside the halls, each is seen from the other
    const door = ground < -1.5 && places.doorNear(lens.x, lens.z, THROUGH_DOOR);
    const station = below || door || places.holeNear(lens.x, lens.z, STATION_FROM_STREET);
    const street = !below || ground > -1.5 || places.holeNear(lens.x, lens.z, CITY_FROM_BELOW);
    const outdoors = street || door;
    const open = street && (below || ground > -TUNNEL);
    this.inside.visible = station;
    city.visible = outdoors;
    sky.show(open, outdoors && !open);
    scene.background = open ? null : DARK;
    return outdoors;
  }

  /** Puts the station out of sight for someone on the floors of another building, and the city with it unless `street` can be seen from there. */
  leave(scene: Scene, sky: Sky, city: Object3D, street: boolean): boolean {
    this.inside.visible = false;
    city.visible = street;
    sky.show(street, false);
    scene.background = street ? null : DARK;
    return street;
  }

  update(dt: number, view: Viewer, player: Vector3, firstPerson: boolean, ground: number | null): void {
    if (!this.inside.visible) {
      this.crowdShown = false;
      return;
    }
    // whoever was left standing when the halls went out of sight may be far behind by now
    if (!this.crowdShown) this.crowd.reset();
    this.crowdShown = true;
    this.crowd.update(dt, view, player, firstPerson, ground);
  }

  /** How strong the bloom is: by night in the street, and always a little below ground, where it is never day. */
  bloom(lensY: number, night: number): number {
    const below = clamp((-lensY - 0.2) / 1.2, 0, 1);
    return 0.55 * night * (1 - below) + 0.2 * below;
  }
}

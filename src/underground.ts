/**
 * The station in the running game: its model, signs and pedestrians, and which of it and of the city is worth
 * drawing from where the player and the camera are.
 */
import { Color, Group, type Object3D, type Scene, type Texture, type Vector3 } from 'three';
import { Crowd } from './crowd';
import { clamp, damp } from './math';
import type { Places } from './places';
import type { SharedUniforms } from './shading';
import type { Sky } from './sky';
import { buildStation, LAMPS, zoneOf } from './station';
import { buildStationSigns } from './stationSigns';
import type { Viewer } from './walkers';
import type { World } from './world';

/** m from an open stairwell within which the station is drawn for someone in the street, and the city from below. */
const STATION_FROM_STREET = 32;
const CITY_FROM_BELOW = 30;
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
    // walkers keep to their sheet: inside its walls and on its floor
    const bounds = places.sheets.map((sheet) => ({
      // walkers measure heights from their floor
      raycast: (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
        const floor = sheet.floorAt(ax, az, 1) ?? 0;
        return sheet.collision.raycast(ax, floor + ay, az, bx, floor + by, bz);
      },
      isInside: (x: number, z: number): boolean => {
        const floor = sheet.floorAt(x, z);
        return floor === null || sheet.collision.isInside(x, z, floor);
      },
    }));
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
   * `sheet` and `ground` are where the player is, `lens` where the camera is. Returns whether the city is shown.
   */
  show(scene: Scene, sky: Sky, city: Object3D, sheet: number | null, ground: number, lens: Vector3): boolean {
    const { places } = this;
    const station = sheet !== null || places.holeNear(lens.x, lens.z, STATION_FROM_STREET);
    const outdoors = sheet === null || ground > -1.5 || places.holeNear(lens.x, lens.z, CITY_FROM_BELOW);
    this.inside.visible = station;
    city.visible = outdoors;
    sky.show(outdoors);
    scene.background = outdoors ? null : DARK;
    return outdoors;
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

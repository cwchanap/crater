/**
 * When the player has been to a sight, and how the photo of it is framed (docs/gallery.md): they stand close enough to see it
 * whole, with nothing large in between, and look at it for a moment. photoCamera.ts takes the photo.
 */
import { EYE_HEIGHT } from './camera';
import type { Point } from './collision';
import { angleDelta, clamp, forwardFromYaw, lerp, yawFromDirection } from './math';
import type { Places } from './places';
import type { Landmark } from './world';

/** s one has to look at it. */
const MOMENT = 0.6;
/** rad it may be off the middle of the view. */
const TOWARDS = 0.52;
/** rad the middle of the view may be over its top or under its foot. */
const OVER = 0.4;
/** m from where one arrives within which there is a view of it, whatever the walls round it say. */
const ARRIVED = 15;
/** How much further off than that one may be elsewhere: as a share of it, and m at least; but never this far, as from a tower. */
const FURTHER = 1.2;
const ROOM = 12;
const FAR = 150;
/** The share of the way to its middle that may be out of sight, if the sight is not larger itself. */
const HIDDEN = 0.4;

/** The landmarks that stand for an entrance of a station, which the gallery counts by its gates. Most have its number: "jy05". */
const NUMBERED = /^(jy|jb|jc|kk|m|g)\d\d$/;
const ENTRANCES = new Set(['east_exit', 'west_exit', 'south_gate', 'metro_promenade', 'hachiko_gate']);
/** Stations and tram stops that no train of the game calls at yet. 川の駅 is a rest area on the river, and the last is for freight. */
const STATION = /((?<!の|貨物ターミナル)駅|停留場)$/;

export const isSight = ({ id, nameJa }: Pick<Landmark, 'id' | 'nameJa'>): boolean =>
  !NUMBERED.test(id) && !ENTRANCES.has(id) && !STATION.test(nameJa);

/** Where to look for it, and how far that is from where one arrives. */
export function subjectOf({ x, z, spawn, viewDistance }: Landmark): Point & { distance: number } {
  const [fromX, fromZ, yaw] = spawn;
  if (viewDistance === undefined) return { x, z, distance: Math.hypot(x - fromX, z - fromZ) };
  const [fx, fz] = forwardFromYaw(yaw);
  return { x: fromX + fx * viewDistance, z: fromZ + fz * viewDistance, distance: viewDistance };
}

/** How many m one sees from a place towards the middle of a landmark on the same floor, before a wall ends it: another's or its own. */
export const sightline =
  (places: Pick<Places, 'collisionOf' | 'floor'>) =>
  (from: Point, to: Landmark): number => {
    const { x, z } = subjectOf(to);
    const sheet = to.sheet ?? null;
    const eye = places.floor(sheet, from.x, from.z) + EYE_HEIGHT;
    const middle = places.floor(sheet, x, z) + Math.max(EYE_HEIGHT, to.height * 0.7);
    return Math.hypot(x - from.x, z - from.z) * places.collisionOf(sheet).raycast(from.x, eye, from.z, x, middle, z);
  };

/** Where the player is, on which floor of a station if not in the street, and the way they look. */
export interface Visitor extends Point {
  sheet: number | null;
  yaw: number;
  pitch: number;
}

export class Sightseeing {
  /** What the player is looking at, and for how many s. */
  private sight: Landmark | null = null;
  private time = 0;

  /** `clear` is the `sightline` of the city. */
  constructor(
    private readonly sights: readonly Landmark[],
    private readonly seen: (id: string) => boolean,
    private readonly clear: (from: Point, to: Landmark) => number,
  ) {}

  /** Call every frame that one can look about in. Returns the sight the player has just had a good look at for the first time. */
  update(dt: number, player: Visitor): Landmark | null {
    const sight = this.sights.find((one) => !this.seen(one.id) && this.inView(one, player)) ?? null;
    this.time = sight && sight === this.sight ? this.time + dt : 0;
    this.sight = sight;
    if (this.time < MOMENT) return null;
    this.reset();
    return sight;
  }

  /** Call when one cannot look about: a look that was begun does not count towards the next. */
  reset(): void {
    this.sight = null;
    this.time = 0;
  }

  private inView(sight: Landmark, player: Visitor): boolean {
    if ((sight.sheet ?? null) !== player.sheet) return false;
    const { x, z, distance } = subjectOf(sight);
    const [dx, dz] = [x - player.x, z - player.z];
    if (Math.abs(angleDelta(player.yaw, yawFromDirection(dx, dz))) > TOWARDS) return false;
    const away = Math.hypot(dx, dz);
    const [foot, top] = [-EYE_HEIGHT, sight.height - EYE_HEIGHT].map((up) => Math.atan2(up, away));
    if (player.pitch < foot - OVER || player.pitch > top + OVER) return false;
    const [fromX, fromZ] = sight.spawn;
    if (Math.hypot(fromX - player.x, fromZ - player.z) < ARRIVED) return true;
    const reach = Math.min(Math.max(distance * FURTHER, distance + ROOM), FAR);
    if (away > reach) return false;
    // from its middle to its walls, as those who arrive see them
    const size = distance - this.clear({ x: fromX, z: fromZ }, sight);
    return away - this.clear(player, sight) < Math.max(size * FURTHER, away * HIDDEN);
  }
}

const RAD = Math.PI / 180;

/**
 * How the camera behind the player is held, in rad: `fov` from the bottom to the top of the photo. The player is at the bottom,
 * and the top of something `height` m high and `distance` m off at the top, as far as that fits.
 */
export function framing(distance: number, height: number): { pitch: number; fov: number } {
  const up = Math.atan2(height, Math.max(distance, 1));
  const top = clamp(up + 9 * RAD, 24 * RAD, 62 * RAD);
  const bottom = lerp(-28, -18, (top / RAD - 24) / 38) * RAD;
  return { pitch: (top + bottom) / 2, fov: top - bottom };
}

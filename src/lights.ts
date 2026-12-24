/**
 * The traffic lights. A group `[start, green, cycle]` turns green `start` seconds into every cycle, stays so for
 * `green` seconds, is amber for a moment and then red: a pure function of time, here for the cars and walkers and in
 * GLSL for the lamps.
 */
import type { LightGroup } from './world';

const AMBER_TIME = 3;

export const GREEN = 0;
export const AMBER = 1;
export const RED = 2;
export type Light = typeof GREEN | typeof AMBER | typeof RED;

/** A pedestrian light goes by the cars it stops: it lets walkers go while those have red. */
export const WALK = 0;
export const BLINK = 1;
export const DONT_WALK = 2;
export type PedLight = typeof WALK | typeof BLINK | typeof DONT_WALK;
/** Walking starts this many seconds after the cars' amber begins, blinks from 10 s before their green and ends 2 s
 * before it. */
const WALK_AFTER = AMBER_TIME + 1;
const BLINK_BEFORE = 10;
const STOP_BEFORE = 2;
/** Flashes a second of the blinking green figure: more than 3 can trouble people with epilepsy. */
export const BLINK_HZ = 2;

/** Seconds since the group last turned green. */
function sinceGreen(time: number, [start, , cycle]: LightGroup): number {
  const t = (time - start) % cycle;
  return t < 0 ? t + cycle : t;
}

export function signalState(time: number, group: LightGroup): Light {
  const t = sinceGreen(time, group);
  return t < group[1] ? GREEN : t < group[1] + AMBER_TIME ? AMBER : RED;
}

/** The pedestrian light of a crossing that stops the cars of this group. */
export function pedState(time: number, group: LightGroup): PedLight {
  const t = sinceGreen(time, group);
  const [, green, cycle] = group;
  return t < green + WALK_AFTER || t >= cycle - STOP_BEFORE ? DONT_WALK : t < cycle - BLINK_BEFORE ? WALK : BLINK;
}

/** Seconds the red has lasted; negative while it is not red. */
export const redFor = (time: number, group: LightGroup): number => sinceGreen(time, group) - group[1] - AMBER_TIME;

export const untilGreen = (time: number, group: LightGroup): number => group[2] - sinceGreen(time, group);

/** A whole number of seconds as GLSL wants it. */
const s = (seconds: number): string => seconds.toFixed(1);

export const SIGNAL_GLSL = /* glsl */ `
int signalState(float time, vec3 group) {
  float t = mod(time - group.x, group.z);
  return t < group.y ? ${GREEN} : t < group.y + ${s(AMBER_TIME)} ? ${AMBER} : ${RED};
}
int pedState(float time, vec3 group) {
  float t = mod(time - group.x, group.z);
  return t < group.y + ${s(WALK_AFTER)} || t >= group.z - ${s(STOP_BEFORE)} ? ${DONT_WALK} : t < group.z - ${s(BLINK_BEFORE)} ? ${WALK} : ${BLINK};
}
`;

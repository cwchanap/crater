/**
 * The traffic lights. A group is green, amber and red on one city-wide cycle, shifted by its offset and by half a
 * cycle in phase 1: a pure function of time, here for the cars and walkers and in GLSL for the lamps.
 */
export const CYCLE = 52;
const GREEN_TIME = 20;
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
/** Seconds since the cars turned green: walking starts a second into their red, blinks from 10 s before their green
 * and ends 2 s before it. */
const WALK_FROM = GREEN_TIME + AMBER_TIME + 1;
const BLINK_FROM = CYCLE - 10;
const WALK_TO = CYCLE - 2;
/** Flashes a second of the blinking green figure: more than 3 can trouble people with epilepsy. */
export const BLINK_HZ = 2;

/** Seconds since the group last turned green. */
function sinceGreen(time: number, offset: number, phase: number): number {
  const t = (time - offset - (phase * CYCLE) / 2) % CYCLE;
  return t < 0 ? t + CYCLE : t;
}

export function signalState(time: number, offset: number, phase: number): Light {
  const t = sinceGreen(time, offset, phase);
  return t < GREEN_TIME ? GREEN : t < GREEN_TIME + AMBER_TIME ? AMBER : RED;
}

/** The pedestrian light of a crossing that stops the cars of this group. */
export function pedState(time: number, offset: number, phase: number): PedLight {
  const t = sinceGreen(time, offset, phase);
  return t < WALK_FROM || t >= WALK_TO ? DONT_WALK : t < BLINK_FROM ? WALK : BLINK;
}

/** Seconds the red has lasted; negative while it is not red. */
export const redFor = (time: number, offset: number, phase: number): number => sinceGreen(time, offset, phase) - GREEN_TIME - AMBER_TIME;

export const untilGreen = (time: number, offset: number, phase: number): number => CYCLE - sinceGreen(time, offset, phase);

const since = /* glsl */ `mod(time - offset - phase * ${(CYCLE / 2).toFixed(1)}, ${CYCLE.toFixed(1)})`;

export const SIGNAL_GLSL = /* glsl */ `
int signalState(float time, float offset, float phase) {
  float t = ${since};
  return t < ${GREEN_TIME.toFixed(1)} ? ${GREEN} : t < ${(GREEN_TIME + AMBER_TIME).toFixed(1)} ? ${AMBER} : ${RED};
}
int pedState(float time, float offset, float phase) {
  float t = ${since};
  return t < ${WALK_FROM.toFixed(1)} || t >= ${WALK_TO.toFixed(1)} ? ${DONT_WALK} : t < ${BLINK_FROM.toFixed(1)} ? ${WALK} : ${BLINK};
}
`;

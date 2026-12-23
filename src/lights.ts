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

/** Seconds since the group last turned green. */
function sinceGreen(time: number, offset: number, phase: number): number {
  const t = (time - offset - (phase * CYCLE) / 2) % CYCLE;
  return t < 0 ? t + CYCLE : t;
}

export function signalState(time: number, offset: number, phase: number): Light {
  const t = sinceGreen(time, offset, phase);
  return t < GREEN_TIME ? GREEN : t < GREEN_TIME + AMBER_TIME ? AMBER : RED;
}

/** Seconds the red has lasted; negative while it is not red. */
export const redFor = (time: number, offset: number, phase: number): number => sinceGreen(time, offset, phase) - GREEN_TIME - AMBER_TIME;

export const untilGreen = (time: number, offset: number, phase: number): number => CYCLE - sinceGreen(time, offset, phase);

export const SIGNAL_GLSL = /* glsl */ `
int signalState(float time, float offset, float phase) {
  float t = mod(time - offset - phase * ${(CYCLE / 2).toFixed(1)}, ${CYCLE.toFixed(1)});
  return t < ${GREEN_TIME.toFixed(1)} ? ${GREEN} : t < ${(GREEN_TIME + AMBER_TIME).toFixed(1)} ? ${AMBER} : ${RED};
}
`;

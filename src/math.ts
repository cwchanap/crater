export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 up to `from`, 1 from `to` and eased between, as GLSL's smoothstep. */
export const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** One number for the cell (i, j) of a grid over the ground, to file things under: i and j from -4096 to 4095. */
export const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

/** Frame-rate independent exponential approach of `current` towards `target`. */
export const damp = (current: number, target: number, rate: number, dt: number): number => lerp(current, target, 1 - Math.exp(-rate * dt));

/** Yaw 0 looks along -Z (north); positive yaw turns towards -X (west). */
export const forwardFromYaw = (yaw: number): [x: number, z: number] => [-Math.sin(yaw), -Math.cos(yaw)];

export const rightFromYaw = (yaw: number): [x: number, z: number] => [Math.cos(yaw), -Math.sin(yaw)];

export const yawFromDirection = (x: number, z: number): number => Math.atan2(-x, -z);

/** Shortest signed rotation taking `from` to `to`, in (-PI, PI]. */
export const angleDelta = (from: number, to: number): number => {
  const d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) return d - Math.PI * 2;
  if (d <= -Math.PI) return d + Math.PI * 2;
  return d;
};

/** Small deterministic PRNG so crowds and decoration are repeatable. */
export const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** m from (x, z) to the line from a to b. */
export function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Whether a point lies inside a polygon stored as alternating x and z coordinates. */
export function inRing(ring: readonly number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const zi = ring[i + 1];
    const zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) inside = !inside;
  }
  return inside;
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { framing, isSight, sightline, Sightseeing, subjectOf, type Visitor } from '../src/sightseeing';
import type { Landmark } from '../src/world';

/** North is -z, which is yaw 0. The tower is seen from 50 m south of it. */
const tower = { id: 'tower', x: 0, z: -50, spawn: [0, 0, 0], height: 100 } as unknown as Landmark;
const hall = { ...tower, id: 'hall', x: 200, spawn: [200, 0, 0], sheet: 3 } as Landmark;
const south: Visitor = { x: 0, z: 0, sheet: null, yaw: 0, pitch: -0.06 };

describe('a sight', () => {
  it('is any landmark that is no entrance of a station', () => {
    const ids = ['tower', 'jy05', 'm09', 'hachiko_gate', 'east_exit', 'hachiko'];
    expect(ids.filter((id) => isSight({ id, nameJa: '' }))).toEqual(['tower', 'hachiko']);
    const names = ['東京駅 丸の内口', '大塚駅', '早稲田停留場', '旧中川・川の駅', '東京貨物ターミナル駅'];
    expect(names.filter((nameJa) => isSight({ id: '', nameJa }))).toEqual(['東京駅 丸の内口', '旧中川・川の駅', '東京貨物ターミナル駅']);
  });

  it('is where one looks on arriving, which may be further off than its pin', () => {
    expect(subjectOf(tower)).toEqual({ x: 0, z: -50, distance: 50 });
    expect(subjectOf({ ...tower, viewDistance: 80 })).toEqual({ x: 0, z: -80, distance: 80 });
  });
});

describe('a photo is taken', () => {
  /** m that one sees from a place towards the middle of the sight. */
  const clear = vi.fn<(from: { z: number }) => number>();
  let seen: Set<string>;
  let sightseeing: Sightseeing;
  beforeEach(() => {
    clear.mockReset().mockReturnValue(Infinity);
    seen = new Set();
    sightseeing = new Sightseeing([tower, hall], (id) => seen.has(id), clear);
  });
  /** What there is a photo of after a second there. */
  const after = (at: Partial<Visitor>, seconds = 1): string | undefined => {
    for (let t = 0; t < seconds; t += 0.05) {
      const sight = sightseeing.update(0.05, { ...south, ...at });
      if (sight) return sight.id;
    }
  };

  it('of a sight the player has looked at for a moment', () => {
    expect(after({}, 0.3)).toBeUndefined();
    expect(after({})).toBe('tower');
  });

  it('not of one that was only passed by the eye', () => {
    after({}, 0.3);
    after({ yaw: 2 }, 0.1);
    expect(after({}, 0.3)).toBeUndefined();
  });

  it('not of one they had begun to look at before something else took their eyes', () => {
    after({}, 0.5);
    sightseeing.reset();
    expect(after({}, 0.3)).toBeUndefined();
    expect(after({})).toBe('tower');
  });

  it('from any side', () => {
    expect(after({ z: -100, yaw: Math.PI })).toBe('tower');
    expect(after({ x: -50, z: -50, yaw: -Math.PI / 2 + 0.2 })).toBe('tower');
  });

  it('not when looking elsewhere, or from too far', () => {
    expect(after({ yaw: 0.8 })).toBeUndefined();
    expect(after({ z: 40 })).toBeUndefined();
  });

  it('not when looking at the sky or at the pavement before it', () => {
    sightseeing = new Sightseeing([{ ...tower, height: 5 }], (id) => seen.has(id), clear);
    expect(after({ pitch: 0.7 })).toBeUndefined();
    expect(after({ pitch: -0.7 })).toBeUndefined();
    expect(after({ pitch: -0.3 })).toBe('tower');
  });

  it('when looking up at a tall one, or down at one underfoot', () => {
    expect(after({ pitch: 1.2 })).toBe('tower');
    expect(after({ z: -49, pitch: -0.9 })).toBe('tower');
  });

  it('of a tower that one arrives far from only there, or close by', () => {
    const far = { ...tower, id: 'far', z: -400 } as Landmark;
    sightseeing = new Sightseeing([far], (id) => seen.has(id), clear);
    expect(after({ x: 10 })).toBe('far');
    expect(after({ z: -100 })).toBeUndefined();
    expect(after({ z: -270 })).toBe('far');
  });

  it('not with something in between, unless from the place one is taken to', () => {
    clear.mockImplementation(({ z }) => (z === 0 ? Infinity : 20));
    expect(after({ z: -100, yaw: Math.PI })).toBeUndefined();
    expect(after({ x: 5 })).toBe('tower');
  });

  it('of something large as soon as its walls are all one sees', () => {
    // 20 m from where one arrives, and so 30 m from its middle
    clear.mockImplementation(({ z }) => (z === 0 ? 20 : 8));
    expect(after({ z: -88, yaw: Math.PI })).toBe('tower');
    expect(after({ z: -100, yaw: Math.PI })).toBeUndefined();
  });

  it('once', () => {
    seen.add('tower');
    expect(after({})).toBeUndefined();
  });

  it('only on the floor the sight is on', () => {
    expect(after({ x: 200 })).toBeUndefined();
    expect(after({ x: 200, sheet: 3 })).toBe('hall');
    expect(after({ sheet: 3 })).toBeUndefined();
  });
});

describe('how far one sees towards a sight', () => {
  const BOUNDS = { minX: -99, maxX: 99, minZ: -99, maxZ: 99 };
  /** A wall across the way, 10 m north of the player. */
  const wall = (height: number): CollisionWorld => new CollisionWorld([[height, -5, -11, 5, -11, 5, -10, -5, -10]], BOUNDS);
  const open = new CollisionWorld([], BOUNDS);
  const below = { ...tower, height: 3, sheet: 0 } as Landmark;
  const sees = (street: CollisionWorld, sheet: CollisionWorld, sight: Landmark): number =>
    sightline({ collisionOf: (at) => (at === null ? street : sheet), floor: (at) => (at === null ? 0 : -7) })(south, sight);

  it('is to the first wall of the street', () => {
    expect(sees(wall(20), open, tower)).toBeCloseTo(10);
    expect(sees(open, wall(-3), tower)).toBeCloseTo(50);
  });

  it('is to the first wall of its floor for one below ground', () => {
    expect(sees(open, wall(-3), below)).toBeCloseTo(10);
    expect(sees(wall(20), open, below)).toBeCloseTo(50);
  });
});

describe('the framing', () => {
  const degrees = (distance: number, height: number): [bottom: number, top: number] => {
    const { pitch, fov } = framing(distance, height);
    return [pitch - fov / 2, pitch + fov / 2].map((a) => (a * 180) / Math.PI) as [number, number];
  };

  it('has the top of what fits, and the player below', () => {
    for (const [distance, height] of [
      [50, 3],
      [50, 40],
      [170, 240],
    ]) {
      const [bottom, top] = degrees(distance, height);
      expect(top).toBeGreaterThan((Math.atan2(height, distance) * 180) / Math.PI);
      expect(bottom).toBeLessThan(-10);
      expect(top - bottom).toBeLessThan(85);
    }
  });

  it('looks no further up than that', () => {
    expect(degrees(5, 300)[1]).toBeLessThan(65);
  });
});

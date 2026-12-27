import { describe, expect, it } from 'vitest';
import { REACH, StoreRooms, toLocal, toWorld } from '../src/storeRooms';
import type { StoreKind, StoresData } from '../src/world';

const konbini: StoreKind = {
  size: [8, 6, 2.9],
  door: [1, 2.6],
  spots: [
    { id: 'drinks', kind: 'shelf', x: -1, z: -5, w: 0, d: 0 },
    { id: 'snacks', kind: 'shelf', x: 0.4, z: -5, w: 0, d: 0 },
    { id: 'till', kind: 'till', x: 3, z: -2, w: 0, d: 0 },
  ],
  labels: [],
};
/** A shop facing +z at the origin, one turned a quarter turn, so that its front faces +x, and a bigger one of another kind. */
const data: StoresData = {
  kinds: { konbini, donki: { ...konbini, size: [12, 11, 3.4], door: [-1, 1] } },
  sites: [
    { kind: 'konbini', name: 'facing south', x: 0, z: 0, yaw: 0 },
    { kind: 'konbini', name: 'facing east', x: 40, z: 10, yaw: Math.PI / 2 },
    { kind: 'donki', name: 'big', x: -40, z: 0, yaw: 0 },
  ],
};
const rooms = new StoreRooms(data);

describe("a store's own frame", () => {
  it('has +x to the right of someone looking in and +z out to the street, however the front is turned', () => {
    const [south, east] = data.sites;
    expect(toWorld(south, 2, -3)).toEqual([2, -3]);
    // looking west into the second one, north is on the right
    const [x, z] = toWorld(east, 2, -3);
    expect(x).toBeCloseTo(37);
    expect(z).toBeCloseTo(8);
    const [lx, lz] = toLocal(east, x, z);
    expect(lx).toBeCloseTo(2);
    expect(lz).toBeCloseTo(-3);
  });

  it('says whose room a point is in', () => {
    expect(rooms.at(0, -3)).toBe(0);
    expect(rooms.at(-3.9, -5.9)).toBe(0);
    expect(rooms.at(0, 0.2)).toBeNull();
    expect(rooms.at(4.2, -3)).toBeNull();
    expect(rooms.at(0, -6.2)).toBeNull();
    expect(rooms.at(37, 8)).toBe(1);
    expect(rooms.at(43, 10)).toBeNull();
    // as big as its kind is
    expect(rooms.at(-45, -10)).toBe(2);
    expect([0, 2].map((store) => rooms.height(store))).toEqual([2.9, 3.4]);
  });

  it('keeps someone on the threshold in until they are clearly out', () => {
    expect(rooms.occupied(1.8, 0.2, null)).toBeNull();
    expect(rooms.occupied(1.8, 0.2, 0)).toBe(0);
    expect(rooms.occupied(1.8, 0.5, 0)).toBeNull();
    expect(rooms.occupied(1.8, -0.1, null)).toBe(0);
  });

  it('measures the way to the door', () => {
    expect(rooms.doorDistance(0, 1.8, 2)).toBeCloseTo(2);
    expect(rooms.doorDistance(0, 4.8, -4)).toBeCloseTo(5);
    expect(rooms.doorstep(1.2, 0.5, 2)).toEqual({ store: 0, away: 0.5 });
    expect(rooms.doorstep(3.6, 0, 2)?.away).toBeCloseTo(1);
    expect(rooms.doorstep(-40, 1, 2)).toEqual({ store: 2, away: 1 });
    expect(rooms.doorstep(20, 20, 2)).toBeNull();
  });
});

describe('what is within reach', () => {
  const spot = (x: number, z: number, before: string | null = null): string | null =>
    rooms.spot(0, x, z, konbini.spots.find((s) => s.id === before) ?? null)?.id ?? null;

  it('is the nearest spot, if that is near enough', () => {
    expect(spot(-1, -4.2)).toBe('drinks');
    expect(spot(0.4, -4.2)).toBe('snacks');
    expect(spot(3, -2 + REACH - 0.01)).toBe('till');
    expect(spot(3, -2 + REACH + 0.01)).toBeNull();
    expect(spot(-3.5, -1)).toBeNull();
  });

  it('is measured from the whole length of a shelf', () => {
    const spots: StoreKind['spots'] = [{ id: 'drinks', kind: 'shelf', x: -1, z: -5, w: 4, d: 0 }];
    const long = new StoreRooms({ ...data, kinds: { ...data.kinds, konbini: { ...konbini, spots } } });
    const at = (x: number, z: number): string | null => long.spot(0, x, z, null)?.id ?? null;
    expect(at(-3, -5 + REACH - 0.01)).toBe('drinks');
    expect(at(1, -5 + REACH - 0.01)).toBe('drinks');
    expect(at(1 + REACH + 0.01, -5)).toBeNull();
    expect(at(-1, -5 + REACH + 0.01)).toBeNull();
  });

  it('is not given up for a hair either way', () => {
    // halfway between the two shelves, a step to either side does not change what is in hand
    expect(spot(-0.25, -5, 'drinks')).toBe('drinks');
    expect(spot(-0.35, -5, 'snacks')).toBe('snacks');
    expect(spot(-0.1, -5, 'drinks')).toBe('snacks');
    expect(spot(3, -2 + REACH + 0.1, 'till')).toBe('till');
    expect(spot(3, -2 + REACH + 0.2, 'till')).toBeNull();
  });

  it('is read in the frame of the store it is in', () => {
    const [x, z] = toWorld(data.sites[1], 3, -1.5);
    expect(rooms.spot(1, x, z, null)?.id).toBe('till');
  });

  it("is never one of the staff's own", () => {
    const spots: StoreKind['spots'] = [
      { id: 'pass', kind: 'crew', x: 0, z: -2, w: 0, d: 0 },
      { id: 'staff', kind: 'crew', x: 0, z: -3, w: 0, d: 0 },
      { id: 'machine', kind: 'ticket', x: 0, z: -3.8, w: 0, d: 0 },
    ];
    const diner = new StoreRooms({ ...data, kinds: { ...data.kinds, konbini: { ...konbini, spots } } });
    expect(diner.spot(0, 0, -2, null)).toBeNull();
    expect(diner.spot(0, 0, -3, null)?.id).toBe('machine');
  });
});

import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { Consist, fromCar, Track } from '../src/consist';
import { goesOut, Ticket } from '../src/fare';
import { Places, type Spot } from '../src/places';
import { withRailway } from '../src/railway';
import { addEast, guides, pairs } from './eastern';
import { fixtureWorld } from './world.fixture';

const world = await fixtureWorld();
const { data, polygons, railway: rail } = world;
const city = new CollisionWorld(polygons, addEast(data, polygons, rail));
const [down, up] = rail.tracks.filter((track) => track.line?.code === 'KK');
const { station, raised } = withRailway(world.station, rail);
const base = raised.from;
const places = new Places(city, station, undefined, undefined, data.boards, raised);
const terminal3 = station.sheets.findIndex((sheet) => sheet.id === 'terminal3');
const TRAIN = down.train!;
/** The line in its own guide, and where its floors begin among all. */
const own = guides['keikyu/haneda'].railway!;
const sheets = rail.sheets.indexOf(own.sheets[0]);

/** Walks from `from` to each point in turn, and says where that led. */
function stroll(from: Spot, ...points: { x: number; z: number }[]): Spot {
  return points.reduce<Spot>((at, p) => places.move(at, p.x - at.x, p.z - at.z, 0.35), from);
}

describe('the Keikyu Line', () => {
  it('has its own name, colour and train beside the Yamanote Line', () => {
    for (const track of [down, up]) {
      expect(track.line).toEqual({ code: 'KK', name: 'Keikyu Line', nameJa: '京急線', color: '#33c2e4' });
      expect(track.stops).toHaveLength(3);
      expect(track.heights).toHaveLength(track.points.length / 2);
    }
    expect(TRAIN).not.toEqual(rail.train);
    expect(down.stops.map((s) => rail.stations[s.station].code)).toEqual(['KK01', 'KK11', 'KK16']);
    expect(up.stops.map((s) => rail.stations[s.station].code)).toEqual(['KK16', 'KK11', 'KK01']);
  });

  it('runs over the streets as far as Kamata and under them to the airport, no steeper than trains climb', () => {
    for (const { points, heights, stops } of [down, up]) {
      const track = new Track(points, heights);
      const levels = stops.map((s) => track.car(s.s).y);
      const expected = [6.16, 6.16, -8.42];
      levels.forEach((y, i) => expect(y).toBeCloseTo(stops[0].station < stops[1].station ? expected[i] : expected[2 - i], 1));
      const [first, last] = [stops[0].s, stops.at(-1)!.s];
      for (let s = first; s < last; s += 20) expect(Math.abs(track.car(s).climb), String(s)).toBeLessThan(0.075);
    }
  });

  it('has a way from the street through the gates to every door of the train, and back', () => {
    const consist = new Consist(TRAIN);
    for (const { points, heights, stops } of [down, up]) {
      const track = new Track(points, heights);
      for (const stop of stops) {
        const name = rail.stations[stop.station].name + ' ' + stop.platform;
        const sheet = base + stop.sheet;
        const foot = pairs(own.feet[stop.sheet - sheets]);
        const middle = { x: (foot[0].x + foot[3].x) / 2, z: (foot[0].z + foot[3].z) / 2 };
        const { out } = rail.gates.find((g) => g.station === stop.station)!;
        const [dx, dz] = out;
        const there = places.move({ x: middle.x + dx, z: middle.z + dz, sheet: null }, -dx * 30, -dz * 30, 0.35);
        const level = stop.station === down.stops[2].station ? -7.29 : 7.29;
        expect([there.sheet, places.floor(sheet, there.x, there.z)], name).toEqual([sheet, level]);
        for (const door of consist.doors) {
          const at = consist.middle(door.car);
          const [x, z] = fromCar(track.car(stop.s + at), at, stop.doors * (TRAIN.width / 2 + 0.65), door.z);
          expect(places.sheets[sheet].floorAt(x, z), name).toBeCloseTo(level);
          expect(places.sheets[sheet].collision.isClear(x, z, 0.35, level), name).toBe(true);
        }
      }
    }
  });

  it('lets the camera look over the tracks under Terminal 3, but not through the walls there', () => {
    for (const { points, heights, stops } of [down, up]) {
      const track = new Track(points, heights);
      const stop = stops.find((s) => rail.stations[s.station].code === 'KK16')!;
      // a little way from where the middle of a train stops, and so clear of the stairs
      const here = track.car(stop.s + 10);
      const across = (metres: number) => fromCar(here, 0, stop.doors * metres, 0);
      const [x, z] = across(TRAIN.width / 2 + 0.65);
      const y = places.floor(base + stop.sheet, x, z);
      const view = places.surroundings(base + stop.sheet, { x, z }, y);
      const free = ([bx, bz]: readonly number[]) => view.raycast(x, y + 1.45, z, bx, y + 1.45, bz);
      expect(free(across(0)), stop.platform).toBe(1);
      expect(free(across(8)), stop.platform).toBeLessThan(1);
    }
  });

  it('charges its own IC fares at the gate', () => {
    const [shinagawa, kamataStation, airport] = down.stops.map((s) => s.station);
    expect(rail.fares[shinagawa][kamataStation]).toBe(228);
    expect(rail.fares[shinagawa][airport]).toBe(327);
    expect(rail.fares[airport][kamataStation]).toBe(230);
    const gate = rail.gates.find((g) => g.station === airport)!;
    const [ax, az, bx, bz] = gate.line;
    const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
    const [ox, oz] = gate.out;
    const ticket = new Ticket(rail.fares);
    ticket.board(shinagawa);
    expect(goesOut(gate, { x: x - ox, z: z - oz }, { x: x + ox, z: z + oz })).toBe(true);
    expect(ticket.leave(airport)).toEqual({ from: shinagawa, yen: 327 });
  });
});

describe('Terminal 3', () => {
  it('has a way up from the hall to the lane and out onto the deck, and back down', () => {
    const foot = pairs(own.feet.at(-1)!);
    expect(foot).toHaveLength(4);
    // its own axes: along the front, and in towards the aircraft
    const at = (s: number, d: number) => ({ x: 6070 + 0.5 * s + 0.8660254 * d, z: 16025 + 0.8660254 * s - 0.5 * d });
    const up = stroll({ ...at(40, 50), sheet: null }, at(50, 54), at(84, 54), at(103, 60), at(103, 80), at(103, 146));
    expect(up.sheet).toBe(terminal3);
    expect(places.floor(terminal3, up.x, up.z)).toBeCloseTo(12);
    // the railing holds
    const edge = stroll(up, at(103, 170));
    expect(Math.hypot(edge.x - at(103, 150).x, edge.z - at(103, 150).z)).toBeLessThan(1);
    const hall = stroll(edge, at(103, 80), at(103, 60), at(84, 54), at(50, 54), at(40, 50));
    expect(hall.sheet).toBeNull();
  });
});

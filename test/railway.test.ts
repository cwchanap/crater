import { Texture } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { FLIGHT, foot, INNER, NORTH, OTHER, OUTER, SOUTH } from '../e2e/fixtureRailway';
import { CEILING } from '../src/aboard';
import { CollisionWorld } from '../src/collision';
import type { Words } from '../src/notices';
import { Places } from '../src/places';
import { Player, type MoveIntent } from '../src/player';
import { Railway, withRailway } from '../src/railway';
import { createSharedUniforms } from '../src/shading';
import { DWELL } from '../src/timetable';
import type { World } from '../src/world';
import { fixtureWorld } from './world.fixture';

const still: MoveIntent = { x: 0, y: 0, run: false, jump: false };
const forward: MoveIntent = { ...still, y: 1 };
const DT = 1 / 60;

let world: World;
let places: Places;
/** The floor of a car. */
let floor: number;
beforeAll(async () => {
  world = await fixtureWorld();
  floor = world.railway.rail + world.railway.train.floor;
  const line = withRailway(world.station, world.railway);
  places = new Places(new CollisionWorld(world.polygons, world.data.bounds), line.station, undefined, undefined, [], line.raised);
});

/** A player on the line, run frame by frame as main.ts does it. */
function walk(purse = 1000, data = world.railway) {
  const player = new Player(world.character.clone(), createSharedUniforms(new Texture(), world.data.bounds));
  const told: Words[] = [];
  const paid: number[] = [];
  const passed: [station: number, way: 'in' | 'out'][] = [];
  const says = {
    pay: (yen: number) => {
      if (yen > purse) return false;
      paid.push(yen);
      return true;
    },
    tell: (words: Words) => told.push(words),
    passed: (station: number, way: 'in' | 'out') => passed.push([station, way]),
  };
  const base = world.station.sheets.length;
  const railway = new Railway(data, places, base, player, says);
  let elapsed = 0;
  let heading = 0;
  const run = (seconds: number, intent: MoveIntent = still, yaw?: number): void => {
    if (yaw !== undefined) heading = yaw;
    for (let frame = 0; frame < seconds / DT; frame++) {
      elapsed += DT;
      heading += railway.update(DT, elapsed);
      const steered = railway.steer(intent, heading, false);
      player.update(DT, steered.intent, steered.heading, steered.locked, places);
      railway.walked(steered.intent, steered.heading);
    }
  };
  /** Stands the player on the platform by a door, `seconds` after a train comes in there, and returns the way in. */
  const wait = (line: number, stop: number, seconds: number): number => {
    const at = railway.seek(line, stop, seconds, elapsed);
    player.teleport(at.x, at.z, at.yaw, places, at.sheet);
    return at.yaw;
  };
  const enter = (line = 0, stop = 0): void => {
    wait(line, stop, 4);
    expect(railway.enter(line, stop)).toBe(true);
  };
  return { player, railway, told, paid, passed, run, wait, enter, base };
}

describe('the platforms', () => {
  it('keep one off the tracks when no door is open there', () => {
    const { player, run, wait } = walk();
    const yaw = wait(0, 0, -12);
    run(3, forward, yaw);
    expect(player.sheet).not.toBeNull();
    expect(player.position.x).toBeGreaterThan(INNER + 1.5);
  });
});

describe('the place', () => {
  it('is the side of the platform whose track is the nearer, another line’s too', () => {
    const { player, railway, run, base } = walk();
    const stand = (x: number): unknown => {
      player.teleport(x, SOUTH, 0, places, base + 1);
      run(DT);
      return railway.place();
    };
    expect(stand(INNER - 2.4)).toEqual({ at: 'platform', line: 0, station: 1, platform: '3' });
    const sea = { platform: '5', name: 'for the Sea', nameJa: '別線 海方面', code: 'JC05', color: '#a82030' };
    expect(stand(OTHER + 2.4)).toEqual({ at: 'other', station: 1, ...sea });
  });

  it('is a gate only on the level it is on', () => {
    const below = { ...world.railway.gates[0], en: 'Below', below: true };
    const railway = { ...world.railway, gates: [below] };
    const { player, railway: line, run } = walk(1000, railway);
    const [x0, z0, x1] = below.line;
    player.teleport((x0 + x1) / 2, z0 - 3, 0, places);
    run(DT);
    expect(line.place()).toBeNull();
    // nor is anything paid there by who walks out over it
    line.ticket.board(1);
    player.teleport((x0 + x1) / 2, z0 + 0.5, 0, places);
    run(1, forward, 0);
    expect(player.position.z).toBeLessThan(z0);
    expect(line.ticket.from).toBe(1);
  });
});

describe('a gate', () => {
  it('tells of each time it is walked through, and which way', () => {
    const { player, run, passed, base } = walk();
    // down the flight and out, then round and back in
    player.teleport(INNER - 3.575, SOUTH - 112, 0, places, base + 1);
    run(14, forward, 0);
    expect(passed).toEqual([[1, 'out']]);
    run(14, forward, Math.PI);
    expect(passed).toEqual([
      [1, 'out'],
      [1, 'in'],
    ]);
  });
});

describe('getting on', () => {
  it('is by walking through an open door of the train standing there', () => {
    const { player, railway, run, wait } = walk();
    const yaw = wait(0, 0, 4);
    run(2, forward, yaw);
    expect(railway.aboard).not.toBeNull();
    expect(player.sheet).toBeNull();
    expect(railway.ticket.from).toBe(0);
    expect(railway.place()).toMatchObject({ at: 'aboard', line: 0, station: 0, state: 'now', side: -1, done: 0 });
    expect(player.position.y).toBeCloseTo(floor, 1);
  });

  it('is not for one who walks along past the door, or away from it', () => {
    const { railway, run, wait } = walk();
    const yaw = wait(0, 0, 4);
    run(1, forward, yaw + Math.PI);
    expect(railway.aboard).toBeNull();
  });

  it('is not at the last stop, where one is told once which platform to board at', () => {
    const { railway, run, wait, told } = walk();
    const yaw = wait(0, 1, 4);
    run(2, forward, yaw);
    expect(railway.aboard).toBeNull();
    const [here, there] = [world.railway.tracks[0].stops[1], world.railway.tracks[1].stops[0]].map((stop) => stop.platform);
    expect(told.map(([, en]) => en)).toEqual([`Platform ${here} is for arrivals only: board at platform ${there}`]);
    // and again at the other end, though it is a train of the same number
    run(2, forward, wait(1, 1, 4));
    expect(told).toHaveLength(2);
  });

  it('and off again is by the same doors', () => {
    const { player, railway, run, wait } = walk();
    const yaw = wait(0, 0, 3);
    run(2, forward, yaw);
    expect(railway.aboard).not.toBeNull();
    run(3, forward, yaw + Math.PI);
    expect(railway.aboard).toBeNull();
    expect(player.sheet).not.toBeNull();
    expect(railway.ticket.from).toBe(0);
  });

  it('is off again at once for one who goes along the outside of the car', () => {
    const { player, railway, run, wait } = walk();
    const yaw = wait(0, 0, 3);
    while (!railway.aboard) run(DT, forward, yaw);
    // along the train, past the edge of the doorway
    run(2, forward, yaw + Math.PI / 2);
    expect(railway.aboard).toBeNull();
    expect(player.sheet).not.toBeNull();
  });

  it('leaves nobody hanging outside when the doors shut on the doorstep', () => {
    for (let before = 0; before < 3; before += 0.1) {
      const { player, railway, run, wait } = walk();
      const yaw = wait(0, 0, DWELL - 5 + before);
      // a step in, and no more
      for (let i = 0; i < 60 && !railway.aboard; i++) run(DT, forward, yaw);
      run(8);
      if (railway.aboard) expect(Math.abs(railway.aboard.at.x)).toBeLessThan(railway.lines[0].consist.side);
      else expect(player.position.x).toBeGreaterThan(INNER + 1.5);
    }
  });
});

describe('a ride', () => {
  it('carries one along, tells where it is, and puts one down at the end of the line', () => {
    const { player, railway, told, run, enter, base } = walk();
    enter();
    const states: string[] = [];
    let furthest = 0;
    for (let s = 0; s < 120 && railway.aboard; s++) {
      run(1);
      const place = railway.place();
      if (place?.at !== 'aboard') break;
      if (states.at(-1) !== place.state) states.push(place.state);
      expect(place.done).toBeGreaterThanOrEqual(furthest);
      furthest = place.done;
      // on the track all the way, and on the floor of the car
      expect(Math.abs(player.position.x - INNER)).toBeLessThan(2);
    }
    expect(states).toEqual(['now', 'next', 'arriving', 'now']);
    expect(furthest).toBe(1);
    expect(railway.aboard).toBeNull();
    expect(player.sheet).toBe(base + 1);
    expect(player.position.x).toBeLessThan(INNER - 1.5);
    expect(Math.abs(player.position.z - SOUTH)).toBeLessThan(110);
    expect(told).toHaveLength(1);
    expect(told[0][1]).toMatch('End of the line');
  });

  it('has a platform to get off at all the way: this one until it leaves, and then the next', () => {
    const { railway, run, enter, base } = walk();
    expect(railway.nextPlatform).toBeNull();
    enter();
    const sheets: number[] = [];
    for (let s = 0; s < 120 && railway.aboard; s++) {
      const { x, z, sheet } = railway.nextPlatform!;
      // findFree gives back what it got where there is no floor at all
      expect(places.sheets[sheet].floorAt(x, z)).not.toBeNull();
      expect(places.findFree(x, z, sheet, 0.35)).toEqual({ x, z, sheet });
      if (sheets.at(-1) !== sheet) sheets.push(sheet);
      run(1);
    }
    expect(sheets).toEqual([base, base + 1]);
    expect(railway.nextPlatform).toBeNull();
  });

  it('puts one down even who sat down and would not get up', () => {
    const { railway, run, enter, base, player } = walk();
    enter();
    const seat = railway.lines[0].consist.seats.findIndex((s) => s.car === railway.aboard!.car);
    player.sit(railway.aboard!.sit(seat).yaw);
    run(100);
    expect(railway.aboard).toBeNull();
    expect(player.seated).toBe(false);
    expect(player.sheet).toBe(base + 1);
    expect(player.position.x).toBeLessThan(INNER - 1.5);
  });

  it('puts one down on the platform, not on the track, who did not get out in time', () => {
    const { player, railway, run, enter, base } = walk();
    enter();
    railway.aboard!.at.x = 0.6;
    railway.seek(0, 1, DWELL - 1, 0);
    railway.update(DT, 0);
    expect(railway.aboard).toBeNull();
    expect(player.sheet).toBe(base + 1);
    expect(player.position.x).toBeLessThan(INNER - 1.5);
    run(DT);
    expect(player.position.y).toBeCloseTo(floor, 1);
  });

  it('puts one down on the platform when the clock has run on past the end of the ride', () => {
    // the train on its way out, and gone altogether
    for (const late of [5, 3000]) {
      const { player, railway, run, enter, base } = walk();
      enter();
      run(DT);
      railway.seek(0, 1, DWELL + late, 0);
      railway.update(DT, 0);
      expect(railway.aboard).toBeNull();
      expect(player.sheet).toBe(base + 1);
      expect(player.position.x).toBeLessThan(INNER - 1.5);
      expect(Math.abs(player.position.z - SOUTH)).toBeLessThan(110);
      run(DT);
      expect(player.position.y).toBeCloseTo(floor, 1);
    }
  });

  it('is paid for on walking out of another station', () => {
    const { player, railway, paid, told, run, enter, base } = walk();
    enter();
    run(100);
    // down the flight and out through the gate
    player.teleport(INNER - 3.575, SOUTH - 112, 0, places, base + 1);
    run(14, forward, 0);
    expect(player.position.z).toBeLessThan(foot({ s: SOUTH }) + 1.5);
    expect(paid).toEqual([155]);
    expect(told.at(-1)).toEqual(['¥155 いただきました', 'Paid ¥155, Test Upper to Test Lower']);
    expect(railway.ticket.from).toBeNull();
  });

  it('is let go when the purse is short', () => {
    const { player, paid, told, run, enter, base } = walk(100);
    enter();
    run(100);
    player.teleport(INNER - 3.575, SOUTH - 112, 0, places, base + 1);
    run(14, forward, 0);
    expect(paid).toEqual([]);
    expect(told.at(-1)?.[1]).toMatch('Not enough');
    expect(player.position.z).toBeLessThan(SOUTH - 115 - FLIGHT + 1.5);
  });

  it('costs nothing for one who goes out where they got on', () => {
    const { player, paid, run, wait, base } = walk();
    const yaw = wait(0, 0, 3);
    run(2, forward, yaw);
    run(3, forward, yaw + Math.PI);
    player.teleport(70, NORTH - 112, 0, places, base);
    run(14, forward, 0);
    expect(paid).toEqual([]);
  });

  it('is off when one is taken away from the line', () => {
    const { player, railway, run, enter } = walk();
    enter();
    run(1);
    railway.leave();
    player.teleport(0, 0, 0, places);
    expect(railway.aboard).toBeNull();
    expect(railway.ticket.from).toBeNull();
    expect(railway.place()).toBeNull();
    expect(railway.prompt).toBeNull();
    expect(railway.use()).toBe(false);
  });
});

describe('facing', () => {
  it('goes another way at once in the car too, and stays that way', () => {
    const { player, run, enter } = walk();
    enter();
    run(0.5, forward);
    player.faceView();
    run(DT, still, 1);
    expect(player.yaw).toBeCloseTo(1);
    run(0.5);
    expect(player.yaw).toBeCloseTo(1);
  });
});

describe('a seat', () => {
  it('is offered from beside it, taken, and left by moving', () => {
    const { player, railway, run, enter } = walk();
    enter();
    const aboard = railway.aboard!;
    expect(railway.prompt).toBeNull();
    expect(railway.use()).toBe(false);
    // beside each seat of this car in turn until a free one is offered
    let offered: number | null = null;
    for (const seat of railway.lines[0].consist.seats.filter((s) => s.car === aboard.car)) {
      aboard.at.x = seat.x * 0.4;
      aboard.at.z = seat.z;
      offered = aboard.seatInReach();
      if (offered !== null) break;
    }
    expect(offered).not.toBeNull();
    expect(railway.prompt).toEqual(['座る', 'Sit down']);
    expect(railway.use()).toBe(true);
    run(1);
    expect(player.seated).toBe(true);
    expect(aboard.shifting).toBe(false);
    expect(Math.abs(aboard.at.x)).toBeCloseTo(Math.abs(railway.lines[0].consist.seats[offered!].x));
    expect(railway.prompt).toEqual(['立つ', 'Stand up']);
    expect(railway.use()).toBe(true);
    run(1);
    expect(player.seated).toBe(false);
    expect(aboard.shifting).toBe(false);
    expect(railway.use()).toBe(true);
    // the keys get one up too, and away
    const from = aboard.at.z;
    run(2, forward, 0);
    expect(player.seated).toBe(false);
    expect(aboard.seat).toBeNull();
    expect(Math.abs(aboard.at.z - from)).toBeGreaterThan(1);
  });
});

describe('inside a car', () => {
  it('holds one in by its walls, and nobody is shut into a doorway', () => {
    const { railway, run, enter } = walk();
    enter(0, 0);
    const aboard = railway.aboard!;
    const door = railway.lines[0].consist.doors.filter((d) => d.car === aboard.car)[0];
    aboard.at.x = -railway.lines[0].consist.side;
    aboard.at.z = door.z;
    // the doors shut some 17 s after they opened
    run(20);
    expect(Math.abs(aboard.at.x)).toBeLessThanOrEqual(railway.lines[0].consist.side - 0.25);
    expect(aboard.headroom).toBe(CEILING);
    expect(aboard.open).toBe(0);
  });

  it('turns with the train', () => {
    const { railway, run, enter } = walk();
    enter();
    const before = railway.aboard!.yaw;
    run(10);
    // the fixture's line is straight
    expect(railway.aboard!.yaw).toBeCloseTo(before);
  });
});

describe('seeing', () => {
  it('is not through a train', () => {
    const { railway, wait } = walk();
    wait(0, 0, 5);
    const y = floor + 1.5;
    expect(railway.raycast(INNER - 5, y, NORTH, INNER + 5, y, NORTH)).toBeCloseTo((5 - 1.475) / 10, 2);
    expect(railway.raycast(INNER - 5, 20, NORTH, INNER + 5, 20, NORTH)).toBe(1);
    expect(railway.raycast(OUTER + 5, y, NORTH, OUTER + 8, y, NORTH)).toBe(1);
    expect(railway.raycast(INNER, y, NORTH - 300, INNER, y, NORTH + 300)).toBeLessThan(1);
  });

  it('comes in close behind one at an open door', () => {
    const { player, railway, wait, run } = walk();
    const around = { ...places.surroundings(null, { x: 0, z: 0 }, 0), raycast: () => 1, reach: 9, shoulder: 1 };
    wait(0, 0, 4);
    run(0.1);
    const view = railway.platformView(around);
    expect(view.reach).toBeLessThan(around.reach);
    expect(view.shoulder).toBeLessThan(1);
    // not behind one who walks along past it
    player.yaw += Math.PI / 2;
    expect(railway.platformView(around).reach).toBeCloseTo(9);
    player.teleport(70, NORTH + 60, 0, places, player.sheet);
    expect(railway.platformView(around).reach).toBeCloseTo(9);
  });

  it('stays where it is over a train that stands under the floor', () => {
    const { player, railway, wait, run } = walk();
    const around = { ...places.surroundings(null, { x: 0, z: 0 }, 0), raycast: () => 1, reach: 9, shoulder: 1 };
    wait(0, 0, 4);
    run(0.1);
    expect(railway.platformView(around).reach).toBeLessThan(9);
    player.sheet!++;
    expect(railway.platformView(around)).toMatchObject({ reach: 9, shoulder: 1 });
  });

  it('comes in by degrees as the doors open', () => {
    const { railway, wait, run } = walk();
    const around = { ...places.surroundings(null, { x: 0, z: 0 }, 0), raycast: () => 1, reach: 9, shoulder: 1 };
    wait(0, 0, 0);
    let before = 1;
    for (let i = 0; i < 4 / DT; i++) {
      run(DT);
      const { shoulder } = railway.platformView(around);
      expect(before - shoulder).toBeLessThan(0.1);
      before = shoulder;
    }
    expect(before).toBeLessThan(0.8);
  });
});

describe('what there is to tell', () => {
  it('names the platform one stands on and the gate one is at', () => {
    const { player, railway, base } = walk();
    player.teleport(70, NORTH, 0, places, base);
    expect(railway.place()).toMatchObject({ at: 'platform', station: 0 });
    player.teleport(70, NORTH - 115 - FLIGHT + 2.5, 0, places, base);
    expect(railway.place()).toMatchObject({ at: 'gate', station: 0, en: 'Test Gate' });
    player.teleport(0, 0, 0, places);
    expect(railway.place()).toBeNull();
  });

  it('has its trains and its state for tests', () => {
    const { railway, enter } = walk();
    enter();
    expect(railway.trains().length).toBeGreaterThan(1);
    expect(railway.stats()).toMatchObject({ from: 0 });
  });
});

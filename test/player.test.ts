import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
  type MeshLambertMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/collision';
import { angleDelta } from '../src/math';
import { Places } from '../src/places';
import { hinge, Player, PLAYER_RADIUS, reach, type MoveIntent } from '../src/player';
import { Ride } from '../src/ride';
import { createSharedUniforms } from '../src/shading';
import type { StationData } from '../src/world';
import { compile } from './shader.fixture';
import { bounds, HALL_FLOOR, station, street as stairStreet } from './station.fixture';

/** A leg hanging from the hip: a vertex above the knee, one well below it, both facing forwards. */
function leg(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.2, 0, 0, -0.8, 0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 3));
  return geometry;
}

describe('knees and elbows', () => {
  it('folds only what hangs below the joint, backwards for a positive angle', () => {
    const geometry = leg();
    hinge(geometry, -0.4)(Math.PI / 2);
    const position = geometry.getAttribute('position');
    expect([position.getY(0), position.getZ(0)]).toEqual([expect.closeTo(-0.2), expect.closeTo(0)]);
    expect([position.getY(1), position.getZ(1)]).toEqual([expect.closeTo(-0.4), expect.closeTo(-0.4)]);
    expect(geometry.getAttribute('normal').getY(1)).toBeCloseTo(-1);
  });

  it('bends from the rest pose every time', () => {
    const geometry = leg();
    const bend = hinge(geometry, -0.4);
    bend(1);
    bend(0);
    expect(geometry.getAttribute('position').getY(1)).toBeCloseTo(-0.8);
    expect(geometry.getAttribute('position').getZ(1)).toBeCloseTo(0);
  });
});

/** The parts of character.glb, each a box hanging from its joint. */
function character(): Group {
  const part = (name: string, y: number, length: number): Mesh => {
    const mesh = new Mesh(new BoxGeometry(0.16, length, 0.16, 1, 4, 1).translate(0, -length / 2, 0), new MeshStandardMaterial());
    mesh.name = name;
    mesh.position.y = y;
    return mesh;
  };
  return new Group().add(
    part('body', 1.45, 0.55),
    part('head', 1.75, 0.25),
    part('arm_l', 1.39, 0.55),
    part('arm_r', 1.39, 0.55),
    part('leg_l', 0.9, 0.9),
    part('leg_r', 0.9, 0.9),
  );
}

const uniforms = createSharedUniforms(new Texture(), bounds);
const nothing: StationData = { sheets: [], holes: [], walks: [], signs: [], areas: [] };
/** A building whose south face is the line z = -10. */
const town = new Places(new CollisionWorld([[10, -20, -20, 20, -20, 20, -10, -20, -10]], bounds), nothing);
const still: MoveIntent = { x: 0, y: 0, run: false, jump: false };
const DT = 1 / 60;

function walker(places = town) {
  const model = character();
  const player = new Player(model, uniforms);
  player.teleport(0, 0, 0, places);
  const run = (seconds: number, intent: Partial<MoveIntent> = {}, heading = 0, locked = false): void => {
    for (let frame = 0; frame < seconds / DT; frame++) player.update(DT, { ...still, ...intent }, heading, locked, places);
  };
  const part = (name: string): Mesh => model.getObjectByName(name) as Mesh;
  return { player, model, run, part };
}

describe('the character', () => {
  it('needs every part of its model, and wears one material that casts shadows', () => {
    const model = character();
    model.remove(model.getObjectByName('head')!);
    expect(() => new Player(model, uniforms)).toThrow('character.glb has no node "head"');
    const { model: whole, part } = walker();
    const meshes = whole.children as Mesh[];
    expect(meshes.every((m) => m.castShadow && m.material === part('body').material)).toBe(true);
  });

  it('is put down clear of walls, facing as told', () => {
    const { player } = walker();
    player.teleport(5, -10.1, 1, town);
    expect(player.position.z).toBeCloseTo(-10 + PLAYER_RADIUS);
    expect([player.yaw, player.speed, player.sheet, player.ground]).toEqual([1, 0, null, 0]);
    expect(player.object.position.equals(player.position)).toBe(true);
    // the model looks along +Z
    expect(player.object.rotation.y).toBeCloseTo(1 + Math.PI);
  });

  it('carries a crate before them with both hands', () => {
    const { player, run, part } = walker();
    run(0.5);
    const [idle] = [part('arm_l').rotation.x];
    expect(player.carrying).toBe(false);
    player.carrying = true;
    run(0.5, { y: 1 });
    expect([player.carrying, part('arm_l').rotation.x < idle - 0.2]).toEqual([true, true]);
    expect(part('arm_l').rotation.x).toBeCloseTo(part('arm_r').rotation.x);
    player.carrying = false;
    run(1);
    expect(part('arm_l').rotation.x).toBeCloseTo(idle, 1);
  });

  it('walks where the keys point, seen from the camera, at walking or running pace', () => {
    const { player, run } = walker();
    run(2, { y: 1 });
    expect(player.speed).toBeCloseTo(3.5, 1);
    expect(player.position.z).toBeLessThan(-5);
    expect(player.position.x).toBeCloseTo(0);
    // camera turned to face west: forwards is -X
    player.teleport(0, 0, 0, town);
    run(2, { y: 1, run: true }, Math.PI / 2);
    expect(player.speed).toBeCloseTo(8, 1);
    expect(player.position.x).toBeLessThan(-10);
    // two keys at once are no faster
    player.teleport(0, 5, 0, town);
    run(2, { x: 1, y: -1 });
    expect(player.speed).toBeCloseTo(3.5, 1);
    expect(player.position.x).toBeGreaterThan(3);
    run(1);
    expect(player.speed).toBeLessThan(0.01);
  });

  it('turns to face the way it goes under a free camera', () => {
    const { player, run } = walker();
    run(1, { x: 1 });
    // east
    expect(player.yaw).toBeCloseTo(-Math.PI / 2, 2);
    run(1, { y: -1 });
    expect(Math.abs(angleDelta(player.yaw, Math.PI))).toBeLessThan(0.01);
    // and stays that way while the camera circles
    const { yaw } = player;
    run(0.5, {}, 2);
    expect(player.yaw).toBeCloseTo(yaw, 3);
  });

  it('turns its back to the camera once that is locked, not in one jump', () => {
    const { player, run } = walker();
    run(1, { x: 1 }, 0.4);
    const off = player.yaw - 0.4;
    run(DT, {}, 0.4, true);
    expect(player.yaw - 0.4).toBeGreaterThan(off);
    expect(player.yaw - 0.4).toBeLessThan(off * 0.7);
    run(1, {}, 0.4, true);
    expect(player.yaw).toBeCloseTo(0.4, 3);
  });

  it('faces the way it goes under a locked camera too', () => {
    const { player, run } = walker();
    const view = 0.4;
    player.teleport(0, 0, view, town);
    for (const [intent, turned] of [
      [{ y: 1 }, 0],
      [{ x: 1 }, -Math.PI / 2],
      [{ x: -1 }, Math.PI / 2],
      [{ y: -1 }, Math.PI],
      [{ x: 1, y: 1 }, -Math.PI / 4],
      [{ x: -1, y: -1 }, (Math.PI * 3) / 4],
    ] as const) {
      const { x, z } = player.position;
      run(1, intent, view, true);
      expect(angleDelta(view + turned, player.yaw)).toBeCloseTo(0, 3);
      expect(angleDelta(player.object.rotation.y, player.yaw + Math.PI)).toBeCloseTo(0);
      // and that is the way it went
      const went = Math.atan2(x - player.position.x, z - player.position.z);
      expect(Math.abs(angleDelta(went, player.yaw))).toBeLessThan(0.35);
    }
  });

  it('turns bit by bit, and stands the way it went until a locked camera turns', () => {
    const { player, run } = walker();
    run(DT, { x: -1 }, 0, true);
    expect(player.yaw).toBeGreaterThan(0.1);
    expect(player.yaw).toBeLessThan(0.6);
    run(1, { x: -1 }, 0, true);
    run(1, {}, 0, true);
    expect(player.yaw).toBeCloseTo(Math.PI / 2, 3);
    run(1, {}, -0.3, true);
    expect(player.yaw).toBeCloseTo(-0.3, 3);
  });

  it('turns along with a locked camera, whichever way it walks', () => {
    const { player, run } = walker();
    for (const [intent, turned] of [
      [{ y: 1 }, 0],
      [{ x: -1 }, Math.PI / 2],
    ] as const) {
      run(1, intent, 0, true);
      run(DT, intent, 0.5, true);
      expect(player.yaw).toBeCloseTo(0.5 + turned, 3);
    }
  });

  it('turns from where it faces, not in one jump, after a seat or being put elsewhere', () => {
    const { player, run } = walker();
    const most = 0.8;
    // up from a seat that faces away from where the camera looks
    run(0.5, {}, 0, true);
    player.rest(0, 0, 0.45, 2.5);
    run(0.5, {}, 0.3, true);
    player.rise(0, 1);
    run(DT, {}, 0.3, true);
    expect(Math.abs(angleDelta(2.5, player.yaw))).toBeLessThan(most);
    run(1, {}, 0.3, true);
    expect(player.yaw).toBeCloseTo(0.3, 3);
    // moved clear of a wall on the way to the side
    run(1, { x: 1 }, 0.3, true);
    const { yaw } = player;
    player.teleport(3, 3, yaw, town);
    run(DT, { x: 1 }, 0.3, true);
    expect(angleDelta(yaw, player.yaw)).toBeCloseTo(0, 3);
  });

  it('faces the view at once when told, even in the step that stops, but not on a seat or a bike', () => {
    for (const locked of [true, false]) {
      const { player, run } = walker();
      run(1, { y: -1 }, 0, true);
      player.faceView();
      run(DT, {}, 0, locked);
      expect(player.yaw).toBe(0);
      expect(player.object.rotation.y).toBeCloseTo(Math.PI);
      run(0.5, {}, 0, locked);
      expect(player.yaw).toBeCloseTo(0);
    }
    const { player, run } = walker();
    player.rest(0, 0, 0.45, 2);
    player.faceView();
    run(DT);
    expect(player.yaw).toBe(2);
    // nor does it then face it on getting up
    player.rise(0, 1);
    run(DT, {}, 0, false);
    expect(player.yaw).toBe(2);
    player.mount(new Ride(1), town);
    player.faceView();
    run(DT, {}, 0, false);
    expect(player.yaw).toBe(1);
  });

  it('finishes the turn after a short step, whether the camera is locked or free', () => {
    for (const locked of [true, false]) {
      const { player, run } = walker();
      run(0.1, { y: -1 }, 0, locked);
      expect(Math.abs(angleDelta(player.yaw, Math.PI))).toBeGreaterThan(0.5);
      run(1, {}, 0, locked);
      expect(angleDelta(player.yaw, Math.PI)).toBeCloseTo(0, 3);
    }
    // but under a locked one, it is to the view once that turns
    const { player, run } = walker();
    run(0.1, { y: -1 }, 0, true);
    run(1, {}, 0.3, true);
    expect(player.yaw).toBeCloseTo(0.3, 3);
  });

  it('goes on facing the way it walks when told to face the view', () => {
    const { player, run } = walker();
    run(1, { y: -1 }, 0, true);
    player.faceView();
    run(DT, { y: -1 }, 0, true);
    expect(Math.abs(player.yaw)).toBeCloseTo(Math.PI, 3);
    // nor does it turn round later, once it stops
    run(0.5, {}, 0, true);
    expect(Math.abs(player.yaw)).toBeCloseTo(Math.PI, 3);
  });

  it('leans into a run', () => {
    const { run, model } = walker();
    run(1, { y: -1, run: true }, 0, true);
    expect(model.parent!.rotation.x).toBeGreaterThan(0.1);
  });

  it('arrives upright and straight, however it was running', () => {
    const { player, run, model } = walker();
    run(1, { x: 1, y: -1, run: true }, 0, true);
    player.teleport(0, 0, 0, town);
    run(DT, {}, 0, true);
    expect([model.parent!.rotation.x, player.yaw]).toEqual([expect.closeTo(0), expect.closeTo(0)]);
  });

  it('stops at a wall', () => {
    const { player, run } = walker();
    run(5, { y: 1 });
    expect(player.position.z).toBeCloseTo(-10 + PLAYER_RADIUS, 2);
    expect(player.speed).toBeLessThan(0.05);
  });

  it('is moved out of the way when pushed, though not into a wall', () => {
    const { player } = walker();
    player.push(2, -30, town);
    expect([player.position.x, player.position.z]).toEqual([expect.closeTo(2), expect.closeTo(-10 + PLAYER_RADIUS)]);
    expect(player.object.position.equals(player.position)).toBe(true);
  });

  it('hops once, and not again before it has landed', () => {
    const { player, run } = walker();
    const heights: number[] = [];
    player.update(DT, { ...still, jump: true }, 0, false, town);
    for (let frame = 0; frame < 60; frame++) {
      // Space pressed again on the way up and down
      player.update(DT, { ...still, jump: frame === 10 || frame === 25 }, 0, false, town);
      heights.push(player.hop);
    }
    const top = Math.max(...heights);
    expect(top).toBeGreaterThan(0.4);
    expect(top).toBeLessThan(0.7);
    expect(heights.indexOf(top)).toBeLessThan(25);
    expect([player.hop, player.position.y]).toEqual([0, 0]);
    run(0.2, { jump: true });
    expect(player.position.y).toBeGreaterThan(0.3);
  });

  it('swings its legs against each other while walking and settles when it stops', () => {
    const { run, part } = walker();
    const legs = (): number[] => [part('leg_l').rotation.x, part('leg_r').rotation.x];
    const widest = [0, 0];
    for (let i = 0; i < 40; i++) {
      run(0.05, { y: -1 });
      const [left, right] = legs();
      if (Math.abs(left) > 0.1) expect(Math.sign(left)).toBe(-Math.sign(right));
      legs().forEach((angle, k) => (widest[k] = Math.max(widest[k], Math.abs(angle))));
    }
    for (const angle of widest) expect(angle).toBeGreaterThan(0.5);
    run(3);
    for (const angle of legs()) expect(angle).toBeCloseTo(0, 2);
  });

  it('goes nowhere in a frame without time', () => {
    const { player, run } = walker();
    run(1, { y: 1 });
    const at = player.position.clone();
    player.update(0, { ...still, y: 1 }, 0, false, town);
    expect(player.speed).toBe(0);
    expect(player.position.distanceTo(at)).toBe(0);
  });

  it("is lit by a shop's lamps inside a store, and by the sky again outside", () => {
    const { player, part } = walker();
    const { uniforms: lighting } = compile(part('body').material as MeshLambertMaterial);
    /** What lights the player after `frames` in or out of a store. */
    const after = (frames: number, inside: boolean): [number, number] => {
      for (let i = 0; i < frames; i++) {
        // as each frame starts: on the street, with white light in the room below
        player.update(DT, still, 0, false, town);
        player.room.value.setRGB(1, 1, 1);
        player.shopLight(DT, inside);
      }
      return [lighting.uIndoor.value as number, player.room.value.r];
    };
    expect(after(1, false)).toEqual([0, 1]);
    const [entering] = after(6, true);
    expect(entering).toBeGreaterThan(0.2);
    expect(entering).toBeLessThan(0.8);
    expect(after(120, true)).toEqual([expect.closeTo(1), expect.closeTo(0.9)]);
    expect(after(6, false)[0]).toBeLessThan(0.8);
    expect(after(120, false)).toEqual([expect.closeTo(0), expect.closeTo(1)]);
  });

  it('follows the stair down into the station, where the lamps there light it instead of the sky', () => {
    const places = new Places(stairStreet(), station);
    const { player, run, part } = walker(places);
    const { uniforms: lighting } = compile(part('body').material as MeshLambertMaterial);
    expect(lighting.uRoom.value).toBe(player.room.value);
    player.teleport(-3, 1, 0, places);
    expect(lighting.uIndoor.value).toBe(0);
    let last = 0;
    for (let i = 0; i < 100; i++) {
      // the camera looks east
      run(0.05, { y: 1 }, -Math.PI / 2);
      expect(last - player.ground).toBeLessThan(0.3);
      last = player.ground;
    }
    expect([player.sheet, player.ground, player.position.y]).toEqual([1, HALL_FLOOR, HALL_FLOOR]);
    expect(lighting.uIndoor.value).toBe(1);
    // and can be put down there straight from the street
    const other = walker(places).player;
    expect([other.sheet, other.ground]).toEqual([null, 0]);
    other.teleport(20, 0, 0, places, 1);
    expect([other.sheet, other.ground, other.position.y]).toEqual([1, HALL_FLOOR, HALL_FLOOR]);
  });
});

describe('reaching with a limb', () => {
  /** Where the end of the limb comes to, from the angles. */
  const end = ([a, b]: readonly [number, number], [joint, fold]: readonly [number, number]): [y: number, z: number] => [
    -a * Math.cos(joint) - b * Math.cos(joint + fold),
    -a * Math.sin(joint) - b * Math.sin(joint + fold),
  ];

  it('gets there with a knee ahead or an elbow behind', () => {
    const leg = [0.42, 0.4] as const;
    const knee = reach(leg, -0.6, 0.2, 1);
    expect(end(leg, knee)).toEqual([expect.closeTo(-0.6), expect.closeTo(0.2)]);
    expect(knee[1]).toBeGreaterThan(0);
    const elbow = reach(leg, -0.4, 0.3, -1);
    expect(end(leg, elbow)).toEqual([expect.closeTo(-0.4), expect.closeTo(0.3)]);
    expect(elbow[1]).toBeLessThan(0);
  });

  it('stretches towards what is too far', () => {
    const [joint, fold] = reach([0.4, 0.4], 0, 5, 1);
    expect(Math.abs(fold)).toBeLessThan(0.2);
    expect(joint).toBeCloseTo(-Math.PI / 2, 0);
  });
});

describe('on a bike', () => {
  const pedal = { y: 1 };

  it('sits on it with the feet going round, takes more room, and is itself again after getting off', () => {
    const { player, model, run, part } = walker();
    const upright = model.parent!.position.y;
    player.mount(new Ride(0), town);
    expect(player.radius).toBeGreaterThan(PLAYER_RADIUS);
    expect(model.parent!.position.y).toBeGreaterThan(upright);
    run(0.5, pedal);
    const [left, right] = [part('leg_l').rotation.x, part('leg_r').rotation.x];
    // both thighs point ahead, one over the other
    expect(Math.max(left, right)).toBeLessThan(0);
    expect(Math.abs(left - right)).toBeGreaterThan(0.1);
    player.dismount(town);
    expect([player.ride, player.radius, player.speed, model.parent!.position.y]).toEqual([null, PLAYER_RADIUS, 0, expect.closeTo(0, 1)]);
    // stepped off to the left, which is west
    expect(player.position.x).toBeCloseTo(-0.6, 1);
    player.dismount(town);
    expect(player.position.x).toBeCloseTo(-0.6, 1);
  });

  it('rides faster than it runs, leans into a turn and does not hop', () => {
    const { player, run } = walker();
    player.teleport(0, 60, 0, town);
    player.mount(new Ride(0), town);
    run(3, { ...pedal, jump: true }, Math.PI, true);
    expect(player.speed).toBeGreaterThan(8);
    expect(player.hop).toBe(0);
    // the view goes round to the right
    run(0.3, pedal, Math.PI - 1, true);
    expect(player.object.rotation.z).toBeGreaterThan(0.1);
  });

  it('is stopped by a wall, and slides along one it meets at a slant', () => {
    const { player, run } = walker();
    player.mount(new Ride(0), town);
    run(4, pedal);
    expect(player.position.z).toBeCloseTo(-10 + player.radius, 1);
    expect(player.speed).toBeLessThan(0.5);
    const { x } = player.position;
    run(1.5, pedal, -Math.PI / 2 + 0.2, true);
    expect(player.position.x).toBeGreaterThan(x + 2);
  });

  it('takes the bike along to another place', () => {
    const { player, run } = walker();
    player.mount(new Ride(0), town);
    run(1, pedal);
    player.teleport(30, 40, 2, town);
    expect([player.position.x, player.position.z, player.yaw]).toEqual([30, 40, 2]);
    expect(player.ride).toMatchObject({ yaw: 2, speed: 0 });
  });

  it('is steered by the keys alone under a free camera', () => {
    const { player, run } = walker();
    player.teleport(0, 60, 0, town);
    player.mount(new Ride(0), town);
    run(1, pedal, 2);
    expect(player.yaw).toBe(0);
    run(0.5, { ...pedal, x: 1 }, 2);
    expect(player.yaw).toBeLessThan(-0.3);
  });

  it('turns to a locked camera bit by bit after getting off', () => {
    const { player, run } = walker();
    run(1, { x: 1 }, 0, true);
    player.mount(new Ride(0), town);
    run(DT, {}, 1);
    player.dismount(town);
    run(DT, {}, 1, true);
    expect(player.yaw).toBeGreaterThan(0);
    expect(player.yaw).toBeLessThan(0.4);
    run(1, {}, 1, true);
    expect(player.yaw).toBeCloseTo(1, 3);
  });

  it('goes nowhere in no time', () => {
    const { player } = walker();
    player.mount(new Ride(1), town);
    player.update(0, { ...still, y: 1 }, 1, true, town);
    expect([player.speed, player.yaw]).toEqual([0, 1]);
  });
});

describe('at a table', () => {
  /** Where the hand of an arm is, over the floor and ahead of the player, who faces -z at the origin. */
  const hand = (arm: Mesh, player: Player): [y: number, ahead: number] => {
    const rest = new BoxGeometry(0.16, 0.55, 0.16, 1, 4, 1).getAttribute('position');
    const ends = Array.from({ length: rest.count }, (_, i) => i).filter((i) => rest.getY(i) < -0.27);
    player.object.updateMatrixWorld(true);
    const middle = new Vector3();
    for (const i of ends) middle.add(new Vector3().fromBufferAttribute(arm.geometry.getAttribute('position'), i));
    middle.divideScalar(ends.length).applyMatrix4(arm.matrixWorld);
    return [middle.y, -middle.z];
  };

  it('sits as high as the seat is, and gets up beside it', () => {
    const { player, model, run } = walker();
    expect(player.sunk).toBe(0);
    player.rest(3, 4, 0.72, 0.5);
    expect([player.seated, player.object.position.toArray(), player.yaw]).toEqual([true, [3, 0, 4], 0.5]);
    const high = player.sunk;
    player.rest(3, 4, 0.44, 0.5);
    expect(player.sunk - high).toBeCloseTo(0.28);
    expect(player.sunk).toBeLessThan(0.6);
    player.rise(3, 5);
    expect([player.seated, player.sunk, player.position.z]).toEqual([false, 0, 5]);
    run(1, { y: 1 });
    expect(player.position.z).toBeLessThan(3);
    expect(model.parent!.position.y).toBeCloseTo(0, 1);
  });

  it('eats with one hand from the dish that the other holds', () => {
    const { player, part } = walker();
    player.rest(0, 0, 0.72, 0);
    player.dine(1.05, 0);
    const [held, spoon] = [hand(part('arm_l'), player), hand(part('arm_r'), player)];
    for (const [y, ahead] of [held, spoon]) {
      expect(y).toBeGreaterThan(1.05);
      expect(y).toBeLessThan(1.3);
      expect(ahead).toBeGreaterThan(0.3);
    }
    player.dine(1.05, 1);
    const [y, ahead] = hand(part('arm_r'), player);
    // up to the chin of a head that is as far down as the seat makes it
    expect(y - spoon[0]).toBeGreaterThan(0.1);
    expect(ahead).toBeLessThan(spoon[1] - 0.1);
    expect(hand(part('arm_l'), player)).toEqual(held.map((n) => expect.closeTo(n)));
  });
});

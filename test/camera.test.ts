import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/camera';
import { CollisionWorld, CoverMask } from '../src/collision';
import { Places } from '../src/places';
import { station, street as stairStreet } from './station.fixture';

const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
/** a long shopfront: its face is the plane x = 0, the street lies to the west of it */
const street = new CollisionWorld([[10, 0, -50, 8, -50, 8, 50, 0, 50]], bounds);
const sky = new CoverMask();
const dt = 1 / 60;
const places = new Places(street, { sheets: [], holes: [], walks: [], signs: [], areas: [] }, sky);
const look = (rig: CameraRig, player: Vector3): void => rig.update(dt, player, 0, places.surroundings(null, player, 0));

function lookingDown(): CameraRig {
  const rig = new CameraRig();
  rig.pitch = -0.65;
  return rig;
}

describe('camera beside a wall', () => {
  it('stays under the eaves, and goes where it likes in the open', () => {
    const rig = lookingDown();
    look(rig, new Vector3(-0.65, 0, 0));
    expect(rig.camera.position.y).toBeCloseTo(3.1, 2);
    rig.snap();
    look(rig, new Vector3(-5, 0, 0));
    expect(rig.camera.position.y).toBeCloseTo(1.6 + 5.5 * Math.sin(0.65), 2);
  });

  it('eases in and out as the player walks up to the wall and away again', () => {
    const rig = lookingDown();
    const player = new Vector3(-5, 0, 0);
    const reach = (): number => {
      look(rig, player);
      return rig.camera.position.distanceTo(new Vector3(player.x, 1.6, player.z));
    };
    let last = reach();
    let closest = last;
    for (const towards of [1, -1]) {
      for (let frame = 0; frame < 200; frame++) {
        player.x = Math.max(-5, Math.min(-0.65, player.x + towards * 3.5 * dt));
        const now = reach();
        expect(Math.abs(now - last)).toBeLessThan(0.15);
        closest = Math.min(closest, now);
        last = now;
      }
    }
    expect(closest).toBeLessThan(2.8);
    expect(last).toBeGreaterThan(5.3);
  });

  it('is not pulled in by a pillar', () => {
    const pillar = new CollisionWorld([[4.8, -0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4]], bounds);
    expect(pillar.wallDistance(-1, 0, 1.8)).toBe(1.8);
    expect(street.wallDistance(-1, 0, 1.8)).toBeCloseTo(1);
  });
});

describe('camera at the head of a stair', () => {
  it('has no wall between it and the player', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(0.1, -0.05, 1);
    const rig = new CameraRig();
    rig.yaw = Math.PI / 3;
    const around = stair.surroundings(0, player, player.y);
    rig.update(dt, player, 0, around);
    const { x, y, z } = rig.camera.position;
    expect(around.raycast(player.x, player.y + around.pivot, player.z, x, y, z)).toBe(1);
    // from the street, over the parapet
    expect(y).toBeGreaterThan(1.05);
  });

  it('stays inside the stair where it looks across it at a wall further down', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(4.2, -2.1, 0.36);
    const rig = new CameraRig();
    rig.yaw = (58 * Math.PI) / 180;
    rig.pitch = 0.3;
    for (let frame = 0; frame < 120; frame++) rig.update(dt, player, 0, stair.surroundings(0, player, player.y));
    // the south wall stands at z 2
    expect(rig.camera.position.z).toBeLessThan(2);
  });

  it('has none while it turns either, and has its distance again afterwards', () => {
    const stair = new Places(stairStreet(), station);
    const player = new Vector3(0.9, -0.45, 1);
    const around = stair.surroundings(0, player, player.y);
    const rig = new CameraRig();
    for (let degrees = 0; degrees <= 360; degrees++) {
      rig.yaw = (degrees * Math.PI) / 180;
      rig.update(dt, player, 0, around);
      const { x, y, z } = rig.camera.position;
      expect(around.raycast(player.x, player.y + around.pivot, player.z, x, y, z), `at ${degrees} degrees`).toBe(1);
    }
    // out of the mouth of the stair there is room
    rig.yaw = -Math.PI / 2;
    for (let frame = 0; frame < 180; frame++) rig.update(dt, player, 0, around);
    expect(player.x - rig.camera.position.x).toBeGreaterThan(4);
  });
});

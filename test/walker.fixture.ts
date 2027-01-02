/** Someone who walks and rides the line frame by frame, as main.ts has it, for the tests on the built city. */
import type { Words } from '../src/language';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import type { Bounds } from '../src/collision';
import type { Places } from '../src/places';
import { Player, type MoveIntent } from '../src/player';
import { Railway } from '../src/railway';
import { createSharedUniforms } from '../src/shading';
import type { RailwayData } from '../src/world';

export const DT = 1 / 60;
export const still: MoveIntent = { x: 0, y: 0, run: false, jump: false };

/** The parts a player is made of, as boxes: how they look is nothing to the walk. */
function character(): Group {
  const parts = ['body', 'head', 'arm_l', 'arm_r', 'leg_l', 'leg_r'].map((name) => {
    const mesh = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial());
    mesh.name = name;
    return mesh;
  });
  return new Group().add(...parts);
}

/** `base`: the index of the line's first sheet among those of `places`. */
export function walker(rail: RailwayData, places: Places, base: number, bounds: Bounds) {
  const player = new Player(character(), createSharedUniforms(new Texture(), bounds));
  const paid: number[] = [];
  const told: string[] = [];
  const says = { pay: (yen: number) => paid.push(yen) > 0, tell: ([, en]: Words) => void told.push(en) };
  const railway = new Railway(rail, places, base, player, says);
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
  /** Stands the player by a door of a train that came in `seconds` ago, and returns the way in. */
  const wait = (line: number, stop: number, seconds = 4): number => {
    const at = railway.seek(line, stop, seconds, elapsed);
    player.teleport(at.x, at.z, at.yaw, places, at.sheet);
    return at.yaw;
  };
  return { player, railway, paid, told, run, wait };
}

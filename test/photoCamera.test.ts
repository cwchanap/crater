// @vitest-environment happy-dom
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Surroundings } from '../src/camera';
import { PhotoCamera } from '../src/photoCamera';
import { fakeCanvas } from './canvas.fixture';

const open: Surroundings = {
  ...{ raycast: () => 1, wallDistance: (_x, _z, reach) => reach, floor: () => 0, ceiling: () => Infinity, under: () => Infinity },
  ...{ cap: Infinity, reach: 20, pivot: 1.6, shoulder: 0.5 },
};
const player = new Vector3(10, 0, 20);

let contexts: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (contexts = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

/** Takes a photo of something 100 m north of the player and gives what the camera was. */
async function take(width: number, height: number) {
  const view = Object.assign(document.createElement('canvas'), { width, height });
  const shots: PerspectiveCamera[] = [];
  const camera = new PhotoCamera(view, (camera) => shots.push(camera.clone()));
  await camera.take(player, 0, open, { x: 10, z: -80, height: 30 });
  expect(shots).toHaveLength(1);
  const [{ args, from }] = contexts.all.at(-1)!.of('drawImage');
  expect(args).toEqual([view, 0, 0, 480, 320]);
  return { shot: shots[0], from };
}

it('looks over the player at the sight', async () => {
  const { shot } = await take(900, 600);
  expect(shot.position.z).toBeGreaterThan(player.z + 2);
  const sight = new Vector3(10, 1.6, -80);
  shot.updateMatrixWorld();
  const [at, head] = [sight, new Vector3(10, 1.5, 20)].map((p) => p.clone().project(shot));
  expect(Math.abs(at.x)).toBeLessThan(0.05);
  // the player stands in the picture, beside what it is of
  expect(head.x).toBeLessThan(-0.05);
  expect(head.x).toBeGreaterThan(-0.8);
  expect(Math.abs(head.y)).toBeLessThan(0.95);
});

it('cuts 3:2 out of the middle of whatever the window is, with the same in it', async () => {
  const wide = await take(1800, 600);
  expect(wide.from).toEqual([450, 0, 900, 600]);
  const tall = await take(600, 1200);
  expect(tall.from).toEqual([0, 400, 600, 400]);
  const seen = ({ shot }: typeof tall, share: number): number => Math.tan((shot.fov * Math.PI) / 360) * share;
  expect(seen(tall, 400 / 1200)).toBeCloseTo(seen(wide, 1));
  expect(tall.shot.aspect).toBe(0.5);
});

it('takes none with a wall right behind the player, who would fill it', () => {
  const draw = vi.fn<() => void>();
  const camera = new PhotoCamera(document.createElement('canvas'), draw);
  // all that is more than 1 m south of the player is behind a wall
  const raycast: Surroundings['raycast'] = (_ax, _ay, az, _bx, _by, bz) => (bz > player.z + 1 ? (player.z + 1 - az) / (bz - az) : 1);
  expect(camera.take(player, 0, { ...open, raycast }, { x: 10, z: -80, height: 30 })).toBeNull();
  expect(draw).not.toHaveBeenCalled();
});

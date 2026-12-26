import { Texture, Vector3, type BufferGeometry, type Mesh, type MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { APARTMENTS, COLOURS, LAYOUTS, type Layout } from '../src/apartments';
import type { Solid, Vec3 } from '../src/furniture';
import { buildInterior, Interior, lightAt, Shade, solidsOf } from '../src/interior';
import { createSharedUniforms } from '../src/shading';
import { compile } from './shader.fixture';

const layout: Layout = LAYOUTS.studio;
const [width, depth, height] = layout.size;
const box = (min: Vec3, max: Vec3, more: Partial<Solid> = {}): Solid => ({ shape: 'box', min, max, colour: 0xffffff, glow: 0, ...more });
const UP: Vec3 = [0, 1, 0];

describe('the light in a room', () => {
  const bare = Shade.of([]);

  it('is the lamps under them, and the day by the window', () => {
    const [x, z] = layout.lamps[1];
    const [underLamp, dayAtBack] = lightAt(layout, bare, [x, 0, z], UP);
    const [byWindow, day] = lightAt(layout, bare, [0, 0, -0.6], UP);
    expect(underLamp).toBeGreaterThan(byWindow);
    expect(day).toBeGreaterThan(dayAtBack * 1.5);
  });

  it('is kept off by what stands between, but not by lamps or anything tiny', () => {
    const spot: Vec3 = [0, 0, -2];
    const [lamps, day] = lightAt(layout, bare, spot, UP);
    const under = [box([-0.6, 0.7, -2.6], [0.6, 0.74, -1.4])];
    const [shaded] = lightAt(layout, Shade.of(under), spot, UP);
    const [, dim] = lightAt(layout, Shade.of([box([-2.2, 0, -1.1], [2.2, 2.6, -1])]), spot, UP);
    expect(shaded).toBeLessThan(lamps * 0.6);
    expect(dim).toBeLessThan(day * 0.7);
    expect(shaded).toBeGreaterThan(0.05);
    const nothing = [box([-0.6, 0.7, -2.6], [0.6, 0.74, -1.4], { glow: 1 }), box([0, 0.5, -2], [0.02, 0.52, -1.98])];
    expect(lightAt(layout, Shade.of(nothing), spot, UP)).toEqual([lamps, day]);
  });

  it('counts what is round as less than the box about it, and skips what the spot is right behind', () => {
    const ball = Shade.of([box([-1, 0, -1], [1, 2, 1], { shape: 'ball' })]);
    expect(ball.between(-0.9, 1, -0.9, -0.9, 1, 0.9)).toBe(false);
    expect(ball.between(-2, 1, 0, 2, 1, 0)).toBe(true);
    const picture = Shade.of([box([0, 1, -0.02], [1, 2, 0.02])]);
    expect(picture.between(0.5, 1.5, 0, 0.5, 1.5, 3)).toBe(false);
    expect(picture.between(0.5, 1.5, -1, 0.5, 1.5, 3)).toBe(true);
    expect(picture.near([3, 3, 3], [4, 4, 4], 0.7).between(0.5, 1.5, -1, 0.5, 1.5, 3)).toBe(false);
  });
});

describe('the room as built', () => {
  const geometry = buildInterior(layout, COLOURS.oak);

  it('is closed all round but for the window', () => {
    /** Whether a ray from the middle of the room meets a face that is turned to it. */
    const meets = (direction: Vector3): boolean => hit(geometry, new Vector3(0.4, 1.4, -2.8), direction.normalize());
    for (const [x, y, z] of [
      [1, 0, 0],
      [-1, 0, 0.1],
      [0.03, 1, 0.02],
      [0.03, -1, 0.02],
      [0.3, 0, -1],
      [0, 1, 1],
      [0, -1, 0.9],
    ]) {
      expect(meets(new Vector3(x, y, z)), `${x}, ${y}, ${z}`).toBe(true);
    }
    expect(meets(new Vector3(0.1, 0, 1))).toBe(false);
  });

  it('stays within its walls and is lit throughout', () => {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(min.x > -width / 2 - 0.1 && max.x < width / 2 + 0.1 && min.z > -depth - 0.1 && max.z < 0.1).toBe(true);
    expect(min.y > -0.05 && max.y < height + 0.05).toBe(true);
    const light = geometry.getAttribute('light');
    for (let i = 0; i < light.count; i++) expect(light.getX(i) + light.getY(i) + light.getZ(i)).toBeGreaterThan(0);
  });

  it('has something to stand in it, whatever the layout', () => {
    for (const each of Object.values(LAYOUTS)) expect(solidsOf(each, COLOURS.plum).length).toBeGreaterThan(80);
  });
});

/** Möller and Trumbore's test of a ray against every triangle turned to it. */
function hit(geometry: BufferGeometry, from: Vector3, to: Vector3): boolean {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex()!;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
    const p = to.clone().cross(c);
    const det = b.dot(p);
    if (det < 1e-9) continue;
    const s = from.clone().sub(a);
    const u = s.dot(p) / det;
    const q = s.cross(b);
    const v = to.dot(q) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && c.dot(q) / det > 0) return true;
  }
  return false;
}

describe('the inside of an apartment in the game', () => {
  const interior = new Interior(createSharedUniforms(new Texture(), { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }));
  const [room, glass] = interior.group.children as Mesh<BufferGeometry, MeshBasicMaterial>[];
  const [first, second] = APARTMENTS;

  it('shows only while one is in it, where the room is, and is built once', () => {
    expect(interior.group.visible).toBe(false);
    interior.show(first, { x: 5, y: 30, z: 7, yaw: 1 });
    expect(interior.group.visible).toBe(true);
    expect(interior.group.position.toArray()).toEqual([5, 30, 7]);
    expect(interior.group.rotation.y).toBe(1);
    const built = room.geometry;
    expect(built.getAttribute('position').count).toBeGreaterThan(1000);
    expect(glass.scale.x).toBeCloseTo(3.8);
    interior.show(null);
    expect(interior.group.visible).toBe(false);
    interior.show(first, { x: 5, y: 30, z: 7, yaw: 1 });
    expect(room.geometry).toBe(built);
    interior.show(second, { x: 0, y: 9, z: 0, yaw: 0 });
    expect(room.geometry).not.toBe(built);
  });

  it('mixes its two lights by the time of day', () => {
    const { fragmentShader, vertexShader } = compile(room.material);
    expect(vertexShader).toContain('vLight = light;');
    expect(fragmentShader).toContain('mix(0.22, 1.0, uNight)');
  });
});

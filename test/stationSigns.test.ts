// @vitest-environment happy-dom
import { MeshBasicMaterial, Vector3, type Group, type Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildStationSigns } from '../src/stationSigns';
import type { StationSign } from '../src/world';
import { fakeCanvas } from './canvas.fixture';

/** A panel facing south. */
const panel = (more: Partial<StationSign> = {}): StationSign => ({
  ja: '出口',
  en: 'Exit',
  x: 10,
  y: -2,
  z: 0,
  nx: 0,
  nz: 1,
  w: 2,
  h: 0.5,
  style: 'exit',
  ...more,
});

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (canvases = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

const meshes = (group: Group): Mesh[] => group.children as Mesh[];

interface Quad {
  normal: Vector3;
  centre: Vector3;
  uv: number[];
  /** Panels are light, hanger rods near black. */
  shade: number;
}

function quads(mesh: Mesh): Quad[] {
  const { position, uv, color } = mesh.geometry.attributes;
  const index = mesh.geometry.index!;
  return Array.from({ length: position.count / 4 }, (_, q) => {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index.getX(q * 6 + k)));
    const centre = [0, 1, 2, 3]
      .reduce((sum, k) => sum.add(new Vector3().fromBufferAttribute(position, q * 4 + k)), new Vector3())
      .divideScalar(4);
    const corners = [0, 1, 2, 3].flatMap((k) => [uv.getX(q * 4 + k), uv.getY(q * 4 + k)]);
    return { normal: b.sub(a).cross(c.sub(a)).normalize(), centre, uv: corners, shade: color.getX(q * 4) };
  });
}
const panels = (mesh: Mesh): Quad[] => quads(mesh).filter((q) => q.shade > 0.5);

describe('station signs', () => {
  it('hang readable from both sides, the entrance ones out in the street', () => {
    const { inside, street } = buildStationSigns([panel(), panel({ style: 'entrance', ja: '新宿駅', y: 3 })], 4);
    const [hung] = meshes(inside);
    const [outside] = meshes(street);
    const [front, rear] = panels(hung);
    expect(front.normal.toArray()).toEqual([0, 0, 1]);
    expect(rear.normal.z).toBe(-1);
    // the two faces are a few centimetres apart around the given point
    expect([front.centre.x, front.centre.y, front.centre.z]).toEqual([10, -2, expect.closeTo(0.035)]);
    expect(rear.centre.z).toBeCloseTo(-0.035);
    // two hangers a face indoors, none on a sign that stands in the street
    expect(quads(hung)).toHaveLength(6);
    expect(quads(outside)).toHaveLength(2);
    expect(panels(outside)).toHaveLength(2);
    // the city's haze reaches the street only
    const material = (m: Mesh): MeshBasicMaterial => m.material as MeshBasicMaterial;
    expect([material(hung).fog, material(outside).fog]).toEqual([false, true]);
    expect(material(hung).map!.anisotropy).toBe(4);
  });

  it('make no mesh for a side that has no signs', () => {
    const { inside, street } = buildStationSigns([panel()], 1);
    expect([meshes(inside).length, meshes(street).length]).toEqual([1, 0]);
    const none = buildStationSigns([], 1);
    expect(none.inside.children.length + none.street.children.length).toBe(0);
  });

  it('point the arrow the other way on the back, with the lettering clear of it on either side', () => {
    const { inside } = buildStationSigns([panel({ arrow: 'left' })], 1);
    const [ctx] = canvases.all;
    expect(ctx.of('rotate').map((c) => c.args[0])).toEqual([-Math.PI / 2, Math.PI / 2]);
    const japanese = ctx.of('fillText').filter((c) => c.args[0] === '出口');
    // the middle of a 400 px panel is at 200
    expect(japanese[0].args[1]).toBeGreaterThan(200);
    expect(japanese[1].args[1]).toBeLessThan(200);
    const [front, rear] = panels(meshes(inside)[0]);
    expect(front.uv).not.toEqual(rear.uv);
  });

  it('letter each face on the part of the page that it shows', () => {
    // two to a shelf, one of them with an artwork for each side
    const signs = ['東口', '西口', '南口', '北口'].map((ja, i) => panel({ ja, w: 5, ...(i === 2 && { arrow: 'left' }) }));
    const { inside } = buildStationSigns(signs, 1);
    const lettering = canvases.all[0].of('fillText');
    const shown = panels(meshes(inside)[0]);
    expect(shown).toHaveLength(8);
    shown.forEach(({ uv }, i) => {
      // bottom left and top right of the face in canvas pixels, the texture being upside down
      const [left, bottom, right, top] = [uv[0], 1 - uv[1], uv[4], 1 - uv[5]].map((v) => v * 2048);
      const on = lettering.filter(({ at: [x, y] }) => x > left && x < right && y > top && y < bottom);
      // front and back of each sign in turn
      const sign = signs[Math.floor(i / 2)];
      expect(on.map((c) => c.args[0])).toEqual([sign.ja, sign.en]);
      // the Japanese above, and both across the middle unless an arrow takes one end
      expect(on[0].at[1]).toBeLessThan(on[1].at[1]);
      if (!sign.arrow) expect(on.map((c) => c.at[0])).toEqual(Array(2).fill(expect.closeTo((left + right) / 2)));
    });
  });

  it('share one artwork between the two sides where they read the same', () => {
    for (const arrow of ['up', undefined] as const) {
      const { inside } = buildStationSigns([panel({ arrow })], 1);
      const ctx = canvases.all.at(-1)!;
      expect(ctx.of('fillText').map((c) => c.args[0])).toEqual(['出口', 'Exit']);
      expect(ctx.of('rotate').map((c) => c.args[0])).toEqual(arrow ? [0] : []);
      const [front, rear] = panels(meshes(inside)[0]);
      expect(front.uv).toEqual(rear.uv);
    }
  });

  it('give each operator its own colours, with its line along the foot', () => {
    const styles: StationSign['style'][] = ['jr', 'metro', 'subnade', 'exit', 'entrance'];
    buildStationSigns(
      styles.map((style) => panel({ style })),
      1,
    );
    const boxes = canvases.all[0].of('fillRect');
    // exits are plain yellow, the others have a band
    expect(boxes).toHaveLength(9);
    const backs = boxes.filter((c) => c.args[1] === -4).map((c) => c.fillStyle);
    expect(new Set(backs).size).toBe(5);
  });

  it('letter very wide boards more coarsely, and take as many pages as they need', () => {
    buildStationSigns([panel({ w: 20 })], 1);
    // the panel is 1020 px wide, half a page, with a margin of 8 around it
    expect(canvases.all[0].of('fillRect')[0].args[2]).toBe(1028);
    const many = Array.from({ length: 12 }, (_, i) => panel({ ja: `${i}番`, w: 5, h: 2 }));
    const { inside } = buildStationSigns(many, 1);
    const [first, second] = meshes(inside);
    expect(meshes(inside)).toHaveLength(2);
    expect((first.material as MeshBasicMaterial).map).not.toBe((second.material as MeshBasicMaterial).map);
    expect(panels(first).length + panels(second).length).toBe(24);
  });

  it('say so where there is no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => buildStationSigns([panel()], 1)).toThrow('2D canvas');
  });
});

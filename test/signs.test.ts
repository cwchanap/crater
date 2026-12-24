// @vitest-environment happy-dom
import { DataTexture, RedFormat, Texture, Vector3, type Material, type Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedUniforms } from '../src/shading';
import { Signs, type SignOptions } from '../src/signs';
import type { Sign } from '../src/world';
import { fakeCanvas, type FakeContext } from './canvas.fixture';
import { compile } from './shader.fixture';

const uniforms = createSharedUniforms(new Texture(), { minX: -600, maxX: 600, minZ: -600, maxZ: 600 });

/** A board facing south. */
const board = (t: string, x = 0, z = 0, more: Partial<Sign> = {}): Sign => ({
  t,
  x,
  y: 4,
  z,
  nx: 0,
  nz: 1,
  w: 2,
  h: 1,
  v: 0,
  c: 0,
  ...more,
});

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (canvases = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

const make = (signs: Sign[], options: Partial<SignOptions> = {}): Signs =>
  new Signs(signs, uniforms, { pageSize: 512, maxPages: 4, anisotropy: 2, ...options }, 0, 0);

/** Every board put up, with no limit on the time. */
function putUp(signs: Signs, x = 0, z = 0): Mesh[] {
  signs.update(Infinity, x, z);
  return signs.group.children as Mesh[];
}

const vertices = (meshes: Mesh[]): number => meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
const vector = (mesh: Mesh, name: string, i: number): Vector3 => new Vector3().fromBufferAttribute(mesh.geometry.getAttribute(name), i);

interface Face {
  corners: Vector3[];
  normal: Vector3;
  /** The way the triangles wind. */
  winds: Vector3;
  art: boolean;
  first: number;
}

/** A board is made of quads of four vertices each. */
function faces(mesh: Mesh): Face[] {
  const atlas = mesh.geometry.getAttribute('aAtlas');
  const index = mesh.geometry.index!;
  return Array.from({ length: atlas.count / 4 }, (_, q) => {
    const corners = [0, 1, 2, 3].map((k) => vector(mesh, 'position', q * 4 + k));
    const [a, b, c] = [0, 1, 2].map((k) => vector(mesh, 'position', index.getX(q * 6 + k)));
    const winds = b.sub(a).cross(c.sub(a)).normalize();
    return { corners, normal: vector(mesh, 'normal', q * 4), winds, art: atlas.getX(q * 4) > 0, first: q * 4 };
  });
}

describe('putting up shop signs', () => {
  it('has nothing to do where there are none', () => {
    const signs = make([]);
    expect([signs.total, signs.done, signs.pendingWithin(0, 0, 1000)]).toEqual([0, true, false]);
    expect(putUp(signs)).toEqual([]);
  });

  it('works for no longer than its budget, a board at a time, then puts the page up', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now++);
    const signs = make([board('本', 0, 0), board('靴', 10, 0)]);
    const [ctx] = canvases.all;
    const step = (): [number, number, boolean] => {
      // enough for one look at the clock that lets a step through
      signs.update(2, 0, 0);
      return [ctx.of('fillText').length, signs.group.children.length, signs.done];
    };
    expect(step()).toEqual([1, 0, false]);
    expect(step()).toEqual([2, 0, false]);
    expect(step()).toEqual([2, 1, true]);
    // the page's canvas is given back once the last one is up
    expect(ctx.canvas.width).toBe(1);
    expect(step()).toEqual([2, 1, true]);
  });

  it('tells whether a board nearby is still to come', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now++);
    const signs = make([board('本', 100, 0)]);
    expect([signs.pendingWithin(0, 0, 150), signs.pendingWithin(0, 0, 50)]).toEqual([true, false]);
    signs.update(2, 0, 0);
    // drawn, but not yet up
    expect(signs.pendingWithin(0, 0, 150)).toBe(true);
    signs.update(2, 0, 0);
    expect(signs.pendingWithin(0, 0, 150)).toBe(false);
  });

  it('letters the page nearest to the player first', () => {
    // two boards that cannot share a page
    const signs = make([board('本', 0, 0, { h: 2 }), board('靴', 500, 0, { h: 2 })], { pageSize: 256, maxPages: 12 });
    const meshes = putUp(signs, 500, 0);
    expect(meshes).toHaveLength(2);
    expect(vector(meshes[0], 'position', 0).x).toBeGreaterThan(490);
    expect(vector(meshes[1], 'position', 0).x).toBeLessThan(10);
  });

  it('letters smaller rather than go over the number of pages', () => {
    const many = Array.from({ length: 7 }, (_, i) => board(`店${i}`, i * 5, 0, { w: 3, h: 2.2 }));
    const meshes = putUp(make(many, { pageSize: 256, maxPages: 1 }));
    expect(meshes).toHaveLength(1);
    expect(vertices(meshes)).toBe(7 * 20);
  });

  it('still puts every board up where they cannot fit that number', () => {
    const many = Array.from({ length: 80 }, (_, i) => board(`店${i}`, i * 5, 0));
    const meshes = putUp(make(many, { pageSize: 128, maxPages: 1 }));
    expect(meshes.length).toBeGreaterThan(1);
    expect(vertices(meshes)).toBe(80 * 20);
  });

  it('letters each board on the part of its page that its front shows, a part of its own', () => {
    // three boards to a page
    const names = [...'本靴酒湯宿薬花魚'];
    const meshes = putUp(
      make(
        names.map((t, i) => board(t, i * 10)),
        { pageSize: 256, maxPages: 8 },
      ),
    );
    expect(meshes.length).toBeGreaterThan(1);
    // what was drawn on each page, from the wipe that starts it
    const pages: FakeContext['calls'][] = [];
    for (const call of canvases.all[0].calls) {
      if (call.op === 'fillRect' && call.fillStyle === '#000' && call.args.join() === '0,0,256,256') pages.push([]);
      pages.at(-1)?.push(call);
    }
    expect(pages).toHaveLength(meshes.length);
    meshes.forEach((mesh, p) => {
      const atlas = mesh.geometry.getAttribute('aAtlas');
      // the front is the first of a board's five faces
      const parts = faces(mesh)
        .filter((_, i) => i % 5 === 0)
        .map((face) => {
          // bottom left and top right of the front, as page pixels
          const [left, bottom, right, top] = [0, 2].flatMap((k) => [atlas.getX(face.first + k) * 256, atlas.getY(face.first + k) * 256]);
          const name = names[Math.round((face.corners[0].x + 1) / 10)];
          const drawn = pages[p].find((c) => c.op === 'fillText' && c.args[0] === name)!;
          expect(drawn.at).toEqual([expect.closeTo((left + right) / 2), expect.closeTo((bottom + top) / 2)]);
          expect([right > left, bottom > top]).toEqual([true, true]);
          return { left, bottom, right, top };
        });
      for (const [i, a] of parts.entries()) {
        for (const b of parts.slice(i + 1))
          expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
      }
    });
  });

  it('draws the same artwork once for all the boards that show it', () => {
    const signs = make([board('本', 0, 0), board('本', 30, 0)]);
    const [mesh] = putUp(signs);
    expect(canvases.all[0].of('fillText').map((c) => c.args[0])).toEqual(['本']);
    expect(vertices([mesh])).toBe(40);
    expect(signs.total).toBe(2);
  });

  it('hands the shader the red channel of the page as a one-channel atlas', () => {
    const [mesh] = putUp(make([board('本')], { pageSize: 256 }));
    const atlas = compile(mesh.material as Material).uniforms.uAtlas.value as DataTexture;
    expect([atlas.format, atlas.image.width, atlas.anisotropy, atlas.generateMipmaps]).toEqual([RedFormat, 256, 2, true]);
    const mask = atlas.image.data!;
    expect([mask.length, mask[1], mask[300]]).toEqual([256 * 256, 1, 300 % 251]);
    // marked for upload
    expect(atlas.version).toBeGreaterThan(0);
  });

  it('turns latin words on their side in upright signs only', () => {
    const turns = (sign: Sign): number => {
      putUp(make([sign]));
      // each set of signs letters on a canvas of its own
      return canvases.all.at(-1)!.of('rotate').length;
    };
    expect(turns(board('BOOKS 本', 0, 0, { v: 1, w: 0.9, h: 3 }))).toBeGreaterThan(0);
    expect(turns(board('BOOKS 本', 0, 0, { w: 4 }))).toBe(0);
  });

  it('says so where there is no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => make([board('本')])).toThrow('2D canvas');
  });
});

describe('the shape of a sign', () => {
  it('lies flat on the wall, lettered on its front, every side facing outwards', () => {
    const [mesh] = putUp(make([board('本')]));
    const all = faces(mesh);
    expect(all).toHaveLength(5);
    for (const face of all) expect(face.winds.dot(face.normal)).toBeCloseTo(1);
    const [front, ...sides] = all;
    expect([front.art, sides.some((f) => f.art)]).toEqual([true, false]);
    expect(front.normal.toArray()).toEqual([0, 0, 1]);
    // 2 by 1 around (0, 4), standing 14 cm off the wall
    expect(front.corners.map((c) => [c.x, c.y])).toEqual([
      [-1, 3.5],
      [1, 3.5],
      [1, 4.5],
      [-1, 4.5],
    ]);
    expect(front.corners[0].z).toBeCloseTo(0.14);
  });

  it('sticks out from the wall as a blade sign, read from up and down the street', () => {
    const [mesh] = putUp(make([board('本', 0, 0, { v: 1, w: 0.8, h: 3 })]));
    const all = faces(mesh);
    for (const face of all) expect(face.winds.dot(face.normal)).toBeCloseTo(1);
    const art = all.filter((f) => f.art);
    expect(art.map((f) => f.normal.x)).toEqual([1, -1]);
    for (const face of art) {
      const zs = face.corners.map((c) => c.z);
      expect([Math.min(...zs), Math.max(...zs)]).toEqual([expect.closeTo(-0.4), expect.closeTo(0.4)]);
    }
  });

  it('keeps lettering readable on its board whatever the colour, lit at night only where there is artwork', () => {
    const many = Array.from({ length: 96 }, (_, i) => board(`店${i}`, i * 3, 0, { c: i % 8 }));
    const meshes = putUp(make(many, { pageSize: 2048, maxPages: 2 }));
    const luminance = (mesh: Mesh, name: string, i: number): number => vector(mesh, name, i).dot(new Vector3(0.2126, 0.7152, 0.0722));
    let worst = Infinity;
    for (const mesh of meshes) {
      const glow = mesh.geometry.getAttribute('aGlow');
      for (const face of faces(mesh)) {
        expect(glow.getX(face.first) > 0 && glow.getY(face.first) > 0).toBe(face.art);
        if (!face.art) continue;
        const [a, b] = [luminance(mesh, 'aFg', face.first), luminance(mesh, 'aBg', face.first)];
        worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
      }
    }
    expect(worst).toBeGreaterThan(2);
    // some boards have a painted frame, some do not
    const framed = canvases.all[0].of('strokeRect').length;
    expect(framed).toBeGreaterThan(10);
    expect(framed).toBeLessThan(80);
  });

  it('takes colours beyond the palette round to its start', () => {
    const colours = (c: number): number[] => {
      const [mesh] = putUp(make([board('本', 0, 0, { c })]));
      return [...vector(mesh, 'aFg', 0).toArray(), ...vector(mesh, 'aBg', 0).toArray()];
    };
    expect(colours(8)).toEqual(colours(0));
    expect(colours(-1)).toEqual(colours(7));
    expect(colours(1)).not.toEqual(colours(0));
  });
});

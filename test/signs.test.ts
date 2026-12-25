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

const make = (options: Partial<SignOptions> = {}): Signs => new Signs(uniforms, { density: 50, pageSize: 1024, anisotropy: 2, ...options });

/** The pages that are up: what is never seen is there for its shader alone. */
const pages = (signs: Signs): Mesh[] => signs.group.children.filter((mesh) => mesh.visible) as Mesh[];

/** Every board put up, with no limit on the time. */
function letterAll(signs: Signs, x = 0, z = 0): Mesh[] {
  signs.update(Infinity, x, z);
  return pages(signs);
}

/** The pages of one tile with these boards. */
function putUp(boards: Sign[], options: Partial<SignOptions> = {}): Mesh[] {
  const signs = make(options);
  signs.add('0_0', boards);
  return letterAll(signs);
}

/** Every look at the clock is a millisecond later, so that a budget of 1 ms is one step of the work. */
function tickingClock(): void {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now++);
}

const atlasOf = (mesh: Mesh): DataTexture => compile(mesh.material as Material).uniforms.uAtlas.value as DataTexture;
const vertices = (meshes: Mesh[]): number => meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
const vector = (mesh: Mesh, name: string, i: number): Vector3 => new Vector3().fromBufferAttribute(mesh.geometry.getAttribute(name), i);
const lettered = (): unknown[] => canvases.all[0].of('fillText').map((c) => c.args[0]);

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

describe('sign lettering', () => {
  it('has nothing to do where a tile has no boards', () => {
    const signs = make();
    signs.add('0_0', []);
    expect([signs.count, signs.done, signs.pendingWithin(0, 0, 1000)]).toEqual([0, true, false]);
    expect(signs.update(Infinity, 0, 0)).toBe(false);
    expect(pages(signs)).toEqual([]);
  });

  it('letters the boards of a tile at a fixed number of pixels per metre, on a page no taller than they need', () => {
    const [mesh, ...more] = putUp([board('茶', 1, 2, { w: 4 }), board('酒', 3, 4, { w: 4, h: 2 })]);
    expect(more).toEqual([]);
    const { width, height } = atlasOf(mesh).image;
    // 4 x 2 m and 4 x 1 m at 50 px/m: two boards of 200 x 100 and 200 x 50 side by side
    expect([width, height]).toEqual([1024, 106]);
  });

  it('letters a board too large for half a page smaller, in the same proportions', () => {
    const [mesh] = putUp([board('本', 0, 0, { w: 10, h: 2 })], { pageSize: 256 });
    const atlas = mesh.geometry.getAttribute('aAtlas');
    // the front face: 500 x 100 px at this density, held to half the page
    expect((atlas.getX(1) - atlas.getX(0)) * 256).toBeCloseTo(128);
    expect((atlas.getY(0) - atlas.getY(3)) * atlasOf(mesh).image.height).toBeCloseTo(26);
  });

  it('draws the same artwork once for all the boards of a tile that show it', () => {
    const signs = make();
    signs.add(
      '0_0',
      Array.from({ length: 40 }, (_, i) => board('茶', i, 0, { w: 8, h: 2 })),
    );
    const [mesh] = letterAll(signs);
    expect(lettered()).toEqual(['茶']);
    expect(atlasOf(mesh).image.height).toBe(106);
    // every board still hangs: five faces each
    expect(mesh.geometry.index?.count).toBe(40 * 5 * 6);
    expect(signs.count).toBe(40);
  });

  it('shares a tile’s boards out over as many pages as they need', () => {
    const meshes = putUp(
      Array.from({ length: 80 }, (_, i) => board(`店${i}`, i * 5)),
      { pageSize: 128 },
    );
    expect(meshes.length).toBeGreaterThan(1);
    expect(vertices(meshes)).toBe(80 * 20);
  });

  it('works for no longer than its budget, a board at a time, then puts the page up', () => {
    tickingClock();
    const signs = make();
    signs.add('0_0', [board('本', 0), board('靴', 10)]);
    const steps: { drawn: number; up: number; put: boolean }[] = [];
    while (!signs.done) {
      const put = signs.update(1, 0, 0);
      steps.push({ drawn: lettered().length, up: pages(signs).length, put });
    }
    const drawn = steps.map((step) => step.drawn);
    expect(drawn.map((n, i) => n - (drawn[i - 1] ?? 0)).filter((more) => more > 0)).toEqual([1, 1]);
    // the page goes up in a step of its own, the only one to say that it put anything up
    expect(steps.findIndex((step) => step.up > 0)).toBeGreaterThan(drawn.indexOf(2) + 1);
    expect(steps.map((step) => step.put)).toEqual(steps.map((_, i) => i === steps.length - 1));
    // the page's canvas is given back once the last one is up
    signs.update(1, 0, 0);
    expect(canvases.all[0].canvas.width).toBe(1);
  });

  it('knows which boards are still to come until they are up', () => {
    tickingClock();
    const signs = make();
    signs.add('0_0', [board('本', 100)]);
    expect([signs.pendingWithin(0, 0, 150), signs.pendingWithin(0, 0, 50)]).toEqual([true, false]);
    while (!lettered().length) signs.update(1, 0, 0);
    // drawn, but not yet up
    expect(signs.pendingWithin(0, 0, 150)).toBe(true);
    letterAll(signs);
    expect(signs.pendingWithin(0, 0, 150)).toBe(false);
  });

  it('letters the nearest boards first, whichever tile they are in', () => {
    const signs = make();
    signs.add('9_0', [board('遠', 900)]);
    signs.add('0_0', [board('近', 10)]);
    expect(signs.done).toBe(false);
    while (signs.pendingWithin(0, 0, 100)) signs.update(0, 0, 0);
    expect(pages(signs)).toHaveLength(1);
    expect(signs.done).toBe(false);
    expect(letterAll(signs)).toHaveLength(2);
    expect(lettered()).toEqual(['近', '遠']);
  });

  it('letters the page nearest to where the player has got to first', () => {
    // two boards that cannot share a page
    const signs = make({ density: 100, pageSize: 256 });
    signs.add('0_0', [board('本', 0, 0, { h: 2 }), board('靴', 500, 0, { h: 2 })]);
    signs.update(0, 0, 0);
    const meshes = letterAll(signs, 500, 0);
    expect(meshes).toHaveLength(2);
    expect(vector(meshes[0], 'position', 0).x).toBeGreaterThan(490);
    expect(vector(meshes[1], 'position', 0).x).toBeLessThan(10);
  });

  it('letters each board on the part of its page that its front shows, a part of its own', () => {
    // three boards to a page
    const names = [...'本靴酒湯宿薬花魚'];
    const meshes = putUp(
      names.map((t, i) => board(t, i * 10)),
      { density: 100, pageSize: 256 },
    );
    expect(meshes.length).toBeGreaterThan(1);
    // what was drawn on each page, from the wipe that starts it
    const drawnOn: FakeContext['calls'][] = [];
    for (const call of canvases.all[0].calls) {
      if (call.op === 'fillRect' && call.fillStyle === '#000' && call.args.slice(0, 3).join() === '0,0,256') drawnOn.push([]);
      drawnOn.at(-1)?.push(call);
    }
    expect(drawnOn).toHaveLength(meshes.length);
    meshes.forEach((mesh, p) => {
      const atlas = mesh.geometry.getAttribute('aAtlas');
      const { height } = atlasOf(mesh).image;
      // the front is the first of a board's five faces
      const parts = faces(mesh)
        .filter((_, i) => i % 5 === 0)
        .map((face) => {
          // bottom left and top right of the front, as page pixels
          const [left, bottom, right, top] = [0, 2].flatMap((k) => [atlas.getX(face.first + k) * 256, atlas.getY(face.first + k) * height]);
          const name = names[Math.round((face.corners[0].x + 1) / 10)];
          const drawn = drawnOn[p].find((c) => c.op === 'fillText' && c.args[0] === name)!;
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

  it('hands the shader the red channel of the page as a one-channel atlas', () => {
    const [mesh] = putUp([board('本')], { pageSize: 256 });
    const atlas = atlasOf(mesh);
    expect([atlas.format, atlas.image.width, atlas.image.height, atlas.anisotropy]).toEqual([RedFormat, 256, 56, 2]);
    expect(atlas.generateMipmaps).toBe(true);
    // marked for upload
    expect(atlas.version).toBeGreaterThan(0);
    // the board is 100 x 50 px at (3, 3); the fake canvas reads each of its pixels back as that pixel's number
    const red = (x: number, y: number): number => atlas.image.data![y * 256 + x];
    expect([red(4, 3), red(8, 6), red(102, 52)]).toEqual([1, 305 % 251, 4999 % 251]);
    expect([red(0, 0), red(103, 3), red(3, 53)]).toEqual([0, 0, 0]);
  });

  it('turns latin words on their side in upright signs only', () => {
    const turns = (sign: Sign): number => {
      putUp([sign]);
      // each set of signs letters on a canvas of its own
      return canvases.all.at(-1)!.of('rotate').length;
    };
    expect(turns(board('BOOKS 本', 0, 0, { v: 1, w: 0.9, h: 3 }))).toBeGreaterThan(0);
    expect(turns(board('BOOKS 本', 0, 0, { w: 4 }))).toBe(0);
  });

  it('keeps a material of the pages’ shader when every page is down', () => {
    const signs = make();
    const [kept] = signs.group.children as Mesh[];
    let freed = false;
    (kept.material as Material).addEventListener('dispose', () => (freed = true));
    signs.add('0_0', [board('茶')]);
    const page = letterAll(signs)[0].material as Material;
    expect((kept.material as Material).customProgramCacheKey()).toBe(page.customProgramCacheKey());
    signs.remove('0_0');
    expect(signs.group.children).toEqual([kept]);
    expect(freed).toBe(false);
  });

  it("takes a tile's boards down and frees what they held", () => {
    const signs = make();
    signs.add('0_0', [board('茶', 1, 2)]);
    signs.add('1_0', [board('酒', 600, 2)]);
    const [first] = letterAll(signs);
    let freed = 0;
    for (const resource of [first.geometry, first.material as Material, atlasOf(first)]) {
      resource.addEventListener('dispose', () => freed++);
    }
    signs.remove('0_0');
    expect(freed).toBe(3);
    expect(pages(signs)).toHaveLength(1);
    expect(signs.count).toBe(1);
  });

  it.each([
    ['stops lettering a tile that is taken down half way', '0_0', ['本', '酒']],
    ['goes on with the tile it is lettering when another is taken down', '1_0', ['本', '靴']],
  ])('%s', (_, down, all) => {
    tickingClock();
    const signs = make();
    signs.add('0_0', [board('本', 0), board('靴', 10)]);
    signs.add('1_0', [board('酒', 600)]);
    while (!lettered().includes('本')) signs.update(1, 0, 0);
    signs.remove(down);
    expect(letterAll(signs)).toHaveLength(1);
    expect(lettered()).toEqual(all);
  });

  it('says so where there is no 2D canvas', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => make()).toThrow('2D canvas');
  });
});

describe('the shape of a sign', () => {
  it('lies flat on the wall, lettered on its front, every side facing outwards', () => {
    const [mesh] = putUp([board('本')]);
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
    const [mesh] = putUp([board('本', 0, 0, { v: 1, w: 0.8, h: 3 })]);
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
    const meshes = putUp(
      Array.from({ length: 96 }, (_, i) => board(`店${i}`, i * 3, 0, { c: i % 8 })),
      { density: 150, pageSize: 2048 },
    );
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

  it('takes its look from its text, unless it says which', () => {
    const sides = (sign: Partial<Sign>): number[] => {
      const [mesh] = putUp([board('改札', 0, 0, { c: 1, ...sign })]);
      return vector(mesh, 'aBg', 0).toArray();
    };
    const looks = Array.from({ length: 8 }, (_, k) => sides({ k }));
    expect(looks).toContainEqual(sides({}));
    expect(new Set(looks.map(String)).size).toBeGreaterThan(2);
  });

  it('takes colours beyond the palette round to its start', () => {
    const colours = (c: number): number[] => {
      const [mesh] = putUp([board('本', 0, 0, { c })]);
      return [...vector(mesh, 'aFg', 0).toArray(), ...vector(mesh, 'aBg', 0).toArray()];
    };
    expect(colours(8)).toEqual(colours(0));
    expect(colours(-1)).toEqual(colours(7));
    expect(colours(1)).not.toEqual(colours(0));
  });
});

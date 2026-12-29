// @vitest-environment happy-dom
import { MeshBasicMaterial, Texture, Vector3, type BufferGeometry, type Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import yamanote from '../data/shinagawa/line.json';
import { railway } from '../e2e/fixtureRailway';
import { carPosters, inkOn, neighbours, RailSigns, until } from '../src/railSigns';
import { ARRIVING } from '../src/railway';
import type { RailwayData } from '../src/world';
import { fakeCanvas } from './canvas.fixture';
import { linesOf } from './world.fixture';

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (canvases = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

const lines = linesOf(railway);

/** The signs of a line as they hang for a player between its two stations, who is near both. */
function hung(data = railway): RailSigns {
  const signs = new RailSigns(data, 1);
  signs.hang(70, 300, lines, 0);
  return signs;
}
const written = (): string[] => canvases.all.flatMap((context) => context.of('fillText').map((call) => call.args[0] as string));

describe('how long until a train', () => {
  it('is said as a board says it', () => {
    expect(until(0)).toEqual(['停車中', 'Stopped']);
    expect(until(ARRIVING)).toEqual(['まもなく', 'Arriving']);
    expect(until(ARRIVING + 1)).toEqual(['1分', '1 min']);
    expect(until(121)).toEqual(['3分', '3 min']);
    expect(until(0, true)).toEqual(['到着', 'Arrived']);
  });
});

describe('the stations either side', () => {
  it('are on the hand they are on for who reads the board', () => {
    // the line goes south from the first: looking east, south is on the right
    const [left, right] = neighbours(railway, 0, 0, 1);
    expect([left?.name ?? null, right?.name ?? null]).toEqual([null, 'Test Lower']);
    const [a, b] = neighbours(railway, 1, 0, 1);
    expect([a?.name ?? null, b?.name ?? null]).toEqual(['Test Upper', null]);
  });
});

describe('railway posters', () => {
  it('uses all twelve wide prints, facing the aisle and clear of the cab', () => {
    for (const cab of [false, true]) {
      const geometry = carPosters(cab);
      const position = geometry.getAttribute('position');
      const uv = geometry.getAttribute('uv');
      const prints = new Set();
      geometry.computeVertexNormals();
      const normal = geometry.getAttribute('normal');
      for (let i = 0; i < position.count; i += 4) {
        prints.add([uv.getX(i), uv.getY(i)].join());
        expect(position.getX(i) * normal.getX(i)).toBeLessThan(0);
        expect(position.getY(i)).toBeLessThan(3.15);
        expect(position.getY(i + 2)).toBeGreaterThan(3.39);
        expect(Math.abs(position.getZ(i + 1) - position.getZ(i))).toBeGreaterThan(Math.abs(position.getZ(i)) > 8 ? 0.84 : 0.91);
        if (cab) expect(Math.max(position.getZ(i), position.getZ(i + 1))).toBeLessThan(railway.train.cab);
      }
      expect(prints.size).toBe(12);
    }
  });

  it('leaves the Kanda platform 3 departure board clear and keeps the other prints', () => {
    const data = { ...railway, ...yamanote.railway } as unknown as RailwayData;
    const board = data.signs.find((s) => data.stations[s.station].id === 'Kanda' && s.kind === 'departures' && s.platform === '3')!;
    const map = new Texture();
    const line = new RailSigns(data, 1, map);
    const mesh = (line.group.children as Mesh[]).find((m) => (m.material as MeshBasicMaterial).map === map)!;
    const p = mesh.geometry.getAttribute('position');
    expect(p.count / 8).toBe(data.signs.filter((s) => s.kind === 'name').length - 1);
    const distance = (j: number) => (p.getX(j) - board.x) * board.nx + (p.getZ(j) - board.z) * board.nz;
    for (let i = 0; i < p.count; i += 4) {
      // Both ends of each nearby print must be on the same side of the departure board.
      if (Math.hypot(p.getX(i) - board.x, p.getZ(i) - board.z) < 2) expect(distance(i) * distance(i + 1)).toBeGreaterThan(0);
    }
  });

  it('keeps the prints above head height and off the station names', () => {
    const sign = railway.signs.find((s) => s.kind === 'name' && !s.code)!;
    const map = new Texture();
    const signs = new RailSigns({ ...railway, signs: [sign, { ...sign, code: 'JB01' }] }, 1, map);
    const mesh = (signs.group.children as Mesh[]).find((m) => (m.material as MeshBasicMaterial).map === map)!;
    const p = mesh.geometry.getAttribute('position');
    expect(p.count).toBe(8);
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeGreaterThanOrEqual(sign.y - sign.h / 2 - 0.001);
      expect((p.getX(i) - sign.x) * sign.nz - (p.getZ(i) - sign.z) * sign.nx).toBeGreaterThanOrEqual(sign.w / 2 - 0.001);
    }
  });
});

describe('the signs of the line', () => {
  it('are lettered with the names, numbers and ways of their stations', () => {
    hung();
    for (const words of ['試験上', 'Test Lower', 'JY', '18', '3', '出口', 'Exit', '試験改札', 'Test Gate']) {
      expect(written()).toContain(words);
    }
  });

  it('show each what is lettered for it, and all of that', () => {
    const standing = railway.signs.filter((s) => s.kind !== 'departures');
    const meshes = hung({ ...railway, signs: standing }).group.children as Mesh<BufferGeometry, MeshBasicMaterial>[];
    const boxes = meshes.flatMap(({ geometry, material }) => {
      const canvas = material.map!.image as HTMLCanvasElement;
      const lettered = canvases.of(canvas).of('rect');
      const uv = geometry.getAttribute('uv');
      const box = (corner: number): number[] => {
        // the corners from the bottom left
        const [left, bottom, right, top] = [uv.getX(corner), uv.getY(corner), uv.getX(corner + 2), uv.getY(corner + 2)];
        return [left * canvas.width, (1 - top) * canvas.height, (right - left) * canvas.width, (top - bottom) * canvas.height].map(
          Math.round,
        );
      };
      expect(uv.count).toBe(lettered.length * 8);
      return lettered.map(({ at, args }, i) => {
        const drawn = [...at, args[2], args[3]];
        expect([box(i * 8), box(i * 8 + 4)]).toEqual([drawn, drawn]);
        return drawn;
      });
    });
    expect(boxes).toHaveLength(standing.length);
  });

  it('say arrivals only on the numbers and ways of the platforms where the trains end', () => {
    hung({ ...railway, signs: railway.signs.filter((s) => s.kind !== 'departures') });
    const standing = written();
    for (const { name, nameJa, stops } of railway.tracks) {
      const [first, last] = stops;
      expect(standing).toContain(`試験線 ${nameJa}`);
      // one on the number of the platform it starts from, one on the way up to it, and none for the last
      expect(standing.filter((words) => words === name)).toHaveLength(2);
      expect([first.platform, last.platform].every((platform) => standing.includes(platform))).toBe(true);
    }
    expect(standing.filter((words) => words === '試験線 降車専用')).toHaveLength(2);
    expect(standing.filter((words) => words === '降車専用')).toHaveLength(2);
    expect(standing.filter((words) => words === 'Arrivals only')).toHaveLength(4);
  });

  it('of another line have its colour, number and next stations', () => {
    hung();
    for (const words of ['5', '別線 海方面', 'for the Sea', 'JC', '05', '◀ 山 Hills', '海 Sea ▶']) expect(written()).toContain(words);
  });

  it('keep the next stations on a name board apart, however long their names are', () => {
    const sign = railway.signs.find((s) => s.kind === 'name')!;
    const [left, right] = ['青山一丁目 Aoyama-itchome', 'Tameike-sanno 溜池山王'];
    hung({ ...railway, signs: [{ ...sign, left, right }] });
    const calls = canvases.all.flatMap((context) => context.of('fillText'));
    const [before, after] = [`◀ ${left}`, `${right} ▶`].map((words) => calls.find(({ args }) => args[0] === words)!);
    const width = ({ args }: typeof before): number => args[3] as number;
    // by a letter at least
    const letter = Number(/(\d+(\.\d+)?)px/.exec(before.font)![1]);
    expect(after.at[0] - width(after) - (before.at[0] + width(before))).toBeGreaterThan(letter);
  });

  it('are written in what can be read on their colour', () => {
    expect(inkOn('#ffd400')).toBe(inkOn('#9acd32'));
    expect(inkOn('#a82030')).not.toBe(inkOn('#ffd400'));
  });

  it('show a way only to whoever it faces, and plain black behind', () => {
    const way = railway.signs.find((s) => s.kind === 'way' && !s.platform)!;
    const [mesh] = hung({ ...railway, signs: [way] }).group.children as Mesh[];
    const color = mesh.geometry.getAttribute('color');
    expect(color.getX(0)).toBeGreaterThan(0.9);
    // the four corners of its back
    expect([4, 5, 6, 7].map((i) => color.getX(i))).toEqual([0, 0, 0, 0]);
  });

  it('hang so that either side can be seen', () => {
    for (const mesh of hung().group.children as Mesh[]) {
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.index!;
      const normals = new Set<string>();
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index.getX(i + k)));
        const normal = b.sub(a).cross(c.sub(a)).normalize();
        normals.add(`${Math.round(normal.x)},${Math.round(normal.z)}`);
      }
      expect(normals.size % 2).toBe(0);
    }
  });

  it('tell the next trains from the moment they are hung', () => {
    new RailSigns(railway, 1).hang(70, 300, lines, 0);
    expect(written()).toContain('先発');
  });

  it('tell the next two trains on their departure boards, drawn again only when that changes', () => {
    const signs = hung();
    const count = (): number => written().length;
    const versions = (): number =>
      (signs.group.children as Mesh[]).reduce((sum, m) => sum + (m.material as MeshBasicMaterial).map!.version, 0);
    signs.update(lines, 100);
    const [first, drawn] = [count(), versions()];
    expect(first).toBeGreaterThan(0);
    signs.update(lines, 100.5);
    expect([count(), versions()]).toEqual([first, drawn]);
    signs.update(lines, 160);
    expect(count()).toBeGreaterThan(first);
    expect(written()).toContain('先発');
    expect(written()).toContain('次発');
    // where the trains end nobody waits for one
    for (const track of railway.tracks) {
      expect(written()).toContain(`${track.stops[0].platform}番線 ${track.nameJa}`);
      expect(written()).toContain(`${track.stops[1].platform}番線 降車専用`);
    }
    expect(written()).toContain('Arrivals only');
  });

  it('hang at a station only while the player is near', () => {
    const signs = new RailSigns(railway, 1);
    const at = (z: number): Mesh[] => {
      signs.hang(70, z, lines, 0);
      return [...signs.group.children] as Mesh[];
    };
    expect(signs.group.children).toHaveLength(0);
    // the second station is 480 m away here, too far to come and near enough to stay
    const first = at(170);
    expect(first.length).toBeGreaterThan(0);
    const both = at(300);
    expect(both.length).toBeGreaterThan(first.length);
    expect(at(170)).toEqual(both);

    const gone: unknown[] = [];
    for (const { geometry, material } of both as Mesh<BufferGeometry, MeshBasicMaterial>[]) {
      for (const held of [geometry, material, material.map!]) held.addEventListener('dispose', () => gone.push(held));
    }
    expect(at(-2000)).toHaveLength(0);
    expect(gone).toHaveLength(both.length * 3);
    expect(at(170)).toHaveLength(first.length);
  });

  it('say when some have been hung, so that they go to the GPU even where they are out of sight', () => {
    const signs = new RailSigns(railway, 1);
    const hang = (z: number): boolean => signs.hang(70, z, lines, 0);
    expect([170, 170, 300, 300, 170, -2000, 170].map(hang)).toEqual([true, false, true, false, false, false, true]);
  });

  it('leave out a departure board that no platform answers to', () => {
    const lost = { ...railway, signs: [{ ...railway.signs.find((s) => s.kind === 'departures')!, platform: '9' }] };
    expect(hung(lost).group.children).toHaveLength(0);
  });
});

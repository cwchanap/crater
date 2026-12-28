// @vitest-environment happy-dom
import { MeshBasicMaterial, Texture, Vector3, type Mesh } from 'three';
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
    new RailSigns(railway, 1);
    for (const words of ['試験上', 'Test Lower', 'JY', '18', '3', '出口', 'Exit', '試験改札', 'Test Gate']) {
      expect(written()).toContain(words);
    }
  });

  it('say arrivals only on the numbers and ways of the platforms where the trains end', () => {
    new RailSigns(railway, 1);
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
    new RailSigns(railway, 1);
    for (const words of ['5', '別線 海方面', 'for the Sea', 'JC', '05', '◀ 山 Hills', '海 Sea ▶']) expect(written()).toContain(words);
  });

  it('are written in what can be read on their colour', () => {
    expect(inkOn('#ffd400')).toBe(inkOn('#9acd32'));
    expect(inkOn('#a82030')).not.toBe(inkOn('#ffd400'));
  });

  it('show a way only to whoever it faces, and plain black behind', () => {
    const way = railway.signs.find((s) => s.kind === 'way' && !s.platform)!;
    const [mesh] = new RailSigns({ ...railway, signs: [way] }, 1).group.children as Mesh[];
    const color = mesh.geometry.getAttribute('color');
    expect(color.getX(0)).toBeGreaterThan(0.9);
    // the four corners of its back
    expect([4, 5, 6, 7].map((i) => color.getX(i))).toEqual([0, 0, 0, 0]);
  });

  it('hang so that either side can be seen', () => {
    const signs = new RailSigns(railway, 1);
    for (const mesh of signs.group.children as Mesh[]) {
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

  it('tell the next two trains on their departure boards, drawn again only when that changes', () => {
    const signs = new RailSigns(railway, 1);
    const boards = canvases.all.slice(-railway.signs.filter((s) => s.kind === 'departures').length);
    const count = (): number => boards.reduce((sum, context) => sum + context.of('fillText').length, 0);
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

  it('leave out a departure board that no platform answers to', () => {
    const lost = { ...railway, signs: [{ ...railway.signs.find((s) => s.kind === 'departures')!, platform: '9' }] };
    expect(new RailSigns(lost, 1).group.children).toHaveLength(0);
  });
});

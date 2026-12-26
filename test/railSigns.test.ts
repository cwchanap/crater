// @vitest-environment happy-dom
import { MeshBasicMaterial, Vector3, type Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { railway } from '../e2e/fixtureRailway';
import { Track } from '../src/consist';
import { neighbours, RailSigns, until } from '../src/railSigns';
import { ARRIVING, type Line } from '../src/railway';
import { Timetable } from '../src/timetable';
import { fakeCanvas } from './canvas.fixture';

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => void (canvases = fakeCanvas()));
afterEach(() => vi.restoreAllMocks());

const lines: Line[] = railway.tracks.map((data) => {
  const track = new Track(data.points);
  const stops = data.stops.map((stop) => stop.s);
  return { data, track, timetable: new Timetable(track.length, stops, 0) };
});

const written = (): string[] => canvases.all.flatMap((context) => context.of('fillText').map((call) => call.args[0] as string));

describe('how long until a train', () => {
  it('is said as a board says it', () => {
    expect(until(0)).toEqual(['停車中', 'Boarding']);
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

describe('the signs of the line', () => {
  it('are lettered with the names, numbers and ways of their stations', () => {
    new RailSigns(railway, 1);
    for (const words of ['試験上', 'Test Lower', 'JY', '18', '番線', '出口', 'Exit', '試験改札', 'Test Gate']) {
      expect(written()).toContain(words);
    }
  });

  it('can be read from either side', () => {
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

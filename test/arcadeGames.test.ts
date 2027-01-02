// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { highRise } from '../src/games/highRise';
import { longTrain } from '../src/games/longTrain';
import { canvasIn, onSwipe, shuffled, type Way } from '../src/games/miniGame';
import * as site from '../src/games/site';
import * as track from '../src/games/track';
import { mulberry32 } from '../src/math';
import { fakeCanvas } from './canvas.fixture';
import { drag, finger, playing } from './games.fixture';

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => (canvases = fakeCanvas()));
afterEach(() => void vi.restoreAllMocks());

describe('what the games share', () => {
  it('shuffles without losing any, and leaves the list as it was', () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8];
    const mixed = shuffled(list, mulberry32(1));
    expect(mixed).not.toEqual(list);
    expect([...mixed].sort()).toEqual(list);
    expect(list).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('tells each way that a finger has gone', () => {
    const node = document.createElement('div');
    const ways: Way[] = [];
    onSwipe(node, 20, (way) => ways.push(way));
    drag(node, [0, 0], [10, 3], [25, 5], [27, 30], [0, 32], [2, 8]);
    node.dispatchEvent(new PointerEvent('pointermove', { clientX: 200 }));
    expect(ways).toEqual(['right', 'down', 'left', 'up']);
    // or only the first of them, until the finger is lifted
    const other = document.createElement('div');
    ways.length = 0;
    onSwipe(other, 20, (way) => ways.push(way), true);
    drag(other, [0, 0], [25, 5], [60, 5], [60, 90]);
    drag(other, [0, 0], [0, 25]);
    expect(ways).toEqual(['right', 'down']);
  });

  it('follows the finger that came last, and none that was called off', () => {
    const node = document.createElement('div');
    const ways: Way[] = [];
    onSwipe(node, 20, (way) => ways.push(way));
    finger(node, 'down', [0, 0], 1);
    finger(node, 'down', [100, 0], 2);
    finger(node, 'move', [30, 0], 1);
    finger(node, 'up', [30, 0], 1);
    expect(ways).toEqual([]);
    finger(node, 'move', [100, 30], 2);
    expect(ways).toEqual(['down']);
    finger(node, 'cancel', [100, 30], 2);
    finger(node, 'move', [200, 30], 2);
    expect(ways).toEqual(['down']);
  });

  it('has a canvas as sharp as the screen, whatever size it takes', () => {
    const canvas = canvasIn(document.body);
    const size = vi.spyOn(canvas.node, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(canvas.node, 'clientHeight', 'get').mockReturnValue(50);
    vi.stubGlobal('devicePixelRatio', 3);
    expect(canvas.begin()).toMatchObject({ w: 100, h: 50 });
    expect([canvas.node.width, canvas.node.height]).toEqual([200, 100]);
    size.mockReturnValue(120);
    canvas.begin();
    expect(canvas.node.width).toBe(240);
    vi.unstubAllGlobals();
  });
});

describe('the track of Long Train', () => {
  const go = (it: track.Track, ...ways: Way[]) => ways.map((way) => (it.turn(way), it.go()));

  it('steers, but not back into itself', () => {
    const it = new track.Track(mulberry32(1));
    it.passenger = { x: 0, y: 0 };
    expect(go(it, 'left', 'up', 'down', 'left')).toEqual(['on', 'on', 'on', 'on']);
    expect([it.way, it.cars]).toEqual([
      'left',
      [
        { x: 4, y: 5 },
        { x: 5, y: 5 },
        { x: 5, y: 6 },
      ],
    ]);
  });

  it('remembers two turns made quickly, and no more', () => {
    const it = new track.Track(mulberry32(1));
    it.passenger = { x: 0, y: 0 };
    for (const way of ['up', 'left', 'down'] as const) it.turn(way);
    it.go();
    it.go();
    it.go();
    expect(it.cars[0]).toEqual({ x: 2, y: 6 });
  });

  it('gets a car for each passenger, and a building at each station', () => {
    const it = new track.Track(mulberry32(1));
    const pace = it.pace;
    for (let i = 1; i <= track.PER_STATION; i++) {
      it.passenger = { x: it.cars[0].x + 1, y: 7 };
      expect(it.go()).toBe('boarded');
      expect([it.boarded, it.cars.length]).toEqual([i, 3 + i]);
      expect(it.cars).not.toContainEqual(it.passenger);
    }
    expect(it.buildings).toHaveLength(1);
    expect(it.pace).toBeLessThan(pace);
    it.boarded = 1000;
    expect(it.pace).toBe(95);
  });

  it('ends at the edge, at a building and at itself, but may follow its last car', () => {
    const edge = new track.Track(mulberry32(1));
    edge.passenger = { x: 0, y: 0 };
    const came = Array.from({ length: 9 }, () => edge.go());
    expect(came.slice(-2)).toEqual(['on', 'crash']);
    expect(edge.cars[0].x).toBe(track.COLUMNS - 1);
    const building = new track.Track(mulberry32(1));
    building.buildings = [{ x: 5, y: 7 }];
    expect([building.blocked, building.go()]).toEqual([true, 'crash']);
    const round = new track.Track(mulberry32(1));
    round.passenger = { x: 0, y: 0 };
    round.cars = [
      { x: 4, y: 7 },
      { x: 4, y: 8 },
      { x: 5, y: 8 },
      { x: 5, y: 7 },
    ];
    expect(round.go()).toBe('on');
    round.cars.push({ x: 0, y: 1 });
    expect(go(round, 'down')).toEqual(['crash']);
  });

  it('never builds at the edge, at another building or close before the train', () => {
    for (let seed = 0; seed < 20; seed++) {
      const it = new track.Track(mulberry32(seed));
      for (let i = 0; i < 100; i++) {
        it.cars = [4, 3, 2].map((x) => ({ x, y: 7 }));
        it.buildings = it.buildings.filter(({ x, y }) => y !== 7 || x !== 5);
        it.passenger = { x: 5, y: 7 };
        it.go();
      }
      expect(it.buildings.length).toBeGreaterThan(5);
      for (const b of it.buildings) {
        expect(b.x > 0 && b.y > 0 && b.x < track.COLUMNS - 1 && b.y < track.ROWS - 1).toBe(true);
        expect(it.buildings.filter((c) => Math.max(Math.abs(b.x - c.x), Math.abs(b.y - c.y)) <= 1)).toEqual([b]);
      }
    }
  });
});

/** Steers to the passenger by the way that is free, as far as that goes. */
function drive(it: ReturnType<typeof playing>, spy: { current?: track.Track }, passengers: number): void {
  const KEY = { left: 'ArrowLeft', right: 'KeyD', up: 'KeyW', down: 'ArrowDown' };
  for (let i = 0; i < 5000 && !it.results.length && Number(it.stats.Passengers) < passengers; i++) {
    const { cars, passenger, way } = spy.current!;
    const [dx, dy] = [passenger!.x - cars[0].x, passenger!.y - cars[0].y];
    const want: Way = dx && way !== (dx > 0 ? 'left' : 'right') ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    it.keys(KEY[want]);
    it.run(20);
  }
}

describe('Long Train', () => {
  it('picks up passengers from station to station', () => {
    const spy: { current?: track.Track } = {};
    vi.spyOn(track.Track.prototype, 'turn').mockImplementationOnce(function (this: track.Track) {
      spy.current = this;
    });
    const it = playing(longTrain);
    it.keys('ArrowUp');
    expect(it.stats).toEqual({ Passengers: '0', Stations: '0' });
    drive(it, spy, 5);
    expect(it.sounds).toEqual(['passenger', 'passenger', 'passenger', 'passenger', 'arrival']);
    expect([it.stats, it.told]).toEqual([{ Passengers: '5', Stations: '1' }, ['Now at Yoyogi']]);
    // the train and all that is in the town are drawn
    const [canvas] = canvases.all;
    expect(canvas.of('rotate').length).toBeGreaterThan(100);
  });

  it('gives a moment more at the edge, and then it is over', () => {
    const it = playing(longTrain);
    // eight cells to the edge, at 210 ms each
    it.run(8 * 210 + 200);
    expect(it.results).toEqual([]);
    it.run(120);
    expect(it.results).toEqual([
      {
        ending: 'halt',
        won: false,
        words: expect.arrayContaining(['End of the line']),
        line: expect.arrayContaining(['You came as far as Shinjuku with 0 passengers.']),
      },
    ]);
    it.run(1000);
    expect(it.results).toHaveLength(1);
  });

  it('is won once the train fills the town', () => {
    const spy: { current?: track.Track } = {};
    vi.spyOn(track.Track.prototype, 'turn').mockImplementationOnce(function (this: track.Track) {
      spy.current = this;
    });
    const it = playing(longTrain);
    it.keys('ArrowUp');
    const town = spy.current!;
    const cells = Array.from({ length: track.COLUMNS * track.ROWS }, (_, i) => ({
      x: i % track.COLUMNS,
      y: Math.floor(i / track.COLUMNS),
    }));
    // all of it but the cell before the train, where the last passenger waits
    town.passenger = { x: 5, y: 7 };
    town.cars = [{ x: 4, y: 7 }, ...cells.filter(({ x, y }) => y !== 7 || (x !== 4 && x !== 5))];
    it.run(400);
    expect(it.results).toEqual([
      {
        won: true,
        words: expect.arrayContaining(['Full house']),
        line: expect.arrayContaining(['The train fills the whole town, with 1 passenger aboard.']),
      },
    ]);
    expect(it.scores).toEqual([1]);
  });

  it('turns by a swipe in that moment', () => {
    const it = playing(longTrain);
    it.run(8 * 210 + 200);
    drag(it.field, [0, 0], [0, -30]);
    it.run(400);
    expect(it.results).toEqual([]);
    expect(it.play.key!('KeyQ', false)).toBe(false);
  });
});

describe('the site of High-Rise', () => {
  const plan = (it: site.Site): string[] =>
    Array.from({ length: site.ROWS }, (_, y) =>
      it.rooms
        .slice(y * site.COLUMNS, (y + 1) * site.COLUMNS)
        .map((room) => (room ? '#' : '.'))
        .join(''),
    );
  const fill = (it: site.Site, y: number, row: string): void =>
    [...row].forEach((c, x) => (it.rooms[y * site.COLUMNS + x] = c === '#' ? { part: 0, id: 99, lit: false } : null));
  /** The site with this kind of part on the crane. */
  const hanging = (kind: number): site.Site => {
    const it = new site.Site(mulberry32(1));
    it.next = kind;
    it.hang();
    return it;
  };

  it('hangs each part at the top, in the middle', () => {
    for (let kind = 0; kind < site.PARTS.length; kind++) {
      const { part } = hanging(kind);
      expect(Math.min(...part.rooms.map(([, y]) => part.y + y))).toBe(0);
      const across = part.rooms.map(([x]) => part.x + x);
      expect(Math.min(...across)).toBeGreaterThanOrEqual(2);
      expect(Math.max(...across)).toBeLessThanOrEqual(5);
    }
  });

  it('moves a part as far as the edge and what stands there', () => {
    const it = hanging(3);
    while (it.move(-1, 0));
    expect(it.part.x).toBe(0);
    while (it.move(1, 0));
    expect(it.part.x).toBe(6);
    expect(it.drop).toBe(10);
    fill(it, 6, '.......#');
    expect(it.drop).toBe(4);
    it.move(0, it.drop);
    expect(it.move(0, 1)).toBe(false);
  });

  it('turns a part, aside from a wall if it has to, and back after four turns', () => {
    const it = hanging(1);
    // right off the crane, too
    expect(it.turn()).toBe(true);
    expect(it.part.rooms.map(([x]) => x)).toEqual([1, 1, 1]);
    while (it.move(-1, 0));
    expect(it.part.x).toBe(-1);
    it.turn();
    expect(it.part.x).toBe(0);
    const free = hanging(1);
    free.move(0, 3);
    const flat = JSON.stringify(free.part);
    for (let i = 0; i < 4; i++) free.turn();
    expect(JSON.stringify(free.part)).toBe(flat);
    // in a shaft one wide there is no room to
    const shaft = hanging(1);
    shaft.turn();
    for (let y = 0; y < site.ROWS; y++) fill(shaft, y, '###.####');
    expect(shaft.turn()).toBe(false);
  });

  it('hands over the floors that are full, and lets down what is over them', () => {
    const it = hanging(3);
    fill(it, 9, '#.......');
    fill(it, 10, '###..###');
    fill(it, 11, '###..###');
    it.move(0, it.drop);
    const full = it.land();
    expect(full).toEqual([10, 11]);
    it.light(full);
    expect(it.rooms.slice(80).every((room) => room!.lit)).toBe(true);
    it.handOver(full);
    expect(plan(it)).toEqual([...Array(11).fill('........'), '#.......']);
  });

  it('has no room for another part once it is built up to the crane', () => {
    const it = hanging(3);
    fill(it, 0, '...##...');
    expect(it.hang()).toBe(false);
  });
});

describe('High-Rise', () => {
  const rooms = () =>
    canvases.all[0].calls.filter(({ op, fillStyle }) => op === 'fillRect' && ['#fff0a8', '#2b3350'].includes(fillStyle)).length;

  it('lets the part down by itself and brings the next, until there is no room', () => {
    const it = playing(highRise);
    expect(it.stats).toEqual({ Floors: '0', Speed: '1' });
    it.run(120_000);
    expect(it.results).toEqual([
      { won: false, words: expect.arrayContaining(['No room left']), line: expect.arrayContaining(['0 floors handed over.']) },
    ]);
    // all of it is still on view
    canvases.all[0].calls.length = 0;
    it.run(20);
    expect(rooms()).toBeGreaterThan(12);
  });

  it('hands over the floors that the player fills, faster as they go', () => {
    const land = vi.spyOn(site.Site.prototype, 'land');
    const it = playing(highRise);
    land.mockReturnValueOnce([10, 11]);
    vi.spyOn(site.Site.prototype, 'light').mockImplementation(() => {});
    it.keys('Space');
    expect([it.stats, it.told]).toEqual([{ Floors: '3', Speed: '1' }, ['2 floors at once']]);
    expect(it.sounds).toEqual(['block', 'floor']);
    // while they light up nothing moves
    it.keys('Space');
    expect(land).toHaveBeenCalledOnce();
    it.run(400);
    land.mockReturnValueOnce([8, 9, 10, 11]);
    it.keys('Space');
    it.run(400);
    expect(it.stats).toEqual({ Floors: '13', Speed: '2' });
    land.mockReturnValueOnce([11]);
    it.keys('Space');
    expect([it.stats.Floors, it.told.length]).toEqual(['14', 2]);
  });

  it('is played with keys, with its buttons and with a finger alike', () => {
    const [move, turn, land] = (['move', 'turn', 'land'] as const).map((name) => vi.spyOn(site.Site.prototype, name));
    const did = () => {
      const all = [move.mock.calls.filter(([, y]) => !y).map(([x]) => x), turn.mock.calls.length, land.mock.calls.length];
      for (const spy of [move, turn, land]) spy.mockClear();
      return all;
    };
    const it = playing(highRise);
    const canvas = it.field.querySelector('canvas')!;
    it.keys('ArrowLeft', 'KeyD', 'ArrowUp', 'Space');
    expect(did()).toEqual([[-1, 1], 1, 1]);
    for (const label of ['Left', 'Right', 'Turn', 'Drop']) it.press(label);
    expect(did()).toEqual([[-1, 1], 1, 1]);
    drag(canvas, [100, 100], [70, 100], [40, 102], [80, 100]);
    expect(did()).toEqual([[-1, -1, 1], 0, 0]);
    drag(canvas, [100, 100], [103, 102]);
    expect(did()).toEqual([[], 1, 0]);
    drag(canvas, [100, 100], [104, 160]);
    expect(did()).toEqual([[], 0, 1]);
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 500 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: 500 }));
    expect(did()).toEqual([[], 0, 0]);
    finger(canvas, 'down', [100, 100]);
    finger(canvas, 'cancel', [100, 100]);
    finger(canvas, 'move', [200, 100]);
    expect(did()).toEqual([[], 0, 0]);
    // held down, a key moves the part on and no more
    for (const code of ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Space']) expect(it.play.key!(code, true)).toBe(true);
    expect(did()).toEqual([[1, 1], 0, 0]);
    it.keys('ArrowDown');
    expect(move).toHaveBeenLastCalledWith(0, 1);
    expect(it.play.key!('KeyQ', false)).toBe(false);
  });
});

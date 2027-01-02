// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bento, ORDERS } from '../src/games/bento';
import { fireworks } from '../src/games/fireworks';
import { MatchBoard, type Cleared, type Power } from '../src/games/matchThree';
import { MatchView } from '../src/games/matchView';
import { mulberry32 } from '../src/math';
import { fakeCanvas } from './canvas.fixture';
import { drag, finger, playing } from './games.fixture';

/** A board with these kinds of pieces, a digit each. */
function laid(rows: string[], powers = false): MatchBoard {
  const board = new MatchBoard(rows[0].length, rows.length, 9, mulberry32(3), powers);
  lay(board, rows);
  return board;
}
function lay(board: MatchBoard, rows: string[]): void {
  board.cells = [...rows.join('')].map((c, i) => ({ id: 1000 + i, kind: Number(c) }));
}
const shown = (board: MatchBoard): string[] =>
  Array.from({ length: board.rows }, (_, y) =>
    board.cells
      .slice(y * board.columns, (y + 1) * board.columns)
      .map((piece) => (piece ? ({ row: '-', column: '|', square: '#' }[piece.power as Power] ?? piece.kind) : '.'))
      .join(''),
  );

describe('the board of the match-three games', () => {
  it('starts with a move to make and nothing in a line', () => {
    for (let seed = 0; seed < 50; seed++) {
      const board = new MatchBoard(7, 8, 5, mulberry32(seed));
      expect(board.cells).toHaveLength(56);
      expect(board.matched).toBe(false);
      expect(board.move()).not.toBeNull();
    }
  });

  it('has neighbours beside, above and below, but not round the edge', () => {
    const board = laid(['0123', '4567', '8012']);
    expect([board.next(0, 1), board.next(1, 5), board.next(5, 1)]).toEqual([true, true, true]);
    expect([board.next(3, 4), board.next(0, 5), board.next(0, 2)]).toEqual([false, false, false]);
  });

  it('takes away three in a line, and lets the rest fall', () => {
    const board = laid(['1234', '5000', '6781']);
    expect(board.matched).toBe(true);
    const { gone, lines } = board.clear();
    expect([gone.map(({ at }) => at).sort(), lines]).toEqual([[5, 6, 7], [3]]);
    expect(shown(board)).toEqual(['1234', '5...', '6781']);
    const from = board.fall();
    expect(shown(board).map((row) => row.slice(1))[1]).toBe('234');
    expect(shown(board)[0][0]).toBe('1');
    // the new ones come from right over the board
    expect(board.cells.slice(1, 4).map((piece) => from.get(piece!.id))).toEqual([-1, -1, -1]);
    expect(from.size).toBe(3);
  });

  it('leaves a power for four in a line, five or a corner, where the swap was', () => {
    const four = laid(['1234', '0000', '6781'], true);
    expect(four.clear([6, 2]).lines).toEqual([4]);
    expect(shown(four)[1]).toBe('..-.');
    const down = laid(['012', '034', '056', '078'], true);
    down.clear();
    expect(shown(down).map((row) => row[0])).toEqual(['.', '.', '|', '.']);
    const corner = laid(['0001', '0234', '0567'], true);
    expect(corner.clear([0, 3]).lines).toEqual([3]);
    expect(shown(corner)).toEqual(['#..1', '.234', '.567']);
    // without powers they only go
    const plain = laid(['1234', '0000', '6781']);
    plain.clear([6, 2]);
    expect(shown(plain)[1]).toBe('....');
  });

  it('clears a line or a square with a power, and what that hits in turn', () => {
    const rows = ['12345', '23000', '34512', '45123'];
    const power = (at: number, kind: Power, board: MatchBoard) => (board.cells[at] = { ...board.cells[at]!, power: kind });
    const row = laid(rows, true);
    power(7, 'row', row);
    row.clear();
    expect(shown(row)).toEqual(['12345', '.....', '34512', '45123']);
    const both = laid(rows, true);
    power(7, 'row', both);
    power(5, 'column', both);
    both.clear();
    expect(shown(both)).toEqual(['.2345', '.....', '.4512', '.5123']);
    const square = laid(rows, true);
    power(8, 'square', square);
    square.clear();
    expect(shown(square)).toEqual(['12...', '23...', '34...', '45123']);
  });

  it('finds the last move there is, and mixes the pieces when there is none', () => {
    const board = laid(['0102', '3045', '2673']);
    expect(board.move()).toEqual([1, 5]);
    const stuck = laid(['0123', '4501', '2345', '0011']);
    expect(stuck.move()).toBeNull();
    const before = stuck.cells.map((piece) => piece!.id).sort();
    lay(stuck, ['0123', '4501', '2345', '0001']);
    stuck.shuffle();
    expect([stuck.matched, stuck.move() !== null]).toEqual([false, true]);
    expect(stuck.cells.map((piece) => piece!.id).sort()).toEqual(before);
  });
});

describe('a match-three board on the screen', () => {
  // 0 and 1 in the second row swap into three 0s
  const rows = ['0123', '1045', '0367', '8258'];
  let board: MatchBoard;
  let view: MatchView;
  const on = { swapped: vi.fn<() => void>(), cleared: vi.fn<(cleared: Cleared, chain: number) => void>(), settled: vi.fn<() => void>() };
  beforeEach(() => {
    board = new MatchBoard(4, 4, 9, mulberry32(5));
    lay(board, rows);
    vi.clearAllMocks();
    view = new MatchView(board, ({ kind }) => `<b>${kind}</b>`, on);
    document.body.replaceChildren(view.node);
  });
  const tile = (cell: number): HTMLElement => {
    const spot = `translate(${(cell % 4) * 100}%, ${Math.floor(cell / 4) * 100}%)`;
    return [...view.node.querySelectorAll<HTMLElement>('.tile')].find((node) => node.style.transform === spot)!;
  };
  const settle = (): void => {
    for (let i = 0; i < 1000 && (view.busy || i < 20); i++) view.frame(20);
  };

  it('swaps by a drag to the side, and fills up what went', () => {
    const [a, b] = [tile(4), tile(5)];
    expect([a.textContent, b.textContent]).toEqual(['1', '0']);
    drag(a, [100, 100], [103, 101], [140, 104]);
    expect([tile(4), tile(5)]).toEqual([b, a]);
    expect(on.swapped).toHaveBeenCalledOnce();
    settle();
    expect(on.cleared.mock.calls[0][0].gone.map(({ at }) => at)).toEqual([0, 4, 8]);
    expect(on.cleared.mock.calls[0][1]).toBe(1);
    expect(on.settled).toHaveBeenCalledOnce();
    expect(view.node.querySelectorAll('.tile')).toHaveLength(16);
    expect(view.node.querySelectorAll('.gone')).toHaveLength(0);
    expect(board.matched).toBe(false);
  });

  it('puts a pair back that makes no line, at no cost', () => {
    drag(tile(2), [0, 0], [0, 40]);
    expect(shown(board)[0]).toBe('0143');
    // it is not to be hurried
    drag(tile(4), [0, 0], [40, 0]);
    settle();
    expect(shown(board)).toEqual(rows);
    expect([on.swapped, on.cleared, on.settled].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0]);
    // nor does anything come of a drag over the edge
    drag(tile(0), [0, 0], [-40, 0]);
    drag(tile(0), [0, 0], [0, -40]);
    // or of one that was called off
    finger(tile(4), 'down', [0, 0]);
    finger(tile(4), 'cancel', [0, 0]);
    finger(tile(4), 'move', [40, 0]);
    expect([view.busy, view.node.querySelector('.picked')]).toEqual([false, null]);
  });

  it('swaps by a tap on one and a tap on its neighbour', () => {
    drag(tile(4), [0, 0]);
    expect(tile(4).classList.contains('picked')).toBe(true);
    drag(tile(4), [0, 0]);
    expect(tile(4).classList.contains('picked')).toBe(false);
    drag(tile(15), [0, 0]);
    // too far off: that one is picked instead
    drag(tile(4), [0, 0]);
    expect([tile(15), tile(4)].map((node) => node.classList.contains('picked'))).toEqual([false, true]);
    drag(tile(5), [0, 0]);
    expect(on.swapped).toHaveBeenCalledOnce();
  });

  it('keeps to the piece that was picked while others fall', () => {
    // the three 0s of the first column go, and the 3 over them comes down
    lay(board, ['3123', '1045', '0367', '0258']);
    vi.spyOn(board, 'move').mockReturnValue([0, 1]);
    document.body.replaceChildren((view = new MatchView(board, ({ kind }) => `<b>${kind}</b>`, on)).node);
    const top = tile(0);
    drag(tile(4), [0, 0], [40, 0]);
    while (!view.node.querySelector('.gone')) view.frame(20);
    // one that goes cannot be picked
    drag(view.node.querySelector('.gone')!, [0, 0]);
    expect(view.node.querySelector('.picked')).toBeNull();
    drag(top, [0, 0]);
    settle();
    expect(tile(12)).toBe(top);
    const cursor = view.node.querySelector<HTMLElement>('.cursor')!;
    expect([top.classList.contains('picked'), cursor.style.transform]).toEqual([true, top.style.transform]);
    // its neighbour of before is not beside it any more
    drag(tile(1), [0, 0]);
    expect([view.busy, tile(1).classList.contains('picked')]).toEqual([false, true]);
  });

  it('is played with the keys', () => {
    const cursor = view.node.querySelector<HTMLElement>('.cursor')!;
    expect(view.node.classList.contains('keys')).toBe(false);
    for (const code of ['ArrowUp', 'ArrowLeft']) expect(view.key(code, false)).toBe(true);
    expect([view.node.classList.contains('keys'), cursor.style.transform]).toEqual([true, 'translate(100%, 100%)']);
    view.key('KeyA', false);
    view.key('KeyA', false);
    expect(cursor.style.transform).toBe('translate(0%, 100%)');
    view.key('Enter', false);
    expect(cursor.classList.contains('on')).toBe(true);
    expect(view.key('Enter', true)).toBe(true);
    expect(cursor.classList.contains('on')).toBe(true);
    view.key('Space', false);
    expect(cursor.classList.contains('on')).toBe(false);
    view.key('Enter', false);
    view.key('ArrowRight', false);
    expect(on.swapped).toHaveBeenCalledOnce();
    expect([cursor.classList.contains('on'), cursor.style.transform]).toEqual([false, 'translate(100%, 100%)']);
    expect(view.key('KeyQ', false)).toBe(false);
  });

  it('shows a move to whoever finds none for a while', () => {
    const hints = () => view.node.querySelectorAll('.hint').length;
    for (let i = 0; i < 290; i++) view.frame(20);
    expect(hints()).toBe(0);
    for (let i = 0; i < 20; i++) view.frame(20);
    expect(hints()).toBe(2);
  });

  it('mixes the pieces when there is no move left', () => {
    drag(tile(4), [0, 0], [40, 0]);
    const move = vi.spyOn(board, 'move').mockReturnValueOnce(null);
    const shuffle = vi.spyOn(board, 'shuffle');
    settle();
    expect(move).toHaveBeenCalled();
    expect(shuffle).toHaveBeenCalledOnce();
    expect(tile(0)).toBeDefined();
  });

  it('stands still once stopped', () => {
    view.stop();
    drag(tile(4), [0, 0], [40, 0]);
    settle();
    expect(shown(board)).toEqual(rows);
  });
});

/** Plays a match-three game with whatever move there is until it is over. */
function playOut(it: ReturnType<typeof playing>, most = 400): void {
  const tile = (cell: number, columns: number): Element => {
    const spot = `translate(${(cell % columns) * 100}%, ${Math.floor(cell / columns) * 100}%)`;
    return [...it.field.querySelectorAll<HTMLElement>('.tile')].find((node) => node.style.transform === spot)!;
  };
  const kinds = () => {
    const at = new Map<string, string>();
    for (const node of it.field.querySelectorAll<HTMLElement>('.tile'))
      at.set(node.style.transform, node.innerHTML.replace(/<g class="power.*/, ''));
    return at;
  };
  for (let turn = 0; turn < most && !it.results.length; turn++) {
    const seen = kinds();
    const [columns, rows] = [7, seen.size / 7];
    const ids = [...new Set(seen.values())];
    const board = new MatchBoard(columns, rows, 9, mulberry32(1));
    board.cells = board.cells.map((_, i) => ({
      id: i,
      kind: ids.indexOf(seen.get(`translate(${(i % columns) * 100}%, ${Math.floor(i / columns) * 100}%)`)!),
    }));
    const [a, b] = board.move()!;
    drag(tile(a, columns), [0, 0]);
    drag(tile(b, columns), [0, 0]);
    it.run(1500);
  }
}

describe('Bento Box', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('has orders that can be filled from what is on the tray', () => {
    const foods = ['onigiri', 'egg', 'plum', 'beans', 'shrimp', 'aubergine'];
    for (const { kinds, order } of ORDERS) for (const food of Object.keys(order)) expect(foods.indexOf(food)).toBeLessThan(kinds);
    const choices = bento.choices!(() => 2);
    expect(choices.map(({ locked }) => locked)).toEqual(ORDERS.map((_, i) => i > 2));
    expect([bento.record.show(3), choices[4].label]).toEqual(['3/12', '5']);
  });

  it('fills the order, or runs out of moves', () => {
    const results = Array.from({ length: 12 }, (_, seed) => {
      const it = playing(bento, 0, seed);
      expect(it.stats).toEqual({ Order: '1', 'Moves left': '16' });
      expect(it.field.querySelector('.order')!.textContent).toBe('1212');
      playOut(it);
      const [{ won, line }] = it.results;
      const filled = [...it.field.querySelectorAll('.order span')].every((chip) => chip.textContent === '✓' && chip.className === 'filled');
      expect(it.sounds).toContain('food');
      expect(it.results[0].ending).toBe(won ? 'order' : undefined);
      expect([filled, it.scores]).toEqual([won, won ? [1] : []]);
      if (won) expect(line[1]).toMatch(new RegExp(`with ${it.stats['Moves left']} moves? to spare`));
      else expect(it.stats['Moves left']).toBe('0');
      return won;
    });
    expect(results).toContain(true);
    // the last order is not for whoever takes the first move there is
    const hard = Array.from({ length: 6 }, (_, seed) => {
      const it = playing(bento, 11, seed);
      playOut(it);
      return it.results[0].won;
    });
    expect(hard).toContain(false);
  });
});

describe('Fireworks', () => {
  beforeEach(() => void fakeCanvas());
  afterEach(() => void vi.restoreAllMocks());

  it('ends after sixty seconds', () => {
    const it = playing(fireworks);
    expect(it.stats).toEqual({ Seconds: '60', Points: '0' });
    it.run(59_500);
    expect(it.sounds).toEqual(Array(5).fill('tick'));
    expect([it.stats.Seconds, it.results.length]).toEqual(['1', 0]);
    it.run(600);
    expect(it.results).toEqual([
      expect.objectContaining({ won: true, line: expect.arrayContaining(['0 points went up over the river.']) }),
    ]);
    it.run(1000);
    expect(it.results).toHaveLength(1);
  });

  it('leaves no time for another move after one that came to nothing', () => {
    const it = playing(fireworks);
    it.run(59_900);
    const corner = [...it.field.querySelectorAll<HTMLElement>('.tile')].find((node) => node.style.transform === 'translate(0%, 0%)')!;
    drag(corner, [0, 0], [40, 0]);
    it.run(160);
    expect(it.results).toHaveLength(0);
    it.run(20);
    expect([it.results.length, it.stats.Points]).toEqual([1, '0']);
  });

  it('counts what goes up, more in a chain, and gives time back for four and five', () => {
    const it = playing(fireworks, 0, 4);
    playOut(it);
    const points = Number(it.stats.Points.replace(',', ''));
    expect(it.sounds.slice(0, 2)).toEqual(['whistle', 'burst']);
    expect(points).toBeGreaterThan(1000);
    expect(points % 10).toBe(0);
    expect(it.scores.at(-1)).toBe(points);
    expect(it.results[0]).toMatchObject({ line: expect.arrayContaining([`${it.stats.Points} points went up over the river.`]) });
    expect(it.told.some((words) => /^[24] more seconds$/.test(words))).toBe(true);
    expect(fireworks.record.show(12_345)).toBe('12,345');
  });

  it('sends the shells up over the board, or beside it with the phone on its side', () => {
    const { all } = fakeCanvas();
    for (const top of [300, 10]) {
      const it = playing(fireworks);
      vi.spyOn(it.field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 700));
      vi.spyOn(it.field.querySelector('.match')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, top, 200, 200));
      it.play.key!('KeyQ', false);
      playOut(it, 1);
      const { calls } = all.at(-1)!;
      // from its middle on, a rocket is one line, and after that there are sparks from where it was
      const strokes = calls.filter(({ op }) => op === 'stroke').length;
      expect(strokes).toBeGreaterThan(100);
      const lines = calls.filter(({ op }) => op === 'lineTo').map(({ args }) => args as [number, number]);
      const [x] = lines.find(([, y]) => y > 0)!;
      expect(top === 300 ? x >= 200 : x <= 200).toBe(true);
    }
  });

  it('has the far bank low wherever the board is beside the sky, in a field that is not wide too', () => {
    const { all } = fakeCanvas();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(474);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    const it = playing(fireworks);
    vi.spyOn(it.field.querySelector('.match')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(88, 12, 378, 378));
    it.run(20);
    // the river, from the bank down
    expect(
      all
        .at(-1)!
        .calls.filter(({ op }) => op === 'fillRect')
        .at(-1)!.args,
    ).toEqual([0, 320, 474, 80]);
  });
});

// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { doubleTickets, Tickets } from '../src/games/doubleTickets';
import { clock, numberPlace, puzzle, solve } from '../src/games/numberPlace';
import { mulberry32 } from '../src/math';
import { drag, playing } from './games.fixture';

afterEach(() => void vi.restoreAllMocks());

describe('the tickets of Double Tickets', () => {
  const laid = (...worths: number[]): Tickets => {
    const it = new Tickets(mulberry32(1));
    it.cells = Array.from({ length: 16 }, (_, i) => (worths[i] ? { id: 100 + i, worth: worths[i] } : null));
    return it;
  };
  const row = (it: Tickets, y = 0): number[] => it.cells.slice(y * 4, y * 4 + 4).map((ticket) => ticket?.worth ?? 0);

  it('start as two, of 2 or 4', () => {
    for (let seed = 0; seed < 20; seed++) {
      const worths = new Tickets(mulberry32(seed)).cells.flatMap((ticket) => (ticket ? [ticket.worth] : []));
      expect(worths).toHaveLength(2);
      expect(worths.every((worth) => worth === 2 || worth === 4)).toBe(true);
    }
  });

  it('slide to the end and join in pairs, once each', () => {
    const it = laid(2, 2, 2, 2);
    expect(it.slide('left')!.made.map(({ worth }) => worth)).toEqual([4, 4]);
    expect([row(it), it.score]).toEqual([[4, 4, 0, 0], 8]);
    const right = laid(4, 0, 2, 2);
    right.slide('right');
    expect(row(right)).toEqual([0, 0, 4, 4]);
    // the pair nearest to the end joins first
    const three = laid(2, 2, 2, 0);
    three.slide('right');
    expect(row(three)).toEqual([0, 0, 2, 4]);
  });

  it('slide up and down as well, and tell which went under', () => {
    const it = laid(2, 0, 0, 0, 0, 0, 0, 0, 2);
    const { under } = it.slide('down')!;
    expect(under).toEqual([
      { ticket: { id: 108, worth: 2 }, at: 12 },
      { ticket: { id: 100, worth: 2 }, at: 12 },
    ]);
    expect(row(it, 3)).toEqual([4, 0, 0, 0]);
    it.slide('up');
    expect(row(it)).toEqual([4, 0, 0, 0]);
    expect(it.slide('up')).toBeNull();
  });

  it('are stuck when all is full and no two alike are neighbours', () => {
    const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
    expect(laid(...full).stuck).toBe(true);
    expect(laid(...full.slice(0, 15)).stuck).toBe(false);
    expect(laid(...full.slice(0, 15), 4).stuck).toBe(false);
    // 4 at the end of a row and 4 at the start of the next are no neighbours
    expect(laid(...full).highest).toBe(4);
  });
});

describe('Double Tickets', () => {
  it('slides by keys and swipes, until nothing moves', () => {
    vi.useFakeTimers();
    const it = playing(doubleTickets);
    expect(it.field.querySelectorAll('.ticket')).toHaveLength(2);
    const slide = vi.spyOn(Tickets.prototype, 'slide');
    // a long swipe is one move
    drag(it.field, [100, 100], [140, 100], [180, 100], [220, 100]);
    expect(slide.mock.calls).toEqual([['right']]);
    vi.runAllTimers();
    const count = it.field.querySelectorAll('.ticket').length;
    for (let i = 0; i < 2000 && !it.results.length; i++) it.keys(...['ArrowLeft', 'KeyS', 'ArrowRight', 'KeyW'].slice(0, i % 9 ? 2 : 4));
    vi.runAllTimers();
    vi.useRealTimers();
    expect(count).toBeGreaterThanOrEqual(2);
    expect(it.field.querySelectorAll('.ticket')).toHaveLength(16);
    const { Score, Highest } = it.stats;
    expect(it.results).toEqual([
      {
        won: false,
        words: expect.arrayContaining(['No more moves']),
        line: expect.arrayContaining([`Your highest ticket was ${Highest}.`]),
      },
    ]);
    // told all the way, so that it counts even if the game is never finished
    expect(it.sounds).toContain('slide');
    expect(it.sounds).toContain('punch');
    expect(it.scores.length).toBeGreaterThan(50);
    expect(it.scores.at(-1)).toBe(Number(Score.replace(',', '')));
    it.keys('ArrowLeft', 'ArrowUp');
    expect(it.results).toHaveLength(1);
    expect([it.play.key!('KeyQ', false), doubleTickets.record.show(1234)]).toEqual([false, '1,234']);
  });

  it('makes one move for a key that is held down', () => {
    const it = playing(doubleTickets);
    const slide = vi.spyOn(Tickets.prototype, 'slide');
    it.play.key!('ArrowLeft', false);
    expect(it.play.key!('ArrowLeft', true)).toBe(true);
    expect(slide.mock.calls).toEqual([['left']]);
  });

  it('is won at 2048, and goes on', () => {
    const it = playing(doubleTickets);
    vi.spyOn(Tickets.prototype, 'highest', 'get').mockReturnValue(2048);
    it.keys('ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp');
    expect(it.told).toEqual(['You made 2048! Go on']);
    expect(it.results).toEqual([]);
    vi.spyOn(Tickets.prototype, 'stuck', 'get').mockReturnValue(true);
    it.keys('ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp');
    expect(it.results[0].won).toBe(true);
  });
});

describe('a sudoku', () => {
  it('has one solution, and no more clues than asked for where that is possible', () => {
    for (const [clues, most] of [
      [42, 42],
      [34, 34],
      [27, 34],
    ])
      for (let seed = 0; seed < 5; seed++) {
        const { given, solution } = puzzle(clues, mulberry32(seed));
        const count = given.filter(Boolean).length;
        expect(count).toBeLessThanOrEqual(most);
        expect(count).toBeGreaterThanOrEqual(clues - 1);
        expect(solve([...given], 2)).toBe(1);
        expect(given.every((digit, i) => !digit || digit === solution[i])).toBe(true);
        for (let n = 0; n < 9; n++) {
          const box = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
          for (const at of [(i: number) => Math.floor(i / 9), (i: number) => i % 9, box])
            expect(new Set(solution.filter((_, i) => at(i) === n)).size).toBe(9);
        }
      }
  });

  it('is told from one that has none or several', () => {
    expect(solve(Array(81).fill(0), 2)).toBe(2);
    const none = Array(81).fill(0);
    none.splice(0, 8, 1, 2, 3, 4, 5, 6, 7, 8);
    none[17] = 9;
    expect(solve(none, 2)).toBe(0);
  });
});

describe('Sudoku', () => {
  const start = (level = 0) => {
    const it = playing(numberPlace, level);
    const cells = [...it.field.querySelectorAll<HTMLElement>('.numbers > div')];
    const solution = cells.map((cell) => Number(cell.textContent));
    solve(solution, 1);
    const at = () => cells.findIndex((cell) => cell.classList.contains('at'));
    const go = (cell: number) => cells[cell].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const empty = cells.flatMap((cell, i) => (cell.textContent ? [] : [i]));
    return { it, cells, solution, at, go, empty };
  };

  it('is solved by writing in every number, and has a best time for each level', () => {
    const { it, cells, solution, go, empty } = start();
    expect(it.stats).toEqual({ Time: '0:00', 'Still empty': String(empty.length) });
    it.run(65_000);
    for (const cell of empty) {
      expect(it.results).toEqual([]);
      go(cell);
      it.keys(`Digit${solution[cell]}`);
    }
    expect(it.stats).toEqual({ Time: '1:05', 'Still empty': '0' });
    expect(it.results).toEqual([expect.objectContaining({ won: true, line: expect.arrayContaining(['Easy in 1:05.']) })]);
    expect(it.sounds.at(-1)).toBe('pencil');
    expect(it.results[0].ending).toBe('solved');
    expect(it.scores).toEqual([65]);
    expect([...it.controls.querySelectorAll('button')].filter((b) => b.disabled)).toHaveLength(9);
    // and that is that
    it.run(5000);
    it.keys('Digit1', 'Backspace');
    it.press('Hint');
    expect([it.stats.Time, it.results.length, cells.every((cell) => cell.textContent)]).toEqual(['1:05', 1, true]);
    expect(numberPlace.choices!((i) => (i ? undefined : 65)).map(({ label, small }) => [label, small])).toEqual([
      ['Easy', '1:05'],
      ['Medium', undefined],
      ['Hard', undefined],
    ]);
    expect(clock(600)).toBe('10:00');
  });

  it('shows where one is, what is alike and what is wrong', () => {
    const { it, cells, solution, at, go, empty } = start();
    go(40);
    it.keys('ArrowRight', 'KeyS');
    expect(at()).toBe(50);
    go(0);
    it.keys('ArrowUp', 'ArrowLeft');
    expect(at()).toBe(80);
    const [cell] = empty;
    go(cell);
    const row = cells.slice(Math.floor(cell / 9) * 9, Math.floor(cell / 9) * 9 + 9);
    expect(row.filter((c) => c.classList.contains('near'))).toHaveLength(8);
    const clash = Number(row.find((c) => c.classList.contains('given'))!.textContent);
    it.press(`Write ${clash}`);
    expect(cells[cell].classList.contains('wrong')).toBe(true);
    expect(cells.filter((c) => c.classList.contains('same')).every((c) => c.textContent === String(clash))).toBe(true);
    // the same again takes it back, as does erasing
    it.press(`Write ${clash}`);
    expect(cells[cell].textContent).toBe('');
    it.keys(`Digit${solution[cell]}`, 'Delete');
    expect(cells[cell].textContent).toBe('');
    // what was there from the start stays
    const given = cells.findIndex((c) => c.classList.contains('given'));
    const before = cells[given].textContent;
    go(given);
    it.keys('Backspace', 'Digit1', 'Digit2');
    it.press('Hint');
    expect([cells[given].textContent, it.stats.Time]).toEqual([before, '0:00']);
  });

  it('keeps notes, which go when the number is written nearby', () => {
    const { it, cells, go, empty } = start(2);
    const row = (i: number) => Math.floor(i / 9);
    const [a, b] = empty.flatMap((i) => empty.filter((j) => j > i && row(i) === row(j)).map((j) => [i, j]))[0];
    go(a);
    it.keys('KeyN', 'Digit3', 'Numpad7');
    expect(it.controls.querySelector('[aria-pressed]')!.getAttribute('aria-pressed')).toBe('true');
    expect(cells[a].textContent).toBe('37');
    it.keys('Digit7', 'Digit8');
    expect(it.sounds.slice(-2)).toEqual(['erase', 'pencil']);
    expect(cells[a].textContent).toBe('38');
    it.press('Notes');
    go(b);
    it.keys('Digit3');
    expect(cells[a].textContent).toBe('8');
    go(a);
    it.press('Erase');
    expect(cells[a].textContent).toBe('');
    expect(it.play.key!('KeyQ', false)).toBe(false);
  });

  it('leaves the notes nearby alone when a number is taken back', () => {
    const { it, cells, go, empty } = start(2);
    const row = (i: number) => Math.floor(i / 9);
    const [a, b] = empty.flatMap((i) => empty.filter((j) => j > i && row(i) === row(j)).map((j) => [i, j]))[0];
    go(b);
    it.keys('KeyN', 'Digit5', 'KeyN', 'Digit3');
    go(a);
    it.keys('KeyN', 'Digit3', 'KeyN');
    go(b);
    it.keys('Digit3');
    // its own notes are there again, too
    expect([cells[a].textContent, cells[b].textContent]).toEqual(['3', '5']);
  });

  it('writes once for a key that is held down', () => {
    const { it, cells, go, empty } = start(2);
    go(empty[0]);
    it.keys('Digit3');
    expect(it.play.key!('Digit3', true)).toBe(true);
    expect(cells[empty[0]].textContent).toBe('3');
    it.keys('KeyN');
    it.play.key!('KeyN', true);
    expect(it.controls.querySelector('[aria-pressed]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('gives a hint for thirty seconds', () => {
    const { it, cells, solution, go, empty } = start(1);
    go(empty[0]);
    it.keys('KeyN');
    it.press('Hint');
    expect([cells[empty[0]].textContent, it.stats.Time]).toEqual([String(solution[empty[0]]), '0:30']);
    it.press('Hint');
    expect(it.stats.Time).toBe('0:30');
  });
});

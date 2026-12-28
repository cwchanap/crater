/** Number Place, which the English-speaking world calls sudoku. Every puzzle is made on the spot and has one solution. */
import { make, pictogram } from '../dom';
import { numbersCover } from './art';
import { shuffled, wayOf, STEP, type MiniGame, type Random } from './miniGame';

const ALL = 0b111111111;
const boxOf = (i: number): number => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
/** The cells that may not have the same number as each cell. */
const PEERS = Array.from({ length: 81 }, (_, i) =>
  Array.from({ length: 81 }, (_, j) => j).filter(
    (j) => j !== i && (j % 9 === i % 9 || Math.floor(j / 9) === Math.floor(i / 9) || boxOf(j) === boxOf(i)),
  ),
);

/** How many ways there are to fill in `cells` (0 for empty), up to `most`. The last one found is left in `cells`. */
export function solve(cells: number[], most: number, random?: Random): number {
  let best = -1;
  let options = 0;
  let fewest = 10;
  for (let i = 0; i < 81 && fewest > 1; i++) {
    if (cells[i]) continue;
    let mask = ALL;
    for (const j of PEERS[i]) if (cells[j]) mask &= ~(1 << (cells[j] - 1));
    let count = 0;
    for (let m = mask; m; m &= m - 1) count++;
    if (count < fewest) [best, options, fewest] = [i, mask, count];
  }
  if (best < 0) return 1;
  let found = 0;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => options & (1 << (d - 1)));
  for (const digit of random ? shuffled(digits, random) : digits) {
    cells[best] = digit;
    found += solve(cells, most - found, random);
    if (found >= most) return found;
  }
  cells[best] = 0;
  return found;
}

export function puzzle(clues: number, random: Random): { given: number[]; solution: number[] } {
  const solution = Array<number>(81).fill(0);
  solve(solution, 1, random);
  const given = [...solution];
  let left = 81;
  // numbers go two by two, opposite each other, as long as there is still only one solution
  for (const i of shuffled(
    Array.from({ length: 41 }, (_, i) => i),
    random,
  )) {
    if (left <= clues) break;
    const pair = [...new Set([i, 80 - i])];
    const kept = pair.map((cell) => given[cell]);
    for (const cell of pair) given[cell] = 0;
    if (solve([...given], 2) === 1) left -= pair.length;
    else pair.forEach((cell, n) => (given[cell] = kept[n]));
  }
  return { given, solution };
}

const LEVELS = [
  { label: 'やさしい', small: 'Easy', clues: 42 },
  { label: 'ふつう', small: 'Medium', clues: 34 },
  { label: 'むずかしい', small: 'Hard', clues: 27 },
] as const;
/** Seconds that a hint costs. */
const HINT = 30;
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const numberPlace: MiniGame = {
  id: 'numbers',
  names: ['ナンプレ', 'Sudoku'],
  colour: '#5a4a86',
  cover: numbersCover,
  how: `Every row, column and box has the numbers 1 to 9 once each. Notes keeps small numbers for later. A hint costs ${HINT} seconds.`,
  keys: 'Arrows to point, 1 to 9 to write, N for notes',
  record: { label: 'Best time', show: clock, lower: true, each: true },
  choices: (best) =>
    LEVELS.map(({ label, small }, i) => {
      const time = best(i);
      return { label, small: time === undefined ? small : `${small} · ${clock(time)}` };
    }),
  play(stage, level) {
    const { given, solution } = puzzle(LEVELS[level].clues, Math.random);
    const written = [...given];
    const notes = Array<number>(81).fill(0);
    let at = given.indexOf(0);
    let noting = false;
    let seconds = 0;
    let over = false;
    const cells = given.map((digit) => make('div', { className: digit ? 'given' : '' }, digit ? String(digit) : ''));
    const board = make('div', { className: 'numbers' }, ...cells);
    const show = (): void => {
      cells.forEach((cell, i) => {
        const digit = written[i];
        if (!digit && notes[i])
          cell.replaceChildren(
            make('small', {}, ...Array.from({ length: 9 }, (_, n) => make('i', {}, notes[i] & (1 << n) ? String(n + 1) : ''))),
          );
        else cell.textContent = digit ? String(digit) : '';
        cell.classList.toggle('at', i === at);
        cell.classList.toggle('near', i !== at && PEERS[at].includes(i));
        cell.classList.toggle('same', !!digit && digit === written[at] && i !== at);
        cell.classList.toggle('wrong', !!digit && PEERS[i].some((j) => written[j] === digit));
      });
      // a number that is there nine times is done with
      pad.forEach((key, n) => (key.disabled = written.filter((digit) => digit === n + 1).length > 8));
      note.setAttribute('aria-pressed', String(noting));
    };
    const time = (): void => stage.stats(['Time', clock(seconds)], ['Still empty', String(written.filter((d) => !d).length)]);
    const write = (digit: number): void => {
      if (over || given[at]) return;
      const erasing = !digit || (noting ? !!(notes[at] & (1 << (digit - 1))) : written[at] === digit);
      if (erasing && !written[at] && !notes[at]) return;
      stage.sound(erasing ? 'erase' : 'pencil');
      if (noting && digit) {
        written[at] = 0;
        notes[at] ^= 1 << (digit - 1);
      } else {
        written[at] = written[at] === digit ? 0 : digit;
        if (written[at]) for (const j of PEERS[at]) notes[j] &= ~(1 << (digit - 1));
        else if (!digit) notes[at] = 0;
      }
      show();
      time();
      if (written.some((d, i) => d !== solution[i])) return;
      over = true;
      stage.score(Math.floor(seconds));
      stage.over({
        won: true,
        ending: 'solved',
        words: ['完成！', 'Solved!'],
        line: `${LEVELS[level].small} in ${clock(seconds)}.`,
      });
    };
    const hint = (): void => {
      if (over || given[at] || written[at] === solution[at]) return;
      seconds += HINT;
      noting = false;
      written[at] = 0;
      write(solution[at]);
    };
    const press = (label: string, does: () => void, ...content: (Node | string)[]): HTMLButtonElement => {
      const node = make('button', { type: 'button', ariaLabel: label }, ...content);
      node.addEventListener('click', does);
      return node;
    };
    const word = (icon: string, text: string) => [make('span', { innerHTML: icon }), make('small', {}, text)];
    const toggle = (): void => {
      noting = !noting;
      show();
    };
    const pad = Array.from({ length: 9 }, (_, n) => press(`Write ${n + 1}`, () => write(n + 1), String(n + 1)));
    const note = press('Notes', toggle, ...word(pictogram('pencil'), 'Notes'));
    const erase = press('Erase', () => write(0), ...word(pictogram('erase'), 'Erase'));
    const help = press('Hint', hint, ...word(pictogram('hint'), 'Hint'));
    stage.controls.classList.add('digits');
    stage.controls.append(...pad.slice(0, 5), note, ...pad.slice(5), erase, help);
    cells.forEach((cell, i) =>
      cell.addEventListener('pointerdown', () => {
        at = i;
        show();
      }),
    );
    stage.field.append(make('div', { className: 'fit' }, board));
    show();
    time();
    return {
      frame(ms) {
        if (over) return;
        const before = Math.floor(seconds);
        seconds += ms / 1000;
        if (Math.floor(seconds) !== before) time();
      },
      key(code, held) {
        const way = wayOf(code);
        const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code)?.[1];
        if (way) {
          const [x, y] = [((at % 9) + STEP[way][0] + 9) % 9, (Math.floor(at / 9) + STEP[way][1] + 9) % 9];
          at = y * 9 + x;
          show();
        } else if (digit) {
          if (!held) write(Number(digit));
        } else if (code === 'Backspace' || code === 'Delete') write(0);
        else if (code === 'KeyN') {
          if (!held) toggle();
        } else return false;
        return true;
      },
    };
  },
};

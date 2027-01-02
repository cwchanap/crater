// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BagApp } from '../src/bagApp';
import { element } from '../src/dom';
import { GAMES } from '../src/games/games';
import type { MiniGame, Play, Stage } from '../src/games/miniGame';
import { Records } from '../src/games/records';
import { GamesApp } from '../src/gamesApp';
import { startLanguage, type Words } from '../src/language';
import { Phone } from '../src/phone';
import { Shop } from '../src/shop';
import { pageBody } from './canvas.fixture';

const BEST: Words = ['最高', 'Best', '最佳'];
const POINTS: Words = ['得点', 'Points', '分數'];

/** A game that does nothing by itself: the test plays it by its stage. */
const fake = (id: string, more: Partial<MiniGame> = {}) => {
  const started: { stage: Stage; choice: number; frame: ReturnType<typeof vi.fn<(ms: number) => void>> }[] = [];
  const game: MiniGame = {
    id,
    names: [`${id}日本`, id, `${id}中文`],
    colour: '#123456',
    cover: 'cover.webp',
    how: ['', `How ${id} goes.`, ''],
    keys: ['', 'Some keys.', ''],
    record: { label: BEST, show: (best) => `<${best}>` },
    play(stage, choice): Play {
      const frame = vi.fn<(ms: number) => void>();
      started.push({ stage, choice, frame });
      stage.controls.append(Object.assign(document.createElement('button'), { textContent: 'Act' }));
      stage.stats([POINTS, '0']);
      return { frame, key: (code) => code === 'KeyW' || code === 'Space' };
    },
    ...more,
  };
  return { game, started };
};

const screen = (): HTMLElement => element('phone-screen');
const text = (): string => (screen().textContent ?? '').replace(/\s+/g, ' ').trim();
const buttons = (): HTMLButtonElement[] => [...screen().querySelectorAll('button')];
const press = (words: string): void => {
  // happy-dom does not keep the property and the attribute in step
  const named = (b: HTMLButtonElement): string => b.ariaLabel ?? b.getAttribute('aria-label') ?? b.textContent ?? '';
  const found = buttons().filter((b) => named(b).includes(words));
  if (!found.length) throw new Error(`no button "${words}" among: ${buttons().map(named)}`);
  found[0].click();
};
const key = (code: string, on: Element = document.activeElement!, more: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...more });
  on.dispatchEvent(e);
  return e;
};

let kept: Record<string, string>;
let phone: Phone;
const sound = vi.fn();
const storage = () => ({ getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) });
const takeOut = (...games: MiniGame[]): void => {
  document.body.innerHTML = pageBody();
  const shop = new Shop(storage);
  const bag = new BagApp(shop);
  const app = new GamesApp(sound, games, new Records(storage));
  phone = new Phone([app, bag], bag, shop, {
    opening: vi.fn(),
    closed: vi.fn(),
    time: () => 'day',
    place: () => ['新宿', 'Shinjuku', '新宿'],
  });
  phone.takeOut();
  press('Games');
};
beforeEach(() => (kept = {}));
afterEach(() => vi.restoreAllMocks());

describe('the Games app', () => {
  it.each(['Fireworks', 'Bento Box'])('decodes all six pieces before offering to start %s', async (name) => {
    let finish!: () => void;
    const last = new Promise<void>((resolve) => (finish = resolve));
    const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined).mockReturnValueOnce(last);
    takeOut(...GAMES);
    expect(decode).not.toHaveBeenCalled();
    press(name);
    expect(decode).toHaveBeenCalledTimes(6);
    const start = () => screen().querySelector<HTMLButtonElement>('.foot button')!;
    expect(start().disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(start().disabled).toBe(false));
    expect(start().textContent).toContain(name === 'Fireworks' ? 'Play' : '1');
  });

  it('offers another try instead of starting with missing pieces', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined).mockRejectedValueOnce(new Error('bad image'));
    takeOut(...GAMES);
    press('Fireworks');
    await vi.waitFor(() => expect(text()).toContain('Retry'));
    press('Retry');
    await vi.waitFor(() => expect(text()).toContain('Play'));
  });

  it('lists the games, tells how one is played, and starts it with the keyboard in it', () => {
    const { game, started } = fake('One');
    takeOut(game, fake('Two').game);
    expect(text()).toBe('GamesOneNot played yetTwoNot played yet');
    press('One');
    expect(text()).toBe('OneHow One goes.Some keys.Play');
    press('All games');
    press('One');
    expect(started).toHaveLength(0);
    press('Play');
    expect([started.length, element('phone').getAttribute('aria-label')]).toEqual([1, 'One']);
    expect(document.activeElement!.className).toBe('app play');
    // the seconds of the city are the game's ms
    phone.update(0.016);
    expect(started[0].frame).toHaveBeenLastCalledWith(16);
  });

  it('has the figures over the board, and says something for a moment', () => {
    const { game, started } = fake('One');
    takeOut(game);
    press('One');
    press('Play');
    const { stage } = started[0];
    const figures = screen().querySelector('dl')!;
    expect(figures.textContent).toBe('Points0');
    const [before] = figures.children;
    stage.stats([POINTS, '0']);
    expect(figures.children[0]).toBe(before);
    stage.stats([POINTS, '7'], [['残り', 'Left', '剩餘'], '2']);
    expect(figures.textContent).toBe('Points7Left2');
    stage.tell(['すごい', 'Great', '厲害']);
    const told = screen().querySelector('.told')!;
    expect([told.textContent, told.classList.contains('shown')]).toEqual(['Great', true]);
    phone.update(1);
    expect(told.classList.contains('shown')).toBe(true);
    phone.update(1);
    expect(told.classList.contains('shown')).toBe(false);
    // not over the card at the end
    stage.tell(['すごい', 'Great', '厲害']);
    stage.over({ won: true, words: ['終', 'Over', '完'], line: ['', 'Done.', ''] });
    expect(told.classList.contains('shown')).toBe(false);
  });

  it('gives the game its keys, but not those of the phone, of the browser or of a button', () => {
    const { game } = fake('One');
    takeOut(game);
    press('One');
    press('Play');
    expect(key('KeyW').defaultPrevented).toBe(true);
    expect(key('KeyW', document.activeElement!, { ctrlKey: true }).defaultPrevented).toBe(false);
    const act = buttons().find((b) => b.textContent === 'Act')!;
    vi.spyOn(act, 'matches').mockReturnValue(true);
    expect(key('Space', act).defaultPrevented).toBe(false);
    expect(key('KeyW', act).defaultPrevented).toBe(true);
    // and a finger on the button does not take the keyboard to it
    const down = new Event('pointerdown', { bubbles: true, cancelable: true });
    act.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    key('KeyP');
    expect(phone.isOpen).toBe(false);
  });

  it('waits when the phone is put away, and goes on where it was', () => {
    const { game, started } = fake('One');
    takeOut(game);
    press('One');
    press('Play');
    phone.close();
    phone.update(1);
    phone.takeOut();
    press('Games');
    expect(text()).toContain('PausedThe game waited for you.');
    expect(document.activeElement!.textContent).toBe('Go on');
    // the game's own buttons are out of the keyboard's reach
    const act = buttons().find((b) => b.textContent === 'Act')!;
    expect(act.closest('[inert]')).not.toBeNull();
    phone.update(1);
    expect(started[0].frame).not.toHaveBeenCalled();
    expect(key('KeyW').defaultPrevented).toBe(false);
    press('Go on');
    expect(act.closest('[inert]')).toBeNull();
    expect(text()).not.toContain('Paused');
    phone.update(1);
    expect([started.length, started[0].frame.mock.calls.length]).toEqual([1, 1]);
  });

  it('keeps several games under way, and starts one anew', () => {
    const [one, two] = [fake('One'), fake('Two')];
    takeOut(one.game, two.game);
    for (const name of ['One', 'Two']) {
      press(name);
      press('Play');
      press('All games');
    }
    expect(text()).toContain('OnePaused · go on');
    expect(text()).toContain('TwoPaused · go on');
    press('One');
    press('Start again');
    expect([one.started.length, two.started.length]).toEqual([2, 1]);
    expect(text()).not.toContain('The game waited');
    // left for the list, it is the list that comes back
    press('All games');
    phone.close();
    phone.takeOut();
    press('Games');
    expect(text()).toMatch(/^Games/);
  });

  it('goes on in another language with a game that was left', () => {
    document.body.insertAdjacentHTML('beforeend', '<i class="languages"><button lang="en"></button><button lang="ja"></button></i>');
    takeOut(GAMES.find(({ id }) => id === 'numbers')!);
    startLanguage(storage);
    const pick = (lang: string): void => document.querySelector<HTMLElement>(`.languages button[lang="${lang}"]`)!.click();
    press('Sudoku');
    press('Easy');
    expect(text()).toContain('Notes');
    press('All games');
    phone.close();
    pick('ja');
    phone.takeOut();
    press('ゲーム');
    press('ナンプレ');
    expect(text()).toMatch(/^ナンプレ.*メモ.*消す.*ヒント/);
    expect(text()).not.toMatch(/Notes|Sudoku|Still empty/);
    pick('en');
  });

  it('keeps the best result, and says so', () => {
    const { game, started } = fake('One');
    takeOut(game);
    press('One');
    press('Play');
    const end = (...scores: number[]): void => {
      const { stage } = started.at(-1)!;
      for (const score of scores) stage.score(score);
      stage.over({ won: false, words: ['終', 'Over', '完'], line: ['', 'Done.', ''] });
    };
    end(20, 40, 40);
    expect(sound).toHaveBeenLastCalledWith('best', 0);
    expect(text()).toContain('OverDone. That is your best yet.');
    expect(key('KeyW').defaultPrevented).toBe(false);
    expect(screen().querySelectorAll('[inert] .field, .controls[inert]')).toHaveLength(2);
    // what still moves on the board goes on under the card, but a key hit for the game does not press the card
    expect(document.activeElement!.className).toBe('app play');
    phone.update(0.1);
    expect(started[0].frame).toHaveBeenCalledOnce();
    expect(document.activeElement!.className).toBe('app play');
    phone.update(1);
    expect(document.activeElement!.textContent).toBe('Play again');
    // whoever has gone to a button by then stays there
    press('Play again');
    end();
    expect(sound).toHaveBeenLastCalledWith('gameOver');
    const other = [...screen().querySelectorAll<HTMLElement>('.card button')].find((node) => node.textContent!.includes('All games'))!;
    other.focus();
    for (let i = 0; i < 10; i++) phone.update(0.1);
    expect(document.activeElement).toBe(other);
    for (const scores of [[30], []]) {
      press('Play again');
      end(...scores);
      expect(text()).not.toContain('best yet');
    }
    press('All games');
    expect(text()).toContain('OneBest <40>');
    press('One');
    expect(text()).toContain('OneBest <40>How');
    // after the page was left, too
    takeOut(game);
    expect(text()).toContain('OneBest <40>');
  });

  it('keeps the best of a game that is given up, and lets the player choose anew', () => {
    const { game, started } = fake('One', { choices: () => [{ label: 'Easy' }, { label: 'Hard' }] });
    takeOut(game);
    press('One');
    press('Hard');
    started[0].stage.score(70);
    press('All games');
    press('One');
    press('Start again');
    expect(text()).toContain('OneBest <70>How One goes.Some keys.EasyHard');
    press('Easy');
    expect(started.map(({ choice }) => choice)).toEqual([1, 0]);
  });

  it('goes on from level to level, as far as they are unlocked', () => {
    const { game, started } = fake('Levels', {
      next: ['次', 'Next one', '下一個'],
      choices: (best) => [0, 1, 2].map((i) => ({ label: String(i + 1), locked: i > (best(i) ?? 0) })),
    });
    takeOut(game);
    press('Levels');
    const levels = () => buttons().filter((b) => b.classList.contains('level'));
    expect(levels().map((b) => [b.disabled, b.classList.contains('next')])).toEqual([
      [false, true],
      [true, false],
      [true, false],
    ]);
    levels()[0].click();
    const won = (score: number): void => {
      started.at(-1)!.stage.score(score);
      started.at(-1)!.stage.over({ won: true, words: ['勝', 'Won', '贏'], line: ['', 'Well.', ''] });
    };
    won(1);
    expect(text()).toContain('WonWell.All games');
    press('Next one');
    expect(started.at(-1)!.choice).toBe(1);
    won(2);
    press('Next one');
    won(3);
    expect(text()).toContain('Play again');
    press('All games');
    press('Levels');
    expect(levels().map((b) => b.disabled)).toEqual([false, false, false]);
  });

  it('has a best for each choice where they are of a kind, the lowest of them in the list', () => {
    const { game, started } = fake('Timed', {
      record: { label: BEST, show: String, lower: true, each: true },
      choices: (best) => ['Easy', 'Hard'].map((label, i) => ({ label, small: `${best(i) ?? 'none'}` })),
    });
    takeOut(game);
    press('Timed');
    expect(text()).toContain('EasynoneHardnone');
    press('Hard');
    const over = (score: number): void => {
      started.at(-1)!.stage.score(score);
      started.at(-1)!.stage.over({ won: true, words: ['勝', 'Won', '贏'], line: ['', 'Well.', ''] });
    };
    over(90);
    press('Play again');
    over(95);
    expect(text()).not.toContain('best yet');
    press('All games');
    press('Timed');
    press('Easy');
    over(60);
    expect(text()).toContain('best yet');
    press('All games');
    expect(text()).toContain('TimedBest 60');
    press('Timed');
    expect(text()).toContain('Easy60Hard90');
  });

  it('is played without a record where nothing can be kept', () => {
    const { game } = fake('One');
    const records = new Records(() => {
      throw new Error('not allowed');
    });
    expect([records.get(game), records.keep(game, 0, 5), records.get(game)]).toEqual([undefined, true, 5]);
    expect([records.keep(game, 0, 5), records.keep(fake('Two').game, 0, 0)]).toEqual([false, false]);
    // what another tab has kept since stays
    const [here, there] = [new Records(storage), new Records(storage)];
    here.keep(game, 0, 5);
    there.keep(fake('Two').game, 0, 7);
    expect(JSON.parse(kept['crater.games'])).toEqual({ One: 5, Two: 7 });
    expect(there.keep(game, 0, 4)).toBe(false);
    kept['crater.games'] = '{broken';
    expect(new Records(storage).get(game)).toBeUndefined();
  });

  it('has the six games, each with all that the pages show', () => {
    expect(GAMES.map(({ names }) => names[1])).toEqual(['Bento Box', 'Fireworks', 'Long Train', 'High-Rise', 'Double Tickets', 'Sudoku']);
    expect(new Set(GAMES.map(({ id }) => id)).size).toBe(6);
    takeOut(...GAMES);
    for (const { names, how, keys, cover } of GAMES) {
      press(names[1]);
      expect(text()).toContain(`${names[1]}${how[1]}${keys[1]}`);
      expect(screen().querySelector('.cover img')?.getAttribute('src')).toBe(cover);
      press('All games');
    }
  });
});

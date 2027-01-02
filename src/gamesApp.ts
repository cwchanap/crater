/**
 * The phone's app for small games (docs/games.md): the list of them, and a page for each with how to play it. The game itself is
 * played on the page of a session (games/session.ts).
 */
import { GAMES } from './games/games';
import type { MiniGame, Stage } from './games/miniGame';
import { Records } from './games/records';
import { Session } from './games/session';
import { make, pictogram } from './dom';
import { t } from './language';
import { appPage, button, type Phone, type PhoneApp } from './phone';

export class GamesApp implements PhoneApp {
  readonly names = ['ゲーム', 'Games', '遊戲'] as const;
  readonly icon = 'game';
  readonly colour = '#b32462';
  /** Games that are under way, to go on with. */
  private readonly sessions = new Map<MiniGame, Session>();
  /** The game that was on the screen last, if it was not left. */
  private last: MiniGame | null = null;

  constructor(
    private readonly sound: Stage['sound'],
    private readonly games: readonly MiniGame[] = GAMES,
    private readonly records = new Records(),
  ) {}

  open(phone: Phone): void {
    const session = this.last && this.sessions.get(this.last);
    if (this.last && session) this.resume(phone, this.last, session);
    else this.list(phone);
  }

  private list(phone: Phone): void {
    this.last = null;
    const cards = this.games.map((game) => {
      const session = this.sessions.get(game);
      const best = this.records.get(game);
      const small = session
        ? t(['一時停止中 · つづける', 'Paused · go on', '已暫停 · 繼續'])
        : best === undefined
          ? t(['まだ遊んでいません', 'Not played yet', '尚未玩過'])
          : `${t(game.record.label)} ${game.record.show(best)}`;
      const card = button(
        session ? 'game under-way' : 'game',
        [make('i', {}, make('img', { src: game.cover, alt: '' })), make('span', {}, t(game.names)), make('em', {}, small)],
        () => (session ? this.resume(phone, game, session) : this.lobby(phone, game)),
      );
      return make('li', {}, card);
    });
    phone.show(t(this.names), appPage(this, make('ul', { className: 'games' }, ...cards)));
  }

  /** How a game is played, and what to start with. */
  private lobby(phone: Phone, game: MiniGame): void {
    const best = this.records.get(game);
    const back = button('back', [], () => this.list(phone));
    back.innerHTML = pictogram('back');
    back.ariaLabel = t(['すべてのゲーム', 'All games', '所有遊戲']);
    const about = [make('h2', {}, t(game.names))];
    if (best !== undefined) about.push(make('p', { className: 'best' }, `${t(game.record.label)} `, make('b', {}, game.record.show(best))));
    about.push(make('p', {}, t(game.how)), make('p', { className: 'with-keys' }, t(game.keys)));
    const foot = make('div', { className: 'foot' });
    if (game.pieces) {
      // Even a quick tap on Play must leave all sixty seconds for Fireworks.
      foot.append(make('button', { className: 'pill', disabled: true }, t(['読み込み中…', 'Loading…', '載入中…'])));
      void Promise.all(game.pieces.map((src) => make('img', { src }).decode())).then(
        () => foot.replaceChildren(this.starts(phone, game)),
        () => foot.replaceChildren(button('pill', [t(['再試行', 'Retry', '重試'])], () => this.lobby(phone, game))),
      );
    } else foot.append(this.starts(phone, game));
    const page = make(
      'div',
      { className: 'app lobby' },
      back,
      make('div', { className: 'cover' }, make('img', { src: game.cover, alt: '' })),
      make('div', { className: 'scroll' }, ...about),
      foot,
    );
    phone.show(t(game.names), page);
  }

  /** The button to start with, or one for each choice there is. */
  private starts(phone: Phone, game: MiniGame): HTMLElement {
    const choices = game.choices?.((choice) => this.records.get(game, choice));
    if (!choices) return button('pill', [t(['あそぶ', 'Play', '開始遊戲'])], () => this.start(phone, game, 0));
    const buttons = choices.map(({ label, small, locked = false }, i) => {
      const node = button('level', [label, ...(small ? [make('small', {}, small)] : [])], () => this.start(phone, game, i));
      node.disabled = locked;
      return node;
    });
    // of levels that follow each other, the furthest is the one to go on with
    if (game.next)
      buttons
        .filter((node) => !node.disabled)
        .at(-1)
        ?.classList.add('next');
    return make('div', { className: game.next ? 'levels many' : 'levels' }, ...buttons);
  }

  private start(phone: Phone, game: MiniGame, choice: number): void {
    const session = new Session(game, choice, {
      sound: this.sound,
      start: (next) => this.start(phone, game, next),
      again: () => {
        this.sessions.delete(game);
        if (game.choices) this.lobby(phone, game);
        else this.start(phone, game, choice);
      },
      leave: () => this.list(phone),
      scored: (score) => this.records.keep(game, choice, score),
      ended: () => this.sessions.delete(game),
    });
    this.sessions.set(game, session);
    this.show(phone, game, session);
  }

  /** Back to a game that was left, which waits until the player goes on. */
  private resume(phone: Phone, game: MiniGame, session: Session): void {
    session.pause();
    this.show(phone, game, session);
  }

  private show(phone: Phone, game: MiniGame, session: Session): void {
    this.last = game;
    phone.show(t(game.names), session.page, (dt) => session.frame(dt * 1000));
    session.focus();
  }
}

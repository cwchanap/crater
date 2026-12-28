/** One go at a game: its page, with the figures over the board, and the cards for a pause and for the end. */
import { make, pictogram } from '../dom';
import type { Words } from '../notices';
import { both, button, ja } from '../phone';
import type { MiniGame, Play, Result, Stage } from './miniGame';

/** ms that a notice stays. */
const TOLD = 1500;
/** ms before the keyboard is on the card at the end, so that a key still being hit for the game does not press it. */
const CALM = 800;

export interface SessionEvents {
  sound: Stage['sound'];
  /** To play the same game from the start, with this choice. */
  start(choice: number): void;
  /** To give this one up for another go, with what choices there are. */
  again(): void;
  leave(): void;
  /** Whether that is the best result so far. */
  scored(score: number): boolean;
  ended(): void;
}

export class Session {
  readonly page: HTMLElement;
  private readonly play: Play;
  private readonly figures = make('dl');
  /** The board and the game's buttons, which are out of reach behind a card. */
  private readonly table: HTMLElement[];
  /** The notice, out of the way of the board: what is on it goes on meanwhile. */
  private readonly told = make('p', { className: 'told', role: 'status' });
  private state: 'playing' | 'paused' | 'over' = 'playing';
  private card: HTMLElement | null = null;
  private figuresShown = '';
  private hush = 0;
  private calm = 0;
  private best = false;

  constructor(
    private readonly game: MiniGame,
    private readonly choice: number,
    private readonly on: SessionEvents,
  ) {
    const field = make('div', { className: 'field' });
    const controls = make('div', { className: 'controls' });
    const back = button('leave', [], () => {
      this.pause();
      on.leave();
    });
    back.innerHTML = pictogram('back');
    back.ariaLabel = 'All games';
    this.table = [make('div', { className: 'floor' }, field), controls];
    this.page = make(
      'div',
      { className: 'app play', tabIndex: -1 },
      make('header', {}, back, make('h2', {}, ...both(game.names)), this.figures, this.told),
      ...this.table,
    );
    this.page.style.setProperty('--app', game.colour);
    this.page.addEventListener('keydown', (e) => this.key(e));
    // pressing the game's buttons leaves the keyboard with the game
    controls.addEventListener('pointerdown', (e) => e.preventDefault());
    const stage: Stage = {
      field,
      controls,
      sound: on.sound,
      stats: (...stats) => this.stats(stats),
      tell: (words) => this.tell(words),
      score: (score) => (this.best = on.scored(score) || this.best),
      over: (result) => this.over(result),
    };
    this.play = game.play(stage, choice);
  }

  frame(ms: number): void {
    if (this.hush > 0 && (this.hush -= ms) <= 0) this.told.classList.remove('shown');
    // unless the player has gone to a button themselves by then
    if (this.calm > 0 && (this.calm -= ms) <= 0 && document.activeElement === this.page) this.focus();
    if (this.state !== 'paused') this.play.frame?.(ms);
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.show(
      ['一時停止中', 'Paused'],
      'The game waited for you.',
      button('pill quiet', both(['はじめから', 'Start again']), () => this.on.again()),
      button('pill', both(['つづける', 'Go on']), () => {
        this.state = 'playing';
        this.card?.remove();
        for (const part of this.table) part.inert = false;
        this.focus();
      }),
    );
  }

  /** Gives the keyboard to the game, or to the likelier button of its card. */
  focus(): void {
    const to = this.state === 'playing' ? this.page : this.card?.querySelector<HTMLElement>('.pill:last-child');
    to?.focus({ preventScroll: true });
  }

  private key(e: KeyboardEvent): void {
    if (this.state !== 'playing' || e.ctrlKey || e.metaKey || e.altKey) return;
    // a button that the keyboard is on is pressed as anywhere
    if ((e.code === 'Enter' || e.code === 'Space') && (e.target as HTMLElement).matches('button:focus-visible')) return;
    if (!this.play.key?.(e.code, e.repeat)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private stats(stats: Parameters<Stage['stats']>): void {
    const text = stats.flat().join('|');
    if (text === this.figuresShown) return;
    this.figuresShown = text;
    this.figures.replaceChildren(...stats.map(([label, value]) => make('div', {}, make('dt', {}, label), make('dd', {}, value))));
  }

  private tell([japanese, english]: Words): void {
    this.told.replaceChildren(ja(japanese), make('small', {}, english));
    this.told.classList.add('shown');
    this.hush = TOLD;
  }

  private over(result: Result): void {
    const { game, choice, on } = this;
    this.state = 'over';
    if (result.ending) on.sound(result.ending);
    if (this.best && !game.next) on.sound('best', result.ending ? 0.65 : 0);
    else if (!result.ending) on.sound('gameOver');
    on.ended();
    const more = result.won && game.next && choice + 1 < game.choices!(() => undefined).length;
    this.show(
      result.words,
      this.best && !game.next ? `${result.line} That is your best yet.` : result.line,
      button('pill quiet', both(['ほかのゲーム', 'All games']), () => on.leave()),
      more
        ? button('pill', both(game.next!), () => on.start(choice + 1))
        : button('pill', both(['もう一度', 'Play again']), () => on.start(choice)),
    );
    this.calm = CALM;
  }

  private show(words: Words, line: string, ...buttons: HTMLElement[]): void {
    const text = [make('h3', {}, ...both(words)), make('p', {}, line)];
    this.card = make('div', { className: 'card' }, make('div', {}, ...text, make('div', { className: 'pair' }, ...buttons)));
    this.page.append(this.card);
    this.told.classList.remove('shown');
    // before that, the keyboard leaves what it was on, or it would be lost to the page
    this.page.focus({ preventScroll: true });
    for (const part of this.table) part.inert = true;
  }
}

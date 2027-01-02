/**
 * The player's phone (docs/phone.md): a home screen with the time, the purse and the apps, and the app that is open. What
 * an app shows and does is its own business; it fills the screen with `show`, and may put the phone away with `close`.
 */
import { sheetDialog } from './dialog';
import { element, make, pictogram } from './dom';
import { reading, t, type Words } from './language';
import { say, yen } from './notices';
import type { Shop } from './shop';
import type { TimeOfDay } from './sky';

export interface PhoneApp {
  readonly names: Words;
  /** Its pictogram, one of those in index.html. */
  readonly icon: string;
  /** Behind the pictogram and the app's title, both of them white. */
  readonly colour: string;
  /** Called each time the player turns to the app. */
  open(phone: Phone): void;
  /** Called when another screen replaces the app or the phone is put away. */
  hide?(): void;
}

/** The game has one hour for the day and one for the night. */
const CLOCK: Record<TimeOfDay, string> = { day: '14:00', night: '21:00' };

export function button(className: string, content: (Node | string)[], act: () => void): HTMLButtonElement {
  const node = make('button', { type: 'button', className }, ...content);
  node.addEventListener('click', act);
  return node;
}

/** A page under the app's title, which scrolls. */
export function appPage({ names, colour }: PhoneApp, ...content: Node[]): HTMLElement {
  const title = make('header', {}, make('h2', {}, t(names)));
  const page = make('div', { className: 'app' }, title, make('div', { className: 'scroll' }, ...content));
  page.style.setProperty('--app', colour);
  return page;
}

/** The heading of a list, with how many are in it. */
export const heading = (words: Words, count: number): HTMLElement => make('h3', {}, t(words), make('b', {}, String(count)));

export class Phone {
  private readonly dialog = element<HTMLDialogElement>('phone');
  private readonly screen = element('phone-screen');
  private readonly bar = element('phone-bar');
  private readonly opened: () => void;
  /** The app on the screen, null for the home screen. */
  private app: PhoneApp | null = null;
  private refresh: ((dt: number) => void) | undefined;

  /**
   * `bag` is the app that B opens. `on.opening` hands the keyboard and mouse over to the phone and `on.closed` takes them
   * back; `on.time` and `on.place` are for the home screen.
   */
  constructor(
    private readonly apps: readonly PhoneApp[],
    private readonly bag: PhoneApp,
    private readonly shop: Pick<Shop, 'purse'>,
    private readonly on: { opening(): void; closed(): void; time(): TimeOfDay; place(): Words },
  ) {
    const { dialog } = this;
    this.opened = sheetDialog(dialog, {
      KeyP: () => this.close(),
      KeyB: () => (this.app === bag ? this.close() : this.turnTo(bag)),
    });
    dialog.addEventListener('close', () => {
      this.leaveApp();
      on.closed();
    });
    this.bar.addEventListener('click', () => (this.app ? this.turnTo(null) : this.close()));
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  close(): void {
    this.dialog.close();
  }

  /** Takes the phone out, on its home screen or with the bag open. */
  takeOut(at: 'home' | 'bag' = 'home'): void {
    this.on.opening();
    this.opened();
    const time = this.on.time();
    this.dialog.dataset.time = time;
    say(element('phone-time'), CLOCK[time]);
    this.turnTo(at === 'bag' ? this.bag : null);
    if (!this.isOpen) this.dialog.showModal();
    this.focus();
  }

  /** To be called each frame, `dt` seconds after the last: a train goes on with the phone out, and so does a game on it. */
  update(dt = 0): void {
    if (this.isOpen) this.refresh?.(dt);
  }

  /**
   * Fills the screen. `title` is what it is called to those who do not see it, and `refresh` brings what changes on the way,
   * such as distances, up to date, given the seconds that have gone by.
   */
  show(title: string, content: HTMLElement, refresh?: (dt: number) => void): void {
    this.screen.replaceChildren(content);
    this.refresh = refresh;
    this.dialog.setAttribute('aria-label', title);
    if (this.isOpen) this.focus();
  }

  private focus(): void {
    // a page with nothing to press leaves it to the bar
    const first = this.screen.querySelector<HTMLElement>('button:not([disabled])') ?? this.bar;
    first.focus({ preventScroll: true });
    // a list is seen from its top, but whoever is on the keyboard has to see what Enter would press
    if (first.matches(':focus-visible')) first.scrollIntoView({ block: 'nearest' });
  }

  private leaveApp(): void {
    this.app?.hide?.();
    this.app = null;
    this.refresh = undefined;
  }

  private turnTo(app: PhoneApp | null): void {
    this.leaveApp();
    this.app = app;
    this.bar.setAttribute(
      'aria-label',
      t(app ? ['ホーム画面', 'Home screen', '主畫面'] : ['スマホをしまう', 'Put the phone away', '收起手機']),
    );
    if (app) app.open(this);
    else this.home();
  }

  private home(): void {
    const here = make('p', { className: 'here' });
    let shown = '';
    const refresh = (): void => {
      const place = this.on.place();
      if (place[0] !== shown) here.replaceChildren(make('span', { lang: 'ja' }, place[0]), reading(place));
      shown = place[0];
    };
    refresh();
    const icons = this.apps.map((app) => {
      const face = make('span', { className: 'icon', innerHTML: pictogram(app.icon) });
      face.style.setProperty('--app', app.colour);
      return button('', [face, make('span', {}, t(app.names))], () => this.turnTo(app));
    });
    const page = make(
      'div',
      { className: 'start' },
      make('p', { className: 'clock' }, CLOCK[this.on.time()]),
      here,
      make('div', { className: 'wallet' }, make('span', {}, t(['お財布', 'Purse', '錢包'])), make('b', {}, yen(this.shop.purse))),
      make('div', { className: 'apps' }, ...icons),
    );
    this.show(t(['スマホ', 'Phone', '手機']), page, refresh);
  }
}

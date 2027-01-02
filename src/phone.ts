/**
 * The player's phone (docs/phone.md): a home screen with the time, the purse and the apps, and the app that is open. What
 * an app shows and does is its own business; it fills the screen with `show`, and may put the phone away with `close`.
 */
import { sheetDialog } from './dialog';
import { element, make, pictogram } from './dom';
import { say, yen, type Words } from './notices';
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

export const ja = (text: string) => make('span', { lang: 'ja' }, text);

export function button(className: string, content: (Node | string)[], act: () => void): HTMLButtonElement {
  const node = make('button', { type: 'button', className }, ...content);
  node.addEventListener('click', act);
  return node;
}

/** A button's or a title's words, the English small under the Japanese. */
export const both = ([japanese, english]: Words): Node[] => [ja(japanese), make('small', {}, english)];

/** A page under the app's title, which scrolls. */
export function appPage({ names, colour }: PhoneApp, ...content: Node[]): HTMLElement {
  const title = make('header', {}, make('h2', {}, ja(names[0]), names[1]));
  const page = make('div', { className: 'app' }, title, make('div', { className: 'scroll' }, ...content));
  page.style.setProperty('--app', colour);
  return page;
}

/** The heading of a list, with how many are in it. */
export const heading = ([japanese, english]: Words, count: number): HTMLElement =>
  make('h3', {}, ja(japanese), english, make('b', {}, String(count)));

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
    this.bar.setAttribute('aria-label', app ? 'Home screen' : 'Put the phone away');
    if (app) app.open(this);
    else this.home();
  }

  private home(): void {
    const here = make('p', { className: 'here' });
    let shown = '';
    const refresh = (): void => {
      const [placeJa, place] = this.on.place();
      if (place !== shown) here.replaceChildren(ja(placeJa), place);
      shown = place;
    };
    refresh();
    const icons = this.apps.map((app) => {
      const face = make('span', { className: 'icon', innerHTML: pictogram(app.icon) });
      face.style.setProperty('--app', app.colour);
      return button('', [face, make('span', {}, ...both(app.names))], () => this.turnTo(app));
    });
    const page = make(
      'div',
      { className: 'start' },
      make('p', { className: 'clock' }, CLOCK[this.on.time()]),
      here,
      make('div', { className: 'wallet' }, make('span', {}, ...both(['お財布', 'Purse'])), make('b', {}, yen(this.shop.purse))),
      make('div', { className: 'apps' }, ...icons),
    );
    this.show('Phone', page, refresh);
  }
}

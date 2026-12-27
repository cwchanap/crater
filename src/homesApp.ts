/**
 * The phone's app for apartments: the player's own, to go into or move out of, and those for rent, to be taken to the door
 * of. Who has which is homes.ts, and renting one is the sheet at its door (leasePanel.ts).
 */
import { LAYOUTS, type Apartment } from './apartments';
import type { Point } from './collision';
import { make, pictogram } from './dom';
import { floorPlan } from './floorPlan';
import { ordinal, type Homes } from './homes';
import { say, yen, type Words } from './notices';
import { appPage, both, button, heading, ja, type Phone, type PhoneApp } from './phone';
import { distanceText } from './wayfinding';

/** A photo of each room, by the apartment's id. */
const PHOTOS = import.meta.glob<string>(['./photos/*.jpg', '!./photos/wallpaper-*'], { eager: true, query: '?url', import: 'default' });

const kind = (home: Apartment): string => {
  const [, type] = LAYOUTS[home.layout].type;
  return type[0].toUpperCase() + type.slice(1);
};

/** An element with the apartment's photo behind what is in it. */
function pictured<T extends HTMLElement>(node: T, home: Apartment): T {
  const photo = PHOTOS[`./photos/${home.id}.jpg`];
  if (photo) node.style.backgroundImage = `url("${photo}")`;
  return node;
}

export class HomesApp implements PhoneApp {
  readonly names = ['住まい', 'Homes'] as const;
  readonly icon = 'house';
  readonly colour = '#4a7f0e';
  /** The distances on the page that is shown, each to its apartment. */
  private readonly distances = new Map<Text, Apartment>();

  /** `whereabouts` names the part of town, `visit` goes into one's own or to the door of another, and `movedOut` comes after. */
  constructor(
    private readonly homes: Pick<Homes, 'list' | 'isRented' | 'moveOut' | 'room' | 'at'>,
    private readonly shop: { readonly purse: number },
    private readonly on: {
      player(): Point;
      whereabouts(home: Apartment): string;
      visit(home: Apartment): void;
      movedOut(home: Apartment): void;
    },
  ) {}

  open(phone: Phone): void {
    this.distances.clear();
    const near = [...this.homes.list].sort((a, b) => this.away(a) - this.away(b));
    const mine = near.filter((home) => this.homes.isRented(home));
    const free = near.filter((home) => !this.homes.isRented(home));
    const own = mine.length
      ? make('ul', { className: 'mine' }, ...mine.map((home) => this.card(phone, home)))
      : make('p', { className: 'none' }, ja('まだ部屋がありません。'), 'Nothing rented yet. Have a look at what is free.');
    const rest = free.length
      ? [heading(['空室', 'For rent'], free.length), make('ul', { className: 'free' }, ...free.map((home) => this.row(phone, home)))]
      : [];
    phone.show('Homes', appPage(this, heading(['あなたの部屋', 'Your homes'], mine.length), own, ...rest), this.refresh);
  }

  /** Whether the player is up in it. */
  private inside(home: Apartment): boolean {
    return this.homes.room !== null && this.homes.at === home;
  }

  private away({ x, z }: Apartment): number {
    const at = this.on.player();
    return Math.hypot(x - at.x, z - at.z);
  }

  /** How far it is, not to be broken over two lines. */
  private farOff(home: Apartment): string {
    return distanceText(this.away(home)).replace(' ', '\u00a0');
  }

  /** The same on the page, where it is kept up to date. */
  private distance(home: Apartment): Text {
    const node = document.createTextNode(this.farOff(home));
    this.distances.set(node, home);
    return node;
  }

  /** The order of the list stays, so that nothing moves away under a finger. */
  private readonly refresh = (): void => {
    for (const [node, home] of this.distances) say(node, this.farOff(home));
  };

  private card(phone: Phone, home: Apartment): HTMLLIElement {
    const far = make('span', { className: 'far' }, this.inside(home) ? 'You are here' : this.distance(home));
    const words = make('span', { className: 'words' }, ...both([title(home), `${home.name} · ${ordinal(home.storey)} floor`]));
    return make(
      'li',
      {},
      pictured(
        button('', [far, words], () => this.look(phone, home)),
        home,
      ),
    );
  }

  private row(phone: Phone, home: Apartment): HTMLLIElement {
    const about = make('small', {}, `${kind(home)} · ${this.on.whereabouts(home)} · `, this.distance(home));
    const words = make('span', { className: 'words' }, make('b', {}, yen(home.rent)), ja(title(home)), about);
    return make(
      'li',
      {},
      button('', [pictured(make('i'), home), words], () => this.look(phone, home)),
    );
  }

  /** The page of one apartment. */
  private look(phone: Phone, home: Apartment): void {
    this.distances.clear();
    const mine = this.homes.isRented(home);
    const layout = LAYOUTS[home.layout];
    const back = button('back', [], () => this.open(phone));
    back.innerHTML = pictogram('back');
    back.setAttribute('aria-label', 'All homes');
    const fact = (label: string, ...value: (Node | string)[]) => make('div', {}, make('span', {}, label), ...value);
    const page = make(
      'div',
      { className: 'app one' },
      back,
      make(
        'div',
        { className: 'scroll' },
        pictured(make('div', { className: 'photo' }), home),
        make('h2', {}, ...both([title(home), `${home.name}, apartment ${home.number}`])),
        make('p', { className: 'price' }, yen(home.rent), make('small', {}, mine ? 'paid' : 'one payment')),
        make(
          'div',
          { className: 'facts' },
          fact('Layout', `${kind(home)}, ${layout.area}\u00a0m²`),
          fact('Floor', ordinal(home.storey)),
          fact('Where', `${this.on.whereabouts(home)}, `, ...(this.inside(home) ? ['you are here'] : [this.distance(home), ' away'])),
          fact('View', home.view),
        ),
        make('div', { className: 'plan', innerHTML: floorPlan(layout) }),
      ),
    );
    const go = pill(mine ? ['部屋に入る', 'Go in'] : ['入口へ行く', 'Go to the door'], '', () => {
      phone.close();
      this.on.visit(home);
    });
    go.disabled = this.inside(home);
    const out = pill(['解約する', 'Move out'], 'quiet', () => {
      const ask = this.ask(phone, home, page, out);
      page.append(ask);
      ask.querySelector('button')!.focus();
    });
    const how = make('p', {}, 'Rent it at its street door. You have ', make('b', {}, yen(this.shop.purse)));
    page.append(make('div', { className: 'bar' }, mine ? out : how, go));
    phone.show(home.name, page, this.refresh);
  }

  /** Asks before moving out, over the page, which is out of reach until there is an answer. */
  private ask(phone: Phone, home: Apartment, page: HTMLElement, out: HTMLElement): HTMLElement {
    const under = [...page.children] as HTMLElement[];
    for (const node of under) node.inert = true;
    const keep = pill(['やめる', 'Keep it'], 'quiet', () => {
      ask.remove();
      for (const node of under) node.inert = false;
      out.focus();
    });
    const leave = pill(['解約する', 'Move out'], 'out', () => {
      this.homes.moveOut(home);
      this.open(phone);
      this.on.movedOut(home);
    });
    const question = make('p', {}, ja('解約しますか？'), `The rent is not paid back. Renting it again costs ${yen(home.rent)}.`);
    const ask = make('div', { className: 'ask' }, make('div', {}, question, make('div', { className: 'pair' }, keep, leave)));
    ask.setAttribute('role', 'alertdialog');
    ask.setAttribute('aria-label', 'Move out?');
    return ask;
  }
}

const title = (home: Apartment): string => `${home.nameJa} ${home.number}`;

const pill = (words: Words, className: string, act: () => void): HTMLButtonElement => button(`pill ${className}`, both(words), act);

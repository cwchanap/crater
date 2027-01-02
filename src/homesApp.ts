/**
 * The phone's app for apartments: the player's own, to go into or move out of, and those for rent, to be taken to the door
 * of. Who has which is homes.ts, and renting one is the sheet at its door (leasePanel.ts).
 */
import { LAYOUTS, type Apartment } from './apartments';
import type { Point } from './collision';
import { make, pictogram } from './dom';
import { floorPlan } from './floorPlan';
import { nameOf } from './cityNames';
import { onFloor, storey, type Homes } from './homes';
import { reading, t, type Words } from './language';
import { say, yen } from './notices';
import { appPage, button, heading, type Phone, type PhoneApp } from './phone';
import { distanceText } from './wayfinding';

/** A photo of each room, by the apartment's id. */
const PHOTOS = import.meta.glob<string>(['./photos/*.jpg', '!./photos/wallpaper-*'], { eager: true, query: '?url', import: 'default' });

const kind = (home: Apartment): string => t(LAYOUTS[home.layout].type);

/** The building's name with the number on the door. */
const title = (home: Apartment): HTMLElement => make('span', { lang: 'ja' }, `${home.nameJa} ${home.number}`);

/** An element with the apartment's photo behind what is in it. */
function pictured<T extends HTMLElement>(node: T, home: Apartment): T {
  const photo = PHOTOS[`./photos/${home.id}.jpg`];
  if (photo) node.style.backgroundImage = `url("${photo}")`;
  return node;
}

export class HomesApp implements PhoneApp {
  readonly names = ['住まい', 'Homes', '住處'] as const;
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
      : make(
          'p',
          { className: 'none' },
          t([
            'まだ部屋がありません。空室を見てみましょう。',
            'Nothing rented yet. Have a look at what is free.',
            '還沒有租屋。看看有哪些空房吧。',
          ]),
        );
    const rest = free.length
      ? [
          heading(['空室', 'For rent', '出租中'], free.length),
          make('ul', { className: 'free' }, ...free.map((home) => this.row(phone, home))),
        ]
      : [];
    phone.show(t(this.names), appPage(this, heading(['あなたの部屋', 'Your homes', '你的住處'], mine.length), own, ...rest), this.refresh);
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
    const far = make(
      'span',
      { className: 'far' },
      this.inside(home) ? t(['ここにいます', 'You are here', '你在這裡']) : this.distance(home),
    );
    const words = make(
      'span',
      { className: 'words' },
      title(home),
      make('small', {}, [reading(nameOf(home)), t(onFloor(home.storey))].filter(Boolean).join(' · ')),
    );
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
    const words = make('span', { className: 'words' }, make('b', {}, yen(home.rent)), title(home), about);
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
    const own = reading(nameOf(home));
    const back = button('back', [], () => this.open(phone));
    back.innerHTML = pictogram('back');
    back.setAttribute('aria-label', t(['すべての部屋', 'All homes', '所有住處']));
    const fact = (label: string, ...value: (Node | string)[]) => make('div', {}, make('span', {}, label), ...value);
    const page = make(
      'div',
      { className: 'app one' },
      back,
      make(
        'div',
        { className: 'scroll' },
        pictured(make('div', { className: 'photo' }), home),
        make('h2', {}, title(home), ...(own ? [make('small', {}, own)] : [])),
        make(
          'p',
          { className: 'price' },
          yen(home.rent),
          make('small', {}, t(mine ? ['支払い済み', 'paid', '已付款'] : ['お支払いは1回だけ', 'one payment', '只需付款一次'])),
        ),
        make(
          'div',
          { className: 'facts' },
          fact(t(['間取り', 'Layout', '格局']), `${kind(home)} · ${layout.area}\u00a0m²`),
          fact(t(['階', 'Floor', '樓層']), t(storey(home.storey))),
          fact(
            t(['場所', 'Where', '地點']),
            `${this.on.whereabouts(home)} · `,
            this.inside(home) ? t(['ここにいます', 'you are here', '你在這裡']) : this.distance(home),
          ),
          fact(t(['眺め', 'View', '景觀']), t(home.view)),
        ),
        make('div', { className: 'plan', innerHTML: floorPlan(layout) }),
      ),
    );
    const go = pill(mine ? ['部屋に入る', 'Go in', '進入住處'] : ['入口へ行く', 'Go to the door', '前往大門'], '', () => {
      phone.close();
      this.on.visit(home);
    });
    go.disabled = this.inside(home);
    const out = pill(['解約する', 'Move out', '退租'], 'quiet', () => {
      const ask = this.ask(phone, home, page, out);
      page.append(ask);
      ask.querySelector('button')!.focus();
    });
    const how = make(
      'p',
      {},
      t(['建物の入口で契約できます。お財布 ', 'Rent it at its street door. You have ', '可在大樓門口簽約。錢包有 ']),
      make('b', {}, yen(this.shop.purse)),
    );
    page.append(make('div', { className: 'bar' }, mine ? out : how, go));
    phone.show(t(nameOf(home)), page, this.refresh);
  }

  /** Asks before moving out, over the page, which is out of reach until there is an answer. */
  private ask(phone: Phone, home: Apartment, page: HTMLElement, out: HTMLElement): HTMLElement {
    const under = [...page.children] as HTMLElement[];
    for (const node of under) node.inert = true;
    const keep = pill(['やめる', 'Keep it', '保留'], 'quiet', () => {
      ask.remove();
      for (const node of under) node.inert = false;
      out.focus();
    });
    const leave = pill(['解約する', 'Move out', '退租'], 'out', () => {
      this.homes.moveOut(home);
      this.open(phone);
      this.on.movedOut(home);
    });
    const question = make(
      'p',
      {},
      make('b', {}, t(MOVE_OUT)),
      t([
        `家賃は戻りません。もう一度借りるには${yen(home.rent)}かかります。`,
        `The rent is not paid back. Renting it again costs ${yen(home.rent)}.`,
        `已付的租金不會退還。再次承租需要${yen(home.rent)}。`,
      ]),
    );
    const ask = make('div', { className: 'ask' }, make('div', {}, question, make('div', { className: 'pair' }, keep, leave)));
    ask.setAttribute('role', 'alertdialog');
    ask.setAttribute('aria-label', t(MOVE_OUT));
    return ask;
  }
}

const MOVE_OUT: Words = ['解約しますか？', 'Move out?', '要退租嗎？'];

const pill = (words: Words, className: string, act: () => void): HTMLButtonElement => button(`pill ${className}`, [t(words)], act);

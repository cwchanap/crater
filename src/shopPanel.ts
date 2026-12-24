/**
 * The screens of a convenience store: the prompt for what is in front of you, the purse, and the dialog that shows a
 * shelf, the till, the cash machine or the bag. The shopping itself is shop.ts.
 */
import { SHELVES, type Good } from './goods';
import { element, onPress } from './hud';
import { packSvg } from './packs';
import { count, GOODS, WITHDRAWAL, type Items, type Shop } from './shop';
import type { StoreSpot } from './world';

/** m s the line about the basket stays up. */
const TOLD = 3500;

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const ja = <K extends 'span' | 'b' | 'p' = 'span'>(text: string, tag?: K) => make(tag ?? ('span' as K), { lang: 'ja' }, text);
const yen = (amount: number): string => `¥${amount.toLocaleString('en-US')}`;
const shelfOf = (id: string) => SHELVES.find((shelf) => shelf.id === id)!;

function say(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function picture(good: Good): Node {
  const holder = document.createElement('template');
  holder.innerHTML = packSvg(good);
  return holder.content.firstChild!;
}

/** What the prompt says at a spot, in Japanese and English. */
function prompt({ id, kind }: StoreSpot): [string, string] {
  if (kind === 'till') return ['レジで会計する', 'Go to the till'];
  if (kind === 'atm') return ['ATMを使う', 'Use the cash machine'];
  const shelf = shelfOf(id);
  return [`${shelf.ja}を見る`, `Look at the ${shelf.en.toLowerCase()}`];
}

/** One row each: picture, names, how many and, on a receipt, what they cost. */
function rows(items: Items, priced: boolean): HTMLLIElement[] {
  return [...items].map(([id, n]) => {
    const good = GOODS.get(id)!;
    const names = make('span', {}, ja(good.ja, 'b'), make('small', {}, good.en));
    return make('li', {}, picture(good), names, make('span', {}, `× ${n}`), make('span', {}, priced ? yen(good.price * n) : ''));
  });
}

export class ShopPanel {
  private readonly dialog = element<HTMLDialogElement>('shop');
  private readonly scroll = element('shop-body');
  private readonly note = element('shop-note');
  private readonly go = element<HTMLButtonElement>('shop-go');
  private readonly useButton = element('use');
  private readonly purse = element('purse');
  private readonly toast = element('toast');
  private inside: number | null = null;
  private spot: StoreSpot | null = null;
  private bagShown = false;
  /** Whether the dialog has had a press of its own since it opened. */
  private pressed = false;
  private hush = 0;
  private act: () => void = () => {};
  private redraw: () => void = () => {};

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back. */
  constructor(
    private readonly shop: Shop,
    private readonly on: { opening(): void; closed(): void },
  ) {
    const { dialog } = this;
    onPress(this.useButton, () => this.use());
    onPress(this.purse, () => this.bag());
    this.go.addEventListener('click', () => this.act());
    element('shop-close').addEventListener('click', () => dialog.close());
    // the tap that opened the dialog goes on to click whatever has appeared under the finger: that chooses nothing
    dialog.addEventListener('pointerdown', () => (this.pressed = true), true);
    dialog.addEventListener(
      'click',
      (e) => {
        if (e.detail > 0 && !this.pressed) e.stopPropagation();
        else if (e.target === dialog) dialog.close();
      },
      true,
    );
    // game keys are ignored while the dialog is open, so those that open it are handled here
    dialog.addEventListener('keydown', (e) => {
      if ((e.code !== 'KeyE' && e.code !== 'KeyB') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopPropagation();
      if (e.code === 'KeyB') this.bag();
      else dialog.close();
    });
    dialog.addEventListener('close', () => {
      this.redraw = () => {};
      this.show();
      on.closed();
    });
  }

  get open(): boolean {
    return this.dialog.open;
  }

  /** Uses what is in front of the player, if anything is. */
  use(): void {
    const { spot } = this;
    if (spot) this.present(() => (spot.kind === 'till' ? this.till() : spot.kind === 'atm' ? this.atm() : this.shelf(spot.id)));
  }

  /** Opens the bag, from anywhere, or closes it. */
  bag(): void {
    if (this.open && this.bagShown) this.dialog.close();
    else this.present(() => this.contents(), true);
  }

  /** Keeps the prompt and the purse to where the player is. Leaving a store ends its screens and puts the basket back. */
  update(inside: number | null, spot: StoreSpot | null): void {
    const left = this.inside !== null && inside !== this.inside;
    this.inside = inside;
    this.spot = spot;
    if (left) {
      // whoever opened a screen at a run can still slide out of the door
      if (this.open && !this.bagShown) this.dialog.close();
      if (this.shop.putAllBack()) this.tell('かごの商品は棚に戻しました', 'Your basket went back on the shelves.');
    }
    this.show();
  }

  private show(): void {
    this.useButton.hidden = this.open || !this.spot;
    if (this.spot) {
      const [japanese, english] = prompt(this.spot);
      say(element('use-ja'), japanese);
      say(element('use-en'), english);
    }
    this.purse.hidden = this.open || this.inside === null;
    say(element('purse-yen'), yen(this.shop.purse));
    const basket = count(this.shop.basket);
    element('purse-basket').hidden = !basket;
    say(element('basket-count'), String(basket));
    say(element('purse-bag'), String(count(this.shop.bag)));
  }

  private tell(japanese: string, english: string): void {
    clearTimeout(this.hush);
    this.toast.replaceChildren(ja(japanese), make('small', {}, english));
    this.toast.classList.add('shown');
    this.hush = window.setTimeout(() => this.toast.classList.remove('shown'), TOLD);
  }

  /** Fills the dialog by `screen`, which says where the focus is to go, and shows it. */
  private present(screen: () => HTMLElement, bag = false): void {
    this.on.opening();
    this.pressed = false;
    this.bagShown = bag;
    this.scroll.replaceChildren();
    const first = screen();
    if (!this.dialog.open) this.dialog.showModal();
    this.scroll.scrollTop = 0;
    first.focus();
    this.show();
  }

  private title(japanese: string, english: string): void {
    element('shop-title').replaceChildren(ja(japanese), english);
  }

  /** The button at the foot. */
  private button(japanese: string, english: string, act: () => void): HTMLButtonElement {
    this.go.replaceChildren(ja(japanese), make('small', {}, english));
    this.go.disabled = false;
    this.act = act;
    return this.go;
  }

  private close(english: string): HTMLButtonElement {
    return this.button('とじる', english, () => this.dialog.close());
  }

  /** Products on a shelf rail: each to take, and once it is in the basket to put back. */
  private goods(id: string): { list: HTMLElement; first: HTMLElement; draw(): void } {
    const tiles = shelfOf(id).goods.map((good) => {
      const tag = make('span', { class: 'tag' }, ja(good.ja, 'b'), make('small', {}, good.en), make('i', {}, yen(good.price)));
      const take = make('button', { type: 'button', class: 'take' }, picture(good), tag);
      const back = make('button', { type: 'button', class: 'back' });
      take.addEventListener('click', () => {
        this.shop.take(good.id);
        this.redraw();
      });
      back.addEventListener('click', () => {
        this.shop.putBack(good.id);
        this.redraw();
        // the button goes with the last one: keep the keyboard on the product
        if (back.hidden) take.focus();
      });
      return { good, take, back, item: make('li', {}, take, back) };
    });
    return {
      list: make('ul', { class: 'goods' }, ...tiles.map((tile) => tile.item)),
      first: tiles[0].take,
      draw: () => {
        for (const { good, back } of tiles) {
          const n = this.shop.basket.get(good.id) ?? 0;
          back.hidden = !n;
          say(back, `− ${n}`);
          back.setAttribute('aria-label', `Put one back: ${good.en}, ${n} in the basket`);
        }
      },
    };
  }

  private shelf(id: string): HTMLElement {
    const shelf = shelfOf(id);
    this.title(shelf.ja, shelf.en);
    const goods = this.goods(id);
    this.scroll.append(goods.list);
    const sum = make('strong');
    this.note.replaceChildren(ja('かご'), ' Basket', sum);
    this.close('Back to the shop');
    this.redraw = () => {
      goods.draw();
      say(sum, `${count(this.shop.basket)} · ${yen(this.shop.total())}`);
    };
    this.redraw();
    return goods.first;
  }

  private till(): HTMLElement {
    this.title('お会計', 'Till');
    const counter = this.goods('counter');
    counter.list.classList.add('counter');
    const lines = make('ul', { class: 'lines' });
    const total = make('span');
    const purse = make('span');
    const sums = make(
      'div',
      { class: 'sums' },
      make('div', { class: 'total' }, make('span', {}, ja('合計'), ' Total'), total),
      make('div', {}, make('span', {}, ja('お財布'), ' In your purse'), purse),
    );
    this.scroll.append(counter.list, lines, sums);
    const pay = this.button('支払う', 'Pay', () => {
      if (this.shop.pay()) this.thanks();
    });
    this.redraw = () => {
      counter.draw();
      lines.replaceChildren(...rows(this.shop.basket, true));
      const cost = this.shop.total();
      const items = count(this.shop.basket);
      say(total, yen(cost));
      say(purse, yen(this.shop.purse));
      say(pay.querySelector('small')!, items ? `Pay ${yen(cost)}` : 'Pay');
      pay.disabled = !items || cost > this.shop.purse;
      if (!items) this.note.replaceChildren(ja('かごは空です。'), ' Your basket is empty.');
      else if (cost > this.shop.purse)
        this.note.replaceChildren(ja('お金が足りません。ATMでおろせます。'), ' Not enough money: take more out at the cash machine.');
      else this.note.textContent = `${items} ${items === 1 ? 'item' : 'items'}`;
    };
    this.redraw();
    return counter.first;
  }

  private thanks(): void {
    const left = make('p', { class: 'change' }, ja('お財布の残り'), ' Left in your purse', make('strong', {}, yen(this.shop.purse)));
    const bagged = make('p', {}, 'Thank you. Your shopping is in your bag.');
    this.scroll.replaceChildren(make('div', { class: 'note' }, ja('ありがとうございました。', 'p'), bagged, left));
    this.note.replaceChildren(ja('お支払いが済みました。'), ' Paid.');
    this.redraw = () => {};
    this.close('Back to the shop').focus();
  }

  private atm(): HTMLElement {
    this.title('ATM', 'Cash machine');
    const about = make('p', {}, `Take out ${yen(WITHDRAWAL)} whenever you run short.`);
    this.scroll.append(make('div', { class: 'note' }, ja('お引き出しができます。', 'p'), about));
    const money = make('strong');
    this.note.replaceChildren(ja('お財布'), ' Purse', money);
    this.redraw = () => say(money, yen(this.shop.purse));
    this.redraw();
    return this.button('引き出す', `Withdraw ${yen(WITHDRAWAL)}`, () => {
      this.shop.withdraw();
      this.redraw();
    });
  }

  private contents(): HTMLElement {
    this.title('レジ袋', 'Your bag');
    this.scroll.append(
      this.shop.bag.size
        ? make('ul', { class: 'lines' }, ...rows(this.shop.bag, false))
        : make('div', { class: 'note' }, ja('まだ何も入っていません。', 'p'), make('p', {}, 'Nothing in it yet.')),
    );
    this.note.replaceChildren(ja('お財布'), ' Purse', make('strong', {}, yen(this.shop.purse)));
    this.redraw = () => {};
    return this.close('Close');
  }
}

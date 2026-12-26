/**
 * The screens of a convenience store: what the prompt says of what is in front of you, the purse, and the dialog that
 * shows a shelf, the till, the cash machine or the bag. The shopping itself is shop.ts.
 */
import { element, make } from './dom';
import { SHELVES, type Good } from './goods';
import { onPress } from './input';
import { say, yen, type Notices, type Words } from './notices';
import { packSvg } from './packs';
import { count, GOODS, WITHDRAWAL, type Items, type Shop } from './shop';
import type { StoreSpot } from './world';

const ja = (text: string, tag: 'span' | 'b' | 'p' = 'span') => make(tag, { lang: 'ja' }, text);
const shelfOf = (id: string) => SHELVES.find((shelf) => shelf.id === id)!;

function picture(good: Good): Node {
  const holder = document.createElement('template');
  holder.innerHTML = packSvg(good);
  return holder.content.firstChild!;
}

/** What the prompt says at a spot. */
function promptAt({ id, kind }: StoreSpot): Words {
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
  private readonly purse = element('purse');
  private inside: number | null = null;
  private spot: StoreSpot | null = null;
  private bagShown = false;
  /** Whether there is something to pay for outside the stores. */
  private paying = false;
  /** Whether the dialog has had a press of its own since it opened. */
  private pressed = false;
  private act: () => void = () => {};
  private redraw: () => void = () => {};

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back. */
  constructor(
    private readonly shop: Shop,
    private readonly notices: Pick<Notices, 'tell'>,
    private readonly on: { opening(): void; closed(): void; sound(cue: 'basket' | 'pay'): void },
  ) {
    const { dialog } = this;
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

  /** What E does here, if it is for this panel. */
  get prompt(): Words | null {
    return this.spot && !this.open ? promptAt(this.spot) : null;
  }

  /** Uses what is in front of the player. False if nothing is. */
  use(): boolean {
    const { spot } = this;
    if (spot) this.present(() => (spot.kind === 'till' ? this.till() : spot.kind === 'atm' ? this.atm() : this.shelf(spot.id)));
    return spot !== null;
  }

  /** Opens the bag, from anywhere, or closes it. */
  bag(): void {
    if (this.open && this.bagShown) this.dialog.close();
    else this.present(() => this.contents(), true);
  }

  /**
   * Keeps the prompt and the purse to where the player is: the purse shows in a store, and wherever else one is `paying`.
   * Leaving a store ends its screens and puts the basket back.
   */
  update(inside: number | null, spot: StoreSpot | null, paying = false): void {
    const left = this.inside !== null && inside !== this.inside;
    this.inside = inside;
    this.spot = spot;
    this.paying = paying;
    if (left) {
      // whoever opened a screen at a run can still slide out of the door
      if (this.open && !this.bagShown) this.dialog.close();
      if (this.shop.putAllBack()) this.notices.tell(['かごの商品は棚に戻しました', 'Your basket went back on the shelves.']);
    }
    this.show();
  }

  private show(): void {
    this.purse.hidden = this.open || (this.inside === null && !this.paying);
    say(element('purse-yen'), yen(this.shop.purse));
    const basket = count(this.shop.basket);
    element('purse-basket').hidden = !basket;
    say(element('basket-count'), String(basket));
    say(element('purse-bag'), String(count(this.shop.bag)));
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
      const tag = make('span', { className: 'tag' }, ja(good.ja, 'b'), make('small', {}, good.en), make('i', {}, yen(good.price)));
      const take = make('button', { type: 'button', className: 'take' }, picture(good), tag);
      const back = make('button', { type: 'button', className: 'back' });
      take.addEventListener('click', () => {
        this.shop.take(good.id);
        this.on.sound('basket');
        this.redraw();
      });
      back.addEventListener('click', () => {
        this.shop.putBack(good.id);
        this.on.sound('basket');
        this.redraw();
        // the button goes with the last one: keep the keyboard on the product
        if (back.hidden) take.focus();
      });
      return { good, take, back, item: make('li', {}, take, back) };
    });
    return {
      list: make('ul', { className: 'goods' }, ...tiles.map((tile) => tile.item)),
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
    const lines = make('ul', { className: 'lines' });
    const total = make('span');
    const purse = make('span');
    const sums = make(
      'div',
      { className: 'sums' },
      make('div', { className: 'total' }, make('span', {}, ja('合計'), ' Total'), total),
      make('div', {}, make('span', {}, ja('お財布'), ' In your purse'), purse),
    );
    this.scroll.append(counter.list, lines, sums);
    const pay = this.button('支払う', 'Pay', () => {
      if (this.shop.pay()) {
        this.on.sound('pay');
        this.thanks();
      }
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
    const left = make('p', { className: 'change' }, ja('お財布の残り'), ' Left in your purse', make('strong', {}, yen(this.shop.purse)));
    const bagged = make('p', {}, 'Thank you. Your shopping is in your bag.');
    this.scroll.replaceChildren(make('div', { className: 'note' }, ja('ありがとうございました。', 'p'), bagged, left));
    this.note.replaceChildren(ja('お支払いが済みました。'), ' Paid.');
    this.redraw = () => {};
    this.close('Back to the shop').focus();
  }

  private atm(): HTMLElement {
    this.title('ATM', 'Cash machine');
    const about = make('p', {}, `Take out ${yen(WITHDRAWAL)} whenever you run short.`);
    this.scroll.append(make('div', { className: 'note' }, ja('お引き出しができます。', 'p'), about));
    const money = make('strong');
    this.note.replaceChildren(ja('お財布'), ' Purse', money);
    this.redraw = () => say(money, yen(this.shop.purse));
    this.redraw();
    return this.button('引き出す', `Withdraw ${yen(WITHDRAWAL)}`, () => {
      this.shop.withdraw();
      this.on.sound('pay');
      this.redraw();
    });
  }

  private contents(): HTMLElement {
    this.title('レジ袋', 'Your bag');
    this.scroll.append(
      this.shop.bag.size
        ? make('ul', { className: 'lines' }, ...rows(this.shop.bag, false))
        : make('div', { className: 'note' }, ja('まだ何も入っていません。', 'p'), make('p', {}, 'Nothing in it yet.')),
    );
    this.note.replaceChildren(ja('お財布'), ' Purse', make('strong', {}, yen(this.shop.purse)));
    this.redraw = () => {};
    return this.close('Close');
  }
}

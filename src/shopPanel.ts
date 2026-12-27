/**
 * The screens of a store: what the prompt says of what is in front of you, the purse, and the dialog that
 * shows a shelf, the till, the cash machine or a restaurant's ticket machine. The shopping itself is shop.ts, and the bag an app of the phone (bagApp.ts).
 */
import type { Dining } from './dining';
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { TRADES, type Shelf } from './goods';
import { drawing, picture, rows } from './goodsList';
import { onPress } from './input';
import { say, yen, type Notices, type Words } from './notices';
import { count, type Shop } from './shop';
import type { StoreSpot } from './world';

const ja = (text: string, tag: 'span' | 'b' | 'p' = 'span') => make(tag, { lang: 'ja' }, text);

/** What the cash machine pays out at a press, apart from all there is; the last is the one at the foot. */
const AMOUNTS = [5000, 10_000] as const;

/** What the prompt says at a spot. */
function promptAt({ kind }: StoreSpot, shelf: Shelf | undefined): Words {
  if (kind === 'till') return ['レジで会計する', 'Go to the till'];
  if (kind === 'ticket') return ['食券を買う', 'Buy a meal ticket'];
  if (kind === 'atm' || !shelf) return ['ATMを使う', 'Use the cash machine'];
  return [`${shelf.ja}を見る`, `Look at the ${shelf.en.toLowerCase()}`];
}

export class ShopPanel {
  private readonly dialog = element<HTMLDialogElement>('shop');
  private readonly scroll = element('shop-body');
  private readonly note = element('shop-note');
  private readonly go = element<HTMLButtonElement>('shop-go');
  private readonly purse = element('purse');
  private inside: number | null = null;
  /** The kind of the store the player is in. */
  private kind: string | null = null;
  private spot: StoreSpot | null = null;
  /** Whether there is something to pay for outside the stores. */
  private paying = false;
  private readonly opened: () => void;
  private act: () => void = () => {};
  private redraw: () => void = () => {};

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back; `bag` shows what is in the bag. */
  constructor(
    private readonly shop: Shop,
    private readonly dining: Pick<Dining, 'owed' | 'buy'>,
    private readonly notices: Pick<Notices, 'tell'>,
    private readonly on: { opening(): void; closed(): void; bag(): void; sound(cue: 'basket' | 'pay'): void },
  ) {
    const { dialog } = this;
    onPress(this.purse, () => on.bag());
    this.go.addEventListener('click', () => this.act());
    element('shop-close').addEventListener('click', () => dialog.close());
    const bag = (): void => {
      dialog.close();
      on.bag();
    };
    this.opened = sheetDialog(dialog, { KeyB: bag });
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
    return this.spot && !this.open ? promptAt(this.spot, this.shelfOf(this.spot.id)) : null;
  }

  private shelfOf(id: string): Shelf | undefined {
    return this.kind === null ? undefined : TRADES[this.kind].shelves.find((shelf) => shelf.id === id);
  }

  /** Uses what is in front of the player. False if nothing is. */
  use(): boolean {
    const { spot } = this;
    if (spot) this.present(() => this.screen(spot));
    return spot !== null;
  }

  private screen({ id, kind }: StoreSpot): HTMLElement {
    if (kind === 'till') return this.till();
    if (kind === 'atm') return this.atm();
    return kind === 'ticket' ? this.tickets() : this.shelf(this.shelfOf(id)!);
  }

  /**
   * Keeps the prompt and the purse to where the player is: the purse shows in a store, and wherever else one is `paying`.
   * Leaving a store ends its screens and puts the basket back.
   */
  update(inside: number | null, kind: string | null, spot: StoreSpot | null, paying = false): void {
    const left = this.inside !== null && inside !== this.inside;
    if (kind !== this.kind) {
      this.kind = kind;
      document.documentElement.style.setProperty('--shop', kind ? TRADES[kind].colour : '');
    }
    this.inside = inside;
    // seats are for dining.ts
    this.spot = spot?.kind === 'seat' ? null : spot;
    this.paying = paying;
    if (left) {
      // whoever opened a screen at a run can still slide out of the door
      if (this.open) this.dialog.close();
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
  private present(screen: () => HTMLElement): void {
    this.on.opening();
    this.opened();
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
  private goods(shelf: Shelf): { list: HTMLElement; first: HTMLElement; draw(): void } {
    const tiles = shelf.goods.map((good) => {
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

  private shelf(shelf: Shelf): HTMLElement {
    this.title(shelf.ja, shelf.en);
    const goods = this.goods(shelf);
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
    // some kinds of store sell a few things at the till itself
    const shelf = this.shelfOf('counter');
    const counter = shelf && this.goods(shelf);
    counter?.list.classList.add('counter');
    const lines = make('ul', { className: 'lines' });
    const total = make('span');
    const purse = make('span');
    const sums = make(
      'div',
      { className: 'sums' },
      make('div', { className: 'total' }, make('span', {}, ja('合計'), ' Total'), total),
      make('div', {}, make('span', {}, ja('お財布'), ' In your purse'), purse),
    );
    this.scroll.append(...(counter ? [counter.list] : []), lines, sums);
    const pay = this.button('支払う', 'Pay', () => {
      if (this.shop.pay()) {
        this.on.sound('pay');
        this.thanks();
      }
    });
    this.redraw = () => {
      counter?.draw();
      lines.replaceChildren(...rows(this.shop.basket, true));
      const cost = this.shop.total();
      const items = count(this.shop.basket);
      say(total, yen(cost));
      say(purse, yen(this.shop.purse));
      say(pay.querySelector('small')!, items ? `Pay ${yen(cost)}` : 'Pay');
      pay.disabled = !items || cost > this.shop.purse;
      if (!items) this.note.replaceChildren(ja('かごは空です。'), ' Your basket is empty.');
      else if (cost > this.shop.purse && TRADES[this.kind!].atm)
        this.note.replaceChildren(ja('お金が足りません。'), ' Not enough money. Your wages are at the cash machine.');
      else if (cost > this.shop.purse)
        this.note.replaceChildren(
          ja('お金が足りません。当店にATMはありません。'),
          ' Not enough money, and no cash machine here: put something back.',
        );
      else this.note.textContent = `${items} ${items === 1 ? 'item' : 'items'}`;
    };
    this.redraw();
    return counter?.first ?? pay;
  }

  private thanks(): void {
    const left = make('p', { className: 'change' }, ja('お財布の残り'), ' Left in your purse', make('strong', {}, yen(this.shop.purse)));
    const bagged = make('p', {}, 'Thank you. Your shopping is in your bag.');
    this.scroll.replaceChildren(make('div', { className: 'note' }, ja('ありがとうございました。', 'p'), bagged, left));
    this.note.replaceChildren(ja('お支払いが済みました。'), ' Paid.');
    this.redraw = () => {};
    this.close('Back to the shop').focus();
  }

  /** The ticket machine of a restaurant: one meal at a time, picked and then paid for. */
  private tickets(): HTMLElement {
    this.title('食券', 'Meal tickets');
    const store = this.inside!;
    const owed = this.dining.owed(store);
    if (owed) {
      const ready = make('p', {}, `You have a ticket for ${owed.en.toLowerCase()}. Take a seat, and it will be brought to you.`);
      this.scroll.append(make('div', { className: 'note' }, ja('お好きな席へどうぞ。', 'p'), ready));
      this.note.replaceChildren(ja(owed.ja));
      return this.close('Back to the restaurant');
    }
    const meals = TRADES[this.kind!].meals!;
    let picked = meals[0];
    const buttons = meals.map((meal) => {
      const words = [ja(meal.ja, 'b'), make('small', {}, meal.en), make('i', {}, yen(meal.price))];
      const button = make('button', { type: 'button' }, drawing(meal.art), ...words);
      button.addEventListener('click', () => {
        picked = meal;
        this.on.sound('basket');
        this.redraw();
      });
      return button;
    });
    this.scroll.append(make('div', { className: 'machine' }, ...buttons));
    const buy = this.button('食券を買う', 'Buy ticket', () => {
      if (!this.dining.buy(store, picked)) return;
      this.on.sound('pay');
      this.dialog.close();
      this.notices.tell(['お好きな席へどうぞ', 'Take any seat with your ticket.']);
    });
    const purse = make('strong');
    this.redraw = () => {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(meals[i] === picked)));
      const short = picked.price > this.shop.purse;
      say(buy.querySelector('small')!, `Buy ticket ${yen(picked.price)}`);
      buy.disabled = short;
      say(purse, yen(this.shop.purse));
      if (short)
        this.note.replaceChildren(
          ja('お金が足りません。'),
          ' Not enough money. Your wages are at the cash machine of any convenience store.',
        );
      else this.note.replaceChildren(ja('お財布'), ' Purse', purse);
    };
    this.redraw();
    return buttons[0];
  }

  private atm(): HTMLElement {
    this.title('ATM', 'Cash machine');
    const balance = make('strong');
    const about = make('p', {});
    this.scroll.append(
      make('div', { className: 'note' }, make('p', { className: 'balance' }, ja('口座残高'), ' In your bank account', balance), about),
    );
    const money = make('strong');
    this.note.replaceChildren(ja('お財布'), ' Purse', money);
    const take = (amount: number): void => {
      if (!this.shop.withdraw(amount)) return;
      this.on.sound('pay');
      this.redraw();
      // whatever was pressed may have gone out of use with that
      if ((document.activeElement as HTMLButtonElement).disabled) first().focus();
    };
    const [small, usual] = AMOUNTS;
    const less = make('button', { type: 'button' }, yen(small));
    const all = make('button', { type: 'button' });
    less.addEventListener('click', () => take(small));
    all.addEventListener('click', () => take(this.shop.bank));
    this.scroll.append(make('div', { className: 'amounts' }, less, all));
    const go = this.button('引き出す', `Withdraw ${yen(usual)}`, () => take(usual));
    this.redraw = () => {
      const { bank, purse } = this.shop;
      say(balance, yen(bank));
      say(money, yen(purse));
      say(all, bank ? `All of it, ${yen(bank)}` : 'All of it');
      say(
        about,
        bank
          ? 'Your wages are here. The machine pays out what you have earned.'
          : 'Wages are paid in here. Every convenience store is hiring: ask at the staff door, beside the drinks.',
      );
      less.disabled = bank < small;
      all.disabled = !bank;
      go.disabled = bank < usual;
    };
    const first = (): HTMLElement => [go, less, all].find((button) => !button.disabled) ?? element('shop-close');
    this.redraw();
    return first();
  }
}

/** The sheets of a part-time job: what it offers, the till and the change for the customer there, and the pay slip. */
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { TRADES } from './goods';
import { picture } from './goodsList';
import { oclock, WORKPLACE, type Hours, type Job } from './jobs';
import { say, yen, type Words } from './notices';
import { CASH, type Sale } from './sale';
import type { Shift } from './shift';
import { GOODS } from './shop';

const ja = (text: string, tag: 'span' | 'b' = 'span') => make(tag, { lang: 'ja' }, text);

/** A note or a coin. */
const money = (value: number): HTMLElement =>
  make('span', { className: value >= 1000 ? `bill b${value}` : `coin c${value}` }, value >= 1000 ? yen(value) : String(value));

/** What is on the tray, in a pile for each kind of note and coin, the largest first. */
const piles = (tray: readonly number[]): HTMLElement[] =>
  CASH.filter((value) => tray.includes(value)).map((value) => {
    const many = tray.filter((each) => each === value).length;
    return make('span', { className: 'pile' }, money(value), ...(many > 1 ? [make('b', {}, `×${many}`)] : []));
  });

/** What a customer says. */
const speech = ([japanese, english]: Words): HTMLElement => make('p', { className: 'say' }, ja(japanese, 'b'), english);

const hoursOf = ({ from, length }: Hours): string => `${oclock(from)}–${oclock(from + length)}`;

export class JobPanel {
  private readonly dialog = element<HTMLDialogElement>('job');
  private readonly body = element('job-body');
  private readonly note = element('job-note');
  private readonly go = element<HTMLButtonElement>('job-go');
  private readonly opened: () => void;
  private act: () => void = () => {};
  /** Until its closing has been seen to, which the browser tells of a little later. */
  private up = false;
  /** What comes after the sheet is closed, however that was. */
  private after: () => void = () => {};

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back. */
  constructor(private readonly on: { opening(): void; closed(): void; sound(cue: 'scan' | 'coin' | 'pay' | 'drawer' | 'click'): void }) {
    this.opened = sheetDialog(this.dialog);
    this.go.addEventListener('click', () => this.act());
    element('job-close').addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('close', () => {
      this.up = false;
      this.body.replaceChildren();
      on.closed();
      this.after();
    });
  }

  get open(): boolean {
    return this.up;
  }

  close(): void {
    this.dialog.close();
  }

  /** The hours to choose from and what they pay; `start` begins the shift. */
  offer(job: Job, start: (hours: Hours) => void): void {
    let chosen = job.hours[0];
    let begun = false;
    const pay = make('p', {});
    const choices = job.hours.map((hours) => {
      const choice = make(
        'button',
        { type: 'button' },
        ja(`${hours.names[0]} ${hoursOf(hours)}`, 'b'),
        `${hours.names[1]} · ${yen(hours.wage)} an hour`,
      );
      choice.addEventListener('click', () => choose(hours));
      return choice;
    });
    const choose = (hours: Hours): void => {
      chosen = hours;
      choices.forEach((choice, i) => choice.setAttribute('aria-pressed', String(job.hours[i] === hours)));
      pay.replaceChildren(
        yen(hours.length * hours.wage),
        make('small', {}, `and ${yen(job.bonus)} for each customer served without a long wait`),
      );
    };
    choose(chosen);
    const term = ([japanese, english]: Words, value: HTMLElement) => make('div', {}, make('span', {}, ja(japanese, 'b'), english), value);
    const work = make('p', {}, ...job.work.flatMap(([what, how]) => [what, make('small', {}, how)]));
    this.present(
      ['アルバイト', 'Part-time job'],
      [
        make('div', { className: 'hours' }, ...choices),
        make(
          'div',
          { className: 'terms' },
          term(['しごと', 'Work'], work),
          term(['時間', 'Length'], make('p', {}, `${chosen.length} hours`, make('small', {}, 'About 3 minutes of play'))),
          term(['給料', 'Pay'], pay),
          term(['早退', 'Leaving early'], make('p', {}, 'Fine', make('small', {}, 'Walk out, and you are paid for the hours you worked'))),
        ),
      ],
    );
    this.note.textContent = 'Paid into your bank account';
    this.button(['始める', 'Start the shift'], () => {
      begun = true;
      this.close();
    });
    this.after = () => {
      if (begun) start(chosen);
    };
    this.show(this.go);
  }

  /** The till, wherever `sale` was left. `end` comes when the sheet closes, with whether the customer has paid and got their change. */
  till(sale: Sale, end: (served: boolean) => void): void {
    this.after = () => end(sale.settled);
    if (sale.paid === null) this.scan(sale);
    else this.change(sale);
  }

  private scan(sale: Sale): void {
    const tiles: { id: string; item: HTMLLIElement; press: HTMLButtonElement }[] = [];
    const tile = (id: string): HTMLLIElement => {
      const good = GOODS.get(id)!;
      const tag = make('span', { className: 'tag' }, ja(good.ja, 'b'), make('small', {}, good.en), make('i', {}, yen(good.price)));
      const press = make('button', { type: 'button', className: 'take' }, picture(good), tag);
      const item = make('li', {}, press, make('span', { className: 'tick', ariaHidden: 'true' }, '✓'));
      press.addEventListener('click', () => {
        sale.toggle(id);
        this.on.sound('scan');
        draw();
      });
      tiles.push({ id, item, press });
      return item;
    };
    const status = make('span');
    const total = make('strong');
    const hot = TRADES[WORKPLACE].shelves.find((shelf) => shelf.id === 'counter')!;
    const asked = sale.hot && GOODS.get(sale.hot)!;
    const title = ([japanese, english]: Words, hint: string) => make('h3', {}, ja(japanese), english, make('em', {}, hint));
    this.present(
      ['レジ', 'Till'],
      [
        speech(
          asked ? [`${asked.ja}もお願いします。`, `And ${asked.en.toLowerCase()}, please.`] : ['お願いします。', 'Just these, please.'],
        ),
        title(['商品', 'On the counter'], 'tap each to scan'),
        make('ul', { className: 'goods scan' }, ...sale.goods.map(tile)),
        title([hot.ja, hot.en], 'if they ask'),
        make('ul', { className: 'goods counter' }, ...hot.goods.map(({ id }) => tile(id))),
      ],
    );
    this.note.replaceChildren(status, total);
    this.button(['お会計', 'Take payment'], () => {
      if (!sale.charge()) {
        this.on.sound('drawer');
        return this.change(sale);
      }
      this.on.sound('pay');
      this.close();
    });
    const draw = (): void => {
      for (const { id, item, press } of tiles) {
        const on = sale.scanned.has(id);
        item.classList.toggle('done', on);
        press.setAttribute('aria-pressed', String(on));
      }
      say(total, yen(sale.total));
      const { missing, extra } = sale;
      say(status, extra ? 'They did not ask for all of that' : missing ? `${missing} still to go` : 'That is all they wanted');
      this.go.disabled = !sale.ready;
    };
    draw();
    this.show(tiles[0].press);
  }

  private change(sale: Sale): void {
    const paid = sale.paid!;
    const line = ([japanese, english]: Words, amount: number, className = '') =>
      make('div', { className }, make('span', {}, ja(japanese), ` ${english}`), make('span', {}, yen(amount)));
    const tray = make('button', { type: 'button', className: 'tray' });
    tray.addEventListener('click', () => {
      if (!sale.tray.length) return;
      sale.tray.length = 0;
      this.on.sound('click');
      draw();
    });
    const drawer = CASH.map((value) => {
      const press = make('button', { type: 'button', ariaLabel: yen(value), className: value >= 1000 ? 'wide' : '' }, money(value));
      press.addEventListener('click', () => {
        sale.tray.push(value);
        this.on.sound(value >= 1000 ? 'click' : 'coin');
        draw();
      });
      return press;
    });
    this.present(
      ['おつり', 'Change'],
      [
        speech([`${paid.toLocaleString('en-US')}円でお願いします。`, `Out of ${yen(paid)}, please.`]),
        make(
          'div',
          { className: 'sums' },
          line(['合計', 'Total'], sale.total),
          line(['お預かり', 'Received'], paid),
          line(['おつり', 'Change'], sale.due, 'total'),
        ),
        tray,
        make('div', { className: 'drawer' }, ...drawer),
      ],
    );
    const sum = make('strong');
    this.note.replaceChildren('On the tray', sum);
    this.button(['渡す', 'Hand it over'], () => {
      this.on.sound('pay');
      this.close();
    });
    const draw = (): void => {
      if (sale.tray.length) tray.replaceChildren(...piles(sale.tray));
      else tray.textContent = 'What you take from the drawer goes on this tray.';
      tray.setAttribute('aria-label', sale.tray.length ? `Tray with ${yen(sale.given)}. Put it all back.` : 'Tray, empty');
      const over = sale.given > sale.due;
      say(sum, over ? `${yen(sale.given)}, too much` : yen(sale.given));
      sum.classList.toggle('over', over);
      this.go.disabled = !sale.settled;
    };
    draw();
    this.show(drawer[0]);
  }

  /** What the shift came to, now that it is at the bank with the rest. */
  slip({ worked, hours, wages, allowance, pay, job, served, prompt }: Shift, bank: number): void {
    const row = ([japanese, english]: Words, amount: number) => make('div', {}, make('span', {}, ja(japanese, 'b'), english), yen(amount));
    this.present(
      ['給与明細', 'Pay slip'],
      [
        make('p', { className: 'big' }, make('small', {}, 'Paid into your bank account'), yen(pay)),
        make(
          'div',
          { className: 'terms slip' },
          row([`基本給 ${worked}時間 × ${yen(hours.wage)}`, `${worked} hours at ${yen(hours.wage)}`], wages),
          row([`接客手当 ${prompt}人 × ${yen(job.bonus)}`, `${prompt} of ${served} customers without a long wait`], allowance),
          row(['口座残高', 'In your bank account'], bank),
        ),
      ],
    );
    this.note.replaceChildren(ja('お疲れさまでした。'), ' Good work today.');
    this.button(['おわる', 'Back to the shop'], () => this.close());
    this.after = () => {};
    this.show(this.go);
  }

  private button([japanese, english]: Words, act: () => void): void {
    this.go.replaceChildren(ja(japanese), make('small', {}, english));
    this.go.disabled = false;
    this.act = act;
  }

  private present([japanese, english]: Words, content: HTMLElement[]): void {
    element('job-title').replaceChildren(ja(japanese), english);
    this.body.replaceChildren(...content);
  }

  private show(first: HTMLElement): void {
    if (!this.up) {
      this.up = true;
      this.on.opening();
      this.opened();
      this.dialog.showModal();
    }
    this.body.scrollTop = 0;
    first.focus({ preventScroll: true });
  }
}

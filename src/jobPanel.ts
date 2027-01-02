/** The sheets of a part-time job: what it offers, the till and the change for the customer there, and the pay slip. */
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { TRADES } from './goods';
import { picture } from './goodsList';
import { anHour, oclock, WORKPLACE, type Hours, type Job } from './jobs';
import { named, t, type Words } from './language';
import { say, yen } from './notices';
import { CASH, type Sale } from './sale';
import type { Shift } from './shift';
import { GOODS } from './shop';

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
const speech = (words: Words): HTMLElement => make('p', { className: 'say' }, make('b', {}, t(words)));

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
      const choice = make('button', { type: 'button' }, make('b', {}, `${t(hours.names)} ${hoursOf(hours)}`), t(anHour(hours.wage)));
      choice.addEventListener('click', () => choose(hours));
      return choice;
    });
    const choose = (hours: Hours): void => {
      chosen = hours;
      choices.forEach((choice, i) => choice.setAttribute('aria-pressed', String(job.hours[i] === hours)));
      pay.replaceChildren(
        yen(hours.length * hours.wage),
        make(
          'small',
          {},
          t([
            `待たせずに接客すると1人につき${yen(job.bonus)}`,
            `and ${yen(job.bonus)} for each customer served without a long wait`,
            `每位沒有久等的客人另加${yen(job.bonus)}`,
          ]),
        ),
      );
    };
    choose(chosen);
    const term = (words: Words, value: HTMLElement) => make('div', {}, make('span', {}, t(words)), value);
    const work = make('p', {}, ...job.work.flatMap(([what, how]) => [t(what), make('small', {}, t(how))]));
    this.present(
      ['アルバイト', 'Part-time job', '打工'],
      [
        make('div', { className: 'hours' }, ...choices),
        make(
          'div',
          { className: 'terms' },
          term(['しごと', 'Work', '工作'], work),
          term(
            ['時間', 'Length', '時數'],
            make(
              'p',
              {},
              t([`${chosen.length}時間`, `${chosen.length} hours`, `${chosen.length}小時`]),
              make('small', {}, t(['実際には約3分', 'About 3 minutes of play', '實際約3分鐘'])),
            ),
          ),
          term(['給料', 'Pay', '薪水'], pay),
          term(
            ['早退', 'Leaving early', '早退'],
            make(
              'p',
              {},
              t(['できます', 'Fine', '可以']),
              make(
                'small',
                {},
                t([
                  '店を出れば、働いた分が支払われます',
                  'Walk out, and you are paid for the hours you worked',
                  '走出店門即可，照實際時數給薪',
                ]),
              ),
            ),
          ),
        ),
      ],
    );
    this.note.textContent = t(['お給料は銀行口座に入ります', 'Paid into your bank account', '薪水匯入銀行帳戶']);
    this.button(['始める', 'Start the shift', '開始上班'], () => {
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
      const tag = make('span', { className: 'tag' }, ...named(good.names, 'b'), make('i', {}, yen(good.price)));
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
    const title = (words: Words, hint: Words) => make('h3', {}, t(words), make('em', {}, t(hint)));
    this.present(
      ['レジ', 'Till', '收銀台'],
      [
        speech(
          asked
            ? [`${asked.names[0]}もお願いします。`, `And ${asked.names[1].toLowerCase()}, please.`, `還要${asked.names[2]}，麻煩您。`]
            : ['お願いします。', 'Just these, please.', '麻煩結帳。'],
        ),
        title(['商品', 'On the counter', '商品'], ['タップして読み取り', 'tap each to scan', '逐一點按掃描']),
        make('ul', { className: 'goods scan' }, ...sale.goods.map(tile)),
        title(hot.names, ['頼まれたら', 'if they ask', '客人要求時']),
        make('ul', { className: 'goods counter' }, ...hot.goods.map(({ id }) => tile(id))),
      ],
    );
    this.note.replaceChildren(status, total);
    this.button(['お会計', 'Take payment', '收款'], () => {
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
      say(
        status,
        t(
          extra
            ? ['頼まれていない品があります', 'They did not ask for all of that', '有客人沒要的商品']
            : missing
              ? [`あと${missing}点`, `${missing} still to go`, `還有${missing}件`]
              : ['これで全部です', 'That is all they wanted', '全部掃描完畢'],
        ),
      );
      this.go.disabled = !sale.ready;
    };
    draw();
    this.show(tiles[0].press);
  }

  private change(sale: Sale): void {
    const paid = sale.paid!;
    const line = (words: Words, amount: number, className = '') =>
      make('div', { className }, make('span', {}, t(words)), make('span', {}, yen(amount)));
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
      ['おつり', 'Change', '找零'],
      [
        speech([`${paid.toLocaleString('en-US')}円でお願いします。`, `Out of ${yen(paid)}, please.`, `付您${yen(paid)}。`]),
        make(
          'div',
          { className: 'sums' },
          line(['合計', 'Total', '合計'], sale.total),
          line(['お預かり', 'Received', '收您'], paid),
          line(['おつり', 'Change', '找零'], sale.due, 'total'),
        ),
        tray,
        make('div', { className: 'drawer' }, ...drawer),
      ],
    );
    const sum = make('strong');
    this.note.replaceChildren(t(['トレイ', 'On the tray', '托盤上']), sum);
    this.button(['渡す', 'Hand it over', '交給客人'], () => {
      this.on.sound('pay');
      this.close();
    });
    const draw = (): void => {
      if (sale.tray.length) tray.replaceChildren(...piles(sale.tray));
      else
        tray.textContent = t([
          '引き出しから取ったお金は、このトレイに載ります。',
          'What you take from the drawer goes on this tray.',
          '從抽屜取出的錢會放在這個托盤上。',
        ]);
      const given = yen(sale.given);
      tray.setAttribute(
        'aria-label',
        t(
          sale.tray.length
            ? [`トレイに${given}。全部戻す`, `Tray with ${given}. Put it all back.`, `托盤上有${given}，全部放回`]
            : ['トレイは空です', 'Tray, empty', '托盤是空的'],
        ),
      );
      const over = sale.given > sale.due;
      say(sum, over ? t([`${given} 多すぎます`, `${given}, too much`, `${given} 太多了`]) : given);
      sum.classList.toggle('over', over);
      this.go.disabled = !sale.settled;
    };
    draw();
    this.show(drawer[0]);
  }

  /** What the shift came to, now that it is at the bank with the rest. */
  slip({ worked, hours, wages, allowance, pay, served, prompt }: Shift, bank: number): void {
    const row = (words: Words, amount: number) => make('div', {}, make('span', {}, t(words)), yen(amount));
    this.present(
      ['給与明細', 'Pay slip', '薪資明細'],
      [
        make(
          'p',
          { className: 'big' },
          make('small', {}, t(['銀行口座に入金', 'Paid into your bank account', '已匯入銀行帳戶'])),
          yen(pay),
        ),
        make(
          'div',
          { className: 'terms slip' },
          row(
            [
              `基本給 ${worked}時間 × ${yen(hours.wage)}`,
              `${worked} hours at ${yen(hours.wage)}`,
              `基本薪資 ${worked}小時 × ${yen(hours.wage)}`,
            ],
            wages,
          ),
          row(
            [
              `待たせずに接客 ${served}人中${prompt}人`,
              `${prompt} of ${served} customers without a long wait`,
              `${served}位客人中有${prompt}位沒有久等`,
            ],
            allowance,
          ),
          row(['口座残高', 'In your bank account', '帳戶餘額'], bank),
        ),
      ],
    );
    this.note.textContent = t(['お疲れさまでした。', 'Good work today.', '辛苦了。']);
    this.button(['お店に戻る', 'Back to the shop', '回到店裡'], () => this.close());
    this.after = () => {};
    this.show(this.go);
  }

  private button(words: Words, act: () => void): void {
    this.go.textContent = t(words);
    this.go.disabled = false;
    this.act = act;
  }

  private present(title: Words, content: HTMLElement[]): void {
    element('job-title').textContent = t(title);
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

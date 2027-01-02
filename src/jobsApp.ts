/** The phone's app for part-time jobs: what is at the bank, what the player has worked so far, and the nearest stores hiring. */
import type { Point } from './collision';
import { make, pictogram } from './dom';
import { anHour, STORE_JOB, type WorkRecord } from './jobs';
import { t } from './language';
import { say, yen } from './notices';
import { appPage, button, heading, type Phone, type PhoneApp } from './phone';
import type { Shift } from './shift';
import type { Shop } from './shop';
import { distanceText } from './wayfinding';
import type { StoreSite } from './world';

/** How many of the nearest stores the list has. */
const NEAREST = 6;

export class JobsApp implements PhoneApp {
  readonly names = ['バイト', 'Jobs', '打工'] as const;
  readonly icon = 'work';
  readonly colour = '#8a4a12';

  /** `shift` is the one the player is on, if any; `goTo` leads to the front of a store. */
  constructor(
    private readonly sites: readonly StoreSite[],
    private readonly shop: Pick<Shop, 'bank'>,
    private readonly record: Pick<WorkRecord, 'shifts' | 'earned'>,
    private readonly on: { player(): Point; whereabouts(site: StoreSite): string; shift(): Shift | null; goTo(site: StoreSite): void },
  ) {}

  open(phone: Phone): void {
    const fact = (label: string, value: string) => make('div', {}, make('span', {}, label), value);
    const { shifts, earned } = this.record;
    const near = [...this.sites].sort((a, b) => this.away(a) - this.away(b)).slice(0, NEAREST);
    const far = new Map<Text, StoreSite>();
    const [ja, en, zh] = anHour(STORE_JOB.hours[0].wage);
    const pay = [`${ja}から`, `from ${en}`, `${zh}起`] as const;
    const row = (site: StoreSite): HTMLLIElement => {
      const distance = document.createTextNode(this.farOff(site));
      far.set(distance, site);
      const words = make(
        'span',
        { className: 'words' },
        make('span', { lang: 'ja' }, site.name),
        make('small', {}, `${this.on.whereabouts(site)} · ${t(pay)}`),
      );
      const press = button('row', [make('i', { innerHTML: pictogram('basket') }), words, make('b', {}, distance)], () => {
        phone.close();
        this.on.goTo(site);
      });
      return make('li', {}, press);
    };
    const list = this.on.shift()
      ? [
          make(
            'p',
            { className: 'none' },
            t([
              '勤務中です。お店を出ると終わりになり、働いた分が支払われます。',
              'You are on a shift. Leaving the shop ends it, and you are paid for the hours you worked.',
              '正在上班。離開商店就會下班，並照實際時數給薪。',
            ]),
          ),
        ]
      : [heading(['近くの募集', 'Hiring near you', '附近徵人中'], near.length), make('ul', { className: 'hiring' }, ...near.map(row))];
    const page = appPage(
      this,
      make('div', { className: 'bank' }, make('span', {}, t(['口座', 'In the bank', '銀行帳戶'])), make('b', {}, yen(this.shop.bank))),
      make(
        'div',
        { className: 'facts' },
        fact(t(['勤務回数', 'Shifts worked', '上班次數']), String(shifts)),
        fact(t(['収入の合計', 'Earned in all', '總收入']), yen(earned)),
      ),
      ...list,
      make(
        'p',
        { className: 'how' },
        t([
          'カウンター奥のスタッフ用ドアで申し込めます。お給料は店内のATMで引き出せます。',
          'Ask at the staff door, in the corner behind the counter. Cash machines in the stores pay out your wages.',
          '請到櫃台後方角落的員工門應徵。薪水可在店內的提款機領取。',
        ]),
      ),
    );
    phone.show(t(this.names), page, () => {
      for (const [node, site] of far) say(node, this.farOff(site));
    });
  }

  private away({ x, z }: Point): number {
    const at = this.on.player();
    return Math.hypot(x - at.x, z - at.z);
  }

  /** How far it is, not to be broken over two lines. */
  private farOff(site: StoreSite): string {
    return distanceText(this.away(site)).replace(' ', '\u00a0');
  }
}

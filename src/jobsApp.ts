/** The phone's app for part-time jobs: what is at the bank, what the player has worked so far, and the nearest stores hiring. */
import type { Point } from './collision';
import { make, pictogram } from './dom';
import { STORE_JOB, type WorkRecord } from './jobs';
import { say, yen } from './notices';
import { appPage, both, button, heading, ja, type Phone, type PhoneApp } from './phone';
import type { Shift } from './shift';
import type { Shop } from './shop';
import { distanceText } from './wayfinding';
import type { StoreSite } from './world';

/** How many of the nearest stores the list has. */
const NEAREST = 6;

export class JobsApp implements PhoneApp {
  readonly names = ['バイト', 'Jobs'] as const;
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
    const row = (site: StoreSite): HTMLLIElement => {
      const distance = document.createTextNode(this.farOff(site));
      far.set(distance, site);
      const words = make(
        'span',
        { className: 'words' },
        ...both([site.name, `${this.on.whereabouts(site)} · from ${yen(STORE_JOB.hours[0].wage)} an hour`]),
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
            ja('勤務中です。'),
            'You are on a shift. Leaving the shop ends it, and you are paid for the hours you worked.',
          ),
        ]
      : [heading(['募集中', 'Hiring near you'], near.length), make('ul', { className: 'hiring' }, ...near.map(row))];
    const page = appPage(
      this,
      make('div', { className: 'bank' }, make('span', {}, ...both(['口座', 'In the bank'])), make('b', {}, yen(this.shop.bank))),
      make('div', { className: 'facts' }, fact('Shifts worked', String(shifts)), fact('Earned in all', yen(earned))),
      ...list,
      make(
        'p',
        { className: 'how' },
        'Ask at the staff door, in the corner behind the counter. Cash machines in the stores pay out your wages.',
      ),
    );
    phone.show('Jobs', page, () => {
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

/** The letting agent's sheet at the door of a building: what the apartment is like, and paying for it. Who has which is homes.ts. */
import { LAYOUTS, type Apartment, type Layout } from './apartments';
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { floorPlan } from './floorPlan';
import { ordinal, type Homes } from './homes';
import { yen, type Words } from './notices';
import type { Shop } from './shop';

const ja = (text: string) => make('span', { lang: 'ja' }, text);

export class LeasePanel {
  private readonly dialog = element<HTMLDialogElement>('lease');
  private readonly body = element('lease-body');
  private readonly note = element('lease-note');
  private readonly go = element<HTMLButtonElement>('lease-go');
  private readonly opened: () => void;
  private home: Apartment | null = null;

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back; `enter` goes up to the apartment. */
  constructor(
    private readonly homes: Pick<Homes, 'isRented' | 'rent'>,
    private readonly shop: Pick<Shop, 'purse'>,
    private readonly on: { opening(): void; closed(): void; paid(): void; enter(home: Apartment): void },
  ) {
    const { dialog } = this;
    this.opened = sheetDialog(dialog);
    element('lease-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => on.closed());
    this.go.addEventListener('click', () => this.press());
  }

  get open(): boolean {
    return this.dialog.open;
  }

  show(home: Apartment): void {
    this.on.opening();
    this.opened();
    this.home = home;
    const layout: Layout = LAYOUTS[home.layout];
    element('lease-title').replaceChildren(ja(`${home.nameJa} ${home.number}`), `${home.name}, apartment ${home.number}`);
    const plan = make('div', { className: 'plan' });
    plan.innerHTML = floorPlan(layout);
    const row = ([japanese, english]: Words, value: string) => [make('dt', {}, ja(japanese), english), make('dd', {}, value)];
    this.body.replaceChildren(
      plan,
      make('p', { className: 'rent' }, yen(home.rent), make('small', {}, 'a month, one payment')),
      make(
        'dl',
        {},
        ...row(['間取り', 'Layout'], `${layout.type[0]} ${layout.type[1]}, ${layout.area} m²`),
        ...row(['階', 'Floor'], ordinal(home.storey)),
        ...row(['眺め', 'View'], home.view),
      ),
    );
    this.draw();
    if (!this.dialog.open) this.dialog.showModal();
    this.body.scrollTop = 0;
    this.focus();
  }

  /** On what there is to do next, which is to close the sheet where the money is short. */
  private focus(): void {
    (this.go.disabled ? element('lease-close') : this.go).focus();
  }

  private draw(): void {
    const home = this.home!;
    const { purse } = this.shop;
    const rented = this.homes.isRented(home);
    const words: Words = rented ? ['部屋に入る', 'Go up'] : ['契約する', `Rent for ${yen(home.rent)}`];
    this.go.replaceChildren(ja(words[0]), make('small', {}, words[1]));
    this.go.disabled = !rented && purse < home.rent;
    if (rented) this.note.replaceChildren(ja('ご契約ありがとうございます。'), ' It is yours. Here are the keys.');
    else if (this.go.disabled) {
      this.note.replaceChildren(
        ja('お金が足りません。コンビニで働けます。'),
        ` You have ${yen(purse)}. Convenience stores are hiring, and their cash machines pay out your wages.`,
      );
    } else this.note.replaceChildren(ja('お財布'), ' Purse', make('strong', {}, yen(purse)));
  }

  private press(): void {
    const home = this.home!;
    if (this.homes.isRented(home)) {
      this.dialog.close();
      return this.on.enter(home);
    }
    if (!this.homes.rent(home)) return;
    this.on.paid();
    this.draw();
    this.focus();
  }
}

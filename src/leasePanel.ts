/** The letting agent's sheet at the door of a building: what the apartment is like, and paying for it. Who has which is homes.ts. */
import { LAYOUTS, type Apartment, type Layout } from './apartments';
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { floorPlan } from './floorPlan';
import { nameOf } from './cityNames';
import { storey, type Homes } from './homes';
import { reading, t, type Words } from './language';
import { yen } from './notices';
import type { Shop } from './shop';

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
    element('lease-title').replaceChildren(
      make('span', { lang: 'ja' }, `${home.nameJa} ${home.number}`),
      make('small', {}, reading(nameOf(home))),
    );
    const plan = make('div', { className: 'plan' });
    plan.innerHTML = floorPlan(layout);
    const row = (words: Words, value: string) => [make('dt', {}, t(words)), make('dd', {}, value)];
    this.body.replaceChildren(
      plan,
      make(
        'p',
        { className: 'rent' },
        yen(home.rent),
        make('small', {}, t(['月額、お支払いは1回だけ', 'a month, one payment', '月租，只需付款一次'])),
      ),
      make(
        'dl',
        {},
        ...row(['間取り', 'Layout', '格局'], `${t(layout.type)} · ${layout.area} m²`),
        ...row(['階', 'Floor', '樓層'], t(storey(home.storey))),
        ...row(['眺め', 'View', '景觀'], t(home.view)),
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
    const rent = yen(home.rent);
    this.go.textContent = t(rented ? ['部屋に入る', 'Go up', '上樓入住'] : [`${rent}で契約する`, `Rent for ${rent}`, `以${rent}承租`]);
    this.go.disabled = !rented && purse < home.rent;
    if (rented) {
      this.note.textContent = t([
        'ご契約ありがとうございます。こちらが鍵です。',
        'It is yours. Here are the keys.',
        '簽約完成，這是您的鑰匙。',
      ]);
    } else if (this.go.disabled) {
      this.note.textContent = t([
        `お財布には${yen(purse)}しかありません。コンビニで働いて、お給料をATMで引き出せます。`,
        `You have ${yen(purse)}. Convenience stores are hiring, and their cash machines pay out your wages.`,
        `您只有${yen(purse)}。便利商店正在徵人，薪水可在店內提款機領取。`,
      ]);
    } else this.note.replaceChildren(t(['お財布', 'Purse', '錢包']), make('strong', {}, yen(purse)));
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

/** The floor guide of a mall at its lifts (docs/malls.md): all its floors with their shops, and a ride to each. */
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { nameOf } from './cityNames';
import { reading, t } from './language';
import type { Mall } from './mallPlan';

export class FloorGuide {
  private readonly dialog = element<HTMLDialogElement>('floors');
  private readonly body = element('floors-body');
  private readonly opened: () => void;

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back; `ride` goes to a floor. */
  constructor(private readonly on: { opening(): void; closed(): void; ride(level: number): void }) {
    const { dialog } = this;
    this.opened = sheetDialog(dialog);
    element('floors-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => on.closed());
  }

  get open(): boolean {
    return this.dialog.open;
  }

  /** The topmost floor first, as on the boards by the lifts; the focus is on the one they are on. */
  show(mall: Mall, current: number): void {
    this.on.opening();
    this.opened();
    this.dialog.style.setProperty('--mall', mall.colour);
    const title = [reading(nameOf(mall)), t(['フロアガイド', 'floor guide', '樓層介紹'])].filter(Boolean).join(' · ');
    element('floors-title').replaceChildren(make('span', { lang: 'ja' }, mall.nameJa), make('small', {}, title));
    const rows = mall.floors.map(({ label, theme, shops }, level) => {
      const names = [...new Set(shops.map(([name]) => name))].join('・');
      const words = make(
        'span',
        { className: 'about' },
        make('b', {}, t(theme)),
        ...(names === t(theme) ? [] : [make('small', { lang: 'ja' }, names)]),
      );
      const button = make('button', { type: 'button' }, make('strong', {}, label), words);
      if (level === current) button.setAttribute('aria-current', 'location');
      button.addEventListener('click', () => {
        this.dialog.close();
        if (level !== current) this.on.ride(level);
      });
      return make('li', {}, button);
    });
    this.body.replaceChildren(make('ol', { className: 'floors' }, ...rows.reverse()));
    if (!this.dialog.open) this.dialog.showModal();
    const here = this.body.querySelector<HTMLButtonElement>('[aria-current]')!;
    here.scrollIntoView({ block: 'center' });
    here.focus({ preventScroll: true });
  }
}

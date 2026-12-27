/** The phone's app for what the player bought in the stores and carries with them. */
import { make } from './dom';
import { rows } from './goodsList';
import { appPage, heading, ja, type Phone, type PhoneApp } from './phone';
import { count, type Shop } from './shop';

export class BagApp implements PhoneApp {
  readonly names = ['持ち物', 'Bag'] as const;
  readonly icon = 'bag';
  readonly colour = '#0c7a78';

  constructor(private readonly shop: Pick<Shop, 'bag'>) {}

  open(phone: Phone): void {
    const { bag } = this.shop;
    const list = bag.size
      ? make('ul', { className: 'bag' }, ...rows(bag, false))
      : make('p', { className: 'none' }, ja('まだ何も入っていません。'), 'Nothing in it yet. The convenience stores have plenty.');
    phone.show('Bag', appPage(this, heading(['レジ袋', 'Bought in the stores'], count(bag)), list));
  }
}

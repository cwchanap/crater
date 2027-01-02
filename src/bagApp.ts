/** The phone's app for what the player bought in the stores and carries with them. */
import { make } from './dom';
import { rows } from './goodsList';
import { t } from './language';
import { appPage, heading, type Phone, type PhoneApp } from './phone';
import { count, type Shop } from './shop';

export class BagApp implements PhoneApp {
  readonly names = ['持ち物', 'Bag', '背包'] as const;
  readonly icon = 'bag';
  readonly colour = '#0c7a78';

  constructor(private readonly shop: Pick<Shop, 'bag'>) {}

  open(phone: Phone): void {
    const { bag } = this.shop;
    const list = bag.size
      ? make('ul', { className: 'bag' }, ...rows(bag, false))
      : make(
          'p',
          { className: 'none' },
          t([
            'まだ何も入っていません。お店で買い物をしましょう。',
            'Nothing in it yet. The shops have plenty.',
            '還沒有東西。到商店逛逛吧。',
          ]),
        );
    phone.show(t(this.names), appPage(this, heading(['お店で買ったもの', 'Bought in the stores', '在商店買的東西'], count(bag)), list));
  }
}

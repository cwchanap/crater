/** Bento Box: each level is an order to be filled in so many moves. */
import { make } from '../dom';
import type { Words } from '../language';
import { FOOD, bentoCover, pieceImage } from './art';
import { MatchBoard, type Power } from './matchThree';
import { MatchView } from './matchView';
import { count as many, type MiniGame } from './miniGame';

type Food = keyof typeof FOOD;
const FOODS = Object.keys(FOOD) as Food[];

/** `kinds` is how many of the foods there are on the tray, from the first of them. */
export const ORDERS: readonly { moves: number; kinds: number; order: Partial<Record<Food, number>> }[] = [
  { moves: 16, kinds: 5, order: { onigiri: 12, egg: 12 } },
  { moves: 17, kinds: 5, order: { plum: 15, beans: 15 } },
  { moves: 18, kinds: 5, order: { shrimp: 18, onigiri: 16 } },
  { moves: 17, kinds: 5, order: { egg: 16, plum: 16, beans: 16 } },
  { moves: 20, kinds: 5, order: { onigiri: 26, shrimp: 14 } },
  { moves: 20, kinds: 6, order: { aubergine: 14, egg: 14, beans: 14 } },
  { moves: 24, kinds: 6, order: { plum: 20, aubergine: 18 } },
  { moves: 23, kinds: 6, order: { onigiri: 17, shrimp: 17, aubergine: 17 } },
  { moves: 26, kinds: 6, order: { beans: 25, egg: 16 } },
  { moves: 23, kinds: 6, order: { onigiri: 16, egg: 16, plum: 16, beans: 16 } },
  { moves: 27, kinds: 6, order: { shrimp: 22, aubergine: 22 } },
  { moves: 22, kinds: 6, order: { onigiri: 15, egg: 15, plum: 15, beans: 15, shrimp: 15 } },
];

const POWER: Record<Power, string> = {
  row: '<g class="power"><path d="M1 17.5 39 15.5M1 24.5 39 23"/></g>',
  column: '<g class="power"><path d="M17.5 1 15.5 39M24.5 1 23 39"/></g>',
  square: '<g class="power wasabi"><path d="M27 38c-3-2-2-5 0-6-1-3 2-6 5-5 3-1 6 2 5 5 3 1 3 5 0 6z"/></g>',
};
const picture = (food: Food, power?: Power): string => pieceImage(FOOD[food], power ? POWER[power] : '');

export const bento: MiniGame = {
  id: 'bento',
  names: ['お弁当', 'Bento Box', '便當'],
  colour: '#a8321f',
  cover: bentoCover,
  pieces: Object.values(FOOD),
  how: [
    '手数がなくなる前に注文をそろえましょう。となりどうしを入れかえて3つ並べます。4つ並べると1列を消すおはし、5つや角なら周りを消すわさびが残ります。',
    'Fill the order before the moves run out. Swap neighbours to line up three. Four leave chopsticks that clear a line, five or a corner wasabi that clears a square.',
    '在步數用完前完成訂單。交換相鄰的食材，讓三個連成一線。四個會留下能清除一整行的筷子，五個或轉角則留下能清除周圍一圈的山葵。',
  ],
  keys: [
    '矢印キーで選び、Enterのあと矢印キーで入れかえ。',
    'Arrows to point, Enter and one to swap.',
    '方向鍵選擇，按Enter後再按方向鍵交換。',
  ],
  record: { label: ['できた注文', 'Orders filled', '完成訂單'], show: (best) => `${best}/${ORDERS.length}` },
  choices: (best) => ORDERS.map((_, i) => ({ label: String(i + 1), locked: i > (best(i) ?? 0) })),
  next: ['次の注文', 'Next order', '下一份訂單'],
  play(stage, level) {
    const { moves, kinds, order } = ORDERS[level];
    let left = moves;
    const wanted = new Map(Object.entries(order) as [Food, number][]);
    const chips = [...wanted.keys()].map((food) => ({ food, count: make('b') }));
    const tray = chips.map(({ food, count }) => make('span', { innerHTML: picture(food) }, count));
    const show = (): void => {
      stage.stats([['注文', 'Order', '訂單'], String(level + 1)], [['残り手数', 'Moves left', '剩餘步數'], String(left)]);
      chips.forEach(({ food, count }, i) => {
        count.textContent = String(wanted.get(food) || '✓');
        tray[i].classList.toggle('filled', !wanted.get(food));
      });
    };
    const board = new MatchBoard(7, 8, kinds, Math.random, true);
    const view = new MatchView(board, ({ kind, power }) => picture(FOODS[kind], power), {
      swapped: () => {
        left--;
        show();
      },
      cleared: ({ gone }, chain) => {
        const sticks = gone.some(({ piece }) => piece.power === 'row' || piece.power === 'column');
        stage.sound(sticks ? 'sticks' : 'food');
        for (const { piece } of gone) {
          const food = FOODS[piece.kind];
          const count = wanted.get(food);
          if (count) wanted.set(food, count - 1);
        }
        if (chain === 3) stage.tell(['いい詰め方！', 'Well packed!', '裝得漂亮！']);
        show();
      },
      settled: () => {
        const filled = [...wanted.values()].every((count) => !count);
        if (!filled && left) return;
        view.stop();
        if (filled) {
          stage.score(level + 1);
          const line: Words = [
            `注文${level + 1}が${left}手を残して完成しました。`,
            `Order ${level + 1} filled with ${many(left, 'move')} to spare.`,
            `完成第${level + 1}份訂單，還剩${left}步。`,
          ];
          stage.over({ won: true, ending: 'order', words: ['お待ちどおさま！', 'Order up!', '便當做好了！'], line });
        } else {
          stage.over({
            won: false,
            words: ['お弁当が間に合わず', 'Out of moves', '步數用完了'],
            line: ['お客さまはお弁当を待たずに帰りました。', 'The customer left without their bento.', '客人沒拿到便當就離開了。'],
          });
        }
      },
    });
    stage.field.append(make('div', { className: 'order' }, ...tray), make('div', { className: 'fit lacquer' }, view.node));
    show();
    return view;
  },
};

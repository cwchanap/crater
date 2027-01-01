/** What each kind of store sells: everyday things, no brands. Prices are yen with tax. */
import { MALL_SHELVES } from './mallGoods';
import { BEEF_BOWLS, RAMEN, type Meal } from './meals';

/** Shapes the shop screens draw a product as, see packs.ts. */
export type PackShape =
  // food
  | 'onigiri'
  | 'tray'
  | 'bread'
  | 'bun'
  | 'bottle'
  | 'can'
  | 'carton'
  | 'bag'
  | 'bar'
  | 'cup'
  | 'skewer'
  | 'popcorn'
  // things to wear and take along
  | 'pyjamas'
  | 'glasses'
  | 'popper'
  | 'slippers'
  | 'socks'
  | 'suitcase'
  | 'pillow'
  | 'tote'
  | 'umbrella'
  | 'mask'
  | 'stick'
  | 'polish'
  | 'tube'
  | 'battery'
  | 'earphones'
  | 'cable'
  // for the home and the desk
  | 'box'
  | 'basket'
  | 'hanger'
  | 'bowl'
  | 'mug'
  | 'plate'
  | 'chopsticks'
  | 'book'
  | 'pens'
  | 'tape'
  | 'origami'
  | 'sponge'
  | 'peg'
  | 'cloth'
  // from the malls
  | 'shirt'
  | 'trousers'
  | 'dress'
  | 'shoes'
  | 'cap'
  | 'ring'
  | 'watch'
  | 'ball'
  | 'disc'
  | 'teddy';

export interface Good {
  id: string;
  ja: string;
  en: string;
  price: number;
  pack: PackShape;
  /** Main colour of the pack, and of its label or filling. */
  colors: [string, string];
}

/** A place in the store to buy from: its id is the one of the spot in world.json, or `counter` for what the till sells. */
export interface Shelf {
  id: string;
  ja: string;
  en: string;
  goods: Good[];
}

/** What the game shows of a kind of store. */
export interface Trade {
  /** What it is called where its name is shown. */
  en: string;
  /** Of its screens. */
  colour: string;
  /** Its colour on the minimap, where the kinds are to be told apart at a few pixels. */
  pin: string;
  shelves: readonly Shelf[];
  /** Has it a cash machine? */
  atm: boolean;
  /** What a restaurant's ticket machine has. */
  meals?: readonly Meal[];
}

const good = (id: string, ja: string, en: string, price: number, pack: PackShape, main: string, second: string): Good => ({
  id,
  ja,
  en,
  price,
  pack,
  colors: [main, second],
});

const KONBINI: readonly Shelf[] = [
  {
    id: 'rice',
    ja: 'おにぎり・お弁当',
    en: 'Rice balls and bento',
    goods: [
      good('salmon-onigiri', 'おにぎり 鮭', 'Salmon rice ball', 189, 'onigiri', '#f4f1e8', '#e8835a'),
      good('tuna-onigiri', 'おにぎり ツナマヨ', 'Tuna mayo rice ball', 172, 'onigiri', '#f4f1e8', '#3f7fc4'),
      good('ume-onigiri', 'おにぎり 梅', 'Pickled plum rice ball', 160, 'onigiri', '#f4f1e8', '#c8344e'),
      good('karaage-bento', 'から揚げ弁当', 'Fried chicken bento', 594, 'tray', '#2b2723', '#c98438'),
      good('makunouchi', '幕の内弁当', 'Makunouchi bento', 646, 'tray', '#2b2723', '#d9584a'),
      good('soba', 'ざるそば', 'Cold soba noodles', 464, 'tray', '#2b2723', '#8d7b66'),
    ],
  },
  {
    id: 'bakery',
    ja: 'パン・サンド',
    en: 'Bread and sandwiches',
    goods: [
      good('egg-sandwich', 'たまごサンド', 'Egg sandwich', 279, 'bread', '#fbf6e6', '#f2c641'),
      good('ham-sandwich', 'ハムレタスサンド', 'Ham and lettuce sandwich', 322, 'bread', '#fbf6e6', '#7fb554'),
      good('melon-pan', 'メロンパン', 'Melon bread', 151, 'bag', '#f0dc8c', '#c9a63c'),
      good('curry-pan', 'カレーパン', 'Curry bread', 162, 'bag', '#c67b34', '#7a4318'),
    ],
  },
  {
    id: 'drinks',
    ja: 'お飲みもの',
    en: 'Drinks',
    goods: [
      good('green-tea', '緑茶', 'Green tea', 173, 'bottle', '#7fae3d', '#f4f1e8'),
      good('barley-tea', '麦茶', 'Barley tea', 162, 'bottle', '#a86a2c', '#f4f1e8'),
      good('water', '天然水', 'Mineral water', 124, 'bottle', '#bfe0ee', '#2f7fc0'),
      good('cola', 'コーラ', 'Cola', 184, 'bottle', '#38190f', '#d43a34'),
      good('canned-coffee', '缶コーヒー', 'Canned coffee', 151, 'can', '#2c2320', '#c9a35a'),
      good('milk', '牛乳', 'Milk', 138, 'carton', '#f6f8fa', '#3a78c8'),
    ],
  },
  {
    id: 'snacks',
    ja: 'お菓子',
    en: 'Snacks and sweets',
    goods: [
      good('potato-chips', 'ポテトチップス', 'Potato chips', 192, 'bag', '#f0b429', '#c8342e'),
      good('rice-crackers', 'せんべい', 'Rice crackers', 214, 'bag', '#8c4a26', '#f0dcb0'),
      good('chocolate', 'チョコレート', 'Chocolate bar', 178, 'bar', '#5a2a1c', '#d9b25a'),
      good('matcha-chocolate', '抹茶チョコ', 'Matcha chocolate', 238, 'bar', '#5f8a3a', '#e9dfb8'),
      good('pudding', 'プリン', 'Custard pudding', 186, 'cup', '#f5d467', '#7a3d14'),
      good('gummies', 'グミ', 'Gummies', 158, 'bag', '#8a4fb0', '#f3d8f5'),
    ],
  },
  {
    id: 'noodles',
    ja: 'カップめん・日用品',
    en: 'Cup noodles and daily goods',
    goods: [
      good('soy-noodles', 'カップめん しょうゆ', 'Soy sauce cup noodles', 246, 'cup', '#c8342e', '#f6f4ee'),
      good('seafood-noodles', 'カップめん シーフード', 'Seafood cup noodles', 246, 'cup', '#2f7fc0', '#f6f4ee'),
      good('kitsune-udon', 'きつねうどん', 'Fried tofu udon', 257, 'cup', '#e0762e', '#f6f4ee'),
      good('tissues', 'ポケットティッシュ', 'Pocket tissues', 110, 'bar', '#a9d5e6', '#ffffff'),
    ],
  },
  {
    id: 'magazines',
    ja: '雑誌・コミック',
    en: 'Magazines and comics',
    goods: [
      good('manga-weekly', '週刊まんが', 'Weekly manga', 320, 'book', '#e8c22c', '#c8342e'),
      good('walks', '東京さんぽ', 'Tokyo walks', 880, 'book', '#3f9a86', '#f6f4ee'),
      good('trains', '鉄道の旅', 'Railway journeys', 1250, 'book', '#2d4f8f', '#f0dcb0'),
    ],
  },
  {
    id: 'counter',
    ja: 'レジ横',
    en: 'Hot food and coffee',
    goods: [
      good('fried-chicken', 'フライドチキン', 'Fried chicken', 240, 'bag', '#c9772c', '#f6ead2'),
      good('meat-bun', '肉まん', 'Steamed pork bun', 180, 'bun', '#f7f2e7', '#c9772c'),
      good('yakitori', '焼き鳥', 'Grilled chicken skewer', 160, 'skewer', '#a8562a', '#d8b98a'),
      good('coffee', 'ホットコーヒー', 'Hot coffee', 140, 'cup', '#f6f4ee', '#6b4226'),
    ],
  },
];

const DONKI: readonly Shelf[] = [
  {
    id: 'party',
    ja: 'パーティー・仮装',
    en: 'Party things and costumes',
    goods: [
      good('animal-pyjamas', '着ぐるみパジャマ', 'Animal pyjamas', 2490, 'pyjamas', '#f4c430', '#fff4d0'),
      good('party-glasses', 'パーティーめがね', 'Party glasses', 298, 'glasses', '#e8407c', '#ffd400'),
      good('party-crackers', 'クラッカー', 'Party crackers', 198, 'popper', '#d8101a', '#ffd400'),
    ],
  },
  {
    id: 'cosmetics',
    ja: 'コスメ',
    en: 'Cosmetics',
    goods: [
      good('face-masks', 'フェイスマスク 30枚', 'Face masks, 30', 698, 'mask', '#f29abb', '#ffffff'),
      good('sunscreen', '日焼け止め', 'Sunscreen', 598, 'tube', '#f7f4ea', '#f08a24'),
      good('lip-balm', 'リップクリーム', 'Lip balm', 248, 'stick', '#f6c6d2', '#d13b62'),
      good('nail-polish', 'ネイルカラー', 'Nail polish', 330, 'polish', '#c2185b', '#22252b'),
    ],
  },
  {
    id: 'sweets',
    ja: 'お菓子・お土産',
    en: 'Sweets and souvenirs',
    goods: [
      good('matcha-wafers', '抹茶ウエハース', 'Matcha wafers', 398, 'bag', '#4f8a3a', '#f3efda'),
      good('cracker-assortment', 'おかき詰め合わせ', 'Rice cracker assortment', 498, 'box', '#8c4a26', '#f0dcb0'),
      good('popcorn', 'ポップコーン', 'Popcorn', 178, 'popcorn', '#e23b3b', '#fbe9a6'),
    ],
  },
  {
    id: 'bargains',
    ja: '驚きの安さ',
    en: 'Bargain table',
    goods: [
      good('slippers', 'もこもこスリッパ', 'Fluffy slippers', 298, 'slippers', '#e58fa8', '#fbe3ea'),
      good('socks', 'くつ下 3足組', 'Socks, 3 pairs', 298, 'socks', '#2f6fd0', '#ffd400'),
      good('snack-bundle', 'お菓子まとめ買い', 'Bundle of snacks', 198, 'bag', '#f0762e', '#fff1c9'),
    ],
  },
  {
    id: 'drinks',
    ja: 'お飲みもの',
    en: 'Drinks',
    goods: [
      good('bargain-tea', 'お茶', 'Green tea', 88, 'bottle', '#7fae3d', '#f4f1e8'),
      good('bargain-cola', 'コーラ', 'Cola', 98, 'bottle', '#38190f', '#d43a34'),
      good('energy-drink', 'エナジードリンク', 'Energy drink', 158, 'can', '#1b1d22', '#7bd13a'),
    ],
  },
  {
    id: 'gadgets',
    ja: 'スマホ用品',
    en: 'Phone accessories',
    goods: [
      good('power-bank', 'モバイルバッテリー', 'Power bank', 1980, 'battery', '#23272e', '#4ee07a'),
      good('earphones', 'ワイヤレスイヤホン', 'Wireless earphones', 1490, 'earphones', '#f4f5f7', '#2f6fd0'),
      good('charging-cable', '充電ケーブル', 'Charging cable', 550, 'cable', '#e4e7ec', '#5d6068'),
    ],
  },
  {
    id: 'travel',
    ja: '旅行用品',
    en: 'Things for travelling',
    goods: [
      good('suitcase', 'スーツケース', 'Suitcase', 4980, 'suitcase', '#2f86c9', '#1f5f93'),
      good('neck-pillow', 'ネックピロー', 'Neck pillow', 980, 'pillow', '#8a6fc0', '#c9b8ea'),
      good('folding-bag', '折りたたみバッグ', 'Folding bag', 598, 'tote', '#1f8a78', '#f0dcb0'),
      good('umbrella', '折りたたみ傘', 'Umbrella', 798, 'umbrella', '#d8101a', '#22252b'),
    ],
  },
];

const cheap = (id: string, ja: string, en: string, pack: PackShape, main: string, second: string): Good =>
  good(id, ja, en, 110, pack, main, second);

const YEN100: readonly Shelf[] = [
  {
    id: 'storage',
    ja: '収納',
    en: 'Storage',
    goods: [
      cheap('basket', '収納バスケット', 'Storage basket', 'basket', '#f4f1e8', '#b9b5a8'),
      cheap('file-box', 'ファイルボックス', 'File box', 'box', '#9cc3dc', '#ffffff'),
      cheap('zip-bags', 'チャック袋', 'Zip bags', 'box', '#3f7fc4', '#fbe36a'),
      cheap('hangers', 'ハンガー 3本', 'Hangers, 3', 'hanger', '#5fb3a1', '#8d9299'),
    ],
  },
  {
    id: 'tableware',
    ja: '食器',
    en: 'Tableware',
    goods: [
      cheap('rice-bowl', 'お茶わん', 'Rice bowl', 'bowl', '#2f4f82', '#f6f4ee'),
      cheap('mug', 'マグカップ', 'Mug', 'mug', '#f0a63a', '#fff3dc'),
      cheap('plate', '小皿', 'Small plate', 'plate', '#ffffff', '#3a5f8a'),
      cheap('chopsticks', 'おはし', 'Chopsticks', 'chopsticks', '#7a2b22', '#d9b25a'),
    ],
  },
  {
    id: 'stationery',
    ja: '文具',
    en: 'Stationery',
    goods: [
      cheap('notebook', 'ノート', 'Notebook', 'book', '#4a9fcf', '#ffffff'),
      cheap('pens', 'カラーペン 3色', 'Coloured pens, 3', 'pens', '#d8344e', '#2f7fc0'),
      cheap('masking-tape', 'マスキングテープ', 'Masking tape', 'tape', '#f29abb', '#f7f4ea'),
      cheap('origami', '折り紙', 'Origami paper', 'origami', '#d8344e', '#f2c641'),
    ],
  },
  {
    id: 'household',
    ja: '掃除・キッチン',
    en: 'Cleaning and kitchen',
    goods: [
      cheap('sponges', 'スポンジ 5個', 'Sponges, 5', 'sponge', '#f6d13a', '#3f9a56'),
      cheap('pegs', '洗濯ばさみ', 'Clothes pegs', 'peg', '#58b6d8', '#e87a9c'),
      cheap('bin-bags', 'ゴミ袋', 'Bin bags', 'box', '#2f9a78', '#f4f1e8'),
      cheap('cloths', 'ふきん 3枚', 'Cloths, 3', 'cloth', '#bfe0ee', '#3f7fc4'),
    ],
  },
  {
    id: 'sweets',
    ja: 'お菓子',
    en: 'Sweets',
    goods: [
      cheap('soda-sweets', 'ラムネ', 'Soda sweets', 'bottle', '#a9dcec', '#2f7fc0'),
      cheap('biscuits', 'ビスケット', 'Biscuits', 'box', '#e0a24a', '#7a3d14'),
      cheap('caramels', 'キャラメル', 'Caramels', 'bar', '#f0c23a', '#8c4a26'),
    ],
  },
];

/** By the ids of the kinds in world.json (tools/store_kinds.py). */
export const TRADES: Readonly<Record<string, Trade>> = {
  konbini: { en: 'Convenience store', colour: '#0f8f8c', pin: '#0f8f8c', shelves: KONBINI, atm: true },
  donki: { en: 'Discount store', colour: '#c81e25', pin: '#c81e25', shelves: DONKI, atm: true },
  yen100: { en: '100-yen shop', colour: '#d11f6e', pin: '#ff86c0', shelves: YEN100, atm: false },
  ramen: { en: 'Ramen shop', colour: '#a8321f', pin: '#b98cff', shelves: [], atm: false, meals: RAMEN },
  gyudon: { en: 'Beef bowl restaurant', colour: '#cf5f0a', pin: '#ff8a1f', shelves: [], atm: false, meals: BEEF_BOWLS },
  // the till of a mall's shop sells all that is on its shelves: in the smallest there is no room to stand but at the till
  ...Object.fromEntries(
    MALL_SHELVES.map(({ kind, en, colour, goods, ja, shelf }) => [
      `mall-${kind}`,
      { en, colour, pin: colour, atm: false, shelves: [{ id: 'counter', ja, en: shelf, goods }] },
    ]),
  ),
};

/** What the convenience stores sell: everyday things, no brands. Prices are yen with tax. */

/** Shapes the shop screens draw a product as, see packs.ts. */
export type PackShape = 'onigiri' | 'tray' | 'bread' | 'bun' | 'bottle' | 'can' | 'carton' | 'bag' | 'bar' | 'cup' | 'book' | 'skewer';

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

const good = (id: string, ja: string, en: string, price: number, pack: PackShape, main: string, second: string): Good => ({
  id,
  ja,
  en,
  price,
  pack,
  colors: [main, second],
});

export const SHELVES: readonly Shelf[] = [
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

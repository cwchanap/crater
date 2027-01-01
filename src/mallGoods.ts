/** What the shops of the malls sell, by their kind: everyday things, no brands. Prices are yen with tax. */
import type { Good, PackShape } from './goods';
import type { ShopKind } from './mallPlan';

interface MallShelf {
  kind: ShopKind;
  /** What such a shop is called, and its goods. */
  en: string;
  ja: string;
  shelf: string;
  colour: string;
  goods: Good[];
}

const row = (id: string, ja: string, en: string, price: number, pack: PackShape, main: string, second: string): Good => ({
  id: `mall-${id}`,
  ja,
  en,
  price,
  pack,
  colors: [main, second],
});

export const MALL_SHELVES: readonly MallShelf[] = [
  {
    kind: 'fashion',
    en: 'Fashion',
    ja: '洋服',
    shelf: 'Clothes',
    colour: '#a3476a',
    goods: [
      row('tee', 'Tシャツ', 'T-shirt', 1990, 'shirt', '#f4f1e8', '#b5442f'),
      row('knit', 'ニット', 'Knitted sweater', 3990, 'shirt', '#7a8f6a', '#e9e4d8'),
      row('jeans', 'ジーンズ', 'Jeans', 4990, 'trousers', '#3b5a86', '#c9a063'),
      row('dress', 'ワンピース', 'Dress', 5990, 'dress', '#c2607c', '#f2ece1'),
      row('belt-bag', 'エコバッグ', 'Canvas tote', 1500, 'tote', '#e9e4d8', '#3b4252'),
    ],
  },
  {
    kind: 'shoes',
    en: 'Shoe shop',
    ja: '靴',
    shelf: 'Shoes',
    colour: '#8a5a2b',
    goods: [
      row('sneakers', 'スニーカー', 'Sneakers', 6990, 'shoes', '#f4f4f2', '#3f7fc4'),
      row('boots', 'ブーツ', 'Boots', 9900, 'shoes', '#6d4a34', '#2b2723'),
      row('loafers', 'ローファー', 'Loafers', 7900, 'shoes', '#22242b', '#8f6d4e'),
      row('room-shoes', 'ルームシューズ', 'House slippers', 1800, 'slippers', '#8f8d88', '#e9e4d8'),
    ],
  },
  {
    kind: 'accessories',
    en: 'Bags and accessories',
    ja: 'バッグ・小物',
    shelf: 'Bags and accessories',
    colour: '#7a6a3a',
    goods: [
      row('handbag', 'ハンドバッグ', 'Handbag', 8900, 'tote', '#8f4a3a', '#d8b25a'),
      row('cap', 'キャップ', 'Cap', 3300, 'cap', '#22304f', '#f4f1e8'),
      row('sunglasses', 'サングラス', 'Sunglasses', 2900, 'glasses', '#22242b', '#5a7f8f'),
      row('fancy-socks', '柄くつ下', 'Patterned socks', 770, 'socks', '#d08a2e', '#2f5f8f'),
      row('good-umbrella', '長傘', 'Long umbrella', 3800, 'umbrella', '#2f4a3c', '#b98e5f'),
    ],
  },
  {
    kind: 'jewelry',
    en: 'Jewellery and watches',
    ja: 'アクセサリー・時計',
    shelf: 'Jewellery and watches',
    colour: '#8c6d1f',
    goods: [
      row('ring', 'リング', 'Silver ring', 4400, 'ring', '#b9bdc0', '#a9dcec'),
      row('gold-ring', 'ゴールドリング', 'Gold ring', 12000, 'ring', '#d8b25a', '#e8a0b4'),
      row('watch', '腕時計', 'Wristwatch', 9800, 'watch', '#3a3d43', '#f4f1e8'),
    ],
  },
  {
    kind: 'cosmetics',
    en: 'Cosmetics',
    ja: 'コスメ',
    shelf: 'Cosmetics',
    colour: '#c0527a',
    goods: [
      row('lipstick', 'リップスティック', 'Lipstick', 2640, 'stick', '#22242b', '#c2344e'),
      row('hand-cream', 'ハンドクリーム', 'Hand cream', 1650, 'tube', '#f2ece1', '#7fae8d'),
      row('perfume', 'フレグランス', 'Perfume', 5500, 'polish', '#e9c9b0', '#d8b25a'),
      row('bath-salts', 'バスソルト', 'Bath salts', 550, 'bag', '#a9c4d9', '#f4f1e8'),
    ],
  },
  {
    kind: 'goods',
    en: 'Lifestyle goods',
    ja: '雑貨',
    shelf: 'Goods for the home',
    colour: '#2f7a62',
    goods: [
      row('teddy', 'ぬいぐるみ', 'Cuddly bear', 2200, 'teddy', '#b98e5f', '#f0dcb0'),
      row('pretty-mug', 'マグカップ', 'Painted mug', 1100, 'mug', '#58b6d8', '#f4f1e8'),
      row('notebook', 'デザインノート', 'Design notebook', 660, 'book', '#d98c94', '#f4f1e8'),
      row('serving-bowl', '大鉢', 'Serving bowl', 1980, 'bowl', '#2f4f82', '#f4f1e8'),
      row('bath-towel', 'バスタオル', 'Bath towel', 1650, 'cloth', '#cfd8d2', '#2f7a62'),
    ],
  },
  {
    kind: 'books',
    en: 'Books and music',
    ja: '本・音楽',
    shelf: 'Books and records',
    colour: '#b5841a',
    goods: [
      row('city-pop', 'シティポップ LP', 'City pop record', 3850, 'disc', '#22242b', '#58b6d8'),
      row('jazz-cd', 'ジャズ CD', 'Jazz CD', 2420, 'disc', '#d8dde0', '#b5442f'),
      row('novel', '小説', 'Novel', 880, 'book', '#2f4a3c', '#f0dcb0'),
      row('photo-book', '写真集', 'Photo book of Tokyo', 3300, 'book', '#22242b', '#d08a2e'),
    ],
  },
  {
    kind: 'sports',
    en: 'Sports shop',
    ja: 'スポーツ用品',
    shelf: 'Sportswear and gear',
    colour: '#2f5f8f',
    goods: [
      row('football', 'サッカーボール', 'Football', 3300, 'ball', '#f4f4f2', '#22242b'),
      row('track-top', 'ジャージ', 'Track top', 5900, 'shirt', '#2f5f8f', '#f4f4f2'),
      row('running-shoes', 'ランニングシューズ', 'Running shoes', 11000, 'shoes', '#d9434f', '#f4f4f2'),
      row('sports-bottle', 'ボトル', 'Water bottle', 2200, 'bottle', '#4fa36a', '#22242b'),
    ],
  },
  {
    kind: 'gadgets',
    en: 'Electronics',
    ja: '家電・ガジェット',
    shelf: 'Electronics',
    colour: '#3d6f9c',
    goods: [
      row('big-battery', '大容量バッテリー', 'Large power bank', 5990, 'battery', '#22252b', '#58b6d8'),
      row('headphones', 'イヤホン', 'Noise cancelling earphones', 12900, 'earphones', '#22252b', '#b9bdc0'),
      row('fast-cable', '急速充電ケーブル', 'Fast charging cable', 1990, 'cable', '#3a3d43', '#b9bdc0'),
    ],
  },
  {
    kind: 'sweets',
    en: 'Sweets and food',
    ja: 'スイーツ・食品',
    shelf: 'Sweets and gifts',
    colour: '#b0532c',
    goods: [
      row('milk-cookies', 'ミルククッキー', 'Milk cookies', 1080, 'box', '#9cc3dc', '#f4f1e8'),
      row('butter-sand', 'バターサンド', 'Butter sandwiches', 1215, 'box', '#e9c96a', '#8c4a26'),
      row('truffles', 'トリュフ', 'Chocolate truffles', 2160, 'box', '#5a2a1c', '#d8b25a'),
      row('fruit-jelly', 'フルーツゼリー', 'Fruit jelly', 540, 'cup', '#f2a65a', '#e8405c'),
      row('deli-box', 'お惣菜弁当', 'Deli lunch box', 1188, 'tray', '#2b2723', '#7fb554'),
    ],
  },
  {
    kind: 'cafe',
    en: 'Café',
    ja: 'カフェ',
    shelf: 'Drinks and cakes to take away',
    colour: '#6b4a34',
    goods: [
      row('latte', 'カフェラテ', 'Latte', 540, 'cup', '#f4f1e8', '#8a5a34'),
      row('tapioca', 'タピオカミルクティー', 'Bubble tea', 620, 'cup', '#d8b08a', '#2b2723'),
      row('scone', 'スコーン', 'Scone', 380, 'bun', '#d8a860', '#7a4318'),
      row('cheesecake', 'チーズケーキ', 'Cheesecake', 580, 'bread', '#f0d890', '#b9752c'),
    ],
  },
  {
    kind: 'restaurant',
    en: 'Restaurant',
    ja: 'お持ち帰り',
    shelf: 'Dishes to take away',
    colour: '#8f2f2a',
    goods: [
      row('gyoza', '焼き餃子', 'Fried dumplings', 680, 'tray', '#2b2723', '#e0b060'),
      row('sushi-box', 'にぎり寿司', 'Sushi box', 1980, 'tray', '#22242b', '#e8835a'),
      row('hamburg', 'ハンバーグ弁当', 'Hamburg steak box', 1280, 'tray', '#2b2723', '#7a3d14'),
      row('dessert', '杏仁豆腐', 'Almond pudding', 420, 'bowl', '#58889c', '#fbf6ee'),
    ],
  },
  {
    kind: 'gallery',
    en: 'Gallery',
    ja: 'ポストカード',
    shelf: 'Postcards',
    colour: '#4a4f5a',
    goods: [row('postcard', 'ポストカード', 'Postcard', 165, 'bar', '#a9c4d9', '#d08a2e')],
  },
];

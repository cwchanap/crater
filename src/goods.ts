/** What each kind of store sells: everyday things, no brands. Prices are yen with tax. */
import type { Words } from './language';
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
  names: Words;
  price: number;
  pack: PackShape;
  /** Main colour of the pack, and of its label or filling. */
  colors: [string, string];
}

/** A place in the store to buy from: its id is the one of the spot in world.json, or `counter` for what the till sells. */
export interface Shelf {
  id: string;
  names: Words;
  goods: Good[];
}

/** What the game shows of a kind of store. */
export interface Trade {
  /** What such a place is called. */
  names: Words;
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

const good = (id: string, names: Words, price: number, pack: PackShape, main: string, second: string): Good => ({
  id,
  names,
  price,
  pack,
  colors: [main, second],
});

const KONBINI: readonly Shelf[] = [
  {
    id: 'rice',
    names: ['おにぎり・お弁当', 'Rice balls and bento', '飯糰・便當'],
    goods: [
      good('salmon-onigiri', ['おにぎり 鮭', 'Salmon rice ball', '鮭魚飯糰'], 189, 'onigiri', '#f4f1e8', '#e8835a'),
      good('tuna-onigiri', ['おにぎり ツナマヨ', 'Tuna mayo rice ball', '鮪魚美乃滋飯糰'], 172, 'onigiri', '#f4f1e8', '#3f7fc4'),
      good('ume-onigiri', ['おにぎり 梅', 'Pickled plum rice ball', '梅子飯糰'], 160, 'onigiri', '#f4f1e8', '#c8344e'),
      good('karaage-bento', ['から揚げ弁当', 'Fried chicken bento', '炸雞便當'], 594, 'tray', '#2b2723', '#c98438'),
      good('makunouchi', ['幕の内弁当', 'Makunouchi bento', '幕之內便當'], 646, 'tray', '#2b2723', '#d9584a'),
      good('soba', ['ざるそば', 'Cold soba noodles', '蕎麥冷麵'], 464, 'tray', '#2b2723', '#8d7b66'),
    ],
  },
  {
    id: 'bakery',
    names: ['パン・サンド', 'Bread and sandwiches', '麵包・三明治'],
    goods: [
      good('egg-sandwich', ['たまごサンド', 'Egg sandwich', '雞蛋三明治'], 279, 'bread', '#fbf6e6', '#f2c641'),
      good('ham-sandwich', ['ハムレタスサンド', 'Ham and lettuce sandwich', '火腿生菜三明治'], 322, 'bread', '#fbf6e6', '#7fb554'),
      good('melon-pan', ['メロンパン', 'Melon bread', '菠蘿麵包'], 151, 'bag', '#f0dc8c', '#c9a63c'),
      good('curry-pan', ['カレーパン', 'Curry bread', '咖哩麵包'], 162, 'bag', '#c67b34', '#7a4318'),
    ],
  },
  {
    id: 'drinks',
    names: ['お飲みもの', 'Drinks', '飲料'],
    goods: [
      good('green-tea', ['緑茶', 'Green tea', '綠茶'], 173, 'bottle', '#7fae3d', '#f4f1e8'),
      good('barley-tea', ['麦茶', 'Barley tea', '麥茶'], 162, 'bottle', '#a86a2c', '#f4f1e8'),
      good('water', ['天然水', 'Mineral water', '天然礦泉水'], 124, 'bottle', '#bfe0ee', '#2f7fc0'),
      good('cola', ['コーラ', 'Cola', '可樂'], 184, 'bottle', '#38190f', '#d43a34'),
      good('canned-coffee', ['缶コーヒー', 'Canned coffee', '罐裝咖啡'], 151, 'can', '#2c2320', '#c9a35a'),
      good('milk', ['牛乳', 'Milk', '牛奶'], 138, 'carton', '#f6f8fa', '#3a78c8'),
    ],
  },
  {
    id: 'snacks',
    names: ['お菓子', 'Snacks and sweets', '零食點心'],
    goods: [
      good('potato-chips', ['ポテトチップス', 'Potato chips', '洋芋片'], 192, 'bag', '#f0b429', '#c8342e'),
      good('rice-crackers', ['せんべい', 'Rice crackers', '仙貝'], 214, 'bag', '#8c4a26', '#f0dcb0'),
      good('chocolate', ['チョコレート', 'Chocolate bar', '巧克力'], 178, 'bar', '#5a2a1c', '#d9b25a'),
      good('matcha-chocolate', ['抹茶チョコ', 'Matcha chocolate', '抹茶巧克力'], 238, 'bar', '#5f8a3a', '#e9dfb8'),
      good('pudding', ['プリン', 'Custard pudding', '布丁'], 186, 'cup', '#f5d467', '#7a3d14'),
      good('gummies', ['グミ', 'Gummies', '軟糖'], 158, 'bag', '#8a4fb0', '#f3d8f5'),
    ],
  },
  {
    id: 'noodles',
    names: ['カップめん・日用品', 'Cup noodles and daily goods', '杯麵・日用品'],
    goods: [
      good('soy-noodles', ['カップめん しょうゆ', 'Soy sauce cup noodles', '醬油杯麵'], 246, 'cup', '#c8342e', '#f6f4ee'),
      good('seafood-noodles', ['カップめん シーフード', 'Seafood cup noodles', '海鮮杯麵'], 246, 'cup', '#2f7fc0', '#f6f4ee'),
      good('kitsune-udon', ['きつねうどん', 'Fried tofu udon', '豆皮烏龍麵'], 257, 'cup', '#e0762e', '#f6f4ee'),
      good('tissues', ['ポケットティッシュ', 'Pocket tissues', '袖珍面紙'], 110, 'bar', '#a9d5e6', '#ffffff'),
    ],
  },
  {
    id: 'magazines',
    names: ['雑誌・コミック', 'Magazines and comics', '雜誌・漫畫'],
    goods: [
      good('manga-weekly', ['週刊まんが', 'Weekly manga', '漫畫週刊'], 320, 'book', '#e8c22c', '#c8342e'),
      good('walks', ['東京さんぽ', 'Tokyo walks', '東京散步'], 880, 'book', '#3f9a86', '#f6f4ee'),
      good('trains', ['鉄道の旅', 'Railway journeys', '鐵道之旅'], 1250, 'book', '#2d4f8f', '#f0dcb0'),
    ],
  },
  {
    id: 'counter',
    names: ['レジ横', 'Hot food and coffee', '熱食與咖啡'],
    goods: [
      good('fried-chicken', ['フライドチキン', 'Fried chicken', '炸雞'], 240, 'bag', '#c9772c', '#f6ead2'),
      good('meat-bun', ['肉まん', 'Steamed pork bun', '肉包'], 180, 'bun', '#f7f2e7', '#c9772c'),
      good('yakitori', ['焼き鳥', 'Grilled chicken skewer', '烤雞串'], 160, 'skewer', '#a8562a', '#d8b98a'),
      good('coffee', ['ホットコーヒー', 'Hot coffee', '熱咖啡'], 140, 'cup', '#f6f4ee', '#6b4226'),
    ],
  },
];

const DONKI: readonly Shelf[] = [
  {
    id: 'party',
    names: ['パーティー・仮装', 'Party things and costumes', '派對用品・變裝'],
    goods: [
      good('animal-pyjamas', ['着ぐるみパジャマ', 'Animal pyjamas', '動物連身睡衣'], 2490, 'pyjamas', '#f4c430', '#fff4d0'),
      good('party-glasses', ['パーティーめがね', 'Party glasses', '派對眼鏡'], 298, 'glasses', '#e8407c', '#ffd400'),
      good('party-crackers', ['クラッカー', 'Party crackers', '派對拉炮'], 198, 'popper', '#d8101a', '#ffd400'),
    ],
  },
  {
    id: 'cosmetics',
    names: ['コスメ', 'Cosmetics', '美妝'],
    goods: [
      good('face-masks', ['フェイスマスク 30枚', 'Face masks, 30', '面膜 30片'], 698, 'mask', '#f29abb', '#ffffff'),
      good('sunscreen', ['日焼け止め', 'Sunscreen', '防曬乳'], 598, 'tube', '#f7f4ea', '#f08a24'),
      good('lip-balm', ['リップクリーム', 'Lip balm', '護唇膏'], 248, 'stick', '#f6c6d2', '#d13b62'),
      good('nail-polish', ['ネイルカラー', 'Nail polish', '指甲油'], 330, 'polish', '#c2185b', '#22252b'),
    ],
  },
  {
    id: 'sweets',
    names: ['お菓子・お土産', 'Sweets and souvenirs', '零食・伴手禮'],
    goods: [
      good('matcha-wafers', ['抹茶ウエハース', 'Matcha wafers', '抹茶威化餅'], 398, 'bag', '#4f8a3a', '#f3efda'),
      good('cracker-assortment', ['おかき詰め合わせ', 'Rice cracker assortment', '米果綜合包'], 498, 'box', '#8c4a26', '#f0dcb0'),
      good('popcorn', ['ポップコーン', 'Popcorn', '爆米花'], 178, 'popcorn', '#e23b3b', '#fbe9a6'),
    ],
  },
  {
    id: 'bargains',
    names: ['驚きの安さ', 'Bargain table', '驚喜特價區'],
    goods: [
      good('slippers', ['もこもこスリッパ', 'Fluffy slippers', '毛絨拖鞋'], 298, 'slippers', '#e58fa8', '#fbe3ea'),
      good('socks', ['くつ下 3足組', 'Socks, 3 pairs', '襪子 3雙組'], 298, 'socks', '#2f6fd0', '#ffd400'),
      good('snack-bundle', ['お菓子まとめ買い', 'Bundle of snacks', '零食組合包'], 198, 'bag', '#f0762e', '#fff1c9'),
    ],
  },
  {
    id: 'drinks',
    names: ['お飲みもの', 'Drinks', '飲料'],
    goods: [
      good('bargain-tea', ['お茶', 'Green tea', '綠茶'], 88, 'bottle', '#7fae3d', '#f4f1e8'),
      good('bargain-cola', ['コーラ', 'Cola', '可樂'], 98, 'bottle', '#38190f', '#d43a34'),
      good('energy-drink', ['エナジードリンク', 'Energy drink', '能量飲料'], 158, 'can', '#1b1d22', '#7bd13a'),
    ],
  },
  {
    id: 'gadgets',
    names: ['スマホ用品', 'Phone accessories', '手機配件'],
    goods: [
      good('power-bank', ['モバイルバッテリー', 'Power bank', '行動電源'], 1980, 'battery', '#23272e', '#4ee07a'),
      good('earphones', ['ワイヤレスイヤホン', 'Wireless earphones', '無線耳機'], 1490, 'earphones', '#f4f5f7', '#2f6fd0'),
      good('charging-cable', ['充電ケーブル', 'Charging cable', '充電線'], 550, 'cable', '#e4e7ec', '#5d6068'),
    ],
  },
  {
    id: 'travel',
    names: ['旅行用品', 'Things for travelling', '旅行用品'],
    goods: [
      good('suitcase', ['スーツケース', 'Suitcase', '行李箱'], 4980, 'suitcase', '#2f86c9', '#1f5f93'),
      good('neck-pillow', ['ネックピロー', 'Neck pillow', '頸枕'], 980, 'pillow', '#8a6fc0', '#c9b8ea'),
      good('folding-bag', ['折りたたみバッグ', 'Folding bag', '摺疊袋'], 598, 'tote', '#1f8a78', '#f0dcb0'),
      good('umbrella', ['折りたたみ傘', 'Umbrella', '摺疊傘'], 798, 'umbrella', '#d8101a', '#22252b'),
    ],
  },
];

const cheap = (id: string, names: Words, pack: PackShape, main: string, second: string): Good => good(id, names, 110, pack, main, second);

const YEN100: readonly Shelf[] = [
  {
    id: 'storage',
    names: ['収納', 'Storage', '收納'],
    goods: [
      cheap('basket', ['収納バスケット', 'Storage basket', '收納籃'], 'basket', '#f4f1e8', '#b9b5a8'),
      cheap('file-box', ['ファイルボックス', 'File box', '檔案盒'], 'box', '#9cc3dc', '#ffffff'),
      cheap('zip-bags', ['チャック袋', 'Zip bags', '夾鏈袋'], 'box', '#3f7fc4', '#fbe36a'),
      cheap('hangers', ['ハンガー 3本', 'Hangers, 3', '衣架 3支'], 'hanger', '#5fb3a1', '#8d9299'),
    ],
  },
  {
    id: 'tableware',
    names: ['食器', 'Tableware', '餐具'],
    goods: [
      cheap('rice-bowl', ['お茶わん', 'Rice bowl', '飯碗'], 'bowl', '#2f4f82', '#f6f4ee'),
      cheap('mug', ['マグカップ', 'Mug', '馬克杯'], 'mug', '#f0a63a', '#fff3dc'),
      cheap('plate', ['小皿', 'Small plate', '小碟子'], 'plate', '#ffffff', '#3a5f8a'),
      cheap('chopsticks', ['おはし', 'Chopsticks', '筷子'], 'chopsticks', '#7a2b22', '#d9b25a'),
    ],
  },
  {
    id: 'stationery',
    names: ['文具', 'Stationery', '文具'],
    goods: [
      cheap('notebook', ['ノート', 'Notebook', '筆記本'], 'book', '#4a9fcf', '#ffffff'),
      cheap('pens', ['カラーペン 3色', 'Coloured pens, 3', '彩色筆 3色'], 'pens', '#d8344e', '#2f7fc0'),
      cheap('masking-tape', ['マスキングテープ', 'Masking tape', '紙膠帶'], 'tape', '#f29abb', '#f7f4ea'),
      cheap('origami', ['折り紙', 'Origami paper', '摺紙'], 'origami', '#d8344e', '#f2c641'),
    ],
  },
  {
    id: 'household',
    names: ['掃除・キッチン', 'Cleaning and kitchen', '清潔・廚房'],
    goods: [
      cheap('sponges', ['スポンジ 5個', 'Sponges, 5', '海綿 5個'], 'sponge', '#f6d13a', '#3f9a56'),
      cheap('pegs', ['洗濯ばさみ', 'Clothes pegs', '曬衣夾'], 'peg', '#58b6d8', '#e87a9c'),
      cheap('bin-bags', ['ゴミ袋', 'Bin bags', '垃圾袋'], 'box', '#2f9a78', '#f4f1e8'),
      cheap('cloths', ['ふきん 3枚', 'Cloths, 3', '抹布 3條'], 'cloth', '#bfe0ee', '#3f7fc4'),
    ],
  },
  {
    id: 'sweets',
    names: ['お菓子', 'Sweets', '零食點心'],
    goods: [
      cheap('soda-sweets', ['ラムネ', 'Soda sweets', '彈珠汽水糖'], 'bottle', '#a9dcec', '#2f7fc0'),
      cheap('biscuits', ['ビスケット', 'Biscuits', '餅乾'], 'box', '#e0a24a', '#7a3d14'),
      cheap('caramels', ['キャラメル', 'Caramels', '牛奶糖'], 'bar', '#f0c23a', '#8c4a26'),
    ],
  },
];

/** By the ids of the kinds in world.json (tools/store_kinds.py). */
export const TRADES: Readonly<Record<string, Trade>> = {
  konbini: { names: ['コンビニ', 'Convenience store', '便利商店'], colour: '#0f8f8c', pin: '#0f8f8c', shelves: KONBINI, atm: true },
  donki: { names: ['ディスカウントストア', 'Discount store', '折扣商店'], colour: '#c81e25', pin: '#c81e25', shelves: DONKI, atm: true },
  yen100: { names: ['100円ショップ', '100-yen shop', '百元商店'], colour: '#d11f6e', pin: '#ff86c0', shelves: YEN100, atm: false },
  ramen: { names: ['ラーメン店', 'Ramen shop', '拉麵店'], colour: '#a8321f', pin: '#b98cff', shelves: [], atm: false, meals: RAMEN },
  gyudon: {
    names: ['牛丼店', 'Beef bowl restaurant', '牛丼店'],
    colour: '#cf5f0a',
    pin: '#ff8a1f',
    shelves: [],
    atm: false,
    meals: BEEF_BOWLS,
  },
  // the till of a mall's shop sells all that is on its shelves: in the smallest there is no room to stand but at the till
  ...Object.fromEntries(
    MALL_SHELVES.map(({ kind, names, colour, goods, shelf }) => [
      `mall-${kind}`,
      { names, colour, pin: colour, atm: false, shelves: [{ id: 'counter', names: shelf, goods }] },
    ]),
  ),
};

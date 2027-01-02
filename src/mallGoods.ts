/** What the shops of the malls sell, by their kind: everyday things, no brands. Prices are yen with tax. */
import type { Good, PackShape } from './goods';
import type { Words } from './language';
import type { ShopKind } from './mallPlan';

interface MallShelf {
  kind: ShopKind;
  /** What such a shop is called, and its goods. */
  names: Words;
  shelf: Words;
  colour: string;
  goods: Good[];
}

const row = (id: string, names: Words, price: number, pack: PackShape, main: string, second: string): Good => ({
  id: `mall-${id}`,
  names,
  price,
  pack,
  colors: [main, second],
});

export const MALL_SHELVES: readonly MallShelf[] = [
  {
    kind: 'fashion',
    names: ['ファッション', 'Fashion', '服飾'],
    shelf: ['洋服', 'Clothes', '服飾'],
    colour: '#a3476a',
    goods: [
      row('tee', ['Tシャツ', 'T-shirt', 'T恤'], 1990, 'shirt', '#f4f1e8', '#b5442f'),
      row('knit', ['ニット', 'Knitted sweater', '針織衫'], 3990, 'shirt', '#7a8f6a', '#e9e4d8'),
      row('jeans', ['ジーンズ', 'Jeans', '牛仔褲'], 4990, 'trousers', '#3b5a86', '#c9a063'),
      row('dress', ['ワンピース', 'Dress', '洋裝'], 5990, 'dress', '#c2607c', '#f2ece1'),
      row('belt-bag', ['エコバッグ', 'Canvas tote', '帆布環保袋'], 1500, 'tote', '#e9e4d8', '#3b4252'),
    ],
  },
  {
    kind: 'shoes',
    names: ['靴店', 'Shoe shop', '鞋店'],
    shelf: ['靴', 'Shoes', '鞋子'],
    colour: '#8a5a2b',
    goods: [
      row('sneakers', ['スニーカー', 'Sneakers', '運動鞋'], 6990, 'shoes', '#f4f4f2', '#3f7fc4'),
      row('boots', ['ブーツ', 'Boots', '靴子'], 9900, 'shoes', '#6d4a34', '#2b2723'),
      row('loafers', ['ローファー', 'Loafers', '樂福鞋'], 7900, 'shoes', '#22242b', '#8f6d4e'),
      row('room-shoes', ['ルームシューズ', 'House slippers', '室內鞋'], 1800, 'slippers', '#8f8d88', '#e9e4d8'),
    ],
  },
  {
    kind: 'accessories',
    names: ['バッグ・小物', 'Bags and accessories', '包包與配件'],
    shelf: ['バッグ・小物', 'Bags and accessories', '包包・配件'],
    colour: '#7a6a3a',
    goods: [
      row('handbag', ['ハンドバッグ', 'Handbag', '手提包'], 8900, 'tote', '#8f4a3a', '#d8b25a'),
      row('cap', ['キャップ', 'Cap', '棒球帽'], 3300, 'cap', '#22304f', '#f4f1e8'),
      row('sunglasses', ['サングラス', 'Sunglasses', '太陽眼鏡'], 2900, 'glasses', '#22242b', '#5a7f8f'),
      row('fancy-socks', ['柄くつ下', 'Patterned socks', '花紋襪'], 770, 'socks', '#d08a2e', '#2f5f8f'),
      row('good-umbrella', ['長傘', 'Long umbrella', '長傘'], 3800, 'umbrella', '#2f4a3c', '#b98e5f'),
    ],
  },
  {
    kind: 'jewelry',
    names: ['アクセサリー・時計', 'Jewellery and watches', '珠寶與鐘錶'],
    shelf: ['アクセサリー・時計', 'Jewellery and watches', '飾品・鐘錶'],
    colour: '#8c6d1f',
    goods: [
      row('ring', ['リング', 'Silver ring', '銀戒指'], 4400, 'ring', '#b9bdc0', '#a9dcec'),
      row('gold-ring', ['ゴールドリング', 'Gold ring', '金戒指'], 12000, 'ring', '#d8b25a', '#e8a0b4'),
      row('watch', ['腕時計', 'Wristwatch', '手錶'], 9800, 'watch', '#3a3d43', '#f4f1e8'),
    ],
  },
  {
    kind: 'cosmetics',
    names: ['コスメ', 'Cosmetics', '美妝'],
    shelf: ['コスメ', 'Cosmetics', '美妝'],
    colour: '#c0527a',
    goods: [
      row('lipstick', ['リップスティック', 'Lipstick', '口紅'], 2640, 'stick', '#22242b', '#c2344e'),
      row('hand-cream', ['ハンドクリーム', 'Hand cream', '護手霜'], 1650, 'tube', '#f2ece1', '#7fae8d'),
      row('perfume', ['フレグランス', 'Perfume', '香水'], 5500, 'polish', '#e9c9b0', '#d8b25a'),
      row('bath-salts', ['バスソルト', 'Bath salts', '浴鹽'], 550, 'bag', '#a9c4d9', '#f4f1e8'),
    ],
  },
  {
    kind: 'goods',
    names: ['雑貨', 'Lifestyle goods', '生活雜貨'],
    shelf: ['雑貨', 'Goods for the home', '居家用品'],
    colour: '#2f7a62',
    goods: [
      row('teddy', ['ぬいぐるみ', 'Cuddly bear', '熊玩偶'], 2200, 'teddy', '#b98e5f', '#f0dcb0'),
      row('pretty-mug', ['マグカップ', 'Painted mug', '馬克杯'], 1100, 'mug', '#58b6d8', '#f4f1e8'),
      row('notebook', ['デザインノート', 'Design notebook', '設計款筆記本'], 660, 'book', '#d98c94', '#f4f1e8'),
      row('serving-bowl', ['大鉢', 'Serving bowl', '大碗公'], 1980, 'bowl', '#2f4f82', '#f4f1e8'),
      row('bath-towel', ['バスタオル', 'Bath towel', '浴巾'], 1650, 'cloth', '#cfd8d2', '#2f7a62'),
    ],
  },
  {
    kind: 'books',
    names: ['本・音楽', 'Books and music', '書籍與音樂'],
    shelf: ['本・音楽', 'Books and records', '書籍・唱片'],
    colour: '#b5841a',
    goods: [
      row('city-pop', ['シティポップ LP', 'City pop record', 'City Pop黑膠唱片'], 3850, 'disc', '#22242b', '#58b6d8'),
      row('jazz-cd', ['ジャズ CD', 'Jazz CD', '爵士樂CD'], 2420, 'disc', '#d8dde0', '#b5442f'),
      row('novel', ['小説', 'Novel', '小說'], 880, 'book', '#2f4a3c', '#f0dcb0'),
      row('photo-book', ['写真集', 'Photo book of Tokyo', '東京攝影集'], 3300, 'book', '#22242b', '#d08a2e'),
    ],
  },
  {
    kind: 'sports',
    names: ['スポーツ用品店', 'Sports shop', '運動用品店'],
    shelf: ['スポーツ用品', 'Sportswear and gear', '運動服飾・用品'],
    colour: '#2f5f8f',
    goods: [
      row('football', ['サッカーボール', 'Football', '足球'], 3300, 'ball', '#f4f4f2', '#22242b'),
      row('track-top', ['ジャージ', 'Track top', '運動外套'], 5900, 'shirt', '#2f5f8f', '#f4f4f2'),
      row('running-shoes', ['ランニングシューズ', 'Running shoes', '慢跑鞋'], 11000, 'shoes', '#d9434f', '#f4f4f2'),
      row('sports-bottle', ['ボトル', 'Water bottle', '水壺'], 2200, 'bottle', '#4fa36a', '#22242b'),
    ],
  },
  {
    kind: 'gadgets',
    names: ['家電・ガジェット', 'Electronics', '家電・3C'],
    shelf: ['家電・ガジェット', 'Electronics', '家電・3C'],
    colour: '#3d6f9c',
    goods: [
      row('big-battery', ['大容量バッテリー', 'Large power bank', '大容量行動電源'], 5990, 'battery', '#22252b', '#58b6d8'),
      row('headphones', ['イヤホン', 'Noise cancelling earphones', '降噪耳機'], 12900, 'earphones', '#22252b', '#b9bdc0'),
      row('fast-cable', ['急速充電ケーブル', 'Fast charging cable', '快充線'], 1990, 'cable', '#3a3d43', '#b9bdc0'),
    ],
  },
  {
    kind: 'sweets',
    names: ['スイーツ・食品', 'Sweets and food', '甜點與食品'],
    shelf: ['スイーツ・食品', 'Sweets and gifts', '甜點・禮盒'],
    colour: '#b0532c',
    goods: [
      row('milk-cookies', ['ミルククッキー', 'Milk cookies', '牛奶餅乾'], 1080, 'box', '#9cc3dc', '#f4f1e8'),
      row('butter-sand', ['バターサンド', 'Butter sandwiches', '奶油夾心餅'], 1215, 'box', '#e9c96a', '#8c4a26'),
      row('truffles', ['トリュフ', 'Chocolate truffles', '松露巧克力'], 2160, 'box', '#5a2a1c', '#d8b25a'),
      row('fruit-jelly', ['フルーツゼリー', 'Fruit jelly', '水果凍'], 540, 'cup', '#f2a65a', '#e8405c'),
      row('deli-box', ['お惣菜弁当', 'Deli lunch box', '熟食便當'], 1188, 'tray', '#2b2723', '#7fb554'),
    ],
  },
  {
    kind: 'cafe',
    names: ['カフェ', 'Café', '咖啡廳'],
    shelf: ['カフェ', 'Drinks and cakes to take away', '外帶飲料・蛋糕'],
    colour: '#6b4a34',
    goods: [
      row('latte', ['カフェラテ', 'Latte', '拿鐵'], 540, 'cup', '#f4f1e8', '#8a5a34'),
      row('tapioca', ['タピオカミルクティー', 'Bubble tea', '珍珠奶茶'], 620, 'cup', '#d8b08a', '#2b2723'),
      row('scone', ['スコーン', 'Scone', '司康'], 380, 'bun', '#d8a860', '#7a4318'),
      row('cheesecake', ['チーズケーキ', 'Cheesecake', '起司蛋糕'], 580, 'bread', '#f0d890', '#b9752c'),
    ],
  },
  {
    kind: 'restaurant',
    names: ['レストラン', 'Restaurant', '餐廳'],
    shelf: ['お持ち帰り', 'Dishes to take away', '外帶餐點'],
    colour: '#8f2f2a',
    goods: [
      row('gyoza', ['焼き餃子', 'Fried dumplings', '煎餃'], 680, 'tray', '#2b2723', '#e0b060'),
      row('sushi-box', ['にぎり寿司', 'Sushi box', '握壽司'], 1980, 'tray', '#22242b', '#e8835a'),
      row('hamburg', ['ハンバーグ弁当', 'Hamburg steak box', '漢堡排便當'], 1280, 'tray', '#2b2723', '#7a3d14'),
      row('dessert', ['杏仁豆腐', 'Almond pudding', '杏仁豆腐'], 420, 'bowl', '#58889c', '#fbf6ee'),
    ],
  },
  {
    kind: 'gallery',
    names: ['ギャラリー', 'Gallery', '藝廊'],
    shelf: ['ポストカード', 'Postcards', '明信片'],
    colour: '#4a4f5a',
    goods: [row('postcard', ['ポストカード', 'Postcard', '明信片'], 165, 'bar', '#a9c4d9', '#d08a2e')],
  },
];

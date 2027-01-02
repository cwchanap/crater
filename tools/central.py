"""The nine wards that the walks cover whole: their labels, and places that several walks share. Run with python tools/central.py."""
import json
import re
from collections import defaultdict

import numpy as np
import pyarrow.parquet as pq
import shapely as sh

from area import AREAS, ROOT
from common import lines, polygons, to_local, write_atomic, write_json
from guide import landmark
from maps import overview
from streets import at_grade, street_name
from ward_sources import CODES, census
from ward_tiles import BANDS, BRIDGES
from west import outline

DEST = ROOT / "data" / "central"
# A ward crosses several routes. The keys on the travel board still refer to the playable sections.
GUIDES = ("yotsuya/avenue", "tokyo/tile", "minato/shimbashi", "ueno/ueno", "chuo/gaien", "chuo/iidabashi",
          "chuo/ochanomizu", "marunouchi/akasaka", "marunouchi/kasumigaseki", "marunouchi/ginza",
          "ginza/asakusa", "ginza/toranomon", "ginza/aoyama", "ginza/nihombashi", "keikyu/tokaido",
          "minato/nogizaka", "minato/roppongi", "minato/azabu", "minato/shiba", "minato/mita", "minato/odaiba",
          "minato/shirokane", "minato/shinagawa", *(f"wards/{name}" for name in BANDS))
NAMES = {
    "丸の内": "Marunouchi", "大手町": "Otemachi", "内幸町": "Uchisaiwaicho", "有楽町": "Yurakucho",
    "霞が関": "Kasumigaseki", "永田町": "Nagatacho", "隼町": "Hayabusacho", "平河町": "Hirakawacho",
    "麹町": "Kojimachi", "紀尾井町": "Kioicho", "一番町": "Ichibancho", "二番町": "Nibancho",
    "三番町": "Sanbancho", "四番町": "Yonbancho", "五番町": "Gobancho", "六番町": "Rokubancho",
    "皇居外苑": "Kokyo Gaien", "日比谷公園": "Hibiya Park", "千代田": "Chiyoda",
    "九段南": "Kudanminami", "九段北": "Kudankita", "富士見": "Fujimi", "飯田橋": "Iidabashi",
    "神田三崎町": "Kanda-Misakicho", "西神田": "Nishi-Kanda", "神田猿楽町": "Kanda-Sarugakucho",
    "神田駿河台": "Kanda-Surugadai", "内神田": "Uchikanda", "神田司町": "Kanda-Tsukasamachi",
    "神田多町": "Kanda-Tacho", "神田淡路町": "Kanda-Awajicho", "神田須田町": "Kanda-Sudacho",
    "外神田": "Sotokanda", "鍛冶町": "Kajicho", "神田鍛冶町": "Kanda-Kajicho", "神田紺屋町": "Kanda-Konyacho",
    "神田北乗物町": "Kanda-Kitanorimonocho", "神田富山町": "Kanda-Tomiyamacho",
    "神田美倉町": "Kanda-Mikuracho", "岩本町": "Iwamotocho", "神田西福田町": "Kanda-Nishifukudacho",
    "神田東松下町": "Kanda-Higashimatsushitacho", "神田東紺屋町": "Kanda-Higashikonyacho",
    "神田岩本町": "Kanda-Iwamotocho", "東神田": "Higashi-Kanda", "神田和泉町": "Kanda-Izumicho",
    "神田佐久間町": "Kanda-Sakumacho", "神田平河町": "Kanda-Hirakawacho", "神田松永町": "Kanda-Matsunagacho",
    "神田花岡町": "Kanda-Hanaokacho", "神田佐久間河岸": "Kanda-Sakumagashi", "神田練塀町": "Kanda-Neribeicho",
    "神田相生町": "Kanda-Aioicho", "台東": "Taito", "秋葉原": "Akihabara", "東上野": "Higashi-Ueno",
    "上野": "Ueno", "上野公園": "Ueno Park", "池之端": "Ikenohata",
    "寿": "Kotobuki", "駒形": "Komagata", "元浅草": "Moto-Asakusa", "松が谷": "Matsugaya",
    "西浅草": "Nishi-Asakusa", "雷門": "Kaminarimon", "花川戸": "Hanakawado", "浅草": "Asakusa",
    "一ツ橋": "Hitotsubashi", "北の丸公園": "Kitanomaru Park", "神田小川町": "Kanda-Ogawamachi", "神田神保町": "Kanda-Jimbocho",
    "神田美土代町": "Kanda-Mitoshirocho", "神田錦町": "Kanda-Nishikicho",
    "京橋": "Kyobashi", "佃": "Tsukuda", "入船": "Irifune", "八丁堀": "Hatchobori", "八重洲": "Yaesu", "勝どき": "Kachidoki",
    "新富": "Shintomi", "新川": "Shinkawa", "日本橋": "Nihombashi", "日本橋中洲": "Nihombashi-Nakasu",
    "日本橋久松町": "Nihombashi-Hisamatsucho", "日本橋人形町": "Nihombashi-Ningyocho", "日本橋兜町": "Nihombashi-Kabutocho",
    "日本橋堀留町": "Nihombashi-Horidomecho", "日本橋大伝馬町": "Nihombashi-Odenmacho", "日本橋室町": "Nihombashi-Muromachi",
    "日本橋富沢町": "Nihombashi-Tomizawacho", "日本橋小伝馬町": "Nihombashi-Kodenmacho", "日本橋小網町": "Nihombashi-Koamicho",
    "日本橋小舟町": "Nihombashi-Kobunacho", "日本橋本町": "Nihombashi-Honcho", "日本橋本石町": "Nihombashi-Hongokucho",
    "日本橋横山町": "Nihombashi-Yokoyamacho", "日本橋浜町": "Nihombashi-Hamacho", "日本橋箱崎町": "Nihombashi-Hakozakicho",
    "日本橋茅場町": "Nihombashi-Kayabacho", "日本橋蛎殻町": "Nihombashi-Kakigaracho", "日本橋馬喰町": "Nihombashi-Bakurocho",
    "明石町": "Akashicho", "晴海": "Harumi", "月島": "Tsukishima", "東日本橋": "Higashi-Nihombashi",
    "浜離宮庭園": "Hama-rikyu Gardens", "湊": "Minato", "築地": "Tsukiji", "豊海町": "Toyomicho", "銀座": "Ginza",
    "三田": "Mita", "元赤坂": "Moto-Akasaka", "元麻布": "Moto-Azabu", "六本木": "Roppongi", "北青山": "Kita-Aoyama",
    "南青山": "Minami-Aoyama", "南麻布": "Minami-Azabu", "台場": "Daiba", "愛宕": "Atago", "新橋": "Shimbashi",
    "東新橋": "Higashi-Shimbashi", "東麻布": "Higashi-Azabu", "浜松町": "Hamamatsucho", "海岸": "Kaigan", "港南": "Konan",
    "白金": "Shirokane", "白金台": "Shirokanedai", "芝": "Shiba", "芝公園": "Shiba Park", "芝大門": "Shibadaimon",
    "芝浦": "Shibaura", "虎ノ門": "Toranomon", "西新橋": "Nishi-Shimbashi", "西麻布": "Nishi-Azabu", "赤坂": "Akasaka",
    "高輪": "Takanawa", "麻布十番": "Azabu-juban", "麻布台": "Azabudai", "麻布永坂町": "Azabu-Nagasakacho",
    "麻布狸穴町": "Azabu-Mamianacho",
    "三ノ輪": "Minowa", "三筋": "Misuji", "上野桜木": "Uenosakuragi", "下谷": "Shitaya", "今戸": "Imado", "入谷": "Iriya",
    "北上野": "Kita-Ueno", "千束": "Senzoku", "小島": "Kojima", "日本堤": "Nihonzutsumi", "東浅草": "Higashi-Asakusa",
    "柳橋": "Yanagibashi", "根岸": "Negishi", "橋場": "Hashiba", "浅草橋": "Asakusabashi", "清川": "Kiyokawa",
    "竜泉": "Ryusen", "蔵前": "Kuramae", "谷中": "Yanaka", "鳥越": "Torigoe",
    "三好": "Miyoshi", "亀戸": "Kameido", "住吉": "Sumiyoshi", "佐賀": "Saga", "冬木": "Fuyuki", "北砂": "Kitasuna",
    "千田": "Senda", "千石": "Sengoku", "南砂": "Minamisuna", "古石場": "Furuishiba", "塩浜": "Shiohama",
    "夢の島": "Yumenoshima", "大島": "Ojima", "富岡": "Tomioka", "常盤": "Tokiwa", "平野": "Hirano", "扇橋": "Ogibashi",
    "新大橋": "Shin-Ohashi", "新木場": "Shin-kiba", "新砂": "Shinsuna", "有明": "Ariake", "木場": "Kiba", "東砂": "Higashisuna",
    "東陽": "Toyo", "東雲": "Shinonome", "枝川": "Edagawa", "森下": "Morishita", "毛利": "Mori", "永代": "Eitai",
    "海の森": "Umi-no-Mori", "海辺": "Umibe", "深川": "Fukagawa", "清澄": "Kiyosumi", "潮見": "Shiomi", "牡丹": "Botan",
    "猿江": "Sarue", "白河": "Shirakawa", "石島": "Ishijima", "福住": "Fukuzumi", "若洲": "Wakasu", "豊洲": "Toyosu",
    "越中島": "Etchujima", "辰巳": "Tatsumi", "門前仲町": "Monzen-nakacho", "青海": "Aomi", "高橋": "Takabashi",
    "上落合": "Kami-Ochiai", "下宮比町": "Shimomiyabicho", "下落合": "Shimo-Ochiai", "中井": "Nakai", "中町": "Nakacho",
    "中落合": "Naka-Ochiai", "中里町": "Nakazatocho", "二十騎町": "Nijukkicho", "住吉町": "Sumiyoshicho", "余丁町": "Yochomachi",
    "信濃町": "Shinanomachi", "内藤町": "Naitomachi", "北山伏町": "Kita-Yamabushicho", "北新宿": "Kita-Shinjuku", "北町": "Kitacho",
    "南元町": "Minami-Motomachi", "南山伏町": "Minami-Yamabushicho", "南榎町": "Minami-Enokicho", "南町": "Minamicho", "原町": "Haramachi",
    "喜久井町": "Kikuicho", "四谷": "Yotsuya", "四谷三栄町": "Yotsuya-Saneicho", "四谷坂町": "Yotsuya-Sakamachi",
    "四谷本塩町": "Yotsuya-Honshiocho", "大久保": "Okubo", "大京町": "Daikyocho", "天神町": "Tenjincho", "富久町": "Tomihisacho",
    "山吹町": "Yamabukicho", "岩戸町": "Iwatocho", "左門町": "Samoncho", "市谷仲之町": "Ichigaya-Nakanocho",
    "市谷八幡町": "Ichigaya-Hachimancho", "市谷加賀町": "Ichigaya-Kagacho", "市谷台町": "Ichigaya-Daimachi",
    "市谷山伏町": "Ichigaya-Yamabushicho", "市谷左内町": "Ichigaya-Sanaicho", "市谷本村町": "Ichigaya-Honmuracho",
    "市谷柳町": "Ichigaya-Yanagicho", "市谷田町": "Ichigaya-Tamachi", "市谷甲良町": "Ichigaya-Koracho", "市谷砂土原町": "Ichigaya-Sadoharacho",
    "市谷船河原町": "Ichigaya-Funagawaramachi", "市谷薬王寺町": "Ichigaya-Yakuojimachi", "市谷長延寺町": "Ichigaya-Choenjimachi",
    "市谷鷹匠町": "Ichigaya-Takajomachi", "弁天町": "Bentencho", "愛住町": "Aizumicho", "戸塚町": "Totsukamachi", "戸山": "Toyama",
    "払方町": "Haraikatamachi", "揚場町": "Agebacho", "改代町": "Kaitaicho", "新宿": "Shinjuku", "新小川町": "Shin-Ogawamachi",
    "早稲田南町": "Waseda-Minamicho", "早稲田町": "Wasedamachi", "早稲田鶴巻町": "Waseda-Tsurumakicho", "東五軒町": "Higashi-Gokencho",
    "東榎町": "Higashi-Enokicho", "榎町": "Enokicho", "横寺町": "Yokoteramachi", "歌舞伎町": "Kabukicho", "水道町": "Suidocho",
    "河田町": "Kawadacho", "津久戸町": "Tsukudocho", "片町": "Katamachi", "白銀町": "Shiroganecho", "百人町": "Hyakunincho",
    "矢来町": "Yaraicho", "神楽坂": "Kagurazaka", "神楽河岸": "Kaguragashi", "筑土八幡町": "Tsukudo-Hachimancho", "箪笥町": "Tansumachi",
    "築地町": "Tsukijimachi", "納戸町": "Nandomachi", "細工町": "Saikumachi", "舟町": "Funamachi", "若宮町": "Wakamiyacho",
    "若松町": "Wakamatsucho", "若葉": "Wakaba", "荒木町": "Arakicho", "袋町": "Fukuromachi", "西五軒町": "Nishi-Gokencho",
    "西新宿": "Nishi-Shinjuku", "西早稲田": "Nishi-Waseda", "西落合": "Nishi-Ochiai", "赤城下町": "Akagi-Shitamachi",
    "赤城元町": "Akagi-Motomachi", "霞ヶ丘町": "Kasumigaokamachi", "須賀町": "Sugacho", "馬場下町": "Babashitacho", "高田馬場": "Takadanobaba",
    "上大崎": "Kami-Osaki", "中延": "Nakanobu", "二葉": "Futaba", "八潮": "Yashio", "勝島": "Katsushima", "北品川": "Kita-Shinagawa",
    "南品川": "Minami-Shinagawa", "南大井": "Minami-Oi", "大井": "Oi", "大崎": "Osaki", "小山": "Koyama", "小山台": "Koyamadai",
    "平塚": "Hiratsuka", "広町": "Hiromachi", "戸越": "Togoshi", "旗の台": "Hatanodai", "東中延": "Higashi-Nakanobu",
    "東五反田": "Higashi-Gotanda", "東八潮": "Higashi-Yashio", "東品川": "Higashi-Shinagawa", "東大井": "Higashi-Oi", "荏原": "Ebara",
    "西中延": "Nishi-Nakanobu", "西五反田": "Nishi-Gotanda", "西品川": "Nishi-Shinagawa", "西大井": "Nishi-Oi", "豊町": "Yutakacho",
    "上原": "Uehara", "代々木": "Yoyogi", "代々木神園町": "Yoyogi-Kamizonocho", "代官山町": "Daikanyamacho", "元代々木町": "Moto-Yoyogicho",
    "円山町": "Maruyamacho", "初台": "Hatsudai", "千駄ケ谷": "Sendagaya", "南平台町": "Nampeidaicho", "大山町": "Oyamacho",
    "宇田川町": "Udagawacho", "富ケ谷": "Tomigaya", "幡ケ谷": "Hatagaya", "広尾": "Hiroo", "恵比寿": "Ebisu", "恵比寿南": "Ebisu-Minami",
    "恵比寿西": "Ebisu-Nishi", "本町": "Honmachi", "東": "Higashi", "松涛": "Shoto", "桜丘町": "Sakuragaokacho", "渋谷": "Shibuya",
    "猿楽町": "Sarugakucho", "神南": "Jinnan", "神宮前": "Jingumae", "神山町": "Kamiyamacho", "神泉町": "Shinsencho", "笹塚": "Sasazuka",
    "西原": "Nishihara", "道玄坂": "Dogenzaka", "鉢山町": "Hachiyamacho", "鴬谷町": "Uguisudanicho",
    "上池袋": "Kami-Ikebukuro", "北大塚": "Kita-Otsuka", "千川": "Senkawa", "千早": "Chihaya", "南大塚": "Minami-Otsuka",
    "南池袋": "Minami-Ikebukuro", "南長崎": "Minami-Nagasaki", "巣鴨": "Sugamo", "東池袋": "Higashi-Ikebukuro", "池袋": "Ikebukuro",
    "池袋本町": "Ikebukuro-Honcho", "目白": "Mejiro", "西巣鴨": "Nishi-Sugamo", "西池袋": "Nishi-Ikebukuro", "要町": "Kanamecho",
    "長崎": "Nagasaki", "雑司が谷": "Zoshigaya", "駒込": "Komagome", "高松": "Takamatsu", "高田": "Takada",
}

# Labels for roads and lanes missing an English name, or with different names on adjoining sections.
ENGLISH = {
    "じゃんがら通り": "Jangara-dori", "すえひろレンガ通り": "Suehiro Renga-dori", "サンボ通り": "Sambo-dori",
    "ビラビラ通り": "Birabira-dori", "ラジオデパート通り": "Radio Depart-dori", "東芝通り": "Toshiba-dori",
    "秋月通り": "Akizuki-dori", "秋葉原ジャンク通り": "Akihabara Junk Street", "練成公園通り": "Rensei Park Street",
    "車坂通り": "Kurumazaka-dori", "千代田練馬田無線": "Chiyoda-Nerima-Tanashi Road",
    "錦町有楽町線": "Nishikicho-Yurakucho Road", "日比谷仲通り": "Hibiya Naka-dori",
    "新宿通り": "Shinjuku-dori", "内堀通り": "Uchibori-dori", "外堀通り": "Sotobori-dori",
    "丸の内仲通り": "Marunouchi Naka-dori", "晴海通り": "Harumi-dori", "日比谷通り": "Hibiya-dori",
    "国立劇場通り": "Kokuritsu Gekijo-dori", "靖国通り": "Yasukuni-dori", "中央通り": "Chuo-dori",
    "昭和通り": "Showa-dori", "浅草通り": "Asakusa-dori", "春日通り": "Kasuga-dori",
    "神田明神通り": "Kanda Myojin-dori", "神田警察通り": "Kanda Keisatsu-dori",
    "大名小路": "Daimyo-koji", "有楽町中央通り": "Yurakucho Chuo-dori", "江戸通り": "Edo-dori",
    "日銀通り": "Nichigin-dori", "昌平橋通り": "Shoheibashi-dori", "柳原通り": "Yanagihara-dori",
    "大門通り": "Daimon-dori", "ソフィア通り": "Sophia-dori", "入谷口通り": "Iriyaguchi-dori",
    "日本テレビ通り": "Nippon TV Street", "半蔵門駅通り": "Hanzomon Station Street",
    "あかまつ坂通り": "Akamatsuzaka-dori", "いっぷく横丁": "Ippuku Yokocho", "うぐいす通り": "Uguisu-dori", "えびす通り": "Ebisu-dori",
    "おかず横丁": "Okazu Yokocho", "お茶の水仲通り": "Ochanomizu Naka-dori", "かっぱ橋本通り": "Kappabashi Hon-dori",
    "かっぱ橋道具街通り": "Kappabashi Dogugai Street", "かやのき通り": "Kayanoki-dori", "きつね坂": "Kitsune-zaka",
    "ぎんなん通り": "Ginnan-dori", "ことぶきこども園通り": "Kotobuki Kodomoen-dori", "さくら通り": "Sakura-dori", "さざなみ通り": "Sazanami-dori",
    "しおかぜ通り": "Shiokaze-dori", "しながわ花海道": "Shinagawa Hanakaido", "しんみち通り": "Shinmichi-dori", "すずらん通り": "Suzuran-dori",
    "とちの木通り": "Tochinoki-dori", "なつみかん通り": "Natsumikan-dori", "ひぐらし坂": "Higurashi-zaka", "ひさご通り": "Hisago-dori",
    "へび道": "Hebi-michi", "みどり通り": "Midori-dori", "みゆき通り": "Miyuki Street", "むじな坂": "Mujina-zaka",
    "ももよ通り": "Momoyo-dori", "もんぜき通り": "Monzeki-dori", "ゆりのき橋通り": "Yurinokibashi-dori", "よみせ通り": "Yomise-dori",
    "りんかい線": "Rinkai Line", "れいめい橋公園通り": "Reimeibashi Park Street", "アサヒ会通り": "Asahikai-dori", "アトリエ坂": "Atelier-zaka",
    "カンカン森通り": "Kankanmori-dori", "サッカー通り": "Soccer Street", "タワー飯田橋通り": "Tower Iidabashi-dori",
    "プラチナ通り": "Platinum Street", "ホッピー通り": "Hoppy Street", "リバー通り": "River Street", "三ツ目通り": "Mitsume-dori",
    "三四郎坂": "Sanshiro-zaka", "三崎坂": "Sansaki-zaka", "三栄通り": "Sanei-dori", "三桂通り": "Sankei-dori", "三浦坂": "Miura-zaka",
    "上野月島線": "Ueno-Tsukishima Road", "不動院通り": "Fudoin-dori", "不忍通り": "Shinobazu Street",
    "両国郵便局通り": "Ryogoku Post Office Street", "中坂": "Naka-zaka", "中央市場通り": "Chuo Ichiba-dori", "丸八通り": "Maruhachi-dori",
    "乃木将軍通り": "Nogi Shogun-dori", "亀七通り": "Kamenana-dori", "亀戸葛西橋線": "Kameido-Kasaibashi Road",
    "二の坪通り": "Ninotsubo-dori", "二七通り": "Nishichi-dori", "二八通り": "Nihachi-dori", "二合半坂": "Konakara-zaka",
    "交詢社通り": "Kojunsha Street", "京町通り": "Kyomachi-dori", "人形町通り": "Ningyocho-dori", "仙気稲荷通り": "Senki Inari-dori",
    "代官町通り": "Daikancho-dori", "仲之町通り": "Nakanocho-dori", "伝法院通り": "Denboin-dori", "佃仲通り": "Tsukuda Naka-dori",
    "佃大橋通り": "Tsukuda Ohashi-dori", "佃大通り": "Tsukuda Odori", "信楽通り": "Shigaraki Street", "元なぎさ通り": "Motonagisa-dori",
    "元八幡通り": "Motohachiman-dori", "八ツ山通り": "Yatsuyama-dori", "八幡堀遊歩道": "Hachimanbori Promenade",
    "八幡通り": "Hachiman-dori", "八重洲通り": "Yaesu-dori", "六区横丁": "Rokku Yokocho", "六本木通り": "Roppongi-dori",
    "六阿弥陀道": "Rokuamida-michi", "冬青木坂": "Mochinoki-zaka", "出世不動通り": "Shusse Fudo-dori", "初音の道": "Hatsune-no-michi",
    "助六夢通り": "Sukeroku Yume Street", "動く歩道": "Moving Walkway", "勢揃坂": "Seizoroi-zaka",
    "北品川四谷線": "Kitashinagawa-Yotsuya Line", "区役所通り": "Kuyakusho-dori", "十間橋通り": "Jikkenbashi-dori",
    "千代田通り": "Chiyoda-dori", "千束通り": "Senzoku-dori", "千鳥ヶ淵緑道": "Chidorigafuchi Greenway",
    "南千住仲通り": "Minami-senju Naka-dori", "南番場通り": "Minamibanba-dori", "原二本通り": "Harani Hon-dori", "参拝道": "Sanpai-do",
    "参道": "Sando", "台場横丁": "Daiba Yokocho", "台場青海線": "Daiba Aomi Road", "吉野通り": "Yoshino-dori",
    "向陵稲荷坂": "Koryo Inari-zaka", "四つ目通り": "Yotsume-dori", "四ツ目通り": "Yotsume-dori", "四谷角筈線": "Yotsuya-Tsunohazu Line",
    "団子坂": "Dango-zaka", "国技館通り": "Kokugikan-dori", "国際通り": "Kokusai-dori", "土手通り": "Dote-dori", "地蔵坂": "Jizo-zaka",
    "塩浜通り": "Shiohama-dori", "墨堤通り": "Bokutei-dori", "外人墓地通り": "Gaijin Bochi-dori", "外苑西通り": "Gaien Nishi-dori",
    "大伝馬本町通り": "Odenma Honcho-dori", "大妻通り": "Otsuma-dori", "大手町仲通り": "Otemachi Naka-dori",
    "大手町川端緑道": "Otemachi Kawabata Greenway", "大横丁": "O-yokocho", "大神宮通り": "Daijingu-dori", "大給坂": "Ogyu-zaka",
    "妻恋坂": "Tsumakoi-zaka", "孫三通り": "Magosa-dori", "安講北通り": "Anko Kita-dori", "富士見坂": "Fujimi-zaka",
    "専大通り": "Sendai-dori", "小松橋通り": "Komatsubashi-dori", "小菊通り": "Kogiku-dori", "尾久橋通り": "Ogubashi-dori",
    "尾竹橋通り": "Otakebashi-dori", "居留地中央通り": "Kyoryuchi Chuo-dori", "居留地通り": "Kyoryuchi-dori", "山谷通り": "Sanya-dori",
    "川の手通り": "Kawanote-dori", "左内坂": "Sanai-zaka", "左衛門橋通り": "Saemonbashi-dori", "平成通り": "Heisei-dori",
    "御幸通り": "Miyuki Street", "御殿坂": "Goten-zaka", "御殿山通り": "Gotenyama-dori", "御蔵前通り": "Okuramae-dori",
    "御行の松通り": "Ogyo-no-Matsu-dori", "御門通り": "Gomon-dori", "忍小通り": "Shinobu Sho-dori", "恵比寿通り": "Ebisu-dori",
    "愛宕隧道": "Atago Tunnel", "揚屋通り": "Ageya-dori", "新堀通り": "Shinbori-dori", "新大橋通り": "Shin-ohashi-dori",
    "新木場若洲線": "Shin-kiba-Wakasu Road", "新橋仲通り": "Shimbashi Naka-dori", "新橋日の出ふ頭線": "Shimbashi-Hinodefuto Line",
    "新荒川堤防線": "Shin-Arakawa Embankment Road", "新虎通り": "Shintora Street", "日光街道": "Nikko Kaido",
    "日暮里中央通り": "Nippori Chuo-dori", "日比谷豊洲埠頭東雲町線": "Hibiya-Toyosu-Shinonome Road", "日赤通り": "Nisseki-dori",
    "早稲田通り": "Waseda Street", "明大通り": "Meidai-dori", "明正通り": "Meisho-dori", "明治通り": "Meiji-dori",
    "星条旗通り": "Seijoki-dori", "昭和橋通り": "Showabashi-dori", "暗闇坂": "Kurayami-zaka", "曳舟たから通り": "Hikifune Takara-dori",
    "有明通り": "Ariake-dori", "朝顔通り": "Asagao-dori", "木挽町仲通り": "Kobikicho Naka-dori", "木挽町通り": "Kobikicho-dori",
    "本郷通り": "Hongo Street", "東三通り": "Higashi 3-dori", "東五通り": "Higashi 5-dori",
    "東京港臨港道路南北線": "Tokyo Port North-South Road", "東京港臨港道路青海縦貫線": "Tokyo Port Aomi Road", "東仲通り": "Higashi Naka-dori",
    "東十三通り": "Higashi 13-dori", "東十二通り": "Higashi 12-dori", "東十六通り": "Higashi 16-dori", "東参道": "Higashi Sando",
    "東日本橋三丁目中央通り": "Higashi-Nihombashi 3-chome Chuo-dori", "東河岸通り": "Higashi Gashi-dori", "東郷通り": "Togo-dori",
    "東陽図書館南遊歩道": "Toyo Library South Walk", "松屋通り": "Matsuya-dori", "柳橋中央通り": "Yanagibashi Chuo-dori",
    "柳橋大橋通り": "Yanagibashi Ohashi-dori", "柳橋通り": "Yanagibashi-dori", "根岸柳通り": "Negishi Yanagi-dori",
    "桜の散歩道": "Sakura Promenade", "桜橋通り": "Sakurabashi-dori", "桜田通り": "Sakurada-dori", "桜麻通り": "Sakura Asa-dori",
    "梅林坂": "Bairin-zaka", "横山町大通り": "Yokoyamacho Odori", "横見坂": "Yokomi-zaka", "樹木谷坂": "Jumokudani-zaka",
    "橋場通り": "Hashiba-dori", "正庭通り": "Shotei-dori", "正面参道": "Front Approach", "水天宮通り": "Suitengu-dori",
    "水戸街道": "Mito Kaido", "水道橋西通り": "Suidobashi Nishi-dori", "永代通り": "Eitai-dori", "汐留大通り": "Shiodome Odori",
    "汐見坂": "Shiomi-zaka", "江戸・もみじ通り": "Edo Momiji-dori", "江戸町通り": "Edomachi-dori", "波除通り": "Namiyoke-dori",
    "浄瑠璃坂": "Joruri-zaka", "浅草ふれあい通り": "Asakusa Fureai-dori", "浜町川緑道": "Hamachogawa Greenway",
    "浜町河岸通り": "Hamacho Gashi-dori", "海岸通り": "Kaigan-dori", "清川分室通り": "Kiyokawa Bunshitsu-dori",
    "清杉通り": "Kiyosugi-dori", "清水坂": "Shimizu-zaka", "清水横丁": "Shimizu Yokocho", "清洲橋通り": "Kiyosubashi-dori",
    "清澄通り": "Kiyosumi-dori", "清砂大橋通り": "Kiyosuna Ohashi-dori", "清美通り": "Kiyomi-dori", "溜や横丁": "Tameya Yokocho",
    "演舞場通り": "Enbujo-dori", "烏森通り": "Karasumori-dori", "無縁坂": "Muen-zaka", "牡丹橋通り": "Botanbashi-dori",
    "狸坂": "Tanuki-zaka", "猿楽通り": "Sarugaku-dori", "玉姫神社通り": "Tamahime Shrine Street", "琴平通り": "Kotohira-dori",
    "環二通り": "Kan-ni-dori", "甘酒横丁": "Amazake Yokocho", "産業会館通り": "Sangyo Kaikan-dori", "番町中央通り": "Bancho Chuo-dori",
    "番町文人通り": "Bancho Bunjin-dori", "異人坂": "Ijin-zaka", "白山通り": "Hakusan Street", "目白通り": "Mejiro-dori",
    "石浜通り": "Ishihama-dori", "神田すずらん通り": "Kanda Suzuran-dori", "神田平成通り": "Kanda Heisei-dori",
    "神田白山線": "Kanda-Hakusan Line", "神田金物通り": "Kanda Kanamono-dori", "神田駅西口通り": "Kandaeki Nishiguchi-dori",
    "福井町通り": "Fukuimachi-dori", "竹や横丁": "Takeya Yokocho", "竹平通り": "Takehira-dori", "築地東通り": "Tsukiji Higashi-dori",
    "築地西通り": "Tsukiji Nishi-dori", "精華通り": "Seika-dori", "紅葉坂": "Momiji-zaka", "緒明横丁": "Oaki Yokocho",
    "織物中央通り": "Orimono Chuo-dori", "聖ルカ通り": "St. Luke’s Street", "芋坂": "Imo-zaka", "花やしき通り": "Hanayashiki-dori",
    "花園通り": "Hanazono-dori", "花椿通り": "Hanatsubaki-dori", "菊水通り": "Kikusui-dori", "葛西橋通り": "Kasaibashi-dori",
    "蔵前小学校通り": "Kuramae Elementary School Street", "蔵前橋通り": "Kuramaebashi-dori", "蔵前神社通り": "Kuramae Shrine Street",
    "藍染大通り": "Aizome Odori", "藍染川西通り": "Aizomegawa Nishi-dori", "虚空蔵横丁": "Kokuzo Yokocho", "蛍坂": "Hotaru-zaka",
    "裏五の通り": "Ura Go-no-dori", "西一通り": "Nishi 1-dori", "西九通り": "Nishi 9-dori", "西仲通り": "Nishi Naka-dori",
    "西十六通り": "Nishi 16-dori", "西十通り": "Nishi 10-dori", "西参道": "Nishisando", "西河岸通り": "Nishi Gashi-dori",
    "見晴らし通り": "Miharashi-dori", "見番通り": "Kenban-dori", "親疎通り": "Shinso-dori", "角町通り": "Kadomachi-dori",
    "言問通り": "Kototoi-dori", "諏訪台通り": "Suwadai-dori", "谷中キッテ通り": "Yanaka Kitte-dori", "谷田川通り": "Yatagawa-dori",
    "豊洲有明線": "Toyosu-Ariake Road", "越中島通り": "Etchujima-dori", "逆井庚申塚通り": "Sakasai Koshinzuka-dori",
    "道灌山通り": "Dokanyama-dori", "郵便通り": "Yubin-dori", "金座通り": "Kinza-dori", "金杉通り": "Kanasugi-dori",
    "金美館通り": "Kinbikan-dori", "釜屋堀通り": "Kamayabori-dori", "鈴らん通り": "Suzuran-dori", "鉄砲洲通り": "Teppozu-dori",
    "銀中通り": "Ginchu-dori", "銀座すずらん通り": "Ginza Suzuran Street", "銀座三原通り": "Ginza Mihara-dori",
    "銀座桜通り": "Ginza Sakura-dori", "錦華坂": "Kinka-zaka", "錦華通り": "Kinka-dori", "鍋割坂": "Nabewari-zaka",
    "鍛冶橋通り": "Kajibashi-dori", "長延寺坂": "Choenji-zaka", "陣や横丁": "Jinya Yokocho",
    "隅田川左岸通り": "Sumida River Left Bank Street", "雉子橋通り": "Kijibashi-dori", "雷門仲通り": "Kaminarimon Naka-dori",
    "霞ヶ関渋谷線": "Kasumigaseki-Shibuya Road", "青山渋谷橋線": "Aoyama-Shibuyabashi Road", "馬二仲通り": "Bani Naka-dori",
    "馬喰町横山町仲通り": "Bakurocho-Yokoyamacho Naka-dori", "馬喰町横山町東通り": "Bakurocho-Yokoyamacho Higashi-dori",
    "馬喰町横山町西通り": "Bakurocho-Yokoyamacho Nishi-dori", "馬車通り": "Basha-dori", "馬道通り": "Umamichi Street",
    "駿河台道灌道": "Surugadai Dokan-michi", "高校東通り": "Koko Higashi-dori", "鮫洲大山線": "Samezu-Oyama Road",
    "鳥越明神通り": "Torigoe Myojin-dori", "黒門横丁": "Kuromon Yokocho", "龍土町美術館通り": "Ryudocho Museum Street",
    "あけぼのばし通り": "Akebonobashi-dori", "あさみ坂": "Asami-zaka", "いなり坂": "Inari-zaka", "お岩通り": "Oiwa-dori",
    "かつしま山道": "Katsushima Hill Path", "かむろ坂通り": "Kamurozaka-dori", "くすの木通り": "Kusunoki-dori", "さいとう坂": "Saito-zaka",
    "さいわい通り": "Saiwai-dori", "みずき通り": "Mizuki-dori", "みたけ通り": "Mitake-dori", "アザレア通り": "Azalea Street",
    "イケメン通り": "Ikemen-dori", "エビス通り": "Ebisu-dori", "オペラ通り": "Opera Street", "サンシャイン60通り": "Sunshine 60 Street",
    "サンシャイン中央通り": "Sunshine Chuo-dori", "サンシャイン通り": "Sunshine Street", "シアターグリーン通り": "Theater Green Street",
    "ジャーマン通り": "German Street", "ゼームス坂通り": "James-zaka Street", "トキワ通り": "Tokiwa-dori", "ドレメ通り": "Doreme-dori",
    "ネギ山坂": "Negiyama-zaka", "ビール坂": "Beer-zaka", "メトロポリタン通り": "Metropolitan Street", "ロマンス通り": "Romance-dori",
    "三ツ木通り": "Mitsugi-dori", "三間通り": "Sangen-dori", "上原仲通り": "Uehara Naka-dori", "上原水道通り": "Uehara Suido-dori",
    "上落中通り": "Kamiochi Naka-dori", "上落合会館通り": "Kami-Ochiai Kaikan-dori", "上高田中通り": "Kami-Takada Naka-dori",
    "下板橋通り": "Shimo-Itabashi-dori", "下瀬坂通り": "Shimosezaka-dori", "中丸通り": "Nakamaru-dori", "中井通り": "Nakai-dori",
    "中井駅前通り": "Nakai Ekimae-dori", "中原街道": "Nakahara Kaido", "中山道": "Nakasendo", "中延スキップロード": "Nakanobu Skip Road",
    "中根坂": "Nakane-zaka", "中野通り": "Nakano-dori", "久左衛門坂": "Kyuzaemon-zaka", "五の坂通り": "Gonosaka-dori",
    "五中つつじ通り": "Gochu Tsutsuji-dori", "井の頭通り": "Inokashira-dori", "井ノ頭通り": "Inokashira-dori", "代官坂": "Daikan-zaka",
    "代官山坂": "Daikanyama-zaka", "伊達坂": "Date-zaka", "余丁町通り": "Yochomachi-dori", "元競馬場通り": "Moto-Keibajo-dori",
    "光学通り": "Kogaku-dori", "児玉坂通り": "Kodamazaka-dori", "八の坂通り": "Hachinosaka-dori", "六の坂通り": "Rokunosaka-dori",
    "六号通り": "Rokugo-dori", "内記坂": "Naiki-zaka", "円融寺通り": "Enyuji-dori", "劇場通り": "Gekijo-dori", "千川通り": "Senkawa-dori",
    "合羽坂": "Kappa-zaka", "品川埠頭線": "Shinagawa-Futo Road", "哲学堂通り": "Tetsugakudo-dori", "四間通り": "Yonken-dori",
    "地蔵通り": "Jizo-dori", "夏目坂通り": "Natsumezaka-dori", "夕やけ坂": "Yuyake-zaka", "外苑東通り": "Gaien Higashi-dori",
    "大久保通り": "Okubo-dori", "大原通り": "Ohara-dori", "大塚三業通り": "Otsuka Sangyo-dori", "天狗坂": "Tengu-zaka",
    "女子医大通り": "Joshi Idai-dori", "安藤坂": "Ando-zaka", "宝橋通り": "Takarabashi-dori", "宝竜寺坂": "Horyuji-zaka",
    "小滝橋通り": "Otakibashi-dori", "小町通り": "Komachi-dori", "小石川西巣鴨線": "Koishikawa-Nishi-Sugamo Road", "小関通り": "Ozeki-dori",
    "山手通り": "Yamate-dori", "峰原通り": "Minehara-dori", "川越街道": "Kawagoe Kaido", "巣鴨桜並木通り": "Sugamo Sakura Namiki-dori",
    "市部兵衛坂": "Ichibubei-zaka", "平和小路": "Heiwa-koji", "平和通り": "Heiwa-dori", "広尾散歩通り": "Hiroo Sanpo-dori",
    "庚申塚通り": "Koshinzuka-dori", "延山通り": "Enzan-dori", "恵比寿一番街": "Ebisu Ichibangai", "恵比寿銀座通り": "Ebisu Ginza-dori",
    "戸三小通り": "Tosansho-dori", "戸越銀座通り": "Togoshi Ginza Street", "折戸通り": "Orito-dori", "文化センター通り": "Bunka Center-dori",
    "文化通り": "Bunka-dori", "新坂": "Shin-zaka", "新宿コズミック通り": "Shinjuku Cosmic Street", "新富士坂": "Shin-Fuji-zaka",
    "新橋グルメ通り": "Shimbashi Gourmet Street", "新橋通り": "Shimbashi-dori", "新浜川山道": "Shin-Hamakawa Hill Path",
    "新目白通り": "Shin-Mejiro-dori", "新茶屋坂": "Shin-Chaya-zaka", "新青梅街道": "Shin-Ome Kaido", "方南通り": "Honan-dori",
    "日本橋芝浦大森線": "Nihombashi-Shibaura-Omori Road", "旧中原街道": "Old Nakahara Kaido", "旧中山道": "Old Nakasendo",
    "旧山手通り": "Kyu-Yamate-dori", "旧海岸通り": "Kyu-Kaigan-dori", "早大通り": "Sodai-dori", "旭通り": "Asahi-dori", "朝日通り": "Asahi-dori",
    "東京丸子横浜線": "Tokyo-Maruko-Yokohama Road", "東京医大通り": "Tokyo Idai-dori", "東品川下丸子線": "Higashi-Shinagawa-Shimomaruko Road",
    "東海大学通り": "Tokai Daigaku-dori", "東通り": "Azuma-dori", "柳通り": "Yanagi-dori", "栄和通り": "Eiwa-dori", "栄通り": "Sakae-dori",
    "桐ヶ谷通り": "Kirigaya-dori", "桜ヶ池通り": "Sakuragaike-dori", "桜新道": "Sakura-shindo", "梯子坂": "Hashigo-zaka",
    "水野原通り": "Mizunohara-dori", "江戸川橋通り": "Edogawabashi-dori", "江戸橋通り": "Edobashi-dori", "江戸見坂": "Edomi-zaka",
    "江戸見坂通り": "Edomizaka-dori", "池上通り": "Ikegami-dori", "池袋谷原線": "Ikebukuro-Yahara Road", "津の守坂通り": "Tsunokamizaka-dori",
    "淀橋渋谷本町線": "Yodobashi-Shibuya-Honmachi Road", "湾岸通り": "Wangan-dori", "滝王子通り": "Takioji-dori",
    "漱石山房通り": "Soseki Sanbo-dori", "牛込中央通り": "Ushigome Chuo-dori", "牛込小石川線": "Ushigome-Koishikawa Road",
    "玉川通り": "Tamagawa-dori", "環七通り": "Kannana-dori", "甲州街道": "Koshu Kaido", "番神通り": "Banjin-dori", "百反通り": "Hyakutan-dori",
    "目黒三田通り": "Meguro Mita-dori", "目黒通り": "Meguro-dori", "相生坂": "Aioi-zaka", "石古坂": "Ishiko-zaka",
    "神楽坂通り": "Kagurazaka Street", "神楽坂高円寺線": "Kagurazaka-Koenji Road", "秋葉原雑司ヶ谷線": "Akihabara-Zoshigaya Road",
    "空蝉橋通り": "Utsusemibashi-dori", "立教通り": "Rikkyo-dori", "箱根山通り": "Hakoneyama-dori", "聖母坂通り": "Seibozaka-dori",
    "航空研通り": "Kokuken-dori", "花房山通り": "Hanabusayama-dori", "茶沢通り": "Chazawa-dori", "荏原文化センター通り": "Ebara Bunka Center-dori",
    "蛛道": "Kumo-michi", "衆楽坂": "Shuraku-zaka", "行人坂": "Gyonin-zaka", "補助172号線暫定歩道": "Route 172 Temporary Footpath",
    "西一番街中央通り": "Nishi-Ichibangai Chuo-dori", "西一番街通り": "Nishi-Ichibangai-dori", "西原通り": "Nishihara-dori",
    "西大井本通り": "Nishi-Oi Hon-dori", "西池袋通り": "Nishi-Ikebukuro-dori", "見晴坂": "Miharashi-zaka", "見番横丁": "Kenban Yokocho",
    "観音通り": "Kannon-dori", "諏訪通り": "Suwa-dori", "谷端川緑道": "Yabatagawa Greenway", "逢坂": "Osaka Slope", "鎌倉通り": "Kamakura-dori",
    "開運坂": "Kaiun-zaka", "音羽池袋線": "Otowa-Ikebukuro Road", "飯田橋石神井新座線": "Iidabashi-Shakujii-Niiza Road", "馬車道": "Bashamichi",
    "駒場通り": "Komaba-dori", "駒沢通り": "Komazawa-dori", "駒込さつき通り": "Komagome Satsuki-dori", "鰻坂": "Unagi-zaka",
    "あやめ橋通り": "Ayamebashi-dori", "元本郷通り": "Moto-Hongo-dori", "北通り": "Kita-dori", "十二社通り": "Junisha-dori",
    "小淀東通り": "Koyodo Higashi-dori", "本一東通り": "Hon-ichi Higashi-dori", "桃園川緑道": "Momozonogawa Greenway",
    "相生通り": "Aioi-dori", "税務署通り": "Zeimusho-dori", "若の芽通り": "Wakanome-dori", "豊水橋通り": "Hosuibashi-dori",
    "青梅街道": "Ome Kaido",
}
# These names match ground-level lengths of street in the built tiles, including the jewellery streets by Okachimachi.
EXTRA = {
    "大名小路": ENGLISH["大名小路"], "ひすいアベニュー": "Jade Avenue", "エメラルドアベニュー": "Emerald Avenue",
    "ダイアモンドアベニュー": "Diamond Avenue", "三年坂": "Sannen-zaka", "女坂": "Onna-zaka",
    "小栗坂": "Oguri-zaka", "山王坂": "Sanno-zaka", "帯坂": "Obi-zaka", "幽霊坂": "Yurei-zaka",
    "昌平坂": "Shohei-zaka", "暗闇坂": "Kurayami-zaka", "淡路坂": "Awaji-zaka", "無縁坂": "Muen-zaka",
    "皀角坂": "Saikachi-zaka", "紅梅坂": "Kobai-zaka", "霞ヶ関坂": "Kasumigaseki-zaka",
    # Named slopes were left off the earlier Minato sheets even where the road ran the full length of the hill.
    "Sacas坂": "Sacas-zaka", "あひる坂": "Ahiru-zaka", "けやき坂": "Keyaki-zaka", "さくら坂": "Sakura-zaka",
    "しいのき坂": "Shiinoki-zaka", "すべり坂": "Suberi-zaka", "なだれ坂": "Nadare-zaka", "スペイン坂": "Spain-zaka",
    "一本松坂": "Ipponmatsu-zaka", "七面坂": "Shichimen-zaka", "三光坂": "Sanko-zaka", "三分坂": "Sanpun-zaka",
    "三谷坂": "Sanya-zaka", "不動坂": "Fudo-zaka", "中坂": ENGLISH["中坂"], "丹波谷坂": "Tanbadani-zaka",
    "乃木坂": "Nogizaka", "仙台坂": "Sendai-zaka", "伊皿子坂": "Isarago-zaka", "円通寺坂": "Entsuji-zaka",
    "切通坂": "Kiridoshi-zaka", "北坂": "Kita-zaka", "北条坂": "Hojo-zaka", "南部坂": "Nambu-zaka",
    "名光坂": "Meiko-zaka", "大横丁坂": "Oyokocho-zaka", "大黒坂": "Daikoku-zaka", "天神坂": "Tenjin-zaka",
    "安全寺坂": "Anzenji-zaka", "安鎮坂": "Anchin-zaka", "宮村坂": "Miyamura-zaka", "寄席坂": "Yose-zaka",
    "御太刀坂": "Otachi-zaka", "愛宕新坂": "Atago Shin-zaka", "新坂": "Shin-zaka", "新榎坂": "Shin-Enoki-zaka",
    "於多福坂": "Otafuku-zaka", "日向坂": "Hyuga-zaka", "旧潮見坂": "Old Shiomi-zaka", "木下坂": "Kinoshita-zaka",
    "本氷川坂": "Moto-Hikawa-zaka", "柘榴坂": "Zakuro-zaka", "桂坂": "Katsura-zaka", "桜坂": "Sakura-zaka",
    "榎坂": "Enoki-zaka", "檜坂": "Hinoki-zaka", "氷川坂": "Hikawa-zaka", "永坂": "Naga-zaka",
    "江戸見坂": "Edomi-zaka", "洞坂": "Hora-zaka", "潮見坂": "Shiomi-zaka", "牛坂": "Ushi-zaka",
    "狐坂": "Kitsune-zaka", "狸坂": ENGLISH["狸坂"], "狸穴坂": "Mamiana-zaka", "神明坂": "Shimmei-zaka",
    "絶江坂": "Zekko-zaka", "綱の手引き坂": "Tsuna-no-tebiki-zaka", "綱坂": "Tsuna-zaka", "聖坂": "Hijiri-zaka",
    "芋洗坂": "Imoarai-zaka", "芥坂": "Gomi-zaka", "葭見坂": "Yoshimi-zaka", "薬園坂": "Yakuen-zaka",
    "薬研坂": "Yagen-zaka", "蛇坂": "Hebi-zaka", "西久保八幡男坂": "Nishikubo Hachiman Otoko-zaka",
    "転坂": "Korobi-zaka", "道原時坂": "Dogenji-zaka", "鉄砲坂": "Teppo-zaka", "閻魔坂": "Enma-zaka",
    "阿衡坂": "Ako-zaka", "饂飩坂": "Udon-zaka", "魚籃坂": "Gyoran-zaka", "鳥居坂": "Torii-zaka",
    "鼓坂": "Tsuzumi-zaka", "鼠坂": "Nezumi-zaka", "鼬坂": "Itachi-zaka",
    "いちょう坂": "Icho-zaka", "釣堀坂": "Tsuribori-zaka", "御組坂": "Okumi-zaka",
    # Continue the named streets of Chiyoda and Chuo across the joins.
    "二合半坂": ENGLISH["二合半坂"], "錦華坂": ENGLISH["錦華坂"], "小川町北通り": "Ogawamachi Kita-dori",
    "江戸・もみじ通り": ENGLISH["江戸・もみじ通り"], "さくら通り": ENGLISH["さくら通り"], "参道": ENGLISH["参道"],
}

# Short-range labels for places with their own identity inside an address block. Keep the station separate from the
# neighbouring shopping street. The two Akihabaras are different: Electric Town is in Chiyoda, the address in Taito.
SIGHTS = [
    ("Hanzomon Gate", "半蔵門", 3920, 679, 62), ("Sakuradamon Gate", "桜田門", 4490, 1318, 78),
    ("Nijubashi-mae", "二重橋前", 5240, 820, 53), ("Yotsuya Station", "四ツ谷駅", 2727, 447, 53),
    ("St. Ignatius Church", "聖イグナチオ教会", 2781, 538, 60), ("Ichigaya Station", "市ケ谷駅", 3163, -145, 63),
    ("Iidabashi Station", "飯田橋駅", 3897, -1132, 36), ("Iidabashi Moat", "飯田濠", 3835, -1099, 38),
    ("Tokyo Daijingu Shrine", "東京大神宮", 4193, -1109, 36), ("Suidobashi Station", "水道橋駅", 4930, -1318, 75),
    ("Ochanomizu Station", "御茶ノ水駅", 5915, -1034, 60), ("Nikolai-do", "ニコライ堂", 5872, -892, 46),
    ("Akasaka-mitsuke Station", "赤坂見附駅", 3360, 1486, 56), ("Hie Shrine", "日枝神社", 3552, 1755, 89),
    ("Kokkai-gijidomae Station", "国会議事堂前駅", 4072, 1734, 26),
    ("Kasumigaseki Station", "霞ケ関駅", 4704, 1713, 30), ("Yurakucho Station", "有楽町駅", 5714, 1625, 65),
    ("Tokyo Station, Marunouchi", "東京駅丸の内口", 5788, 914, 54),
    ("Tokyo Station, Yaesu", "東京駅八重洲口", 6150, 1070, 53),
    ("Tokyo Station", "東京駅", 5960, 938, 145), ("Kanda Station", "神田駅", 6364, -190, 97),
    ("National Diet Building", "国会議事堂", 4078, 1544, 95),
    ("Kanda Myojin Shrine", "神田明神", 6095, -1337, 49),
    ("Kiyomizu Kannon-do", "清水観音堂", 6602, -2514, 40), ("Ueno Toshogu Shrine", "上野東照宮", 6348, -2816, 43),
    ("Akihabara Station", "秋葉原駅", 6566, -933, 69), ("Manseibashi", "万世橋", 6343, -812, 42),
    ("Okachimachi Station", "御徒町駅", 6715, -1917, 56), ("Ueno Station", "上野駅", 6784, -2483, 97),
    ("Saigo Takamori Statue", "西郷隆盛像", 6636, -2432, 34), ("Benten-do", "不忍池弁天堂", 6390, -2455, 43),
    ("Kanda Book Town", "神田古書店街", 5253, -650, 53), ("Nippon Budokan", "日本武道館", 4461, -377, 85),
    ("Yasukuni Shrine", "靖国神社", 3854, -453, 67), ("Tokyo National Museum", "東京国立博物館", 6867, -3202, 129),
    ("Kitahanebashi Gate", "北桔橋門", 4840, 125, 32), ("Ote Gate", "大手門", 5414, 457, 38),
    ("Yanaka Cemetery", "谷中霊園", 6387, -3867, 99), ("Senso-ji", "浅草寺", 8702, -2744, 80),
    ("Kaminarimon", "雷門", 8668, -2345, 33), ("Kappabashi", "合羽橋", 7951, -2284, 57),
    ("Nihombashi Bridge", "日本橋", 6691, 656, 56), ("Kabukiza Theatre", "歌舞伎座", 6099, 2266, 81),
    ("Tsukiji Outer Market", "築地場外市場", 6328, 2738, 79), ("Tsukiji Honganji", "築地本願寺", 6503, 2602, 73),
    ("Suitengu Shrine", "水天宮", 7659, 719, 42), ("Hamacho Park", "浜町公園", 7988, 200, 82),
    ("Tokyo Tower", "東京タワー", 4064, 3485, 133), ("Zojoji Temple", "増上寺", 4338, 3581, 90),
    ("Shimbashi Station", "新橋駅", 5206, 2546, 78), ("Hamamatsucho Station", "浜松町駅", 5149, 3744, 70),
    ("Tamachi Station", "田町駅", 4266, 4920, 65), ("Takanawa Gateway Station", "高輪ゲートウェイ駅", 3635, 6021, 64),
    ("Shinagawa Station", "品川駅", 3418, 6808, 80),
    ("Roppongi Hills", "六本木ヒルズ", 2602, 3278, 98), ("Tokyo Midtown", "東京ミッドタウン", 2783, 2649, 152),
    ("Azabudai Hills", "麻布台ヒルズ", 3631, 3234, 161), ("Aoyama Cemetery", "青山霊園", 1990, 2820, 166),
    ("National Art Center", "国立新美術館", 2325, 2795, 73), ("Odaiba Marine Park", "お台場海浜公園", 6700, 6570, 184),
    ("Daiba Battery No. 3", "第三台場", 6476, 6265, 132), ("Daiba Battery No. 6", "第六台場", 5967, 6253, 100),
    ("DiverCity Tokyo Plaza", "ダイバーシティ東京プラザ", 6732, 7228, 100),
    ("Fukagawa Fudodo", "深川不動堂", 8841, 1886, 55), ("Tomioka Hachimangu", "富岡八幡宮", 8970, 2016, 54),
    ("Kameido Tenjin Shrine", "亀戸天神社", 10895, -1457, 62), ("Kiyosumi Gardens", "清澄庭園", 8780, 1113, 110),
    ("Toyosu Market", "豊洲市場", 7557, 5158, 135), ("Tokyo Big Sight", "東京ビッグサイト", 8460, 6680, 159),
    ("Miraikan", "日本科学未来館", 6891, 7848, 106), ("Sea Forest Park", "海の森公園", 9868, 9152, 175),
    ("Sea Forest Waterway", "海の森水上競技場", 10576, 9023, 116), ("Wakasu Park", "若洲公園", 12028, 7817, 128),
]

# The same for the sights of the western walks, which stand in their guides already: the radius of each label.
RADII = {
    "geijutsu_gekijo": 50, "globe_ring": 45, "rikkyo": 95, "myonichikan": 38, "mejiro_garden": 42, "naka_ikebukuro": 36,
    "sunshine60": 110, "minami_ikebukuro": 52, "ikesun": 75, "zoshigaya_cemetery": 170, "kishimojin": 50, "gakushuin": 190,
    "taisho": 90, "somei_cemetery": 130, "koganji": 40, "tokiwaso": 45, "otomeyama": 75, "yakuoin": 45, "toyama_park": 110,
    "suwa": 45, "kansenen": 60, "okuma": 55, "enpaku": 45, "ana_hachimangu": 45, "hakoneyama": 90, "akagi": 40, "defense": 190,
    "nishimuki": 45, "kita_shinjuku_park": 60, "yodobashi_market": 75, "opera_city": 75, "new_national_theatre": 75, "oyama_park": 85,
    "tokyo_camii": 32, "tokai": 90, "t_site": 50, "asakura_house": 42, "saigoyama": 48, "daikanyama_address": 60,
    "garden_place": 170, "topmuseum": 55, "higashi_shinagawa": 70, "shibuya_hikawa": 50, "ikedayama": 42, "seisen": 80, "gate_city": 85, "thinkpark": 65,
    "shinagawa_central_park": 75, "togoshi_park": 65, "bunko_forest": 62, "togoshi_hachiman": 40, "hebikubo": 32, "rinshi": 170,
    "hoshi": 80, "hataoka": 42, "shell_mounds": 55, "ito_tomb": 36, "oi_racecourse": 110, "kumin_park": 170, "terrada": 100,
    "yashio_park": 90, "oi_hockey": 95, "nagisa": 120, "freight": 150, "minatogaoka": 90,
}

# Extra destinations follow the numbered walk and the railway entrances on each tab.
PLACES = [
    ("avenue", "national_theatre", "National Theatre", "国立劇場", (3871, 940), (3991.5, 870.4), 28),
    ("avenue", "diet_library", "National Diet Library", "国立国会図書館", (3953, 1283), (4081, 1251.9), 46),
    ("tokyo", "international_forum", "Tokyo International Forum", "東京国際フォーラム", (5718.5, 1414.7), (5697.5, 1268.6), 59),
    ("iidabashi", "grand_bloom", "Iidabashi Grand Bloom", "飯田橋グラン・ブルーム", (3915, -997), (3959.2, -1179), 150),
    ("iidabashi", "boissonade", "Hosei University, Boissonade Tower", "法政大学 ボアソナード・タワー", (3628, -586), (3715.5, -517.2), 132),
    ("ochanomizu", "waterras", "Waterras Tower", "ワテラスタワー", (6025, -845), (5969.7, -805.6), 160),
    ("akasaka", "kioi_tower", "Kioi Tower", "紀尾井タワー", (3296, 1157), (3483.4, 1120.9), 178),
    ("akasaka", "members_office", "House of Representatives, Members’ Office No. 1", "衆議院第一議員会館", (3809.3, 1730.9), (3691.6, 1880.2), 85),
    ("kasumigaseki", "hibiya_hall", "Hibiya Public Hall", "日比谷公会堂", (4980, 2051), (4932, 1967), 43),
    ("ginza", "imperial_hotel", "Imperial Hotel, Main Building", "帝国ホテル本館", (5228, 1961), (5138.7, 1847.4), 73),
    ("ueno", "akiba_daibiru", "Akihabara Daibiru", "秋葉原ダイビル", (6476, -1021), (6392.8, -1028.9), 146),
    ("ueno", "yodobashi_akiba", "Yodobashi Akiba", "ヨドバシAkiba", (6713, -979), (6629.3, -979), 59),
    ("ueno", "kanda_myojin", "Kanda Myojin Shrine", "神田明神", (6098, -1337), (6076, -1307), 15),
    ("ueno", "ueno_frontier", "Ueno Frontier Tower", "上野フロンティアタワー", (6571, -1867), (6543, -1977), 117),
    ("ueno", "ameyoko_center", "Ameyoko Center Building", "アメ横センタービル", (6694, -2171), (6694, -2231.1), 35),
    ("ueno", "ueno_marui", "Ueno Marui", "上野マルイ", (6810, -2308), (6836.6, -2417.7), 52),
    ("ueno", "shitamachi", "Shitamachi Museum", "したまちミュージアム", (6533, -2245), (6504.1, -2242.2), 18),
    ("ueno", "ikenohata", "Brillia Tower Ueno Ikenohata", "ブリリアタワー上野池之端", (6134.6, -2331.6), (6310, -2356.8), 129),
    ("ueno", "kiyomizu", "Kiyomizu Kannon-do", "清水観音堂", (6603, -2518), (6566, -2511), 11),
    ("ueno", "toshogu", "Ueno Toshogu Shrine", "上野東照宮", (6341, -2817), (6376, -2815), 10),
    ("ueno", "bunka_kaikan", "Tokyo Bunka Kaikan", "東京文化会館", (6750, -2690), (6781.9, -2798.8), 27),
    ("aoyama", "spiral", "Spiral", "スパイラル", (1019, 2930), (1004.5, 2871.8), 50),
    ("asakusa", "asakusa_hall", "Asakusa Public Hall", "浅草公会堂", (8571, -2502), (8533, -2467), 25),
    ("asakusa", "asakusa_info", "Asakusa Culture Tourist Center", "浅草文化観光センター", (8682, -2291), (8643.8, -2330.6), 40),
    ("asakusa", "ekimise", "Asakusa Ekimise", "浅草エキミセ", (8846, -2436), (8852, -2382), 30),
    ("asakusa", "pagoda", "Sensoji Five-story Pagoda", "浅草寺五重塔", (8638, -2674), (8692.5, -2641.2), 53),
    ("asakusa", "taito_office", "Taito City Office", "台東区役所", (7189, -2521), (7125.4, -2522.1), 53),
    ("azabu", "ihj", "International House of Japan", "国際文化会館", (2967, 3492), (3039, 3471), 18),
    ("ginza", "marion", "Yurakucho Marion", "有楽町マリオン", (5627, 1821), (5630.6, 1922.9), 85),
    ("ginza", "matsuya", "Matsuya Ginza", "松屋銀座", (5982, 1966), (5960.6, 1922.1), 43),
    ("ginza", "police_museum", "Police Museum", "警察博物館", (6246, 1651), (6207, 1651), 24),
    ("ginza", "takarazuka", "Tokyo Takarazuka Theater", "東京宝塚劇場", (5298, 1888), (5237.9, 1917.3), 117),
    ("ginza", "tokyu_plaza", "Tokyu Plaza Ginza", "東急プラザ銀座", (5602, 1977), (5683, 1939), 57),
    ("ginza", "traffic_hall", "Tokyo Kotsu Kaikan", "東京交通会館", (5775, 1671), (5696, 1601), 57),
    ("mita", "mita_hall", "Mita Public Speaking Hall", "三田演説館", (3779, 4627), (3816.7, 4640.0), 24),
    ("mita", "shibaura_park", "Shibaura Park", "芝浦公園", (4517, 4886), (4541.7, 4886.4), 5),
    ("nihombashi", "coredo_nihombashi", "COREDO Nihombashi", "コレド日本橋", (6702, 826), (6566, 798), 107),
    ("nihombashi", "nihombashi_midtown", "Tokyo Midtown Nihonbashi", "東京ミッドタウン日本橋", (6779, 777), (6898.1, 693.6), 284),
    ("nihombashi", "nihombashi_post", "Nihombashi Post Office", "日本橋郵便局", (6929, 736), (6874.2, 740.8), 44),
    ("nihombashi", "nisshokan", "Nisshokan", "日証館", (7083, 734), (7109.0, 780.9), 33),
    ("nihombashi", "tokyo_nihombashi", "Tokyo Nihombashi Tower", "東京日本橋タワー", (6674, 903), (6588, 798), 122),
    ("nogizaka", "okamoto", "Taro Okamoto Memorial Museum", "岡本太郎記念館", (1367, 3188), (1348.3, 3206.1), 12),
    ("odaiba", "aqua_city", "Aqua City Odaiba", "アクアシティお台場", (6611, 6907), (6760, 6862), 36),
    # No causeway to Battery No. 6. The in-game side trip looks across the channel to the Rainbow Bridge.
    ("odaiba", "battery_six", "Daiba Battery No. 6 (island)", "第六台場（離島）", (5948, 6176), (5952, 6183), 5),
    ("odaiba", "divercity", "DiverCity Tokyo Plaza", "ダイバーシティ東京プラザ", (6732, 7228), (6779, 7305), 50),
    ("roppongi", "okura_museum", "Okura Museum of Art", "大倉集古館", (3872, 2553), (3837, 2581), 12),
    ("roppongi", "science_minato", "Minato Science Museum", "みなと科学館", (4090, 2657), (4003.6, 2646.4), 77),
    ("roppongi", "suntory_art", "Suntory Museum of Art", "サントリー美術館", (2682, 2638), (2663, 2581), 25),
    ("shiba", "atago_tower", "Atago Green Hills Forest Tower", "愛宕グリーンヒルズフォレストタワー", (4404, 2948), (4376.3, 2805.3), 159),
    ("shiba", "shiba_daijingu", "Shiba Daijingu Shrine", "芝大神宮", (4747, 3595), (4767, 3612), 14),
    ("shiba", "shiba_prince", "Tokyo Prince Hotel", "東京プリンスホテル", (4294, 3446), (4386, 3450), 45),
    ("shimbashi", "nakajima", "Nakajima Teahouse", "中島の御茶屋", (5584, 3483), (5601.0, 3441.0), 6),
    ("shimbashi", "shiodome_center", "Shiodome City Center", "汐留シティセンター", (5470, 2733), (5511.3, 2588.8), 212),
    ("shinagawa", "season_terrace", "Shinagawa Season Terrace", "品川シーズンテラス", (3860, 6368), (3832.3, 6225.3), 151),
    ("shirokane", "matsuoka", "Matsuoka Museum of Art", "松岡美術館", (1946, 5545), (1925.0, 5523.3), 15),
    ("tokyo", "marunouchi_building", "Marunouchi Building", "丸の内ビルディング", (5729, 1000), (5828.1, 893.7), 179),
    ("toranomon", "business_tower", "Toranomon Hills Business Tower", "虎ノ門ヒルズビジネスタワー", (4470, 2462), (4366.3, 2406.9), 185),
    ("toranomon", "station_tower", "Toranomon Hills Station Tower", "虎ノ門ヒルズステーションタワー", (4200, 2496), (4343.9, 2475.8), 266),
    ("ueno", "bank_japan", "Bank of Japan", "日本銀行本店", (6421, 378), (6348.9, 365.3), 61),
    ("ueno", "mitsui_hall", "Mitsui Main Building", "三井本館", (6567, 408), (6627.0, 405.9), 50),
    ("ueno", "muromachi", "COREDO Muromachi Terrace", "コレド室町テラス", (6511, 253), (6638.8, 206.5), 141),
    ("ueno", "science_nature", "National Museum of Nature and Science", "国立科学博物館", (6881, -2915), (6845.2, -2883.8), 23),
    ("ueno", "ueno_zoo", "Ueno Zoo", "上野動物園", (6297, -2982), (6309.7, -2961.6), 9),
    # The oldest parts of Shinjuku, Shibuya and Shinagawa, beyond the sights of their own guides.
    ("shinjuku", "sompo_museum", "Sompo Museum of Art", "SOMPO美術館", (-358, -286), (-352.4, -253.9), 36),
    ("shinjuku", "kinokuniya", "Kinokuniya Shinjuku", "紀伊國屋書店 新宿本店", (211, -220), (201.9, -199.8), 33),
    ("harajuku", "ota_museum", "Ota Memorial Museum of Art", "太田記念美術館", (398, 2284), (400.8, 2308.7), 11),
    ("harajuku", "laforet", "Laforet Harajuku", "ラフォーレ原宿", (444, 2315), (452.6, 2361.6), 39),
    ("harajuku", "harakado", "Tokyu Plaza Harajuku “Harakado”", "東急プラザ原宿「ハラカド」", (381, 2404), (435.3, 2407.8), 45),
    ("harajuku", "omotesando_hills", "Omotesando Hills", "表参道ヒルズ", (742, 2520), (720, 2560), 27),
    ("harajuku", "meiji_museum", "Meiji Jingu Museum", "明治神宮ミュージアム", (151, 1967), (115.8, 1987.3), 9),
    ("shibuya", "cerulean", "Cerulean Tower", "セルリアンタワー", (-106, 3736), (-150.1, 3775.7), 184),
    ("shibuya", "shoto_museum", "Shoto Museum of Art", "松濤美術館", (-787, 3474), (-804.6, 3495.6), 15),
    ("shibuya", "nabeshima", "Nabeshima Shoto Park", "鍋島松濤公園", (-810, 3370), (-804.5, 3362.3), 6),
    ("shibuya", "nhk", "NHK Broadcasting Center", "NHK放送センター", (-252, 2721), (-185, 2799.4), 40),
    ("tokaido", "seiseki", "Seiseki Park", "聖蹟公園", (3955, 7886), (3951, 7897), 6),
]
# Corrected pins, positions and heights. Preserve the name, id and walk number of each existing stop.
VIEWS = {
    "hie": ((3548, 1801), (3547, 1813), 10),
    "daijingu": ((4193, -1109), (4190.7, -1087.4), 12),
    "diet": ((4013.3, 1564.7), (4160, 1515), 65),
    "mansei": ((6300, -824), (6359, -818), 7),
    "denkigai": ((6420, -1095), (6414.4, -966), 31),
    "radio_kaikan": ((6460, -875), (6486, -912), 45),
    "ameyoko": ((6701.4, -2378), (6701.5, -2386.4), 9),
    "saigo": ((6636, -2432), (6632, -2419), 8),
    "bentendo": ((6395, -2456), (6424, -2463), 15),
    "fountain": ((5089.6, 1830.3), (5062, 1842), 8),
    "kaminarimon": ((8667.7, -2344.7), (8668, -2318), 12),
    "sensoji": ((8702.2, -2744.4), (8692, -2690), 30),
    "kappabashi": ((7951.6, -2284.4), (7915, -2245), 26),
    "nihombashi_bridge": ((6691, 656), (6700, 710), 6),
    "mitsukoshi": ((6590, 485), (6676, 502), 31),
    "takashimaya": ((6610, 1030), (6526, 1006), 33),
    "kabutocho": ((7112.5, 843.5), (7146, 862), 38),
    "toranomon_hills": ((4425, 2570), (4470, 2526), 85),
    "tokyo_tower": ((4063.7, 3484.9), (4125, 3600), 240),
    "atago_shrine": ((4396, 2814), (4427, 2819), 9),
    "midtown": ((2783, 2649), (2759, 2512), 174),
    "azabudai_hills": ((3630, 3235), (3685, 3085), 212),
}
# Small pans in radians keep the player from hiding a statue, a gate or the centre of a facade.
PAN = {
    "kaminarimon": 0.16, "sensoji": 0.11, "kappabashi": 0.12, "pagoda": 0.12, "asakusa_info": 0.14,
    "nihombashi_bridge": 0.12, "mitsukoshi": 0.12, "takashimaya": 0.12, "kabutocho": 0.13, "bank_japan": 0.13,
    "tokyo_tower": 0.12, "atago_shrine": 0.16, "midtown": 0.12, "azabudai_hills": -0.12, "toranomon_hills": 0.12,
    "station_tower": 0.13, "business_tower": 0.13, "nihombashi_midtown": 0.12, "marunouchi_building": 0.12,
    "diet": 0.15, "fountain": 0.23, "hie": 0.08, "daijingu": 0.14, "mansei": 0.47, "denkigai": -0.09,
    "ameyoko": 0.12, "saigo": 0.29, "bentendo": 0.23, "kanda_myojin": 0.12, "kiyomizu": 0.12, "toshogu": 0.12,
    "boissonade": 0.13, "grand_bloom": 0.13, "international_forum": 0.13, "waterras": 0.13,
    "kioi_tower": 0.13, "ikenohata": 0.13, "akiba_daibiru": 0.13, "bunka_kaikan": 0.13,
    "members_office": 0.12, "hibiya_hall": 0.12,
}


def places(tiles):
    marks = []
    for t in tiles:
        for m in t["landmarks"]:
            if m["id"] in VIEWS:
                marks.append(landmark(m["district"], m["id"], m["name"], m["nameJa"], *VIEWS[m["id"]]))
    marks.extend(landmark(*destination) for destination in PLACES)
    for m in marks:
        m["spawn"][2] = round(m["spawn"][2] + PAN.get(m["id"], 0), 3)
    return marks


def route_repairs(tiles):
    """Short replacements on the marked walks, indexed in the original guide in reverse order."""
    # Use the route's existing control points as anchors so a changed base map cannot silently move a detour.
    stand = {key: list(view[1]) for key, view in VIEWS.items()}
    # These walks start at a street and a shrine, some distance from the stations of the same area.
    headings = {
        "akasaka": {"name": "Akasaka → Hie Shrine", "caption": "Walking distance from Misuji-dori"},
        "ochanomizu": {"caption": "Walking distance from Tokyo Daijingu"},
    }
    edits = {
        "akasaka": [([3492, 1800], 1, [
            [3492, 1800], [3495.2, 1803.2], [3495.2, 1805.2], [3512.8, 1823.8], [3521.2, 1815.8],
            [3526.2, 1816.2], [3528.2, 1814.2], [3546.2, 1814.2], stand["hie"]])],
        "iidabashi": [([4189.8, -1084.2], 3, [stand["daijingu"]])],
        "ochanomizu": [([4190, -1083], 1, [stand["daijingu"], [4193.4, -1089.8], [4196, -1089.8]])],
        "ueno": [
            ([6700, -2388], 1, [stand["ameyoko"]]),
            ([6408, -913], 3, [
                [6410.8, -913.2], [6411.2, -940.8], [6412.8, -942.2], stand["denkigai"],
                [6415.6, -957.8], [6438, -957], [6439.8, -955.8], [6454.2, -955.8], [6454.2, -936.2],
                [6451.8, -915.2], [6453.8, -912.2]]),
        ],
    }
    for t in tiles:
        district = t["district"]
        key = district["id"]
        if key not in edits:
            continue
        route = district["route"]
        path = np.reshape(route["points"], (-1, 2)).tolist()
        changes = []
        # Distances are measured along the actual bends, from the first stop, then rounded to metres.
        before = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        at_stop = {stop["id"]: path[np.argmin(abs(before - stop["metres"]))] for stop in route["stops"]}
        for anchor, count, via in edits[key]:
            at = path.index(anchor)
            path[at:at + count] = via
            changes.append({"at": 2 * at, "remove": 2 * count, "via": np.ravel(via).tolist()})
        after = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        stops = []
        for stop in route["stops"]:
            pos = stand.get(stop["id"], at_stop[stop["id"]])
            stops.append({**stop, "metres": round(after[path.index(pos)])})
        yield {"id": key, "changes": changes, "stops": stops, **headings.get(key, {})}


def sections(keys=GUIDES):
    return [json.loads((ROOT / "data" / f"{key}.json").read_text(encoding="utf-8")) for key in keys]


def city_map(tiles):
    # The two airport walks beyond the ward boundary also appear on the whole-city map.
    south = ("keikyu/kamata", "keikyu/haneda")
    sheets = []
    for key, section in zip((*GUIDES, *south), [*tiles, *sections(south)]):
        box = section["district"]["box"]
        sheets.append((ROOT / "data" / f"{key}-map.png", box, section.get("tiles", {"only": box}).values()))
    return overview(sheets)


def bounds(section):
    return sh.union_all([sh.box(*box) for box in section.get("tiles", {"only": section["district"]["box"]}).values()])


def names(ja):
    # The small-area data uses the shorter names for the two towns that restored the Kanda prefix. Shibuya's Sarugakucho has no chome.
    if re.match("(三崎町|猿楽町).丁目", ja):
        ja = "神田" + ja
    if m := re.fullmatch(r"(.+)([一二三四五六七八九])丁目", ja):
        return f"{NAMES[m[1]]} {'一二三四五六七八九'.index(m[2]) + 1}-chome", ja
    return NAMES[ja], ja


def wards(coverage):
    """Check the union of actual tiles, including the sliver of Minato on the western map."""
    city = coverage.union(sh.box(*AREAS["west"].bounds))
    blocks = defaultdict(list)
    for code in CODES:
        plots = [(name, shape) for name, shape, water in census(code) if not water]
        ground = sh.union_all([shape for _, shape in plots])
        missing = ground.difference(city)
        # The survey's own outlines are a few centimetres off at some corners.
        if missing.area > 1:
            raise ValueError(f"{code} has {missing.area:.1f} m² outside the map near {missing.representative_point()}")
        print(f"{code} covers all {len(plots)} census areas ({ground.area / 1e6:.3f} km²)")
        for name, shape in plots:
            blocks[name].append(shape)
    return {k: sh.union_all(v) for k, v in blocks.items()}


def mapped(layer, folder):
    rows = pq.read_table(ROOT / "data" / folder / "overture" / f"{layer}.parquet").to_pylist()
    geom = to_local(sh.from_wkb([r.pop("geometry") for r in rows]))
    for r, g in zip(rows, geom):
        yield {**r, "geom": g}


def streets(tiles, region):
    named = defaultdict(list)
    for folder in ("chuo", "ueno", "marunouchi", "ginza", "minato", "keikyu"):
        for row in mapped("segment", folder):
            if row["subtype"] == "road" and (name := street_name(row)[0]) in EXTRA:
                named[name].extend(at_grade(row))
    for name, roads in sorted(named.items()):
        # A name on one block does not cover the whole section. Join up the actual centre lines.
        existing = [sh.LineString(np.reshape(st["points"], (-1, 2))) for t in tiles for st in t["streets"] if st["name"] == name]
        covered = sh.union_all(existing).buffer(3, cap_style="flat")
        missing = sh.line_merge(sh.union_all(roads)).intersection(region).difference(covered)
        for line in lines(missing):
            if line.length > 15:
                yield {"name": name, "nameEn": EXTRA[name], "points": np.round(line.simplify(0.75).coords, 1).ravel().tolist()}


def sights(tiles):
    named = defaultdict(list)
    for en, ja, x, z, radius in SIGHTS:
        named[en, ja].append(sh.Point(x, z).buffer(radius, quad_segs=5))
    # Keep the name on the street at a station entrance, even if it is in a differently named block.
    # Some subway stairs are a long way from the railway gates of the same station.
    for line in sections(("marunouchi/line", "ginza/line")):
        stations = {s["code"].lower(): s for s in line["railway"]["stations"]}
        for m in line["landmarks"]:
            stop = stations[m["id"]]
            named[stop["name"] + " Station", stop["nameJa"] + "駅"].append(sh.Point(m["x"], m["z"]).buffer(24, quad_segs=5))
    for t in tiles:
        for m in t["landmarks"]:
            if m["id"] in RADII:
                named[m["name"], m["nameJa"]].append(sh.Point(m["x"], m["z"]).buffer(RADII[m["id"]], quad_segs=5))
            if m["name"].endswith(" Station"):
                approach = sh.LineString([(m["x"], m["z"]), m["spawn"][:2]])
                named[m["name"], m["nameJa"]].append(approach.buffer(16, quad_segs=5))
    for (en, ja), parts in named.items():
        yield en, ja, sh.union_all(parts)
    streets = [st for t in tiles for st in t["streets"]]
    lane = next(st for st in streets if st["name"] == "アメ横通り")
    yield "Ameyoko", "アメ横", sh.LineString(np.reshape(lane["points"], (-1, 2))).buffer(18).simplify(0.8)
    yield "Akihabara Electric Town", "秋葉原電気街", sh.Polygon([
        (6310, -887), (6501, -877), (6499, -1025), (6467, -1135), (6432, -1270), (6313, -1254), (6296, -1105)])
    ponds = [r["geom"] for r in mapped("water", "ueno")
             if r["class"] == "pond" and r["geom"].centroid.y < -2130 and r["geom"].area > 4000]
    yield "Shinobazu Pond", "不忍池", sh.union_all(ponds).buffer(6).simplify(1.2)


def areas(tiles, blocks, region):
    # Give each part its actual game section, even where an address runs across a tile join.
    sections = [bounds(t) for t in tiles]
    # Retain submillimetre precision at the outer edges where there is no neighbouring block to fill a gap.
    decimals = 4
    # The arms of Sakura Bridge and the parallel spans of Akebono each share a badge.
    spans = defaultdict(list)
    for en, ja, width, _, points in BRIDGES:
        spans[en, ja].append(sh.LineString(points).buffer(width, quad_segs=4))
    bridges = [(en, ja, sh.union_all(parts)) for (en, ja), parts in spans.items()]
    # Sights and stations at the edge keep their names on the side of the next ward.
    local = list(sights(tiles))
    addresses = [(*names(ja), p) for ja, p in sorted(blocks.items()) if p.intersects(region)]
    for en, ja, geom in bridges + local + addresses:
        for box in sections:
            if not geom.intersects(box):
                continue
            clipped = geom.intersection(box)
            if parts := polygons(sh.set_precision(clipped, 10 ** -decimals), 0.01):
                yield outline(en, ja, parts, decimals)


def main():
    tiles = sections()
    write_atomic(DEST / "overview.png", city_map(tiles))
    coverage = sh.union_all([bounds(t) for t in tiles])
    blocks = wards(coverage)
    region = coverage.intersection(sh.union_all(list(blocks.values())))
    # Keep the old circular labels where the neighbouring wards still need them.
    outside = coverage.difference(region)
    replaced = [[a["x"], a["z"]] for t in tiles for a in t["areas"]
                if sh.Point(a["x"], a["z"]).distance(outside) >= a["r"]]
    write_json(DEST / "guide.json", {
        "replaced": replaced,
        "areas": list(areas(tiles, blocks, region)),
        "landmarks": places(tiles),
        "repairs": list(route_repairs(tiles)),
        "english": ENGLISH,
        "streets": list(streets(tiles, region)),
        "credit": "Labels of the nine wards adapted from the 2020 Census, e-Stat Japan, via Geolonia (CC BY 4.0). Building heights include MLIT Project PLATEAU, Tokyo 2020 (CC BY 4.0).",
    })


if __name__ == "__main__":
    main()

"""What the three districts of Osaka share."""

# Places mapped as shops whose names belong on no sign here, which the general patterns of places.py do not tell.
NOT_SIGNS = ("|".join((
    # car parks, branches, offices, clinics
    r"月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科|加盟院|脱毛|発達障害|パークイット",
    # adult, and drugs
    r"(?<![a-z])rape|sex ?pot|cbd|weed|大麻|無料案内|ヘルス|ソープ|風俗|ホテヘル|キャバ|ピンサロ|メンズエステ|リラクゼーション|リフレッシュハンズ|足道",
    r"クラブ(?:アンジュ|アッシュ)$|(?:三桂|yy)クラブ|club sara|倶楽部 ?チェルシー|^chelsea$|^チェルシー$|crystal exe|フィリピンラウンジ|ラウンジ桜",
    r"偽娘|秘宝館|秘密倶楽部|桃色宇宙|美人茶屋|ハレム|ポールダンス|信長書店|ビデオ近畿|国際劇場|新世界東映|道頓堀 ?劇場",
    # temples and shrines, homes, companies, a train, a town
    r"(?:信楽|光蓮|三津|法案)寺$|八幡宮$|レジデンス|ブランズタワー|専売所|合宿所|出荷倉庫|情報システム|大一興業|ニチハ|岩崎塾|林業",
    r"製作所|印刷紙器|冷暖|レントオール|ブライダルセンター|ギャラクシービル|和泉シティプラザ|取付|しまかぜ|ATM$|休憩室|喫煙スペース|^河内長野市$",
    # somewhere else, closed, people, and no names at all
    r"梅田|阪急|てんしば店|環球影城|日本天王寺|通天閣前店|^旧|石井亜美|新井祥弘|^あ{2,}$|カレーbr$|^(?:and|the|add|install|design|apartment|激安|アパレル)$",
)),)

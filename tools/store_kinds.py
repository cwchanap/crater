"""The kinds of store there are to walk into (docs/stores.md): the room of each, what stands in it, and which places of
the map are one. Another kind is another entry of KINDS, a model in build_stores.py and its goods in src/goods.ts.

Each is laid out in the frame of stores.py: +Z out to the street, +X to the right of someone looking in, the room at
z -depth..0. No bpy here: the pipeline and the models read the same layout.
"""
import re
from dataclasses import dataclass

from districts import NOT_STORES

# the building's wall is left open this high over the shopfront; the name's board starts right over it
FRONT_HEIGHT = 3.0
# how much building there is round the room, and the thickness of what is left of the front beside the door
WALL, FRONT_WALL = 0.15, 0.14
FLOOR = 0.03  # over the street, where the pavement is at 0.02


@dataclass(frozen=True)
class Kind:
    id: str
    size: tuple  # width, depth and height of the room inside, m
    door: tuple  # the way in, x0 to x1 on z = 0
    # what stands in the room: footprint (x0, x1, z0, z1) and height. Aisles between them are 1.1 m or wider.
    fittings: dict
    # where one stands to use something: id, kind, the middle (x, z) of that strip of floor and its size along x and z,
    # and for a seat how one sits there (`_seat`)
    spots: tuple
    clerk: tuple  # where the member of staff stands, x and z: behind the counter, facing -X
    names: re.Pattern  # the places of the map that are one
    others: re.Pattern  # of these, the ones that are not a shop one can walk into from the street
    confidence: float = 0.75  # how sure the map has to be of the place
    reach: float = 18.0  # m: how far from where the map has the shop its front may be
    sign_height: float = 0.82
    look: tuple | None = None  # colour and style of the name's board, as in src/signs.ts; None varies them by name
    # boards with words inside: text, x, y, z, yaw in degrees (0 faces the street), width, height, ground and ink
    labels: tuple = ()

    @property
    def sign_y(self) -> float:
        return FRONT_HEIGHT + 0.01 + self.sign_height / 2

    @property
    def clear(self) -> float:
        """Up to here nothing hangs before the front and its name."""
        return self.sign_y + self.sign_height / 2 + 0.6

    @property
    def lowest(self) -> float:
        """The height of building that leaves room for the front and the name above it."""
        return self.sign_y + self.sign_height / 2 + 0.3

    def record(self) -> dict:
        """What world.json says of it."""
        return {"size": list(self.size), "door": list(self.door),
                "spots": [dict(zip(("id", "kind", "x", "z", "w", "d", "seat"), spot)) for spot in self.spots],
                "labels": [dict(zip(("t", "x", "y", "z", "yaw", "w", "h", "bg", "fg"), label)) for label in self.labels]}


# ---- convenience stores

KONBINI = Kind(
    id="konbini",
    size=(9.0, 7.5, 2.9),
    door=(0.3, 2.1),
    fittings={
        "fridges": (-4.5, 2.0, -7.5, -6.7, 2.45),
        "chilled_case": (-4.5, -3.7, -6.2, -1.5, 2.25),
        "snacks": (-2.525, -1.675, -5.3, -1.9, 1.35),
        "noodles": (-0.325, 0.525, -5.3, -1.9, 1.35),
        "magazines": (-4.0, 0.0, -0.55, -0.14, 1.1),
        "bins": (-4.5, -4.05, -1.35, -0.65, 1.0),
        "counter": (2.9, 4.5, -5.8, -1.6, 1.05),  # with the staff's space behind it
        "staff_room": (2.9, 4.5, -7.5, -5.8, 2.9),
        "atm": (3.75, 4.5, -0.85, -0.14, 1.75),
        "baskets": (2.35, 2.75, -0.55, -0.14, 0.6),
    },
    spots=(("rice", "shelf", -3.2, -4.9, 0.0, 1.4), ("bakery", "shelf", -3.2, -2.6, 0.0, 1.8),
           ("drinks", "shelf", -0.8, -6.2, 4.4, 0.0), ("snacks", "shelf", -1.15, -3.6, 0.0, 2.6),
           ("noodles", "shelf", 1.05, -3.6, 0.0, 2.6), ("magazines", "shelf", -2.2, -1.0, 2.8, 0.0),
           ("till", "till", 2.45, -3.0, 0.0, 1.6), ("atm", "atm", 3.3, -0.6, 0.0, 0.0)),
    clerk=(3.88, -3.0),
    names=re.compile("セブン[-‐－]?イレブン|7[-‐ ]?eleven|ファミリーマート|ファミマ|family ?mart|ローソン|lawson|ミニストップ|"
                     "デイリ[-－ー]?ヤマザキ|newdays|生活彩家|ampm", re.IGNORECASE),
    # cash machines, lockers, money changers, chemists, and shops inside station gates or under the ground
    others=re.compile("|".join(("ATM|銀行|ロッカー|両替|薬局|駅店|改札|地下", *NOT_STORES)), re.IGNORECASE),
)

# ---- Don Quijote, its ground floor

_YELLOW, _RED, _BLACK, _WHITE, _ROSE, _BLUE = "#ffd400", "#d8101a", "#161616", "#ffffff", "#e8407c", "#2f6fd0"
_CARDS = (("激安\n¥398", _YELLOW, _RED), ("抹茶\n¥398", _WHITE, "#2f7d32"), ("新入荷", _RED, _YELLOW),
          ("お買得\n¥198", _YELLOW, _BLACK), ("人気No.1", _WHITE, _RED), ("お土産\n¥498", _YELLOW, _RED))


def _price_cards() -> list[tuple]:
    """The hand-written cards that stick out over the shelves, at three heights, along both sides of the aisles."""
    out = []
    for x, yaw, zs in ((-5.44, 90, (-2.4, -4.6, -6.9)), (-3.24, 90, (-2.9, -5.0, -7.6)), (-0.94, 90, (-2.4, -4.1, -5.9, -7.8)),
                       (1.24, -90, (-5.2, -6.8, -8.3)), (2.36, 90, (-5.6, -7.7)), (5.44, -90, (-7.6, -9.2))):
        for z in zs:
            text, ground, ink = _CARDS[len(out) % len(_CARDS)]
            out.append((text, x, (1.22, 1.96, 0.86)[len(out) % 3], z, yaw, 0.5, 0.33, ground, ink))
    return out


DONKI = Kind(
    id="donki",
    size=(12.0, 11.0, 3.4),
    door=(-0.9, 2.1),
    fittings={
        "party_wall": (-6.0, -5.5, -10.5, -0.7, 2.6),
        "party": (-4.3, -3.3, -9.2, -1.8, 2.5),
        "sweets": (-2.0, -1.0, -9.2, -1.8, 2.5),
        "gadgets": (1.3, 2.3, -9.2, -4.3, 2.5),
        "drinks": (-6.0, 6.0, -11.0, -10.5, 2.4),
        "travel": (5.5, 6.0, -10.5, -6.8, 2.2),
        "bargains_l": (-0.85, 0.15, -3.1, -2.3, 0.75),
        "bargains_r": (1.25, 2.25, -3.1, -2.3, 0.75),
        "counter": (3.9, 6.0, -6.5, -1.8, 1.05),  # with the staff's space behind it
        "window_l": (-5.7, -1.4, -0.55, -0.14, 1.2),
        "window_r": (3.0, 4.5, -0.55, -0.14, 1.2),
        "atm": (5.25, 6.0, -0.85, -0.14, 1.75),
        "baskets": (2.4, 2.8, -0.55, -0.14, 0.6),
    },
    spots=(("party", "shelf", -4.9, -5.5, 0.0, 6.0), ("cosmetics", "shelf", -2.65, -5.5, 0.0, 6.0),
           ("sweets", "shelf", 0.15, -6.6, 0.0, 3.6), ("bargains", "shelf", 0.7, -2.7, 2.1, 1.6),
           ("drinks", "shelf", -0.4, -9.85, 8.0, 0.0), ("gadgets", "shelf", 2.8, -7.8, 0.0, 2.0),
           ("travel", "shelf", 5.0, -8.6, 0.0, 2.0), ("till", "till", 3.45, -4.2, 0.0, 2.6),
           ("atm", "atm", 4.85, -0.95, 0.0, 0.0)),
    clerk=(5.05, -4.4),
    names=re.compile("ドン・?キホーテ|don ?quijote", re.IGNORECASE),
    others=re.compile("ATM|両替|exchange", re.IGNORECASE),
    confidence=0.9,
    reach=30.0,
    sign_height=1.2,
    look=(2, 1),
    labels=(
        # over the aisles, over the back wall and at the till
        ("お菓子・お土産", 0.15, 2.9, -4.2, 0, 2.0, 0.42, _YELLOW, _BLACK),
        ("コスメ", -2.65, 2.9, -3.2, 0, 1.1, 0.36, _ROSE, _WHITE),
        ("パーティー", -4.9, 2.9, -3.2, 0, 1.1, 0.36, _BLUE, _WHITE),
        ("家電・スマホ", 3.1, 2.9, -7.4, 0, 1.5, 0.36, _BLUE, _WHITE),
        ("お飲みもの", 0.0, 2.72, -10.44, 0, 3.4, 0.46, _RED, _YELLOW),
        ("旅行用品", 5.5, 2.6, -8.6, -90, 1.6, 0.4, _BLUE, _WHITE),
        ("レジ", 3.9, 2.66, -4.2, -90, 1.4, 0.46, _BLACK, _YELLOW),
        # on the bargain bins
        ("驚きの安さ\n¥298", -0.35, 1.42, -2.68, 0, 0.8, 0.52, _YELLOW, _RED),
        ("大特価\n¥198", 1.75, 1.42, -2.68, 0, 0.8, 0.52, _YELLOW, _RED),
        # in the window
        ("お菓子\n¥178", -5.2, 1.9, -0.03, 0, 1.0, 0.68, _RED, _YELLOW), ("免税\nTAX FREE", -3.65, 1.9, -0.03, 0, 1.0, 0.68, _WHITE, _RED),
        ("24時間\n営業", -2.1, 1.9, -0.03, 0, 1.0, 0.68, _BLACK, _YELLOW), ("激安\n¥298", 3.25, 1.9, -0.03, 0, 1.0, 0.68, _YELLOW, _RED),
        ("コスメ\n大特価", 4.8, 1.9, -0.03, 0, 1.0, 0.68, _ROSE, _WHITE),
        *_price_cards(),
    ),
)

# ---- 100-yen shops

_PINK = "#e5247b"

YEN100 = Kind(
    id="yen100",
    size=(9.0, 9.0, 2.9),
    door=(-0.9, 1.1),
    fittings={
        "storage": (-4.5, -4.02, -8.5, -0.7, 2.2),
        "household": (-4.5, 2.2, -9.0, -8.5, 2.2),
        "tableware": (-2.9, -2.0, -7.3, -1.6, 1.45),
        "stationery": (-0.45, 0.45, -7.3, -1.6, 1.45),
        "sweets": (4.02, 4.5, -8.0, -5.4, 2.2),
        "counter": (2.6, 4.5, -5.4, -1.9, 1.05),  # with the staff's space behind it
        "staff_room": (2.2, 4.5, -9.0, -8.0, 2.9),
        "window": (-4.2, -1.5, -0.5, -0.14, 0.9),
        "baskets": (1.35, 1.75, -0.55, -0.14, 0.6),
    },
    spots=(("storage", "shelf", -3.46, -4.8, 0.0, 5.4), ("tableware", "shelf", -1.22, -4.6, 0.0, 4.6),
           ("stationery", "shelf", 0.95, -5.2, 0.0, 3.0), ("household", "shelf", -1.0, -7.9, 4.6, 0.0),
           ("sweets", "shelf", 3.5, -6.7, 0.0, 1.4), ("till", "till", 2.15, -3.6, 0.0, 1.8)),
    clerk=(3.75, -3.6),
    names=re.compile("^ダイソー|^daiso|^セリア$|^キャンドゥ|^can ?do$", re.IGNORECASE),
    others=re.compile("ATM|両替|exchange", re.IGNORECASE),
    sign_height=1.0,
    look=(6, 1),
    labels=(
        ("ぜんぶ\n¥110", -2.45, 1.74, -1.75, 0, 0.8, 0.5, _PINK, _WHITE), ("ぜんぶ\n¥110", 0.0, 1.74, -1.75, 0, 0.8, 0.5, _PINK, _WHITE),
        ("収納", -3.46, 2.45, -3.0, 0, 0.95, 0.36, _WHITE, _PINK), ("食器", -1.22, 2.45, -3.0, 0, 0.95, 0.36, _WHITE, _PINK),
        ("文具", 1.1, 2.45, -3.0, 0, 0.95, 0.36, _WHITE, _PINK), ("お菓子", 3.2, 2.45, -6.2, 0, 0.95, 0.36, _WHITE, _PINK),
        ("掃除・キッチン", -1.0, 2.45, -8.46, 0, 2.6, 0.34, _PINK, _WHITE), ("お会計", 2.62, 2.2, -3.6, -90, 1.3, 0.36, _PINK, _WHITE),
    ),
)

# ---- restaurants: a meal ticket from the machine, a seat, and the cook puts the dish on the counter. Their staff's side is
# open to walk into, and has spots of its own: `pass`, where the dishes come out of the kitchen, and `staff`, their door.


def _seat(name: str, stand: tuple, at: tuple, yaw: int, dish: tuple) -> tuple:
    """A seat as a spot: `stand` (x, z) is the floor beside it, `at` (x, y, z) the top of it, `yaw` in degrees the way one
    faces on it (0 looks in from the street, -90 to the right) and `dish` (x, y, z) where one's meal is put."""
    return name, "seat", *stand, 0.0, 0.0, {**dict(zip("xyz", at)), "yaw": yaw, "dish": list(dish)}


def _stools(x: float, zs: list, half: float, top: float) -> dict:
    return {f"stool_{n + 1}": (x - half, x + half, round(z - half, 2), round(z + half, 2), top) for n, z in enumerate(zs)}


_STOOLS = [round(-2.15 - k * 0.8, 2) for k in range(6)]
_PAPER, _INK, _BRICK, _NAVY = "#f6ecd2", "#22160e", "#b3261a", "#1f3f6e"
# lettered downwards, where the long vowel's bar stands upright
_STRIPS = ("醤油ラ｜メン", "味噌ラ｜メン", "豚骨ラ｜メン", "つけ麺", "餃子", "味玉")

RAMEN = Kind(
    id="ramen",
    size=(5.0, 8.0, 2.9),
    door=(-2.0, -0.4),
    fittings={
        "counter": (-0.32, 0.5, -7.05, -1.55, 1.2),
        **_stools(-0.72, _STOOLS, 0.17, 0.68),
        "stove": (1.82, 2.5, -7.4, -1.0, 0.92),
        "noodle_boxes": (0.55, 2.5, -0.8, -0.2, 0.95),
        "machine": (-2.5, -2.04, -1.5, -0.7, 1.8),
        "water": (-2.5, -2.12, -7.85, -7.4, 1.35),
    },
    spots=(("machine", "ticket", -1.6, -1.1, 0.0, 0.0),
           *(_seat(f"seat_{n + 1}", (-1.3, z), (-0.72, 0.68, z), -90, (-0.13, 1.03, z)) for n, z in enumerate(_STOOLS)),
           ("pass", "crew", 1.15, -5.0, 0.0, 0.0), ("staff", "crew", 1.2, -7.5, 0.0, 0.0)),
    clerk=(1.12, -3.2),
    names=re.compile("ラーメン|らーめん|らぁめん|拉麺|ramen|一蘭|一風堂|天下一品|麺屋|日高屋", re.IGNORECASE),
    # upstairs, under the ground, other kinds of restaurant that also serve it, and other noodles
    others=re.compile("B1|地下|2F|3F|2階|焼肉|居酒屋|洋麺屋|素麺屋|タイ国", re.IGNORECASE),
    confidence=0.9,
    reach=14.0,
    labels=(
        # the curtain in the doorway
        *((letter, round(-1.77 + k * 0.38, 2), 2.13, -0.03, 0, 0.37, 0.4, _NAVY, "#ffffff") for k, letter in enumerate("らーめん")),
        # the menu on strips of paper, and the machine's own board
        *(("\n".join(text), -2.478, 1.86, round(-2.1 - k * 0.55, 2), 90, 0.3, 1.1, _BRICK if k == 0 else _PAPER,
           _PAPER if k == 0 else _INK) for k, text in enumerate(_STRIPS)),
        ("食券", -2.02, 1.96, -1.1, 90, 0.62, 0.25, _YELLOW, _BLACK),
        ("一杯入魂", -1.0, 2.2, -7.97, 0, 2.0, 0.52, "#2a1a12", "#f3d9a0"),
    ),
)

_COUNTER_STOOLS = [round(-1.85 - k * 0.84, 2) for k in range(6)]
_BOOTHS = (-2.65, -5.35)
_ORANGE = "#e8650a"

GYUDON = Kind(
    id="gyudon",
    size=(7.0, 8.0, 2.9),
    door=(-1.2, 0.6),
    fittings={
        "counter": (0.72, 1.46, -6.35, -1.35, 1.01),
        **_stools(0.42, _COUNTER_STOOLS, 0.17, 0.66),
        **{f"table_{n + 1}": (-3.15, -1.9, z - 0.36, z + 0.36, 0.75) for n, z in enumerate(_BOOTHS)},
        **{f"bench_{n + 1}{side}": (-3.5, -1.85, *sorted((round(z + way * 0.6, 2), round(z + way * 1.08, 2))), 1.05)
           for n, z in enumerate(_BOOTHS) for side, way in (("a", 1), ("b", -1))},
        "kitchen": (-3.5, 3.5, -8.0, -6.85, 2.9),
        "machine": (-2.4, -1.6, -0.62, -0.16, 1.8),
    },
    spots=(("machine", "ticket", -2.0, -1.08, 0.0, 0.0),
           *(_seat(f"seat_{n + 1}", (-0.16, z), (0.42, 0.66, z), -90, (0.94, 1.01, z)) for n, z in enumerate(_COUNTER_STOOLS)),
           *(_seat(f"booth_{n + 1}{side}", (-1.45, round(z + way * 0.8, 2)), (-2.4, 0.46, round(z + way * 0.78, 2)), turn,
                   (-2.4, 0.75, round(z + way * 0.17, 2)))
             for n, z in enumerate(_BOOTHS) for side, way, turn in (("a", 1, 0), ("b", -1, 180))),
           ("pass", "crew", 2.2, -6.45, 0.0, 0.0), ("staff", "crew", 3.0, -5.7, 0.0, 0.0)),
    clerk=(2.1, -3.4),
    names=re.compile("吉野家|^松屋|すき家|^yoshinoya|^matsuya( shi|$)|^sukiya$", re.IGNORECASE),
    # Korean dishes, the head offices and a hall of the same names
    others=re.compile("korean|フーズ|ホール", re.IGNORECASE),
    sign_height=1.0,
    look=(1, 1),
    labels=(
        ("食券", -2.0, 1.96, -0.64, 180, 0.62, 0.25, _YELLOW, _BLACK),
        *((text, x, 2.2, -6.83, 0, 1.02, 0.46, "#fff8e8", _ORANGE)
          for text, x in (("牛丼 並\n¥498", -0.55), ("牛丼 大盛\n¥698", 0.6), ("ねぎ玉牛丼\n¥648", 1.75), ("カレー\n¥580", 2.9))),
    ),
)

KINDS = {kind.id: kind for kind in (KONBINI, DONKI, YEN100, GYUDON, RAMEN)}
# what the restaurants serve, by the ids of src/meals.ts: each a model of its own
DISHES = ("shoyu", "miso", "tonkotsu", "tsukemen", "gyoza", "ajitama", "gyudon", "gyudon_large", "negitama", "curry")

"""Build the Yamanote Line's guide, from Ueno to Shinagawa, and the tile of Tokyo Station with the walk from there to Yurakucho.

The streets along the rest of the line, and what they show of it, are the mapped areas' (yamanote.py).
"""

import dataclasses

import numpy as np
import shapely as sh
from shapely.ops import substring

import chuo
import shinagawa_rail as trains
import tokyo
from area import AREAS, ROOT
from common import project, write_json
from streets import DECK_UNDER

DEST = ROOT / "data" / "shinagawa"
# Through Ginza the walk keeps to the pavements and crossings of the mapped streets there.
TO_YURAKUCHO = [
    (5856, 1473), (5853, 1476), (5849, 1486), (5845, 1490), (5846, 1495), (5839, 1499), (5831, 1515), (5826, 1520),
    (5802, 1554), (5802, 1561), (5798, 1562), (5765, 1598), (5765, 1602), (5768, 1604), (5765, 1614), (5754, 1616),
    (5731, 1609), (5724, 1617),
]
TOKYO = list(trains.STOPS).index("Tokyo")
YURAKUCHO = TOKYO + 1


def walk_south(axis, rail, marks) -> dict:
    """From the Marunouchi North gate along the pavement east of the tracks to Yurakucho's gates."""
    spawns = [np.asarray(mark["spawn"][:2]) for mark in marks]
    along = substring(axis, *(axis.project(sh.Point(spawn)) for spawn in spawns)).offset_curve(-23.5).simplify(0.35)
    points = [
        spawns[0],
        # Places faces along the first segment. Approach the gates before turning onto the pavement.
        spawns[0] - 4 * np.asarray(rail.data["gates"][TOKYO]["out"]),
        *(p for p in along.coords if p[1] < TO_YURAKUCHO[0][1]),
        *TO_YURAKUCHO,
        spawns[1],
    ]
    points = np.round(points, 2)
    return {
        "name": "Yamanote Line · Tokyo → Yurakucho",
        "caption": "Walking distance from Tokyo",
        "points": points.ravel().tolist(),
        "stops": [
            {"id": marks[0]["id"], "label": "01", "metres": 0},
            {"id": marks[1]["id"], "label": "30", "metres": round(sh.LineString(points).length)},
        ],
    }


def beside_chuo(rail, deck):
    """The line with the stations of the Chuo Line that lie on its tiles, Kanda's and Tokyo's, and one deck under both."""
    along = sh.union_all([sh.box(*AREAS[part].bounds) for part in ("gaien", "iidabashi", "ochanomizu")])
    stations = [m for m in chuo.built() if not along.contains(sh.Point(m.x, m.z))]
    whole = dataclasses.replace(
        rail, monuments=[*rail.monuments, *stations], halls=rail.halls.union(chuo.plan().halls.difference(along))
    )
    return whole, deck.union(chuo.deck()).difference(sh.union_all([*rail.wells, *chuo.plan().wells]))


def yamanote_columns(axis, centres):
    """The columns under the line between its stations, of which Tokyo's tile takes its own."""
    viaduct = trains.scenic_line(np.asarray(axis.coords))
    spots = [viaduct.interpolate(d + 450) for d in range(-440, int(axis.length) + 450, 20)
             if min(abs(d - stop) for stop in centres) > 155]
    return [(sh.box(p.x - 0.6, p.y - 0.6, p.x + 0.6, p.y + 0.6), DECK_UNDER) for p in spots]


def chuo_columns(station):
    """The columns under the Chuo Line on its way into Tokyo Station."""
    line = sh.LineString(chuo.tracks()["down"])
    spots = [line.interpolate(d) for d in np.arange(line.project(station) - 155, 0, -20)]
    return [(sh.box(p.x - 0.6, p.y - 0.6, p.x + 0.6, p.y + 0.6), DECK_UNDER) for p in spots if tokyo.WINDOW.contains(p)]


def main():
    axis, rows, centres, tracks, mapped = trains.alignment()
    rail, deck = trains.plan(axis, rows, tracks, mapped)
    # those on the mapped areas' tiles are places of theirs (yamanote.py)
    marks = [trains.place(rail, TOKYO, "tokyo"), trains.place(rail, YURAKUCHO, "ginza")]
    route = walk_south(axis, rail, marks)
    walk = sh.LineString(np.reshape(route["points"], (-1, 2)))
    gate = project(np.array([mapped["Tokyo"]["access"]["point"]]))[0]
    north = sh.LineString([tokyo.point(-140, -85.5), gate, marks[0]["spawn"][:2]]).buffer(2)
    with_chuo, both = beside_chuo(rail, deck)
    corridor = sh.union_all([walk.buffer(2.5), rail.halls, both.buffer(1), north])
    columns = yamanote_columns(axis, centres) + chuo_columns(axis.interpolate(centres[TOKYO]))
    tokyo.build(corridor, with_chuo, both, columns, north, route)
    write_json(
        DEST / "line.json",
        {
            "attribution": "Platforms, entrances and tracks © OpenStreetMap contributors (ODbL 1.0, https://www.openstreetmap.org/copyright). Yamanote stations and alignment adapted from Mini Tokyo 3D © Akihiko Kusanagi (MIT), ODPT.",
            "landmarks": marks,
            "boards": [b for m in with_chuo.monuments for b in m.boards],
            "railway": {k: v for k, v in rail.data.items() if k not in ("train", "line", "rail")},
        },
    )


if __name__ == "__main__":
    main()

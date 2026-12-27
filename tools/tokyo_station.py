"""Marunouchi's red brick station. Stylised masonry and copper roofs on the PLATEAU plan."""

import math

import shapely as sh

from common import LIT, PLAIN, polygons, rings
from landmarks import uv1
from meshes import linear


def marunouchi(mesh, base, point, angle):
    brick = linear((174, 75, 49))
    stone = linear((236, 210, 172))
    slate = linear((57, 68, 77))
    metal = linear((115, 128, 126))
    glass = linear((40, 47, 53))
    plain, lit = uv1(PLAIN, "brick", 5), uv1(LIT, "windows", 5)
    # Open the centre door of the north dome through to the Marunouchi North entrance.
    passage = sh.Polygon([point(u, v) for u, v in [(-124, -87.8), (-54, -87.8), (-54, -83.2), (-124, -83.2)]])
    mesh.prism(rings(base)[0], 5, 17.5, brick, plain, bottom=True)
    solids = []
    for part in polygons(base.difference(passage)):
        mesh.prism(rings(part)[0], 0, 5, brick, plain)
        solids.append((part, 18))

    def pos(u, v, y):
        x, z = point(u, v)
        return x, y, z

    def box(u, v, y, depth, width, height, tint):
        mesh.box(pos(u, v, y), (depth, height, width), tint, -angle, plain, bottom=y > 0)

    def front(u, v, width, height):
        shape = sh.Polygon(
            [
                point(x, z)
                for x, z in [(u, v - width / 2), (u, v + width / 2), (-92, v + width / 2), (-92, v - width / 2)]
            ]
        )
        for part in polygons(shape.difference(passage)):
            solids.append((part, height))
            mesh.prism(rings(part)[0], 0, height, brick, plain)
        if shape.intersects(passage):
            box((u - 92) / 2, v, 5, -92 - u, 4.6, height - 5, brick)
        for y, thickness in [(0, 1), (5.6, 0.45), (11.3, 0.25), (16.5, 0.45), (height - 0.6, 0.6)]:
            if y == 0 and shape.intersects(passage):
                for side in (-1, 1):
                    box(u, v + side * 7.4, y, 1.1, 10, thickness, stone)
            else:
                box(u, v, y, 1.1, width + 0.8, thickness, stone)
        for side in (-1, 1):
            box(u, v + side * (width / 2 - 0.6), 0, 0.85, 1, height, stone)

    def window(u, v, y, w, h, arch=False, door=False):
        # The local +v edge runs right as seen from the plaza.
        def pane(d, bottom, half, top, tint, gain=0):
            shape = [(-half, bottom), (half, bottom)]
            if arch:
                shape += [
                    (half * math.cos(a * math.pi / 10), top - half + half * math.sin(a * math.pi / 10))
                    for a in range(11)
                ]
            else:
                shape += [(half, top), (-half, top)]
            mesh.face(
                [pos(u - d, v + t, k) for t, k in shape],
                tint,
                [(gain, k) for _, k in shape],
                [lit if gain else plain] * len(shape),
            )

        pane(0.12, y - 0.22, w / 2 + 0.22, y + h + 0.22, stone)
        pane(0.21, y, w / 2, y + h, glass)
        pane(
            0.3,
            y + 0.14,
            w / 2 - 0.15,
            y + h - 0.15,
            linear((246, 173, 94)) if door else linear((179, 149, 111)),
            0.95 if door else 0.44,
        )
        box(u - 0.39, v, y, 0.12, 0.13, h, glass)
        box(u - 0.4, v, y + h * 0.62, 0.14, w, 0.12, glass)

    # Recessed wings, central portico and octagonal halls, measured along the footprint.
    front(-109.6, 13.5, 162, 17.8)
    for side in (-1, 1):
        for i in range(13):
            v = 13.5 + side * (17 + i * 4.6)
            for y in (1.1, 6.8, 12.3):
                window(-109.6, v, y, 1.8, 3.35, arch=y < 2)
            if i % 3 == 0:
                box(-109.9, v + side * 2.25, 0, 0.65, 0.7, 17.6, brick)
                for y in (1, 5, 10.6, 16):
                    box(-110, v + side * 2.25, y, 0.75, 0.85, 0.55, stone)
    box(-97, 13.5, 17.8, 25, 170, 1.3, slate)
    box(-97, 13.5, 19, 19, 170, 2, slate)
    front(-115, 13.5, 28, 19)
    for i in range(-2, 3):
        v = 13.5 + i * 4.8
        window(-115, v, 0.24, 3.2, 5, True, True)
        window(-115, v, 7, 2.5, 4, True)
        window(-115, v, 12.4, 2.5, 3.3)
    for i in range(6):
        box(-115.4, 1.5 + i * 4.8, 0, 1, 0.85, 16.5, stone)
    box(-118, 13.5, 5.4, 7, 26, 0.65, slate)
    box(-118, 13.5, 6, 7.2, 26.3, 0.24, stone)

    # Hipped roof with a ridge cap.
    def course(y, half):
        return [pos(-102 + du * half, 13.5 + dv * half, y) for du, dv in [(-1, -1), (-1, 1), (1, 1), (1, -1)]]

    low, high = course(19, 14.6), course(27, 9)
    for i in range(4):
        mesh.face([low[i - 1], low[i], high[i], high[i - 1]], slate, uv1=[plain] * 4)
    box(-102, 13.5, 27, 18.4, 18.4, 0.6, metal)
    # Central pediment with a stone border.
    for u, w, y, h, tint in [(-116, 14.5, 18, 5, stone), (-116.1, 12, 18.5, 3.8, brick)]:
        mesh.face([pos(u, 13.5 - w, y), pos(u, 13.5 + w, y), pos(u, 13.5, y + h)], tint, uv1=[plain] * 3)

    def rib(v, a, r, y):
        return pos(-99 + r * math.cos(a), v + r * math.sin(a), y)

    for v in (-85.5, 112.5):
        front(-121, v, 24, 22)
        for i in (-1, 0, 1):
            for y in (0.25, 7.3, 14.4):
                if v < 0 and i == 0 and y < 1:
                    continue
                window(-121, v + i * 6.2, y, 4, 5, True, y < 1)
        for y, r, top, end, tint in [
            (18, 21, 22, 20, slate),
            (22, 20, 23, 20, stone),
            (23, 20, 27, 17, slate),
            (27, 17, 31, 13, slate),
            (31, 13, 33, 8, slate),
            (33, 8, 34, 4, metal),
            (34, 3, 36, 3, stone),
            (36, 4, 38, 0.35, slate),
        ]:
            mesh.tube(pos(-99, v, y), pos(-99, v, top), r, end, 24, tint, plain)
        for i in range(12):
            a = math.pi * i / 6
            for y, r, top, end in [(23, 20, 27, 17), (27, 17, 31, 13), (31, 13, 33, 8)]:
                mesh.tube(rib(v, a, r, y), rib(v, a, end, top), 0.21, 0.21, 5, metal, plain)
        for side in (-1, 1):
            box(-116, v + side * 10, 22, 5, 5, 3, brick)
            mesh.tube(pos(-116, v + side * 10, 25), pos(-116, v + side * 10, 31), 4.4, 0.6, 4, slate, plain)
    return solids


def yaesu(mesh, point):
    """The white sail of GranRoof running between the two GranTokyo towers."""
    plain = uv1(PLAIN, "granroof", 4)
    white, steel = linear((245, 243, 233)), linear((159, 166, 176))

    def pos(u, v, y):
        x, z = point(u, v)
        return x, y, z

    def edge_at(v):
        return 171 - 0.085 * (v + 10)

    def sail(i, v):
        f = i / 8
        return pos(132 + (edge_at(v) - 132) * f, v, 22 - 4 * f - 4 * math.sin(math.pi * f))

    columns = []
    for v in range(-10, 220, 10):
        edge = edge_at(v)
        at = edge - 14
        mesh.tube(pos(at, v, 0), pos(at, v, 12), 0.6, 0.45, 8, steel, plain)
        columns.append((sh.Point(point(at, v)).buffer(0.58, quad_segs=3), 12))
        mesh.tube(pos(at, v, 10), pos(edge, v, 18), 0.38, 0.15, 6, steel, plain)
        mesh.tube(pos(at, v, 10), pos(137, v, 22), 0.38, 0.2, 6, steel, plain)
        if v == -10:
            continue
        for t in range(8):
            corners = [sail(t, v - 10), sail(t, v), sail(t + 1, v), sail(t + 1, v - 10)]
            mesh.face(corners, white, uv1=[plain] * 4)
            mesh.face([(x, y - 0.16, z) for x, y, z in reversed(corners)], white, uv1=[plain] * 4)
        mesh.tube(pos(edge, v, 18), pos(edge_at(v - 10), v - 10, 18), 0.5, 0.5, 6, white, plain)
    return columns

"""The sights of Toshima and the western parts of Shinjuku, Shibuya and Shinagawa. See monuments_west_wards.py."""
import numpy as np

from drawing import Frame, Roof
from landmarks_asakusa import arcade
from landmarks_ueno import ameyoko_arch
from masonry import dome, hull, lathe, opening
from meshes import linear

WHITE, STONE, CONCRETE, DARK = (236, 235, 228), (168, 164, 156), (196, 194, 188), (58, 62, 68)
GLASS, PANE, LIGHT = (104, 150, 168), (46, 62, 78), (255, 217, 158)
CREAM, SAND, BRICK, COPPER = (228, 212, 178), (206, 186, 150), (150, 74, 56), (104, 148, 130)
TIMBER, SLATE, GOLD, STEEL = (84, 62, 46), (88, 96, 108), (218, 172, 70), (150, 158, 166)
RED, IVY = (196, 62, 48), (76, 116, 66)


def pane(f, outline, t, color, gain=0.0, court=False):
    """A flat shape of (s, y) points on a wall that looks away from the middle, or over it where a `court` lies there."""
    pts = [(s, y, t) for s, y in outline]
    f.face(pts if t > 0 or court else pts[::-1], color, gain)


def lit(i: int, row: int) -> tuple:
    return (LIGHT, 0.6) if (3 * i + 5 * row) % 7 in (0, 3) else (PANE, 0.0)


def rows(f, s0, s1, t, levels, step, width, height, arched=False, court=False):
    """Windows along a wall at t, at several heights."""
    count = max(1, round((s1 - s0) / step))
    for row, y in enumerate(levels):
        for i in range(count):
            s = s0 + (i + 0.5) * (s1 - s0) / count
            pane(f, opening(s, width / 2, y, y + height, arched), t, *lit(i, row), court=court)


def side_rows(f, t0, t1, s, levels, step, width, height):
    """The same on a wall that looks along s."""
    count = max(1, round((t1 - t0) / step))
    for row, y in enumerate(levels):
        for i in range(count):
            t = t0 + (i + 0.5) * (t1 - t0) / count
            a, b = (t + width / 2, t - width / 2) if s > 0 else (t - width / 2, t + width / 2)
            f.face([(s, y, a), (s, y, b), (s, y + height, b), (s, y + height, a)], *lit(i, row))


def chimney(mesh, spec):
    """A tapering stack on its own foundation, with red lamps near the top."""
    f = Frame.of(mesh, spec, "chimney")
    r, h = spec["half"][0], spec["height"]
    lathe(f, (0, 0), [(r, 0), (r, 5), (r * 0.86, 5.4), (r * 0.72, h), (r * 0.58, h), (r * 0.5, h - 1)], WHITE if h > 90 else CONCRETE)
    for y in (h * 0.5, h * 0.94):
        wall = np.interp(y, (5.4, h), (r * 0.86, r * 0.72))
        lathe(f, (0, 0), [(wall - 0.1, y), (wall + 0.5, y), (wall + 0.5, y + 0.8), (wall - 0.1, y + 0.8)], STEEL)
        for a in (0.4, 2.5, 4.6):
            s, t = (wall + 0.2) * np.cos(a), (wall + 0.2) * np.sin(a)
            f.tube((s, y + 0.8, t), (s, y + 1.5, t), 0.3, 0.2, RED, gain=1)


def surface(mesh, spec):
    """Level ground of several colours, side by side."""
    f = Frame(mesh, 0, 0, (1, 0), "surface")
    for face in spec["faces"]:
        mesh.flat(face["rings"], 0, linear(face["color"]), f.matte)


def rail(mesh, spec):
    """The white running rail of a racecourse."""
    for a, b in spec["runs"]:
        a, b = np.array(a), np.array(b)
        length = float(np.linalg.norm(b - a))
        f = Frame(mesh, *a, (b - a) / length, "rail")
        f.box(0, length, 1.0, 1.1, -0.08, 0.08, WHITE, matte=True)
        f.box(-0.05, 0.05, 0, 1.0, -0.05, 0.05, WHITE, matte=True)
        f.box(length / 2 - 0.05, length / 2 + 0.05, 0, 1.0, -0.05, 0.05, WHITE, matte=True)


def tram_stop(mesh, spec):
    """A short green roof on two posts over a bench, open to the tracks."""
    f = Frame.of(mesh, spec, "tram-stop")
    for s in (-2.9, 2.9):
        f.box(s - 0.07, s + 0.07, 0, 2.6, -0.92, -0.78, COPPER)
    f.box(-3, 3, 0.25, 2.4, -0.9, -0.82, GLASS)
    hull(f, (2.5, -3.4, 3.4, -1.1, 1.1), (2.72, -3.3, 3.3, -1.1, 1.0), COPPER)
    f.box(-3, 3, 2.42, 2.5, -0.1, 0.1, LIGHT, 0.9)
    f.box(-1.6, 1.6, 0.4, 0.48, -0.7, -0.3, TIMBER)
    for s in (-1.4, 1.4):
        f.box(s - 0.05, s + 0.05, 0, 0.4, -0.65, -0.35, DARK)


def tram(mesh, spec):
    """One of the single cars of the Arakawa Line."""
    f = Frame.of(mesh, spec, "tram")
    f.box(-5.9, 5.9, 0.15, 0.8, -1.0, 1.0, DARK)
    f.box(-6.4, 6.4, 0.8, 1.5, -1.15, 1.15, (206, 84, 112))
    f.box(-6.4, 6.4, 1.5, 3.3, -1.15, 1.15, WHITE)
    f.box(-6.1, 6.1, 3.3, 3.55, -1.0, 1.0, STEEL)
    for t in (-1.16, 1.16):
        for s in np.arange(-5, 5.1, 2):
            door = s in (-5, 1)
            pane(f, [(s - 0.7, 1.0 if door else 1.75), (s + 0.7, 1.0 if door else 1.75), (s + 0.7, 2.95), (s - 0.7, 2.95)], t, LIGHT, 0.5)
    for s in (-6.41, 6.41):
        a, b = (0.9, -0.9) if s > 0 else (-0.9, 0.9)
        f.face([(s, 1.7, a), (s, 1.7, b), (s, 2.9, b), (s, 2.9, a)], PANE)
        f.face([(s, 1.0, a * 0.8), (s, 1.0, a * 0.5), (s, 1.25, a * 0.5), (s, 1.25, a * 0.8)], LIGHT, 1)
        f.face([(s, 1.0, b * 0.5), (s, 1.0, b * 0.8), (s, 1.25, b * 0.8), (s, 1.25, b * 0.5)], LIGHT, 1)
    f.beam([(-1, 3.55, 0), (0, 4.3, 0), (-1, 5.0, 0)], 0.1, 0.1, DARK)
    f.box(-1.2, -0.8, 5.0, 5.08, -0.8, 0.8, DARK)


def cottage(mesh, spec):
    """A small wooden house or studio under a pitched roof."""
    f = Frame.of(mesh, spec, "cottage")
    w, d = spec["half"]
    wall, trim, roof, storeys = spec["wall"], spec["trim"], spec["roof"], spec["storeys"]
    eave = spec["height"] * (0.74 if storeys > 1 else 0.62)
    f.box(-w, w, 0, 0.5, -d, d, STONE, matte=True)
    f.box(-w, w, 0.5, eave, -d, d, wall, matte=True)
    if spec["boards"]:
        for y in np.arange(0.9, eave - 0.2, 0.45):
            for a, b, c, e in ((-w, w, d, d + 0.05), (-w, w, -d - 0.05, -d), (w, w + 0.05, -d, d), (-w - 0.05, -w, -d, d)):
                f.box(a, b, y, y + 0.06, c, e, trim if storeys == 1 else STONE, matte=True)
    levels = [1.1 + i * (eave - 0.6) / storeys for i in range(storeys)]
    for t in (-d - 0.07, d + 0.07):
        rows(f, -w + 0.6, w - 0.6, t, levels, 2.6, 1.3, 1.5)
    for s in (-w - 0.07, w + 0.07):
        side_rows(f, -d + 0.6, d - 0.6, s, levels, 2.8, 1.2, 1.5)
    for s in (-w, w):
        for t in (-d, d):
            f.box(s - 0.12, s + 0.12, 0.5, eave, t - 0.12, t + 0.12, trim, matte=True)
    f.box(-0.75, 0.75, 0, 2.3, d, d + 0.14, trim, matte=True)
    f.box(-1.1, 1.1, 2.5, 2.62, d, d + 1.0, roof, matte=True)
    if spec["roof"][0] > 120:  # the studios have a great north window
        f.box(-w * 0.45, w * 0.45, 0.9, eave - 0.2, -d - 0.16, -d - 0.05, GLASS)
    Roof(f, -w, w, -d, d, eave, spec["height"], over=0.7, lift=0, hip=0, sweep=1).build(roof, DARK, trim, plaster=wall)


def atrium(mesh, spec):
    """The sloping glass hall at the front of the Metropolitan Theatre."""
    f = Frame.of(mesh, spec, "atrium")
    w, d = spec["half"]
    low, high = 5, spec["height"]
    f.box(-w, w, 0, low, -d, d, GLASS)
    f.face([(-w, low, d), (w, low, d), (w, high, -d), (-w, high, -d)], GLASS)
    f.face([(w, low, -d), (-w, low, -d), (-w, high, -d), (w, high, -d)], GLASS)
    for s, turned in ((w, False), (-w, True)):
        side = [(s, low, d), (s, low, -d), (s, high, -d)]
        f.face(side[::-1] if turned else side, GLASS)
    for s in np.linspace(-w, w, 13):
        f.beam([(s, low, d), (s, high, -d)], 0.3, 0.35, WHITE, matte=True)
        f.box(s - 0.12, s + 0.12, 0, low, d, d + 0.12, WHITE)
    for q in np.linspace(0, 1, 8):
        y, t = low + (high - low) * q, d - 2 * d * q
        f.box(-w, w, y, y + 0.3, t - 0.15, t + 0.15, WHITE)
    f.box(-6, 6, 0.05, 3.2, d, d + 0.06, LIGHT, 0.5)
    f.box(-8, 8, 3.3, 3.7, d, d + 2.6, STEEL)


def globe_ring(mesh, spec):
    """Five white rings that seem to float over the circular plaza, and its open-air stage."""
    f = Frame.of(mesh, spec, "globe-ring")
    mark = np.linspace(0, 2 * np.pi, 49)
    for i in range(5):
        r, turn = 17.6 + 0.75 * i, i * 1.25
        f.beam([(r * np.cos(a), 8.2 + 0.55 * i + 1.1 * np.sin(a + turn), r * np.sin(a)) for a in mark], 0.5, 0.35, WHITE, 0.35)
    for a in np.radians(np.arange(0, 360, 36) + 18):
        top = (19 * np.cos(a), 7.4, 19 * np.sin(a))
        f.tube((top[0], 0, top[2]), top, 0.2, 0.14, WHITE)
        for i in range(5):
            r = 17.6 + 0.75 * i
            f.tube(top, (r * np.cos(a), 8.2 + 0.55 * i + 1.1 * np.sin(a + i * 1.25), r * np.sin(a)), 0.07, 0.05, WHITE, 4)
    f.box(-10, 10, 0, 0.9, -27.5, -20.5, STONE)
    f.box(-10, 10, 0.9, 7.4, -27.5, -26.6, DARK)
    f.box(-8, 8, 1.8, 6.6, -26.6, -26.5, (88, 156, 206), 0.8)
    f.box(-10.3, 10.3, 7.4, 8, -27.6, -20.4, WHITE)
    for s in (-9.7, 9.7):
        f.box(s - 0.25, s + 0.25, 0.9, 7.4, -21, -20.5, WHITE)


def myonichikan(mesh, spec):
    """Frank Lloyd Wright's school: low wings round a lawn, and the tall windows of the hall between them."""
    f = Frame.of(mesh, spec, "myonichikan")
    roof, trim = (112, 142, 128), (122, 92, 64)
    parts = [(-27, 27, -19, -10, 3.2, 5.2), (17, 27, -10, 22, 3.2, 5.2), (-27, -17, -10, 22, 3.2, 5.2), (-9, 9, -23, -8, 5, 7.2)]
    for s0, s1, t0, t1, eave, ridge in parts:
        f.box(s0, s1, 0, 0.55, t0, t1, (154, 146, 128), matte=True)
        f.box(s0, s1, 0.55, eave, t0, t1, CREAM, matte=True)
        Roof(f, s0, s1, t0, t1, eave, ridge, over=1.3, lift=0, hip=0.9, sweep=1).build(roof, trim, trim)
        f.box(s0 - 0.06, s1 + 0.06, eave - 0.5, eave - 0.3, t0 - 0.06, t1 + 0.06, trim, matte=True)
    for s in np.linspace(-6.4, 6.4, 5):
        # Each tall window rises to a point between slanting bars.
        pane(f, [(s - 1.2, 0.8), (s + 1.2, 0.8), (s + 1.2, 3.7), (s, 4.6), (s - 1.2, 3.7)], -7.93, LIGHT, 0.45, court=True)
        for a, b in (((s - 1.2, 0.8), (s - 1.2, 3.7)), ((s + 1.2, 0.8), (s + 1.2, 3.7)), ((s - 1.2, 3.7), (s, 4.6)), ((s, 4.6), (s + 1.2, 3.7)),
                     ((s, 0.8), (s, 4.6)), ((s - 1.2, 2.2), (s, 3.3)), ((s, 3.3), (s + 1.2, 2.2))):
            f.tube((a[0], a[1], -7.9), (b[0], b[1], -7.9), 0.07, 0.07, trim, 4, matte=True)
    for k in (-1, 1):
        rows(f, *sorted((k * 10, k * 16.6)), -9.93, [0.9], 1.6, 1.0, 1.7, court=True)
        s = k * 16.93
        for i, t in enumerate(np.arange(-8, 21, 2.2)):
            a, b = (t - 0.6, t + 0.6) if k > 0 else (t + 0.6, t - 0.6)
            f.face([(s, 0.9, a), (s, 0.9, b), (s, 2.6, b), (s, 2.6, a)], *lit(i, 1))
        rows(f, *sorted((k * 17.6, k * 26.4)), 22.07, [0.9], 2.2, 1.2, 1.7)


def morris_hall(mesh, spec):
    """Rikkyo's brick hall of 1918: two towers beside an open gateway, with ivy on the walls."""
    f = Frame.of(mesh, spec, "morris-hall")
    w, d = spec["half"]
    for k in (-1, 1):
        a, b = sorted((k * 2.4, k * w))
        f.box(a, b, 0, 9.4, -d, d, BRICK, matte=True)
        Roof(f, *sorted((k * 7.2, k * w)), -d, d, 9.4, 13.4, over=0.5, lift=0, hip=0, sweep=1).build(SLATE, DARK, STONE, plaster=BRICK)
        p, q = sorted((k * 2.4, k * 7.2))
        for t0, t1 in ((d - 4.4, d + 0.1), (-d - 0.1, 4.4 - d)):
            f.box(p, q, 9.4, 15, t0, t1, BRICK, matte=True)
            f.box(p - 0.15, q + 0.15, 15, 15.4, t0 - 0.15, t1 + 0.15, STONE, matte=True)
            for s in np.linspace(p + 0.35, q - 0.35, 4):
                for t in (t0 + 0.25, t1 - 0.25):
                    f.box(s - 0.35, s + 0.35, 15.4, 16.1, t - 0.25, t + 0.25, STONE, matte=True)
        for t in (-d - 0.13, d + 0.13):
            rows(f, *sorted((k * 8, k * (w - 1))), t, [1.2, 5.2], 3.3, 1.5, 2.4, arched=True)
            pane(f, opening(k * 4.8, 0.7, 10.6, 13.4, True), t, PANE)
            for i, s in enumerate(np.arange(9.6, w, 3.3)):
                if i % 3 != 1:
                    f.box(k * s - 0.75, k * s + 0.75, 0, 6.5 + (i * 7) % 3, *sorted((t * 1.001, np.sign(t) * (d + 0.02))), IVY, matte=True)
    f.box(-2.4, 2.4, 4.6, 11.5, -d, d, BRICK, matte=True)
    for t in (-d - 0.05, d + 0.05):
        pane(f, opening(0, 1.3, 6, 9.6, True), t, LIGHT, 0.5)
        f.box(-2.5, 2.5, 11.5, 11.9, *sorted((t, t * 0.9)), STONE, matte=True)
        for k in (-1, 1):
            f.box(*sorted((k * 2.3, k * 2.9)), 0, 4.9, *sorted((t, t * 1.03)), STONE, matte=True)


def sunshine60(mesh, spec):
    """Sixty storeys between white piers, the tallest building of Asia in 1978."""
    f = Frame.of(mesh, spec, "sunshine60")
    w, d = spec["half"]
    h = spec["height"]
    f.box(-w, w, 0, h - 6, -d, d, PANE)
    for i, y in enumerate(np.arange(4, h - 8, 4)):
        for a, b, c, e in ((-w, w, d, d + 0.12), (-w, w, -d - 0.12, -d), (w, w + 0.12, -d, d), (-w - 0.12, -w, -d, d)):
            f.box(a, b, y, y + 1.3, c, e, CONCRETE, matte=True)
        if i % 2:
            for k in range(4):
                s = -w + 4 + ((i * 17 + k * 23) % 64)
                f.box(s, s + 4, y + 1.4, y + 3.4, -d - 0.1, d + 0.1, LIGHT, 0.5)
    for s in np.linspace(-w, w, 21):
        for t in (-d - 0.3, d + 0.3):
            f.box(s - 0.5, s + 0.5, 0, h - 6, t - 0.3, t + 0.3, WHITE, matte=True)
    for t in np.linspace(-d, d, 12):
        for s in (-w - 0.3, w + 0.3):
            f.box(s - 0.3, s + 0.3, 0, h - 6, t - 0.5, t + 0.5, WHITE, matte=True)
    f.box(-w - 0.7, w + 0.7, h - 6, h - 2, -d - 0.7, d + 0.7, WHITE, matte=True)
    f.box(-w * 0.8, w * 0.8, h - 2, h, -d * 0.6, d * 0.6, STEEL)


def okuma(mesh, spec):
    """The auditorium of Waseda University, with its clock tower of 125 shaku to one side."""
    f = Frame.of(mesh, spec, "okuma")
    tile, trim = (186, 158, 122), (216, 200, 170)
    f.box(-23.8, 15, 0, 17, -18.6, 13, tile, matte=True)
    f.box(-24, 15.2, 17, 17.8, -18.8, 13.2, trim, matte=True)
    f.box(-20, 11, 17.8, 20, -15, 9, SLATE, matte=True)
    for s in (-17, -10.4, -3.8):
        pane(f, opening(s, 2.6, 0.1, 6.4, True), 13.06, PANE)
        pane(f, opening(s, 1.7, 0.1, 4.6, True), 13.1, LIGHT, 0.5)
        pane(f, opening(s, 1.9, 8.4, 15, True), 13.06, *lit(int(s), 1))
        for k in (-0.65, 0.65):
            f.box(s + k - 0.1, s + k + 0.1, 8.4, 13.6, 13.05, 13.25, trim, matte=True)
    for s in (-21, -13.7, -7.1, -0.5, 6.5):
        f.box(s - 0.5, s + 0.5, 0, 18.8, 13, 13.8, trim, matte=True)
    rows(f, 1, 14, 13.06, [2, 7, 12], 3, 1.5, 2.6, arched=True)
    side_rows(f, -17, 12, -23.87, [2, 7, 12], 4, 1.8, 3)
    f.box(15, 23, 0, 32, 9, 17, tile, matte=True)
    for s in (15, 23):
        for t in (9, 17):
            f.box(s - 0.6, s + 0.6, 0, 34.5, t - 0.6, t + 0.6, trim, matte=True)
            f.tube((s, 34.5, t), (s, 36.6, t), 0.55, 0.05, trim, 4, matte=True)
    f.box(14.6, 23.4, 32, 33, 8.6, 17.4, trim, matte=True)
    hull(f, (33, 16, 22, 10, 16), (37.7, 18.2, 19.8, 12.2, 13.8), SLATE)
    for y, half, top in ((3, 1.3, 9), (23.5, 0.8, 30)):
        pane(f, opening(19, half, y, top, True), 17.07, PANE)
        for s in ((16.6, 21.4) if y > 20 else ()):
            pane(f, opening(s, half, y, top, True), 17.07, PANE)
    turn = np.linspace(0, 2 * np.pi, 21)[:-1]
    for r, off, color, gain in ((2, 0.1, trim, 0), (1.7, 0.16, LIGHT, 0.7)):
        pane(f, [(19 + r * np.cos(a), 19.4 + r * np.sin(a)) for a in turn], 17 + off, color, gain)
        f.face([(23 + off, 19.4 + r * np.sin(a), 13 - r * np.cos(a)) for a in turn], color, gain)
    for end in ((19, 20.8), (20, 19.9)):
        f.tube((19, 19.4, 17.2), (*end, 17.2), 0.08, 0.05, DARK, 4)


def theatre_museum(mesh, spec):
    """Shakespeare's Fortune Playhouse in half timber: a stage between two gabled wings."""
    f = Frame.of(mesh, spec, "theatre-museum")
    plaster = (232, 224, 204)
    parts = [(-13.6, 13.6, -9.8, 1, 10.5, 16), (-13.6, -6.4, 0, 9.8, 10.5, 15), (6.4, 13.6, 0, 9.8, 10.5, 15)]
    for s0, s1, t0, t1, eave, ridge in parts:
        f.box(s0, s1, 0, 3.6, t0, t1, (176, 160, 138), matte=True)
        f.box(s0, s1, 3.6, eave, t0, t1, plaster, matte=True)
        Roof(f, s0, s1, t0, t1, eave, ridge, over=0.6, lift=0, hip=0, sweep=1).build((126, 82, 62), TIMBER, TIMBER, plaster=plaster)
    for s0, s1, t in ((-13.6, -6.4, 9.8), (6.4, 13.6, 9.8), (-6.4, 6.4, 1)):
        for y in (3.6, 6.9, 10.1):
            f.box(s0, s1, y, y + 0.3, t, t + 0.14, TIMBER, matte=True)
        for s in np.linspace(s0 + 0.15, s1 - 0.15, 7):
            f.box(s - 0.13, s + 0.13, 3.6, 10.3, t, t + 0.12, TIMBER, matte=True)
        rows(f, s0 + 0.6, s1 - 0.6, t + 0.15, [0.8, 4.4, 7.6], 2.2, 1.2, 1.8)
    f.box(-5, 5, 0, 1, 1, 4.4, STONE)
    for s in (-4.6, 4.6):
        f.box(s - 0.2, s + 0.2, 1, 4.6, 4, 4.4, TIMBER, matte=True)
    hull(f, (4.6, -5.4, 5.4, 1, 4.9), (6.2, -5, 5, 1, 1.6), (126, 82, 62))


def kusama(mesh, spec):
    """The slim white museum with rounded corners and tall windows, and dots in its entrance."""
    f = Frame.of(mesh, spec, "kusama")
    w, d = spec["half"]
    h, r = spec["height"], 1.8
    turn = np.linspace(0, np.pi / 2, 5)
    ring = [(sx * (w - r) + r * np.cos(a + q), sz * (d - r) + r * np.sin(a + q))
            for sx, sz, q in ((1, 1, 0), (-1, 1, np.pi / 2), (-1, -1, np.pi), (1, -1, 1.5 * np.pi)) for a in turn]
    f.prism(ring, 0, h, WHITE, matte=True)
    for row, y in enumerate(np.arange(5.5, h - 4, 5.6)):
        for s in (-2.6, 2.6):
            pane(f, opening(s, 1.9, y, y + 4, False), d + 0.05, *lit(int(s), row))
        for s in (-w - 0.05, w + 0.05):
            a, b = (1.9, -1.9) if s > 0 else (-1.9, 1.9)
            f.face([(s, y, a), (s, y, b), (s, y + 4, b), (s, y + 4, a)], *lit(row, 2))
    pane(f, opening(0, 4.2, 0.1, 3.6, False), d + 0.05, LIGHT, 0.6)
    spot = np.linspace(0, 2 * np.pi, 13)[:-1]
    for s, y, size in ((-3.4, 2.8, 0.42), (-2.3, 1.5, 0.6), (-0.8, 2.7, 0.5), (0.5, 1.2, 0.36), (1.6, 2.5, 0.62), (3.2, 1.6, 0.5)):
        pane(f, [(s + size * np.cos(a), y + size * np.sin(a)) for a in spot], d + 0.09, RED)


def akagi(mesh, spec):
    """Kengo Kuma's sanctuary: glass walls behind cedar louvres, under a plain wide roof."""
    f = Frame.of(mesh, spec, "akagi")
    w, d = spec["half"]
    cedar = (182, 134, 86)
    f.box(-w, w, 0, 0.9, -d, d, STONE)
    f.box(-w + 1, w - 1, 0.9, 6, -d + 1, d - 2.4, GLASS)
    f.box(-w + 2, w - 2, 1, 5.4, d - 2.44, d - 2.36, LIGHT, 0.45)
    for t in np.arange(-d + 1, d - 2, 0.9):
        for s in (-w + 0.9, w - 0.9):
            f.box(s - 0.12, s + 0.12, 0.9, 6, t - 0.1, t + 0.1, cedar, matte=True)
    for s in np.linspace(-w + 0.7, w - 0.7, 7):
        f.box(s - 0.16, s + 0.16, 0.9, 6.2, d - 0.9, d - 0.58, cedar, matte=True)
    for i in range(4):
        f.box(-3.4, 3.4, 0, 0.9 - 0.22 * i, d + 0.34 * i, d + 0.34 * (i + 1), STONE)
    Roof(f, -w, w, -d, d, 6.2, spec["height"], over=1.3, lift=0, hip=0, sweep=1).build(SLATE, DARK, cedar, plaster=cedar)
    for t in np.arange(-d + 1, d, 1.5):
        f.box(-w - 0.9, w + 0.9, 6.0, 6.2, t, t + 0.25, cedar, matte=True)


def letterpress(mesh, spec):
    """The printing works of 1926, with its clock over the door."""
    f = Frame.of(mesh, spec, "letterpress")
    w, d = spec["half"]
    f.box(-w, w, 0, 10.4, -d, d, CREAM, matte=True)
    f.box(-w - 0.3, w + 0.3, 10.4, 10.9, -d - 0.3, d + 0.3, STONE, matte=True)
    f.box(-2.4, 2.4, 10.9, 14.2, d - 4.6, d + 0.2, CREAM, matte=True)
    hull(f, (14.2, -2.8, 2.8, d - 5, d + 0.6), (16, -0.2, 0.2, d - 2.4, d - 2), COPPER)
    for y in (3.5, 7):
        f.box(-w - 0.1, w + 0.1, y, y + 0.22, -d - 0.1, d + 0.1, STONE, matte=True)
    rows(f, -w + 0.3, w - 0.3, d + 0.06, [0.9, 4.6, 7.8], 2.9, 1.7, 2)
    for s in (-w - 0.06, w + 0.06):
        side_rows(f, -d + 0.5, d - 0.5, s, [0.9, 4.6, 7.8], 3, 1.7, 2)
    f.box(-1.2, 1.2, 0, 2.9, d, d + 0.18, TIMBER, matte=True)
    f.box(-1.8, 1.8, 3, 3.2, d, d + 1.2, COPPER)
    turn = np.linspace(0, 2 * np.pi, 21)[:-1]
    for r, off, color, gain in ((1.2, 0.27, DARK, 0), (1.05, 0.31, LIGHT, 0.7)):
        pane(f, [(r * np.cos(a), 12.5 + r * np.sin(a)) for a in turn], d + off, color, gain)
    for end in ((0, 13.35), (0.55, 12.9)):
        f.tube((0, 12.5, d + 0.36), (*end, d + 0.36), 0.05, 0.03, DARK, 4)


def mast(mesh, spec):
    """The red and white communications mast on the roof of the Ministry of Defense."""
    f = Frame.of(mesh, spec, "mast")
    levels = np.linspace(55, 190, 16)
    half = lambda y: 7.5 - 5.6 * (y - 55) / 135
    for i, (y0, y1) in enumerate(zip(levels, levels[1:])):
        color = RED if i // 2 % 2 == 0 else WHITE
        a, b = half(y0), half(y1)
        corner = ((-1, -1), (1, -1), (1, 1), (-1, 1))
        for (s0, t0), (s1, t1) in zip(corner, corner[1:] + corner[:1]):
            f.tube((s0 * a, y0, t0 * a), (s0 * b, y1, t0 * b), 0.4, 0.36, color, 5, matte=True, caps=False)
            f.tube((s0 * b, y1, t0 * b), (s1 * b, y1, t1 * b), 0.2, 0.2, color, 4, matte=True, caps=False)
            f.tube((s0 * a, y0, t0 * a), (s1 * b, y1, t1 * b), 0.17, 0.17, color, 4, matte=True, caps=False)
        if i in (7, 10, 13):
            f.box(-b - 2, b + 2, y1, y1 + 0.5, -b - 2, b + 2, STEEL)
            for s, t in corner:
                f.tube((s * (b + 1.6), y1 + 2, t * (b + 1)), (s * (b + 1.6), y1 + 2, t * (b + 1.9)), 1.3, 1.5, WHITE, 10)
    f.tube((0, 190, 0), (0, 211, 0), 0.7, 0.25, WHITE, 6)
    f.box(-2.1, 2.1, 189.8, 190.2, -2.1, 2.1, STEEL)
    for y in (127.5, 190, 210):
        f.box(-0.5, 0.5, y, y + 0.9, -0.5, 0.5, RED, 1)


def ogasawara(mesh, spec):
    """The Spanish house of Count Ogasawara, 1927: cream walls, green tiles and the iron vines over its door."""
    f = Frame.of(mesh, spec, "ogasawara")
    w, d = spec["half"]
    eave = 7.2
    f.box(-w, w, 0, 0.7, -d, d, STONE, matte=True)
    f.box(-w, w, 0.7, eave, -d, d, CREAM, matte=True)
    Roof(f, -w, w, -d, d, eave, spec["height"] + 0.6, over=0.8, lift=0, hip=0.9, sweep=1).build((92, 132, 108), TIMBER, TIMBER)
    for t in (-d - 0.06, d + 0.06):
        rows(f, -w + 1, -3, t, [1.2], 3.2, 1.6, 2.3, arched=True)
        rows(f, 3, w - 1, t, [1.2], 3.2, 1.6, 2.3, arched=True)
        rows(f, -w + 1, w - 1, t, [4.6], 3.4, 1.3, 1.7)
    for s in (-w - 0.06, w + 0.06):
        side_rows(f, -d + 1, d - 1, s, [1.2, 4.6], 3.4, 1.4, 2)
    pane(f, opening(0, 1.5, 0.1, 3.4, True), d + 0.08, TIMBER)
    f.box(-2.6, 2.6, 3.7, 3.85, d, d + 2.4, DARK)
    for i, s in enumerate(np.linspace(-2.4, 2.4, 9)):
        f.tube((s, 3.45, d + 2.3), (s, 3.7, d + 2.3), 0.05, 0.16, COPPER if i % 2 else GOLD, 6)
    for s in (-2.5, 2.5):
        f.tube((s, 3.8, d + 2.3), (s, 5.6, d + 0.05), 0.04, 0.04, DARK, 4)


def camii(mesh, spec):
    """The Ottoman mosque of Yoyogi-Uehara: one great dome, half domes round it, and a pencil minaret."""
    f = Frame.of(mesh, spec, "camii")
    lead = (132, 148, 156)
    f.box(-16.2, 16.2, 0, 7, -11, 9, WHITE, matte=True)
    f.box(-16.5, 16.5, 7, 7.5, -11.3, 9.3, STONE, matte=True)
    f.box(-1.5, 15.5, 7.5, 12, -9.5, 7.5, WHITE, matte=True)
    f.box(-1.8, 15.8, 12, 12.4, -9.8, 7.8, STONE, matte=True)
    for s, t in ((7, 4.6), (7, -6.6), (1.4, -1), (12.6, -1)):
        lathe(f, (s, t), dome(3.4, 12.4, 3.2), lead)
    lathe(f, (7, -1), [(6.6, 12.4), (6.6, 16.2), (6.9, 16.2), (6.9, 16.6), (6.3, 16.6)], WHITE, 20)
    lathe(f, (7, -1), dome(6.5, 16.6, 6), lead, 24)
    for a in np.arange(20) * np.pi / 10:
        s, t = 7 + 6.63 * np.cos(a), -1 + 6.63 * np.sin(a)
        f.tube((s, 13.2, t), (s, 15.4, t), 0.3, 0.3, LIGHT, 6, gain=0.5)
    f.tube((7, 22.4, -1), (7, 24.6, -1), 0.14, 0.04, GOLD, 6)
    # the porch: five pointed arches on round columns
    for s in range(0, 16, 3):
        f.tube((s, 0, 10.4), (s, 4, 10.4), 0.3, 0.3, WHITE, 10)
        f.box(s - 0.45, s + 0.45, 4, 4.4, 9.95, 10.85, STONE, matte=True)
    for s in np.arange(1.5, 15, 3):
        f.tube((s - 1.5, 4.4, 10.4), (s, 5.7, 10.4), 0.16, 0.16, STONE, 4, matte=True)
        f.tube((s, 5.7, 10.4), (s + 1.5, 4.4, 10.4), 0.16, 0.16, STONE, 4, matte=True)
        lathe(f, (s, 9.9), dome(1.3, 6.6, 0.9, steps=4), lead, 12)
        pane(f, [(s - 0.9, 0.1), (s + 0.9, 0.1), (s + 0.9, 3), (s, 4.1), (s - 0.9, 3)], 9.06, TIMBER if s == 7.5 else PANE)
    f.box(-0.6, 15.6, 5.9, 6.6, 9, 11, WHITE, matte=True)
    for s in (-13, -10, -7):
        for y in (1, 4.2):
            pane(f, [(s - 0.7, y), (s + 0.7, y), (s + 0.7, y + 1.5), (s, y + 2.2), (s - 0.7, y + 1.5)], 9.06, *lit(s, int(y)))
    lathe(f, (-3.5, 10), [(1.5, 0), (1.5, 8), (1.1, 10), (1.1, 26), (1.9, 27), (1.9, 28.2), (1, 28.2), (1, 35), (1.3, 35.2), (0.05, 41)],
          [WHITE, CONCRETE], 12)
    f.tube((-3.5, 41, 10), (-3.5, 42.6, 10), 0.1, 0.03, GOLD, 5)


def t_site(mesh, spec):
    """One of the three book houses behind a lattice of interlocking Ts."""
    f = Frame.of(mesh, spec, "t-site")
    w, d = spec["half"]
    h = spec["height"]
    f.box(-w, w, 0, h, -d, d, CONCRETE, matte=True)
    f.box(-w + 0.8, w - 0.8, 0.1, 3.8, d, d + 0.05, LIGHT, 0.5)
    f.box(-w, w, h, h + 0.3, -d, d, WHITE, matte=True)
    step = 2.4
    for row, y in enumerate(np.arange(4.3, h - 1.2, 1.7)):
        for side in (-1, 1):
            t = side * (d + 0.14)
            for s in np.arange(-w + 1.2 + (row % 2) * step / 2, w - 0.6, step):
                f.box(s - 1.0, s + 1.0, y + 1.1, y + 1.45, t - 0.14, t + 0.14, WHITE, matte=True)
                f.box(s - 0.17, s + 0.17, y, y + 1.1, t - 0.14, t + 0.14, WHITE, matte=True)
            s = side * (w + 0.14)
            for t in np.arange(-d + 1.2 + (row % 2) * step / 2, d - 0.6, step):
                f.box(s - 0.14, s + 0.14, y + 1.1, y + 1.45, t - 1.0, t + 1.0, WHITE, matte=True)
                f.box(s - 0.14, s + 0.14, y, y + 1.1, t - 0.17, t + 0.17, WHITE, matte=True)
    for s in (-w - 0.06, w + 0.06):
        side_rows(f, -d + 1, d - 1, s, [0.6], 4, 3.2, 2.8)


def chateau(mesh, spec):
    """The restaurant in the shape of a French château at the end of Yebisu Garden Place."""
    f = Frame.of(mesh, spec, "chateau")
    w, d = spec["half"]
    ochre = (222, 192, 138)
    f.box(-w, w, 0, 1, -d, d, STONE, matte=True)
    f.box(-w, w, 1, 10.6, -d, d, ochre, matte=True)
    f.box(-w - 0.3, w + 0.3, 10.6, 11.1, -d - 0.3, d + 0.3, WHITE, matte=True)
    hull(f, (11.1, -w, w, -d, d), (15.6, -w + 2, w - 2, -d + 2, d - 2), SLATE)
    for k in (-1, 1):
        a, b = sorted((k * (w - 6), k * (w + 0.4)))
        f.box(a, b, 0, 11.1, -d - 0.4, d + 0.4, ochre, matte=True)
        f.box(a - 0.25, b + 0.25, 11.1, 11.5, -d - 0.65, d + 0.65, WHITE, matte=True)
        hull(f, (11.5, a, b, -d - 0.4, d + 0.4), (18.8, a + 2.3, b - 2.3, -d + 5.5, d - 5.5), SLATE)
        for t in (-d - 0.46, d + 0.46):
            rows(f, a + 0.5, b - 0.5, t, [2, 6.6], 2.7, 1.3, 2.9, arched=True)
            pane(f, opening((a + b) / 2, 0.8, 11.7, 14, True), t * 0.985, LIGHT, 0.5)
    for t in (-d - 0.07, d + 0.07):
        rows(f, -w + 6.6, w - 6.6, t, [2, 6.6], 2.9, 1.5, 2.9, arched=True)
        f.box(-w + 6.2, w - 6.2, 5.6, 5.85, *sorted((t, t * 0.98)), WHITE, matte=True)
    for s in np.linspace(-w + 8, w - 8, 4):
        f.box(s - 0.8, s + 0.8, 11.1, 13.4, d - 1.6, d - 0.1, ochre, matte=True)
        pane(f, opening(s, 0.5, 11.5, 13.1, True), d - 0.05, LIGHT, 0.5)
    for s in (-5, 5):
        f.box(s - 0.5, s + 0.5, 14.5, 18, -0.5, 0.5, BRICK, matte=True)


def vault(mesh, spec):
    """The great glass arch over the sunken plaza of Yebisu Garden Place."""
    f = Frame.of(mesh, spec, "vault")
    # Frame.of has its s axis along the span when `facing` is across it.
    w, d = spec["half"]
    h = spec["height"]
    turn = np.linspace(0, np.pi, 17)
    curve = [(-w * np.cos(a), 1.5 + (h - 1.5) * np.sin(a) ** 0.8) for a in turn]
    for (s0, y0), (s1, y1) in zip(curve, curve[1:]):
        quad = [(s0, y0, d), (s1, y1, d), (s1, y1, -d), (s0, y0, -d)]
        f.face(quad, GLASS)
        f.face([(s, y - 0.06, t) for s, y, t in quad[::-1]], (168, 196, 204))
    for t in np.linspace(-d, d, 7):
        f.beam([(s, y, t) for s, y in curve], 0.45, 0.5, WHITE, matte=True)
    for s, y in curve[1:-1:2]:
        f.box(s - 0.14, s + 0.14, y - 0.3, y, -d, d, WHITE, matte=True)
    for s in (-w + 0.6, w - 0.6):
        f.box(s - 0.5, s + 0.5, 0, 5, -16, 16, CREAM, matte=True)


def monument_stone(mesh, spec):
    """A tall dressed stone on two steps, with an inscription."""
    f = Frame.of(mesh, spec, "monument-stone")
    f.box(-2, 2, 0, 0.35, -2, 2, STONE)
    f.box(-1.4, 1.4, 0.35, 0.8, -1.1, 1.1, DARK)
    hull(f, (0.8, -1.05, 1.05, -0.35, 0.35), (3.7, -0.85, 0.85, -0.28, 0.28), (118, 122, 122))
    for s in (-0.45, 0, 0.45):
        for y in np.arange(1.4, 3.2, 0.36):
            f.box(s - 0.1, s + 0.1, y, y + 0.22, 0.3, 0.36, WHITE)


BUILDERS = {model.__name__: model for model in
            (chimney, surface, rail, tram_stop, tram, cottage, atrium, globe_ring, myonichikan, morris_hall, sunshine60, okuma, theatre_museum,
             kusama, akagi, letterpress, mast, ogasawara, camii, t_site, chateau, vault, monument_stone, arcade, ameyoko_arch)}

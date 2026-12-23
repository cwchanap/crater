"""Small hand-made street props. Every model faces +Z, origin at its base."""
import random

import bpy
import numpy as np

from meshes import Mesh, linear, material


def paint():
    return material("paint", vertex_colored=True, roughness=0.8)


def _glow(name: str, rgb):
    return material(f"glow_{name}", rgb=rgb, emissive=rgb)


def _join(name: str, *objects) -> None:
    """Join objects into a single named node."""
    if len(objects) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
    objects[0].name = name
    objects[0].data.name = name


def _bridge(mesh: Mesh, base, top, color, caps=(True, True)) -> None:
    """The sides and end faces between two rings of equal length, both counter-clockwise seen from the `top` end."""
    for i in range(len(base)):
        j = (i + 1) % len(base)
        mesh.face([base[i], base[j], top[j], top[i]], color)
    if caps[0]:
        mesh.face(base[::-1], color)
    if caps[1]:
        mesh.face(top, color)


def _sweep(mesh: Mesh, points, radii, color, sides: int = 6, caps=(False, True)) -> None:
    """A bent, tapering tube through `points` with the given radius at each."""
    points = np.array(points, float)
    along = np.diff(points, axis=0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    tangents = np.vstack((along[:1], along[:-1] + along[1:], along[-1:]))
    side = np.array((0.0, 0.0, 1.0) if abs(along[0][2]) < 0.9 else (1.0, 0.0, 0.0))
    turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)[:, None]
    rings = []
    for point, radius, tangent in zip(points, radii, tangents):
        tangent = tangent / np.linalg.norm(tangent)
        side = side - tangent * (side @ tangent)
        side /= np.linalg.norm(side)
        ring = point + radius * (np.cos(turn) * side + np.sin(turn) * np.cross(tangent, side))
        rings.append(list(map(tuple, ring)))
    for i, (lower, upper) in enumerate(zip(rings, rings[1:])):
        _bridge(mesh, lower, upper, color, (caps[0] and i == 0, caps[1] and i == len(rings) - 2))


def _unit(v):
    return v / (np.linalg.norm(v) or 1.0)


class _Crown:
    """The foliage of one tree, in lumpy ragged clumps. Vertex colours darken their undersides and the heart of the
    crown, and the normals lean away from that heart, so the whole crown is lit as one soft volume."""

    def __init__(self, heart, reach, seed: str):
        self.heart, self.reach = np.array(heart, float), np.array(reach, float)
        self.mesh, self.normals = Mesh(colors=True), []
        self.g = random.Random(seed)

    def clump(self, center, width: float, height: float, rgb, sides: int, spiky: bool) -> None:
        center, radii = np.array(center, float), np.array((width, height, width))
        tint = np.array(linear(rgb)) * self.g.uniform(0.9, 1.1)
        turn = self.g.uniform(0, 2 * np.pi)

        def point(phi, t, swell):
            return center + radii * swell * np.array((np.sin(phi) * np.cos(t), -np.cos(phi), -np.sin(phi) * np.sin(t)))

        def triangle(*corners):
            face = _unit(np.cross(corners[1] - corners[0], corners[2] - corners[0]))
            self.mesh.pos.extend(map(tuple, corners))
            self.mesh.sizes.append(3)
            for p in corners:
                up = (p[1] - center[1]) / height
                depth = min(np.linalg.norm((p - self.heart) / self.reach), 1.0)
                self.mesh.col.append(tuple(tint * np.clip(0.9 + 0.24 * up, 0.68, 1.15) * (0.6 + 0.45 * depth)))
                bent = 0.6 if spiky else 0.8
                n = _unit(bent * _unit((p - self.heart) / self.reach) + (1 - bent) * face)
                self.normals.append((n[0], -n[2], n[1]))

        def leaf(a, b, c):
            """A face with its middle pulled out into a spray of leaves."""
            if not spiky:
                return triangle(a, b, c)
            tip = center + ((a + b + c) / 3 - center) * self.g.uniform(1.3, 1.6)
            for corners in ((a, b, tip), (b, c, tip), (c, a, tip)):
                triangle(*corners)

        # two rings half a step apart, their corners in turn swollen and pinched, so the outline is ragged
        low, high = (
            [point(phi + self.g.uniform(-0.2, 0.2), turn + (j + shift) * 2 * np.pi / sides,
                   (1.12, 0.8)[j % 2] + self.g.uniform(-0.12, 0.12)) for j in range(sides)]
            for phi, shift in ((1.05, 0.0), (2.0, 0.5)))
        bottom, top = point(0.0, 0.0, 0.75), point(np.pi, 0.0, self.g.uniform(0.9, 1.15))
        for j in range(sides):
            k = (j + 1) % sides
            triangle(bottom, low[k], low[j])
            # sprays on every other face round the middle and every third one on top
            (leaf if j % 2 else triangle)(low[j], low[k], high[j])
            (triangle if j % 2 else leaf)(low[k], high[k], high[j])
            (triangle if j % 3 else leaf)(high[j], high[k], top)

    def object(self, name: str):
        obj = self.mesh.object(name, paint())
        obj.data.normals_split_custom_set(self.normals)
        return obj


def _around(heading: float, out: float, y: float):
    """The point `out` metres from the trunk towards `heading` degrees, at height y."""
    return (out * np.cos(np.radians(heading)), y, out * np.sin(np.radians(heading)))


def _tree(name: str, bark, limbs, crown: _Crown, clumps, palette, sides: int = 6, spiky: bool = True) -> None:
    """One tree node. `limbs` are (points, radii, sides) of the wood, `clumps` (heading, out, y, width, height)."""
    wood = Mesh(colors=True)
    for points, radii, n in limbs:
        _sweep(wood, points, radii, linear(bark), n)
    for i, (heading, out, y, width, height) in enumerate(clumps):
        crown.clump(_around(heading, out, y), width, height, palette[i % len(palette)], sides, spiky)
    _join(name, wood.object(name, paint(), smooth=60), crown.object(name))


def _zelkova() -> None:
    """tree_a, the keyaki of Tokyo's avenues: the trunk forks low into rising limbs that fan out into a vase."""
    bark = (108, 96, 86)
    palette = ((98, 142, 56), (118, 156, 62), (84, 128, 56), (130, 160, 68), (104, 146, 50))
    trunk = ([(0, 0, 0), (0, 0.22, 0), (0, 1.3, 0.03), (0, 2.45, 0)], [0.33, 0.2, 0.17, 0.155], 7)
    limbs = [trunk, ([(0, 2.3, 0), (0.12, 4.5, -0.08), (-0.05, 7.3, 0.05)], [0.1, 0.065, 0.02], 4)]
    for heading, out, top in ((15, 1.65, 6.4), (85, 1.5, 5.8), (158, 1.7, 6.6), (230, 1.5, 5.9), (305, 1.65, 6.5)):
        points = [(0, 2.15, 0), _around(heading, out * 0.36, 3.6), _around(heading, out * 0.68, 4.9),
                  _around(heading, out, top)]
        limbs.append((points, [0.12, 0.085, 0.06, 0.028], 3))
    clumps = [(50, 1.25, 4.0, 0.7, 0.55), (172, 1.2, 4.35, 0.7, 0.55), (282, 1.3, 4.1, 0.75, 0.55),
              (12, 1.55, 5.45, 0.9, 0.7), (84, 1.45, 5.15, 0.9, 0.68), (156, 1.55, 5.75, 0.93, 0.72),
              (228, 1.5, 5.35, 0.9, 0.7), (302, 1.55, 5.6, 0.93, 0.72),
              (48, 1.25, 6.7, 1.02, 0.8), (128, 1.15, 6.9, 0.95, 0.75), (206, 1.3, 6.6, 1.0, 0.8),
              (322, 1.2, 6.8, 0.98, 0.78), (90, 0.2, 7.7, 1.1, 0.75)]
    heart, reach = (0, 5.4, 0), (2.6, 2.8, 2.6)
    _tree("tree_a", bark, limbs, _Crown(heart, reach, "zelkova"), clumps, palette)
    far = [(90, 0.1, 7.3, 1.75, 1.1), (10, 1.3, 6.2, 1.4, 1.1), (110, 1.15, 5.6, 1.45, 1.15),
           (205, 1.25, 6.1, 1.4, 1.1), (300, 1.25, 5.45, 1.45, 1.1), (60, 0.6, 4.35, 1.2, 0.8)]
    fork = [([(0, 0, 0), (0, 2.4, 0)], [0.22, 0.16], 3)]
    fork += [([(0, 2.3, 0), _around(heading, 1.0, 5.4)], [0.13, 0.08], 3) for heading in (10, 190)]
    _tree("tree_a_far", bark, fork, _Crown(heart, reach, "zelkova far"), far, palette, sides=4, spiky=False)


def _ginkgo() -> None:
    """tree_b, a ginkgo: one straight leader and short upswept branches in a tall, yellow-green oval."""
    bark = (118, 108, 94)
    palette = ((126, 148, 58), (146, 162, 62), (110, 136, 56), (138, 154, 56), (118, 140, 52))
    trunk = ([(0, 0, 0), (0, 0.22, 0), (0, 2.8, 0), (0, 5.6, 0), (0, 8.2, 0)], [0.31, 0.19, 0.14, 0.09, 0.02], 7)
    limbs = [trunk]
    for heading, y in ((0, 2.6), (140, 2.9), (265, 3.3), (50, 4.0), (195, 4.6), (320, 5.2)):
        limbs.append(([(0, y, 0), _around(heading, 0.55, y + 0.45), _around(heading, 1.0, y + 1.25)],
                      [0.065, 0.045, 0.02], 3))
    clumps = [(0, 0.85, 4.1, 0.74, 0.8), (90, 0.9, 4.35, 0.72, 0.8), (182, 0.85, 4.05, 0.76, 0.82),
              (272, 0.8, 4.4, 0.72, 0.8), (45, 1.05, 5.25, 0.86, 0.95), (135, 1.1, 5.45, 0.84, 0.95),
              (226, 1.05, 5.1, 0.88, 0.95), (315, 1.0, 5.55, 0.84, 0.92), (10, 0.7, 6.7, 0.9, 1.0),
              (130, 0.7, 6.9, 0.86, 0.98), (250, 0.7, 6.6, 0.9, 1.0), (0, 0.1, 7.85, 0.96, 0.95)]
    heart, reach = (0, 5.6, 0), (2.0, 3.2, 2.0)
    _tree("tree_b", bark, limbs, _Crown(heart, reach, "ginkgo"), clumps, palette)
    far = [(0, 0.1, 4.4, 1.45, 1.3), (50, 0.15, 5.5, 1.65, 1.45), (200, 0.1, 6.85, 1.4, 1.35),
           (0, 0.0, 8.05, 0.9, 0.95)]
    stem = [([(0, 0, 0), (0, 4.0, 0)], [0.21, 0.12], 4)]
    _tree("tree_b_far", bark, stem, _Crown(heart, reach, "ginkgo far"), far, palette, sides=5, spiky=False)


def _lamp() -> None:
    """A street light: bolted base with its access door, tapered pole, swan neck and a flat LED head."""
    m, light = Mesh(colors=True), Mesh(colors=True)
    steel, dark = linear((134, 140, 146)), linear((70, 76, 84))
    m.tube((0, 0, 0), (0, 0.04, 0), 0.21, 0.19, 8, dark)
    _sweep(m, [(0, 0.04, 0), (0, 0.92, 0), (0, 1.02, 0)], [0.13, 0.115, 0.085], steel, 8, caps=(False, False))
    # the hand-hole door looks at the pavement, not at the road
    m.box((0, 0.28, -0.11), (0.1, 0.44, 0.04), dark)
    m.tube((0, 1.02, 0), (0, 5.3, 0), 0.085, 0.056, 8, steel, caps=False)
    m.tube((0, 5.24, 0), (0, 5.36, 0), 0.074, 0.074, 8, dark)
    t = np.linspace(0, 1, 7)[:, None]
    neck = (1 - t) ** 2 * (0, 5.3, 0) + 2 * (1 - t) * t * (0, 6.34, 0) + t ** 2 * (0, 6.29, 1.12)
    _sweep(m, neck, np.linspace(0.052, 0.036, len(neck)), steel, 6)

    outline = ((0.06, 1.0), (-0.06, 1.0), (-0.17, 1.3), (-0.16, 1.68), (-0.08, 1.8), (0.08, 1.8), (0.16, 1.68),
               (0.17, 1.3))

    def ring(y: float, scale: float = 1.0):
        return [(x * scale, y, 1.42 + (z - 1.42) * scale) for x, z in outline]

    _bridge(m, ring(6.235), ring(6.29), dark, (True, False))
    _bridge(m, ring(6.29), ring(6.345, 0.72), steel, (False, True))
    _bridge(light, ring(6.205, 0.6), ring(6.236, 0.72), linear((255, 214, 150)), (True, False))
    _join("lamp", m.object("lamp", paint(), smooth=50), light.object("lamp", _glow("lamp", (255, 206, 138))))


def _quad(mesh: Mesh, x0: float, x1: float, y0: float, y1: float, z: float, color=None) -> None:
    """An upright rectangle facing +Z."""
    mesh.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], color)


def _niche(mesh: Mesh, x0: float, x1: float, y0: float, y1: float, back: float, front: float, color) -> None:
    """The four inner walls of a rectangular hole in a front panel."""
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for i, (ax, ay) in enumerate(corners):
        bx, by = corners[(i + 1) % 4]
        mesh.face([(ax, ay, back), (ax, ay, front), (bx, by, front), (bx, by, back)], color)


class _Lit:
    """Glowing parts of one model, a mesh for every colour: a glow material has only one."""

    def __init__(self, uvs: bool = False):
        self.meshes: dict = {}
        self.uvs = uvs

    def __call__(self, rgb) -> Mesh:
        return self.meshes.setdefault(rgb, Mesh(uvs=self.uvs, colors=True))

    def objects(self, name: str) -> list:
        for mesh in self.meshes.values():
            mesh.uv1 = []  # TEXCOORD_0 alone: the tags the game reads
        return [mesh.object(name, _glow("{}_{}_{}_{}".format(name, *rgb), rgb)) for rgb, mesh in self.meshes.items()]


def _flag(mesh: Mesh, keep: float) -> None:
    """TEXCOORD_0.x = 1 on parts that keep their own colour; the game tints the rest for each instance."""
    mesh.uv0, mesh.uv1 = [(keep, 0.0)] * len(mesh.pos), []


# the colours of everything lit in a drinks machine
RED, ORANGE, YELLOW, GREEN = (214, 42, 34), (240, 138, 24), (246, 208, 40), (84, 146, 52)
SKY, BLUE, NAVY, PURPLE = (70, 156, 232), (46, 116, 228), (34, 66, 160), (128, 66, 150)
BROWN, SILVER, WHITE = (116, 72, 44), (176, 182, 190), (230, 232, 230)
BACKLIGHT, SIGN, TUBE, READOUT = (150, 168, 186), (214, 226, 238), (240, 248, 255), (110, 230, 150)
# the lit lenses and figures of a signal
GO, CAUTION, STOP = (60, 255, 190), (255, 178, 28), (255, 56, 42)


def _bottle(lit: _Lit, x: float, y: float, liquid, label) -> None:
    """The front half of a PET bottle standing at (x, y): all of it that shows through the window."""
    def ring(at: float, half: float):
        return [(x - half, at, 0.232), (x - half / 2, at, 0.274), (x + half / 2, at, 0.274), (x + half, at, 0.232)]

    bands = ((liquid, 0.0, 0.042, 0.047, 0.047), (label, 0.042, 0.1, 0.047, 0.047),
             (liquid, 0.1, 0.13, 0.047, 0.047), (liquid, 0.13, 0.172, 0.047, 0.018))
    for rgb, low, high, wide, narrow in bands:
        a, b = ring(y + low, wide), ring(y + high, narrow)
        for i in range(3):
            lit(rgb).face([a[i], a[i + 1], b[i + 1], b[i]])
    _quad(lit(WHITE), x - 0.017, x + 0.017, y + 0.172, y + 0.198, 0.262)


def _can(lit: _Lit, x: float, y: float, rgb) -> None:
    """The front half of a can with its silver rim and lid."""
    def ring(at: float):
        return [(x - 0.043, at, 0.232), (x - 0.022, at, 0.274), (x + 0.022, at, 0.274), (x + 0.043, at, 0.232)]

    for color, low, high in ((rgb, 0.0, 0.11), (SILVER, 0.11, 0.128)):
        a, b = ring(y + low), ring(y + high)
        for i in range(3):
            lit(color).face([a[i], a[i + 1], b[i + 1], b[i]])
    lit(SILVER).face(ring(y + 0.128))


def _vending() -> None:
    """A Japanese drinks machine. Its shell is white here and takes a colour per machine in the game."""
    shell, m, lit = Mesh(uvs=True, colors=True), Mesh(uvs=True, colors=True), _Lit()
    white, shade = linear((236, 236, 236)), linear((212, 212, 212))
    trim, dark, steel = linear((46, 50, 58)), linear((24, 26, 30)), linear((168, 174, 182))
    front, back, half, bevel, top, foot = 0.31, -0.35, 0.57, 0.045, 1.83, 0.07
    face = half - bevel

    def outline(y: float, inset: float = 0.0):
        w, f, b = half - inset, front - inset, back + inset
        return [(x, y, z) for x, z in ((-w + bevel, f), (w - bevel, f), (w, f - bevel), (w, b + bevel),
                                       (w - bevel, b), (-w + bevel, b), (-w, b + bevel), (-w, f - bevel))]

    # the case: bevelled walls and lid; the front is pieced together around the window and the pick-up slot
    low, high = outline(foot), outline(top - bevel)
    for i in range(1, 8):
        shell.face([low[i], low[(i + 1) % 8], high[(i + 1) % 8], high[i]], white)
    _bridge(shell, high, outline(top, bevel), white, (False, True))
    shell.face(low[::-1], shade)
    for x0, x1, y0, y1 in ((-face, -0.49, foot, top - bevel), (0.49, face, foot, top - bevel),
                           (-0.49, 0.49, foot, 0.15), (-0.49, -0.38, 0.15, 0.36), (0.38, 0.49, 0.15, 0.36),
                           (-0.49, 0.49, 0.36, 0.71), (-0.49, 0.49, 1.63, top - bevel)):
        _quad(shell, x0, x1, y0, y1, front, white)
    for side in (-1, 1):
        shell.box((side * (half + 0.002), 0.22, -0.04), (0.012, 1.42, 0.44), shade)
    for y in (0.3, 0.36, 0.42):
        m.face([(0.4, y, back - 0.004), (-0.4, y, back - 0.004), (-0.4, y + 0.03, back - 0.004),
                (0.4, y + 0.03, back - 0.004)], dark)
    for x in (-0.46, 0.46):
        for z in (back + 0.08, front - 0.08):
            m.box((x, 0.0, z), (0.09, foot, 0.09), dark)

    # header sign, then the display window: a lit niche behind a dark frame
    _quad(lit(SIGN), -0.49, 0.49, 1.665, 1.765, front + 0.005)
    for x, rgb in ((-0.36, BLUE), (-0.27, SKY), (-0.18, ORANGE)):
        lit(rgb).face([(x - 0.035, 1.715, front + 0.009), (x, 1.685, front + 0.009),
                       (x + 0.035, 1.715, front + 0.009), (x, 1.745, front + 0.009)])
    _niche(m, -0.49, 0.49, 0.71, 1.63, 0.21, front, trim)
    _quad(lit(BACKLIGHT), -0.49, 0.49, 0.71, 1.63, 0.21)
    for x0, x1, y0, y1 in ((-0.508, -0.49, 0.692, 1.648), (0.49, 0.508, 0.692, 1.648), (-0.49, 0.49, 0.692, 0.71),
                           (-0.49, 0.49, 1.63, 1.648)):
        _quad(m, x0, x1, y0, y1, front + 0.004, trim)

    rows = (
        # bottom to top: cans, then two shelves of bottles as (liquid, label)
        (7, (BROWN, NAVY, RED, BROWN, YELLOW, PURPLE, ORANGE), BLUE),
        (6, ((GREEN, WHITE), (GREEN, YELLOW), (BROWN, WHITE), (SKY, NAVY), (SKY, WHITE), (ORANGE, WHITE)), BLUE),
        (6, ((SKY, NAVY), (RED, WHITE), (ORANGE, YELLOW), (GREEN, WHITE), (YELLOW, GREEN), (PURPLE, WHITE)), RED),
    )
    for k, (count, drinks, button) in enumerate(rows):
        y = 0.71 + k * 0.307
        # price strip with its buttons, then the drinks standing on it under the shelf light
        _quad(m, -0.49, 0.49, y, y + 0.064, 0.296, steel)
        m.face([(-0.49, y + 0.064, 0.296), (0.49, y + 0.064, 0.296), (0.49, y + 0.064, 0.21), (-0.49, y + 0.064, 0.21)],
               trim)
        for col, drink in enumerate(drinks):
            x = (col - (count - 1) / 2) * 0.93 / count
            if k:
                _bottle(lit, x, y + 0.064, *drink)
            else:
                _can(lit, x, y + 0.064, drink)
            _quad(lit(WHITE), x - 0.035, x + 0.035, y + 0.036, y + 0.056, 0.299)
            _quad(lit(button), x - 0.022, x + 0.022, y + 0.008, y + 0.028, 0.299)
        _quad(lit(TUBE), -0.49, 0.49, y + 0.288, y + 0.307, 0.268)

    # coin panel: bill slot, coin slot and lever, amount display, change cup; and the card reader beside it
    _quad(m, 0.17, 0.46, 0.41, 0.665, front + 0.008, steel)
    _quad(m, 0.2, 0.32, 0.605, 0.625, front + 0.012, dark)
    _quad(m, 0.385, 0.4, 0.575, 0.64, front + 0.012, dark)
    m.box((0.392, 0.535, front + 0.02), (0.05, 0.022, 0.026), trim, bottom=True)
    _quad(lit(READOUT), 0.205, 0.315, 0.54, 0.575, front + 0.012)
    _quad(m, 0.35, 0.43, 0.43, 0.5, front + 0.012, dark)
    _quad(m, -0.4, -0.24, 0.46, 0.62, front + 0.006, trim)
    _quad(lit(SKY), -0.36, -0.28, 0.5, 0.58, front + 0.01)
    # pick-up slot with its hinged flap standing a little open
    _niche(m, -0.38, 0.38, 0.15, 0.36, 0.2, front, dark)
    _quad(m, -0.38, 0.38, 0.15, 0.36, 0.2, dark)
    m.face([(-0.37, 0.19, 0.27), (0.37, 0.19, 0.27), (0.37, 0.36, front - 0.004), (-0.37, 0.36, front - 0.004)], trim)
    _quad(m, -0.2, 0.2, 0.222, 0.244, 0.291, steel)

    _flag(shell, 0.0)
    _flag(m, 1.0)
    _join("vending", shell.object("vending", paint()), m.object("vending", paint()), *lit.objects("vending"))


def _polygon(mesh: Mesh, center, points, z: float, color=None, tag: int = 0) -> None:
    """A flat shape facing +Z, its (x, y) points counter-clockwise around `center`; `tag` is its TEXCOORD_0.x."""
    mesh.face([(center[0] + x, center[1] + y, z) for x, y in points], color, [(tag, 0.0)] * len(points))


def _disc(radius: float, sides: int = 12):
    return [(radius * np.cos(t), radius * np.sin(t)) for t in np.linspace(0, 2 * np.pi, sides, endpoint=False)]


# the two figures of a pedestrian signal as convex shapes, metres around the middle of the lens
_HEAD = [(-0.022, 0.074), (0.0, 0.062), (0.022, 0.074), (0.022, 0.098), (0.0, 0.11), (-0.022, 0.098)]
_STANDING = (
    _HEAD,
    [(-0.042, -0.02), (0.042, -0.02), (0.042, 0.054), (-0.042, 0.054)],
    [(-0.072, -0.028), (-0.05, -0.028), (-0.046, 0.052), (-0.066, 0.042)],
    [(0.05, -0.028), (0.072, -0.028), (0.066, 0.042), (0.046, 0.052)],
    [(-0.038, -0.108), (-0.008, -0.108), (-0.006, -0.02), (-0.04, -0.02)],
    [(0.008, -0.108), (0.038, -0.108), (0.04, -0.02), (0.006, -0.02)],
)
_WALKING = (
    [(x + 0.012, y) for x, y in _HEAD],
    [(-0.036, -0.018), (0.024, -0.018), (0.046, 0.056), (-0.008, 0.056)],
    [(0.028, 0.046), (0.038, 0.022), (0.09, -0.004), (0.094, 0.016)],
    [(-0.078, -0.004), (-0.062, -0.018), (-0.012, 0.028), (-0.006, 0.054)],
    [(-0.002, -0.014), (0.042, -0.108), (0.074, -0.102), (0.028, -0.014)],
    [(-0.088, -0.092), (-0.06, -0.11), (0.0, -0.016), (-0.036, -0.016)],
)


def _signal() -> None:
    """A horizontal vehicle signal on its arm, green on the driver's left."""
    m, lit = Mesh(colors=True), _Lit(uvs=True)
    steel, case, back = linear((138, 143, 148)), linear((104, 112, 120)), linear((82, 88, 96))
    dark = linear((22, 24, 28))
    m.tube((0, 0, 0), (0, 0.04, 0), 0.23, 0.21, 8, back)
    _sweep(m, [(0, 0.04, 0), (0, 1.15, 0), (0, 1.25, 0), (0, 5.8, 0)], [0.15, 0.142, 0.115, 0.092], steel, 8)
    for y in (5.35, 5.68):
        m.tube((0, y - 0.06, 0), (0, y + 0.06, 0), 0.118, 0.118, 8, back)
    m.tube((0, 5.35, 0), (2.62, 5.35, 0), 0.062, 0.05, 6, steel, caps=False)
    m.tube((0.08, 5.7, 0), (1.55, 5.38, 0), 0.026, 0.026, 4, steel, caps=False)

    def housing(z: float, inset: float = 0.0):
        x0, x1, y0, y1, c = 2.57 + inset, 3.83 - inset, 5.12 + inset, 5.58 - inset, 0.11
        return [(x, y, z) for x, y in ((x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1),
                                       (x0 + c, y1), (x0, y1 - c), (x0, y0 + c))]

    _bridge(m, housing(-0.08), housing(0.09), case, (False, True))
    _bridge(m, housing(-0.13, 0.05), housing(-0.08), back, (True, False))
    # every lamp glows, tagged so that the game can dim those that are off: 0 green, 1 amber, 2 red
    for tag, (x, rgb) in enumerate(((2.81, GO), (3.2, CAUTION), (3.59, STOP))):
        _polygon(m, (x, 5.35), _disc(0.182), 0.096, dark)
        _polygon(lit(rgb), (x, 5.35), _disc(0.155), 0.102, tag=tag)
        # a hood over the top half, longest at the crown, thick enough to read as a brow from the front
        arc = [(np.cos(t), np.sin(t), 0.17 + 0.12 * max(np.sin(t), 0.0)) for t in np.radians(np.linspace(-10, 190, 7))]
        for (ac, as_, az), (bc, bs, bz) in zip(arc, arc[1:]):
            def lip(radius, c, s, z):
                return (x + radius * c, 5.35 + radius * s, z)

            outer = [lip(0.194, ac, as_, 0.09), lip(0.194, bc, bs, 0.09), lip(0.194, bc, bs, bz),
                     lip(0.194, ac, as_, az)]
            inner = [lip(0.166, ac, as_, 0.09), lip(0.166, bc, bs, 0.09), lip(0.166, bc, bs, bz),
                     lip(0.166, ac, as_, az)]
            m.face(outer, back)
            m.face(inner[::-1], dark)
            m.face([inner[3], outer[3], outer[2], inner[2]], back)
        # the lamp housings show on the back
        rim = [(x + u, 5.35 + v, -0.13) for u, v in _disc(0.15, 8)]
        _bridge(m, [(x + u * 0.7, 5.35 + v * 0.7, -0.165) for u, v in _disc(0.15, 8)], rim, case, (True, False))

    _join("signal", m.object("signal", paint(), smooth=50), *lit.objects("signal"))


def _signal_ped() -> None:
    """A pedestrian signal on its own post: a red standing figure over a green walking one, in two square lenses."""
    m, lit = Mesh(colors=True), _Lit(uvs=True)
    steel, case, back = linear((138, 143, 148)), linear((104, 112, 120)), linear((82, 88, 96))
    m.tube((0, 0, 0), (0, 0.04, 0), 0.13, 0.12, 8, back)
    m.tube((0, 0.04, 0), (0, 3.12, 0), 0.062, 0.052, 8, steel)
    # the figures, tagged like the vehicle lamps: 3 walking, 4 standing, each on a lens that glows dimly with it
    for y, figure, rgb, tag in ((2.98, _STANDING, STOP, 4), (2.57, _WALKING, GO, 3)):
        # a housing for each, held in front of the post by a clamp: from behind that is what shows
        m.box((0, y - 0.195, 0.14), (0.42, 0.39, 0.12), case, bottom=True)
        m.box((0, y - 0.05, 0.03), (0.17, 0.1, 0.18), back, bottom=True)
        _polygon(lit(tuple(c * 2 // 5 for c in rgb)), (0, y), [(-0.18, -0.18), (0.18, -0.18), (0.18, 0.18), (-0.18, 0.18)],
                 0.203, tag=tag)
        for part in figure:
            _polygon(lit(rgb), (0, y), [(u * 1.55, v * 1.55) for u, v in part], 0.207, tag=tag)
        m.box((0, y + 0.18, 0.24), (0.4, 0.022, 0.08), back, bottom=True)
    _join("signal_ped", m.object("signal_ped", paint(), smooth=50), *lit.objects("signal_ped"))


def build_street_props() -> None:
    """The street furniture and trees of props.glb, one node per instanced model."""
    _zelkova()
    _ginkgo()
    _lamp()
    _vending()
    _signal()
    _signal_ped()

"""Small hand-made models: street props, crowd people and the player. Every model faces +Z, origin at its base."""
import numpy as np

from meshes import Mesh, export_glb, linear, material, reset_scene

SKIN = (222, 178, 148)
HAIR = (38, 30, 28)
# first half of a pedestrian's TEXCOORD_0: which limb a vertex swings with
LIMBS = {"body": 0, "head": 0, "arm_l": 1, "arm_r": 2, "leg_l": 3, "leg_r": 4}


def _paint():
    return material("paint", vertex_colored=True, roughness=0.8)


def _glow(name: str, rgb):
    return material(f"glow_{name}", rgb=rgb, emissive=rgb)


def _blob(mesh: Mesh, center, radius, color, rows: int = 5, sides: int = 8) -> None:
    """Low-poly ellipsoid with radii `radius` = (x, y, z)."""
    center, radius = np.array(center, float), np.array(radius, float)
    grid = []
    for i in range(rows + 1):
        phi = np.pi * i / rows
        grid.append([tuple(center + radius * (np.sin(phi) * np.cos(t), -np.cos(phi), -np.sin(phi) * np.sin(t)))
                     for t in np.linspace(0, 2 * np.pi, sides, endpoint=False)])
    for i in range(rows):
        for j in range(sides):
            k = (j + 1) % sides
            quad = [grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]]
            if i == 0:
                quad = [grid[i][j], grid[i + 1][k], grid[i + 1][j]]
            elif i == rows - 1:
                quad = [grid[i][j], grid[i][k], grid[i + 1][j]]
            mesh.face(quad, color)


def _join(name: str, *parts) -> None:
    """Join several meshes (one per material) into a single named node."""
    import bpy
    objs = [mesh.object(name, mat) for mesh, mat in parts if not mesh.empty]
    if len(objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name


def _tree_a() -> None:
    m = Mesh(colors=True)
    m.tube((0, 0, 0), (0, 2.6, 0), 0.22, 0.14, 6, linear((92, 70, 52)))
    for center, radius, color in (((0, 3.9, 0), (1.9, 1.6, 1.9), (72, 108, 62)),
                                  ((0.8, 3.2, 0.3), (1.2, 1.0, 1.2), (60, 94, 54)),
                                  ((-0.7, 4.5, -0.4), (1.2, 1.1, 1.2), (88, 124, 68))):
        _blob(m, center, radius, linear(color), 4, 7)
    _join("tree_a", (m, _paint()))


def _tree_b() -> None:
    m = Mesh(colors=True)
    m.tube((0, 0, 0), (0, 2.2, 0), 0.2, 0.13, 6, linear((100, 80, 60)))
    m.tube((0, 1.9, 0), (0, 4.6, 0), 1.35, 0.85, 8, linear((96, 120, 60)))
    m.tube((0, 4.4, 0), (0, 7.0, 0), 1.0, 0.0, 8, linear((112, 136, 66)))
    _join("tree_b", (m, _paint()))


def _lamp() -> None:
    m, light = Mesh(colors=True), Mesh(colors=True)
    steel = linear((96, 100, 106))
    m.tube((0, 0, 0), (0, 0.5, 0), 0.16, 0.13, 8, steel)
    m.tube((0, 0.5, 0), (0, 6.0, 0), 0.09, 0.07, 6, steel)
    m.tube((0, 6.0, 0), (0, 6.25, 0.9), 0.06, 0.05, 5, steel)
    m.box((0, 6.16, 1.05), (0.34, 0.16, 0.6), steel, bottom=False)
    light.box((0, 6.08, 1.05), (0.28, 0.08, 0.5), linear((255, 214, 150)), bottom=True)
    _join("lamp", (m, _paint()), (light, _glow("lamp", (255, 206, 138))))


def _vending() -> None:
    m, light = Mesh(colors=True), Mesh(colors=True)
    m.box((0, 0, -0.02), (1.1, 1.83, 0.66), linear((196, 46, 46)))
    # dark surround, lit display window with rows of bottles, and the pick-up slot
    m.box((0, 0.62, 0.31), (0.98, 1.1, 0.02), linear((40, 40, 46)))
    light.box((0, 0.7, 0.325), (0.88, 0.94, 0.02), linear((226, 240, 255)), bottom=True)
    for row in range(3):
        for col in range(6):
            tint = ((210, 70, 60), (70, 140, 200), (240, 190, 60), (90, 160, 90))[(row * 5 + col) % 4]
            m.box((-0.36 + col * 0.145, 0.8 + row * 0.3, 0.342), (0.08, 0.2, 0.012), linear(tint))
    m.box((0, 0.16, 0.32), (0.8, 0.2, 0.03), linear((28, 28, 32)))
    _join("vending", (m, _paint()), (light, _glow("vending", (214, 232, 255))))


def _signal() -> None:
    m = Mesh(colors=True)
    steel = linear((120, 124, 128))
    m.tube((0, 0, 0), (0, 5.6, 0), 0.13, 0.1, 8, steel)
    m.tube((0, 5.35, 0), (3.2, 5.35, 0), 0.06, 0.05, 6, steel)
    m.box((3.2, 5.12, 0), (1.25, 0.46, 0.22), linear((70, 74, 78)))
    m.box((0, 2.45, 0.16), (0.36, 0.66, 0.16), linear((70, 74, 78)))
    lamps = []
    for name, x, rgb in (("green", 2.8, (60, 255, 190)), ("amber", 3.2, (120, 92, 30)), ("red", 3.6, (110, 34, 30))):
        light = Mesh(colors=True)
        light.tube((x, 5.35, 0.11), (x, 5.35, 0.14), 0.15, 0.15, 10, linear(rgb))
        if name == "green":
            light.box((0, 2.5, 0.245), (0.2, 0.22, 0.02), linear(rgb), bottom=True)
        lamps.append((light, _glow(f"signal_{name}", rgb)))
    _join("signal", (m, _paint()), *lamps)


def _figure(top, legs, hair=HAIR, skirt: bool = False) -> dict[str, tuple[Mesh, tuple]]:
    """Body parts of a ~1.7 m person as name -> (mesh, joint position). The person's left is +X."""
    parts = {}

    def part(name, joint):
        parts[name] = (Mesh(colors=True), joint)
        return parts[name][0]

    top_c, leg_c, skin, hair_c = linear(top), linear(legs), linear(SKIN), linear(hair)
    body = part("body", (0.0, 0.88, 0.0))
    body.box((0, 0.84, 0), (0.32, 0.17, 0.2), leg_c, bottom=True)
    body.tube((0, 0.98, 0), (0, 1.43, 0), 0.17, 0.215, 8, top_c)
    body.tube((0, 1.43, 0), (0, 1.47, 0), 0.215, 0.07, 8, top_c)
    if skirt:
        body.tube((0, 0.6, 0), (0, 0.99, 0), 0.25, 0.17, 8, leg_c)
    head = part("head", (0.0, 1.47, 0.0))
    head.tube((0, 1.45, 0), (0, 1.52, 0), 0.055, 0.055, 6, skin)
    _blob(head, (0, 1.61, 0), (0.11, 0.125, 0.115), skin, 5, 8)
    _blob(head, (0, 1.655, -0.022), (0.125, 0.105, 0.13), hair_c, 4, 8)
    for side, sx in (("l", 1.0), ("r", -1.0)):
        arm = part(f"arm_{side}", (0.245 * sx, 1.39, 0.0))
        arm.tube((0.245 * sx, 1.42, 0), (0.285 * sx, 0.87, 0.01), 0.068, 0.045, 6, top_c)
        _blob(arm, (0.29 * sx, 0.81, 0.012), (0.042, 0.062, 0.042), skin, 3, 6)
        leg = part(f"leg_{side}", (0.095 * sx, 0.88, 0.0))
        leg.tube((0.095 * sx, 0.9, 0), (0.1 * sx, 0.07, 0), 0.088, 0.058, 6, leg_c)
        leg.box((0.1 * sx, 0.0, 0.035), (0.11, 0.09, 0.25), linear((34, 32, 34)))
    return parts


def build_props(path) -> None:
    """props.glb: one node per instanced model."""
    reset_scene()
    _tree_a()
    _tree_b()
    _lamp()
    _vending()
    _signal()
    crowd = {
        "person_a": dict(top=(44, 48, 62), legs=(30, 32, 40)),
        "person_b": dict(top=(214, 208, 196), legs=(72, 88, 118), hair=(58, 40, 30)),
        "person_c": dict(top=(170, 62, 58), legs=(40, 40, 46), skirt=True),
        "person_d": dict(top=(98, 112, 96), legs=(150, 134, 110)),
    }
    for name, look in crowd.items():
        whole = Mesh(uvs=True, colors=True)
        # second half: 1 = top, 2 = trousers or skirt, so the game can dress each pedestrian; 0 = keep the colour
        clothing = {linear(look["top"]): 1, linear(look["legs"]): 2}
        for part, (mesh, _) in _figure(**look).items():
            whole.pos += mesh.pos
            whole.sizes += mesh.sizes
            whole.col += mesh.col
            whole.uv0 += [(LIMBS[part], clothing.get(colour, 0)) for colour in mesh.col]
        whole.object(name, _paint())
    export_glb(path)


def build_character(path) -> None:
    """character.glb: the player as separate nodes with their origins at the joints."""
    reset_scene()
    for name, (mesh, joint) in _figure(top=(226, 84, 52), legs=(46, 58, 92)).items():
        if name == "body":
            mesh.box((0, 1.0, -0.2), (0.27, 0.36, 0.14), linear((52, 56, 66)), bottom=True)
        mesh.object(name, _paint(), location=joint)
    export_glb(path)

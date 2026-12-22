"""The people: crowd pedestrians and the player. They face +Z with their feet at the origin; their left is +X."""
from meshes import Mesh, export_glb, linear, reset_scene
from models import blob, paint

SKIN = (222, 178, 148)
HAIR = (38, 30, 28)
# first half of a pedestrian's TEXCOORD_0: which limb a vertex swings with
LIMBS = {"body": 0, "head": 0, "arm_l": 1, "arm_r": 2, "leg_l": 3, "leg_r": 4}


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
    blob(head, (0, 1.61, 0), (0.11, 0.125, 0.115), skin, 5, 8)
    blob(head, (0, 1.655, -0.022), (0.125, 0.105, 0.13), hair_c, 4, 8)
    for side, sx in (("l", 1.0), ("r", -1.0)):
        arm = part(f"arm_{side}", (0.245 * sx, 1.39, 0.0))
        arm.tube((0.245 * sx, 1.42, 0), (0.285 * sx, 0.87, 0.01), 0.068, 0.045, 6, top_c)
        blob(arm, (0.29 * sx, 0.81, 0.012), (0.042, 0.062, 0.042), skin, 3, 6)
        leg = part(f"leg_{side}", (0.095 * sx, 0.88, 0.0))
        leg.tube((0.095 * sx, 0.9, 0), (0.1 * sx, 0.07, 0), 0.088, 0.058, 6, leg_c)
        leg.box((0.1 * sx, 0.0, 0.035), (0.11, 0.09, 0.25), linear((34, 32, 34)))
    return parts


def build_pedestrians() -> None:
    """The crowd's nodes of props.glb."""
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
        whole.object(name, paint())


def build_character(path) -> None:
    """character.glb: the player as separate nodes with their origins at the joints."""
    reset_scene()
    for name, (mesh, joint) in _figure(top=(226, 84, 52), legs=(46, 58, 92)).items():
        if name == "body":
            mesh.box((0, 1.0, -0.2), (0.27, 0.36, 0.14), linear((52, 56, 66)), bottom=True)
        mesh.object(name, paint(), location=joint)
    export_glb(path)

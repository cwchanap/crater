"""Plan side of the hand-modelled things: what Blender needs to build them, and their footprints."""
import numpy as np
import shapely

from common import polygons, rings
from districts.shinjuku import GYOEN_GATE, HAND_HEIGHT, SHRINE


def box_at(x: float, z: float, size: float):
    return shapely.box(x - size / 2, z - size / 2, x + size / 2, z + size / 2)


def gate_posts(gate: dict, size: float) -> list:
    """Square footprints of the two posts of a gate across the direction (ux, uz)."""
    sx, sz = -gate["uz"], gate["ux"]
    half = gate["width"] / 2
    return [box_at(gate["x"] + sx * k * half, gate["z"] + sz * k * half, size) for k in (1, -1)]


def docomo(hand: dict) -> tuple[dict, object]:
    """Nested setbacks of the Docomo tower, lowest first, and its footprint."""
    steps = [{"r": rings(shapely.simplify(hand["outline"], 0.5)), "y1": hand["base"]}]
    for part in sorted(hand["parts"], key=lambda p: p["height"] or 0):
        if part["height"]:
            steps += [{"r": rings(p), "y1": part["height"]} for p in polygons(shapely.simplify(part["geom"], 0.4), 4.0)]
    return {"steps": steps, "height": HAND_HEIGHT["docomo"]}, shapely.simplify(hand["outline"], 0.5)


def cocoon(hand: dict) -> tuple[dict, object]:
    """Centre, half axes and direction of the elliptical tower, and its footprint."""
    body = shapely.union_all([p["geom"] for p in hand["parts"]])
    box = np.asarray(shapely.oriented_envelope(body).exterior.coords)[:4]
    a, b = box[1] - box[0], box[2] - box[1]
    if np.linalg.norm(b) > np.linalg.norm(a):
        a, b = b, a
    x, z = box.mean(axis=0)
    spec = {"x": float(x), "z": float(z), "ax": float(np.linalg.norm(a) / 2), "az": float(np.linalg.norm(b) / 2),
            "angle": float(np.arctan2(a[1], a[0])), "height": HAND_HEIGHT["cocoon"]}
    t = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    c, s = np.cos(spec["angle"]), np.sin(spec["angle"])
    u, v = spec["ax"] * np.cos(t), spec["az"] * np.sin(t)
    return spec, shapely.Polygon(np.column_stack((x + c * u - s * v, z + s * u + c * v)))


def shrine(outline) -> tuple[dict, dict, list, object]:
    """Shrine and torii specs, their solid footprints as (polygon, height), and the ground under the eaves.

    Local coordinates are (a, b): `a` metres towards the front, `b` metres to its right.
    """
    x, z = SHRINE["x"], SHRINE["z"]
    fx, fz = np.array(SHRINE["front"]) / np.linalg.norm(SHRINE["front"])

    def at(a: float, b: float) -> tuple[float, float]:
        return float(x + fx * a - fz * b), float(z + fz * a + fx * b)

    def rect(a0: float, a1: float, b0: float, b1: float):
        return shapely.Polygon([at(a0, b0), at(a0, b1), at(a1, b1), at(a1, b0)])

    steps = (13.9, 16.3, -5.3, 4.8)  # the front of the mapped hall
    lanterns = [(a, b) for a in (18.0, 20.8) for b in (-3.6, 3.6)]
    spec = {"x": x, "z": z, "fx": float(fx), "fz": float(fz), "outline": rings(shapely.simplify(outline, 0.3)),
            "steps": steps, "lanterns": lanterns}
    front = at(SHRINE["torii"], 0.0)
    torii = {"x": round(front[0], 2), "z": round(front[1], 2), "ux": float(-fx), "uz": float(-fz), "width": 5.0}
    solids = [(outline, 10.5), (rect(*steps), 1.0)]
    solids += [(box_at(*at(a, b), 0.8), 2.2) for a, b in lanterns]
    solids += [(post, 5.0) for post in gate_posts(torii, 0.5)]
    return spec, torii, solids, rect(-14.0, 15.0, -11.0, 11.0)


def gyoen_gate(footprint) -> tuple[dict, list]:
    """Stone gate posts with open iron leaves and two stubs of fence, clear of the buildings beside it."""
    g = GYOEN_GATE
    c, u = np.array((g["x"], g["z"])), np.array((g["ux"], g["uz"]))
    u /= np.linalg.norm(u)
    side = np.array((-u[1], u[0]))
    built = shapely.clip_by_rect(footprint, g["x"] - 20, g["z"] - 20, g["x"] + 20, g["z"] + 20).buffer(0.4)
    spec = {"posts": [], "leaves": [], "fences": []}
    for k in (1, -1):
        for offset, height, size in ((2.75, 3.5, 1.0), (4.8, 2.4, 0.7)):
            p = c + side * k * offset
            if not built.intersects(shapely.Point(p)):
                spec["posts"].append([*np.round(p, 2).tolist(), height, size])
        hinge = c + side * k * 2.2
        spec["leaves"].append(np.round([hinge, hinge + u * 2.1], 2).tolist())
        stub = shapely.LineString([c + side * k * 5.15, c + side * k * 11.0]).difference(built)
        spec["fences"] += [np.round(part.coords, 2).tolist() for part in shapely.get_parts(stub) if part.length > 0.8]
    solids = [(box_at(x, z, size), height) for x, z, height, size in spec["posts"]]
    solids += [(shapely.LineString(line).buffer(0.12, cap_style="flat"), 1.4)
               for line in spec["leaves"] + spec["fences"]]
    return {**spec, "ux": float(u[0]), "uz": float(u[1])}, solids

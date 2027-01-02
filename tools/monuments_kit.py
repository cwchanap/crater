"""Parts that the walks between the lines share: doors with a nameboard, buildings made anew on surveyed ground, and gates."""
import numpy as np
import shapely as sh

from handmade import Monument, rectangle
from monuments_shibuya import board, outline, standing_at


def entrance(site, key, _title, words, target, stand, height):
    """Centre the doors and nameboard on the surveyed wall in view from the arrival point."""
    ring = outline(standing_at(site, *target)["geom"], 0.1)
    ray = sh.LineString([stand, target])
    walls = [sh.LineString([a, b]) for a, b in zip(ring, ring[1:] + ring[:1])]
    wall = min((w for w in walls if w.intersects(ray)), key=sh.Point(stand).distance)
    hit = wall.project(wall.intersection(ray))
    wide = min(wall.length * 0.85, max(5, min(height * 0.65, 16)))
    along = np.clip(hit, wide / 2, wall.length - wide / 2) / wall.length
    edge = np.array(wall.coords)
    name = board(edge, along, 3.85, wide, min(1.8, wide * 1.4 / len(words)), words, 3, 0.55)
    middle = wall.interpolate(along, normalized=True)
    spec = {"middle": list(middle.coords[0]), "facing": [name["nx"], name["nz"]], "width": wide, "key": key}
    return Monument("entrance", middle.x, middle.y, spec, signs=[name])


def building(site, model, at, front, half, height, *, ground=None):
    """Replace the measured roof with a building aligned with the same street or quay."""
    facing = np.asarray(front) / np.linalg.norm(front)
    if ground is None:
        ground = rectangle(at, (facing[1], -facing[0]), half)
    replace = [s["key"] for s in site.solids if s["geom"].contains(sh.Point(at)) and s["geom"].area < 2 * ground.area]
    return Monument(model, *at, {"middle": at, "facing": facing.tolist(), "half": half, "height": height},
                    solids=[(ground, height)], stands_for=replace, replaces=ground.buffer(0.5), clear=ground.buffer(4))


def ground_floor(sight, *parts):
    """Fit the solid to the walls and columns in the model's local coordinates, keeping the survey cutout."""
    x, z = sight.spec["facing"]
    floor = sh.transform(sh.union_all(parts), lambda points: points @ [[z, -x], [x, z]] + sight.spec["middle"])
    sight.solids = [(part, sight.spec["height"]) for part in sh.get_parts(floor)]
    return sight


def open_gate(site, at, front, width=20, *, model="castle_gate", depth=5.8, height=13):
    """The survey has the upper storey, but the middle of the gate below it is open."""
    portal = building(site, model, at, front, (width, depth), height)
    face = np.array(portal.spec["facing"])
    along = np.array((face[1], -face[0]))
    portal.solids = [(rectangle(at + along * k * (width + 3) / 2, along, ((width - 3) / 2, depth)), height)
                     for k in (-1, 1)]
    portal.paved = rectangle(at, along, (3, depth + 2.2))
    portal.roofs = [(rectangle(at, along, (3, depth + 0.2)), 5.2)]
    return portal

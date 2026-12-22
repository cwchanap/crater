"""The people: crowd pedestrians and the player. They face +Z with their feet at the origin; their left is +X.

A body is a handful of lofts through cross-section rings, built with few sides for the crowd and many for the player.
Torso profiles are rows of (y, half width, depth in front, depth behind), listed from the bottom up."""
from typing import NamedTuple

import numpy as np

from meshes import Mesh, export_glb, linear, reset_scene
from models import paint

# first half of a pedestrian's TEXCOORD_0: which limb a vertex swings with
LIMBS = {"body": 0, "head": 0, "arm_l": 1, "arm_r": 2, "leg_l": 3, "leg_r": 4}
# joint heights and offsets: crowd.ts swings the pedestrians' limbs about the same heights
HIP, SHOULDER, NECK = 0.9, 1.39, 1.45
SKIRT_HEM = .70
ARM_X, LEG_X = 0.212, 0.086
JOINTS = {"body": (0.0, HIP, 0.0), "head": (0.0, NECK, 0.0), "arm_l": (ARM_X, SHOULDER, 0.0),
          "arm_r": (-ARM_X, SHOULDER, 0.0), "leg_l": (LEG_X, HIP, 0.0), "leg_r": (-LEG_X, HIP, 0.0)}


def _evenly(sides: int, offset: float = 0.5):
    return (np.arange(sides) + offset) * 2 * np.pi / sides


def _mirror_angles(degrees):
    """Angles from the front for both sides, for rings that need their facets in particular places."""
    return np.radians(list(degrees) + [360 - d for d in reversed(degrees)])


class Detail(NamedTuple):
    """Ring angles per part, from the front (+Z) towards the left (+X)."""
    torso: np.ndarray
    head: np.ndarray
    arm: np.ndarray
    leg: np.ndarray
    fine: bool


# the head's front facets are where the face goes
CROWD = Detail(_evenly(8), _mirror_angles((32, 80, 125, 163)), _evenly(6), _evenly(6, 0.0), False)
PLAYER = Detail(_evenly(16), _mirror_angles((10, 30, 52, 76, 101, 126, 149, 170)), _evenly(10), _evenly(10, 0.0), True)

HEAD = ((1.452, .030, .036, .030, .055), (1.475, .072, .074, .068, .022), (1.51, .100, .100, .092, .004),
        (1.555, .108, .104, .108, 0), (1.61, .110, .106, .114, 0), (1.66, .096, .090, .102, -.004),
        (1.694, .060, .056, .068, -.008), (1.708, 0, 0, 0, -.01))


def _rows(d: Detail, rows, coarse) -> list:
    """All of a profile for the player, only the rows `coarse` for the crowd."""
    return list(rows) if d.fine else [rows[i] for i in coarse]


def _ring(angles, y, rx, front, back=None, x=0.0, z=0.0, square: float = 2.0) -> list:
    """Cross-section at height `y`, counter-clockwise from above; `square` > 2 boxes its corners."""
    s, c = (np.sign(v) * np.abs(v) ** (2 / square) for v in (np.sin(angles), np.cos(angles)))
    depth = np.where(c >= 0, front, front if back is None else back)
    return [(x + rx * a, y, z + d * b) for a, b, d in zip(s, c, depth)]


def _loft(mesh: Mesh, rings, color, bottom: bool = True, top: bool = True) -> None:
    """Skin over rings listed along the loft; a ring of one point is a tip.

    `color` is linear RGB or a function (segment, side) -> RGB."""
    paint_of = color if callable(color) else lambda i, j: color
    for i, (lo, hi) in enumerate(zip(rings, rings[1:])):
        n = max(len(lo), len(hi))
        for j in range(n):
            k = (j + 1) % n
            if len(hi) == 1:
                pts = [lo[j], lo[k], hi[0]]
            elif len(lo) == 1:
                pts = [lo[0], hi[k], hi[j]]
            else:
                pts = [lo[j], lo[k], hi[k], hi[j]]
            mesh.face(pts, paint_of(i, j))
    if bottom and len(rings[0]) > 1:
        mesh.face(rings[0][::-1], paint_of(0, 0))
    if top and len(rings[-1]) > 1:
        mesh.face(rings[-1], paint_of(len(rings) - 2, 0))


def _body(mesh: Mesh, angles, rows, color, square: float = 2.4, z: float = 0.0) -> list:
    """A loft through profile rows around the body's axis. Returns the rings, to hang details on."""
    rings = [_ring(angles, y, rx, front, back, z=z, square=square) for y, rx, front, back in rows]
    _loft(mesh, rings, color)
    return rings


def _depth(rings, x: float, y: float, front: bool = True) -> float:
    """z of a loft's front (or back) surface at (x, y), for details that have to lie on it."""
    heights = [r[0][1] for r in rings]
    i = int(np.clip(np.searchsorted(heights, y) - 1, 0, len(rings) - 2))
    f = np.clip((y - heights[i]) / (heights[i + 1] - heights[i]), 0, 1)
    lo, hi = (np.array(r if len(r) > 1 else r * max(map(len, rings))) for r in (rings[i], rings[i + 1]))
    outline = lo + f * (hi - lo)
    x = float(np.clip(x, outline[:, 0].min(), outline[:, 0].max()))
    zs = [a[2] + (b[2] - a[2]) * (x - a[0]) / (b[0] - a[0])
          for a, b in zip(outline, np.roll(outline, -1, axis=0)) if a[0] != b[0] and (a[0] - x) * (b[0] - x) <= 0]
    return max(zs) if front else min(zs)


def _strip(mesh: Mesh, rings, rows, color, lift: float = 0.004, front: bool = True) -> None:
    """A detail lying on the front or back of a loft, through rows of (y, x0, x1) from the bottom up."""
    out = lift if front else -lift
    # cut across so that wide details follow the curve instead of sinking into it
    steps = np.linspace(0, 1, int(np.ceil(max(x1 - x0 for _, x0, x1 in rows) / .055)) + 1)
    edges = [[(x, y, _depth(rings, x, y, front) + out) for x in x0 + (x1 - x0) * steps] for y, x0, x1 in rows]
    for lo, hi in zip(edges, edges[1:]):
        for a, b, c, d in zip(lo, lo[1:], hi[1:], hi):
            mesh.face([a, b, c, d] if front else [b, a, d, c], color)


def _band(mesh: Mesh, points, width: float, color) -> None:
    """A flat strap through `points`, facing away from the middle of the chest and lined underneath."""
    pts = np.array(points, float)
    side = np.array((width / 2, 0, 0))
    for a, b in zip(pts, pts[1:]):
        quad = [a - side, a + side, b + side, b - side]
        normal = np.cross(quad[1] - quad[0], quad[3] - quad[0])
        outward = (a + b) / 2 - (a[0], 1.25, 0)
        if normal @ outward < 0:
            quad.reverse()
        mesh.face([tuple(p) for p in quad], color)
        mesh.face([tuple(p - .002 * outward / np.linalg.norm(outward)) for p in reversed(quad)], color)


def _mirrored(mesh: Mesh) -> Mesh:
    """The other side's limb."""
    out, start = Mesh(colors=True), 0
    for n in mesh.sizes:
        out.face([(-x, y, z) for x, y, z in reversed(mesh.pos[start:start + n])], mesh.col[start])
        start += n
    return out


def _shoe(mesh: Mesh, d: Detail, upper, sole, heel=None, width: float = 1.0) -> None:
    """A left shoe: a flat sole, and an upper that rises from the toe to the ankle."""
    half = [(.022, .165), (.046, .140), (.056, .085), (.050, .0), (.045, -.052), (.025, -.074)] if d.fine else \
        [(.033, .162), (.056, .055), (.037, -.072)]
    outline = [(x * width, z) for x, z in half] + [(-x * width, z) for x, z in reversed(half)]
    at = lambda x, y, z: (LEG_X + x, y, z)
    _loft(mesh, [[at(x, 0, z) for x, z in outline], [at(x, .034, z) for x, z in outline]], sole, top=d.fine)
    inset = .93 if d.fine else 1
    welt = [at(x * inset, .034, z * inset) for x, z in outline]
    waist = [at(x * .82, .060 + .022 * (z < .03), z * (.66 if z < 0 else .72) - .004) for x, z in outline]
    ankle = [at(x * .55, .116, z * .28 - .012) for x, z in outline]
    tab = lambda i, j: heel if heel and i == 1 and abs(outline[j][0]) < .04 and outline[j][1] < -.05 else upper
    _loft(mesh, [welt, waist, ankle], tab, bottom=False)


def _leg(d: Detail, cloth, lining=None, slim: float = 1.0, hem: float = .108) -> Mesh:
    """Left trouser leg with a little knee, down to its hem; `lining` colours what a skirt or coat hides."""
    mesh = Mesh(colors=True)
    # where a skirt takes over, the colour changes right at its hem
    thigh = (.74, .072, .075, .076, 0) if lining is None else (SKIRT_HEM, .069, .072, .072, 0)
    rows = [(hem, .058, .058, .058, 0), (hem + .045, .052, .052, .055, 0), (.34, .056, .053, .063, -.003),
            (.43, .058, .060, .056, .002), (.48, .059, .062, .058, .005), (.53, .061, .064, .060, .002),
            thigh, (HIP, .076, .080, .084, 0), (.945, .064, .066, .070, 0),
            (.972, .042, .044, .046, 0)]
    # the crowd keeps the three rows at the knee, where crowd.ts bends the leg
    rows = _rows(d, rows, (0, 3, 4, 5, 6, 7, 9) if lining else (0, 3, 4, 5, 7, 9))
    rings = [_ring(d.leg, y, rx * slim, front * slim, back * slim, x=LEG_X, z=z) for y, rx, front, back, z in rows]
    color = cloth if lining is None else lambda i, j: lining if rows[i][0] >= SKIRT_HEM else cloth
    _loft(mesh, rings + [[(LEG_X, .988, 0)]], color)
    return mesh


def _arm(d: Detail, sleeve, cuff, skin, thick: float = 1.0, inset: float = 0.0, puff=(1, 1)) -> Mesh:
    """Left arm: a shoulder that rounds into the torso, a sleeve bent a little at the elbow, and a mitten hand."""
    mesh = Mesh(colors=True)
    rows = [(.868, .254, .040, .026), (.874, .254, .046, .027), (.915, .252, .044, .025),
            (1.02, .246, .043 * puff[0], .010), (1.08, .242, .046, .000), (1.125, .238, .046, -.006),
            (1.17, .235, .048, -.006), (1.27, .224, .055 * puff[1], -.002), (1.345, .214, .058, 0),
            (1.375, .203, .056, 0), (1.408, .191, .043, 0), (1.428, .172, .020, 0)]
    rows = _rows(d, rows, (0, 2, 5, 7, 9, 11))
    rings = [_ring(d.arm, y, r * thick, r * thick * 1.04, x=x - inset, z=z) for y, x, r, z in rows]
    _loft(mesh, rings, lambda i, j: cuff if rows[i + 1][0] < .92 else sleeve)
    hand = [(.772, .010, .018, .041), (.795, .019, .035, .041), (.840, .025, .042, .036), (.885, .023, .030, .027)]
    x = .257 - inset
    _loft(mesh, [_ring(d.arm, y, rx, rz, x=x, z=z) for y, rx, rz, z in _rows(d, hand, (0, 2, 3))], skin, top=False)
    if d.fine:
        mesh.tube((x - .009, .862, .060), (x - .013, .810, .084), .015, .0105, 6, skin)
    return mesh


def _head(mesh: Mesh, d: Detail, skin, brow, lip=(170, 92, 88), lashes: bool = False, ears: bool = True) -> list:
    """Neck, head, ears and a simple face. Returns the head's rings."""
    _loft(mesh, [_ring(d.arm, y, .047, .047, z=-.008) for y in (1.41, 1.50)], skin, bottom=False, top=False)
    rows = _rows(d, HEAD, (0, 1, 2, 4, 5, 7))
    if not d.fine:
        rows[0] = (1.452, 0, 0, 0, .068)
    rings = [_ring(d.head, y, rx, front, back, z=z) if rx else [(0, y, z)] for y, rx, front, back, z in rows]
    _loft(mesh, rings, skin)
    ear = [(1.505, .108, .007, .010), (1.528, .113, .013, .017), (1.562, .116, .015, .020), (1.582, .112, .008, .011)]
    for s in (1, -1) if ears else ():
        lobes = [_ring(_evenly(6 if d.fine else 4, 0), y, rx, rz, x=x * s, z=-.014)
                 for y, x, rx, rz in _rows(d, ear, (2,))]
        tips = [] if d.fine else [[(.110 * s, 1.500, -.014)], [(.110 * s, 1.586, -.014)]]
        _loft(mesh, tips[:1] + lobes + tips[1:], skin)
    eye, lid = linear((44, 32, 34)), linear(brow)
    for s in (1, -1):
        def patch(color, *rows, lift=.004, s=s):
            _strip(mesh, rings, [(y, *sorted((a * s, b * s))) for y, a, b in rows], color, lift)

        if d.fine:
            patch(eye, (1.542, .031, .048), (1.550, .028, .052), (1.567, .028, .052), (1.576, .031, .049))
            patch(linear((236, 236, 240)), (1.564, .032, .040), (1.573, .032, .040), lift=.006)
        else:
            patch(eye, (1.544, .032, .047), (1.559, .029, .050), (1.573, .032, .047))
        patch(lid, (1.590, .021, .061), (1.599, .026, .057))
        if lashes:
            patch(eye, (1.573, .027, .060), (1.581, .030, .055), lift=.006)
    base = [(x, y, _depth(rings, x, y) - .002) for x, y in ((0, 1.556), (-.014, 1.519), (.014, 1.519))]
    tip = (0, 1.525, _depth(rings, 0, 1.525) + .018)
    for a, b in zip(base, base[1:] + base[:1]):
        mesh.face([a, b, tip], skin)
    _strip(mesh, rings, [(1.488, -.014, .014), (1.497, -.020, .020)], linear(lip))
    return rings


def _hair(mesh: Mesh, d: Detail, color, line, volume: float = .016, long: bool = False, sweep: float = 0.0,
          locks: float = 0.0, light=None) -> None:
    """A shell over the skull from a hairline up.

    `line` is (degrees from the front, height) half way round; `sweep` piles the top up to one side, `locks`
    jags the fringe and nape, `light` is a sheen on the crown, and `long` hair hangs below the ears, ends curled in."""
    profile = np.array(HEAD)
    degrees = np.degrees(d.head) % 360
    around = np.minimum(degrees, 360 - degrees)
    jag = (-1.0) ** np.arange(len(d.head))
    heights = np.interp(around, *zip(*line))
    heights += np.where(around < 60, locks * jag, 0) + np.where(around > 120, 2 * locks * jag, 0)

    def shell(y: float, t: float, j: int, lift: float = 0.0) -> tuple:
        """The point `t` out from the skull at height `y`, raised by `lift`."""
        level = max(y, 1.54 if long else 1.51)
        rx, front, back, z = (np.interp(level, profile[:, 0], profile[:, k]) for k in (1, 2, 3, 4))
        flare = 1 + max(1.54 - y, 0) * (.8 if long else 0)
        t *= 1 + sweep * np.sin(d.head[j]) + (8 * locks) * jag[j]
        return _ring(d.head[j:j + 1], y + lift, (rx + t) * flare, front + t, (back + t) * flare, z=z)[0]

    columns = range(len(d.head))
    tuck = -.018 if long else 0
    zig = jag * (.012 if locks else 0)
    rings = [[shell(heights[j], -.012 if long else -.004, j) for j in columns],
             [shell(heights[j] - .004, volume * .6 + tuck, j) for j in columns],
             [shell(heights[j] + max(1.62 - heights[j], .012) * .45, volume, j) for j in columns],
             [shell(max(1.650, heights[j] + .014) + zig[j], volume * 1.25, j) for j in columns],
             [shell(1.686, volume * 1.1, j, volume * .85) for j in columns],
             [(.008 * np.sign(sweep), 1.708 + volume * 1.1, -.012)]]
    rings = _rows(d, rings, (0, 1, 2, 3, 4, 5) if long else (0, 1, 3, 4, 5))
    sheen = color if light is None else light
    _loft(mesh, rings, lambda i, j: sheen if i == len(rings) - 3 else color, bottom=False, top=False)


def _enlarge(mesh: Mesh, by: float = 1.1) -> None:
    """A slightly big head, for charm: scaled about the chin, which drops a little to shorten the neck."""
    mesh.pos = [(x * by, 1.44 + (y - 1.452) * by, z * by) for x, y, z in mesh.pos]


def _limbs(parts: dict, arm: Mesh, leg: Mesh) -> None:
    for name, mesh in (("arm_l", arm), ("arm_r", _mirrored(arm)), ("leg_l", leg), ("leg_r", _mirrored(leg))):
        parts[name] = mesh
    _enlarge(parts["head"])


def _pelvis(mesh: Mesh, d: Detail, cloth) -> None:
    rows = [(.838, .022, .030, .030), (.87, .092, .078, .090), (.93, .152, .098, .108), (.975, .140, .090, .095)]
    _body(mesh, d.torso, _rows(d, rows, (0, 1, 2)), cloth)


def _player() -> dict[str, Mesh]:
    """An orange hooded jacket, navy trousers, white-soled sneakers and a backpack: seen mostly from behind."""
    d, parts = PLAYER, {name: Mesh(colors=True) for name in LIMBS}
    skin, hair = linear((232, 188, 158)), linear((62, 43, 34))
    orange, rib, shade = linear((232, 88, 48)), linear((158, 52, 36)), linear((206, 72, 40))
    navy, pack, pocket = linear((46, 60, 98)), linear((54, 66, 92)), linear((76, 92, 122))
    strap, trim, white = linear((30, 34, 46)), linear((166, 178, 196)), linear((236, 234, 228))

    body = parts["body"]
    _pelvis(body, d, navy)
    panels = lambda i, j: rib if i == 0 else shade if abs(np.cos(d.torso[j] + np.pi / 16)) < .39 else orange
    torso = _body(body, d.torso, [(.895, .164, .110, .114), (.938, .159, .106, .108), (1.05, .155, .102, .100),
                                  (1.17, .168, .113, .108), (1.28, .189, .122, .116), (1.36, .202, .108, .112),
                                  (1.405, .184, .092, .102), (1.44, .125, .074, .088), (1.466, .066, .054, .062)],
                  panels)
    collar = [_ring(d.torso, y, r, r * .95, z=-.006) for y, r in ((1.43, .083), (1.492, .064), (1.485, .048))]
    _loft(body, collar, lambda i, j: orange if i == 0 else rib, bottom=False, top=False)
    _strip(body, torso, [(y, -.008, .008) for y in (.938, 1.05, 1.17, 1.28, 1.36, 1.405, 1.44)], trim, .005)
    for s in (1, -1):
        _strip(body, torso, [(y, *sorted((x * s, (x + .012) * s))) for y, x in ((.99, .100), (1.09, .074))], rib, .006)

    bag = _body(body, d.torso, [(.975, .095, .040, .045), (.995, .128, .058, .068), (1.085, .142, .062, .082),
                                (1.18, .138, .062, .078), (1.255, .118, .056, .058), (1.285, .075, .040, .032)],
                pack, square=3.4, z=-.162)
    front = _body(body, d.torso, [(1.000, .086, .018, .020), (1.018, .104, .022, .034), (1.125, .100, .022, .034),
                                  (1.142, .080, .016, .018)], pocket, square=3.4, z=-.232)
    _strip(body, front, [(1.104, -.082, .082), (1.122, -.080, .080)], trim, .006, front=False)
    _strip(body, front, [(1.042, -.032, .032), (1.070, -.032, .032)], linear((236, 126, 70)), .006, front=False)
    _strip(body, bag, [(1.166, -.112, .112), (1.186, -.110, .110)], trim, .006, front=False)
    # the hood lies over the top of the pack, a seam down its middle
    hood_rows = [(1.222, .040, .008, .010, -.248), (1.248, .100, .022, .028, -.232), (1.322, .136, .048, .062, -.166),
                 (1.405, .134, .062, .068, -.104), (1.452, .112, .066, .064, -.070), (1.478, .082, .052, .052, -.052)]
    hood = [_ring(d.torso, y, rx, front_, back, z=z, square=2.7) for y, rx, front_, back, z in hood_rows]
    _loft(body, hood, lambda i, j: rib if i == 4 else orange)
    _strip(body, hood, [(y, -.006, .006) for y in (1.248, 1.322, 1.405, 1.452)], rib, .004, front=False)
    for s in (1, -1):
        over = [(.094 * s, 1.25, -.218), (.120 * s, 1.40, -.160), (.122 * s, 1.452, -.060), (.120 * s, 1.447, .025)]
        chest = [(x * s, y, _depth(torso, x * s, y) + .012)
                 for x, y in ((.118, 1.405), (.118, 1.36), (.121, 1.28), (.128, 1.17))]
        _band(body, over + chest, .044, strap)
        _band(body, [chest[-1], (.166 * s, 1.07, .012), (.130 * s, 1.03, -.115)], .036, strap)

    head = parts["head"]
    _head(head, d, skin, (58, 40, 32))
    _hair(head, d, hair, ((0, 1.628), (30, 1.620), (52, 1.612), (76, 1.584), (101, 1.588), (126, 1.530),
                          (149, 1.492), (180, 1.482)), volume=.022, sweep=.3, locks=.010, light=linear((84, 58, 43)))
    head.tube((.016, 1.722, -.03), (.046, 1.746, -.072), .024, 0, 6, hair)

    leg = _leg(d, navy)
    _shoe(leg, d, linear((56, 60, 74)), white, heel=white)
    _limbs(parts, _arm(d, orange, rib, skin, thick=1.04), leg)
    return parts


def _office_worker() -> tuple[dict[str, Mesh], tuple, tuple]:
    """Suit jacket, shirt and tie, glasses and a briefcase."""
    d, parts = CROWD, {name: Mesh(colors=True) for name in LIMBS}
    suit, trousers = linear((44, 48, 62)), linear((30, 32, 40))
    skin, hair, leather = linear((226, 180, 150)), linear((26, 22, 24)), linear((76, 46, 30))
    body = parts["body"]
    _pelvis(body, d, trousers)
    torso = _body(body, d.torso, [(.865, .170, .114, .116), (1.04, .150, .100, .100), (1.17, .168, .112, .108),
                                  (1.28, .194, .120, .116), (1.38, .216, .104, .110), (1.425, .185, .086, .098),
                                  (1.462, .064, .056, .062)], suit, square=2.8)
    _strip(body, torso, [(1.19, -.006, .006), (1.28, -.033, .033), (1.38, -.050, .050), (1.425, -.052, .052),
                         (1.458, -.036, .036)], linear((232, 232, 236)), .006)
    _strip(body, torso, [(1.13, -.004, .004), (1.17, -.022, .022), (1.28, -.018, .018), (1.38, -.012, .012),
                         (1.425, -.010, .010), (1.452, -.018, .018)], linear((148, 38, 44)), .012)
    head = parts["head"]
    face = _head(head, d, skin, (30, 24, 24))
    _hair(head, d, hair, ((0, 1.632), (32, 1.632), (80, 1.585), (125, 1.53), (180, 1.498)), sweep=.35)
    frame = linear((60, 62, 70))
    for s in (1, -1):
        for y0, y1, x0, x1 in ((1.535, 1.542, .016, .063), (1.578, 1.586, .016, .063), (1.542, 1.578, .016, .022),
                               (1.542, 1.578, .056, .063)):
            _strip(head, face, [(y, *sorted((x0 * s, x1 * s))) for y in (y0, y1)], frame, .008)
    _strip(head, face, [(1.567, -.017, .017), (1.574, -.017, .017)], frame, .009)

    leg = _leg(d, trousers)
    _shoe(leg, d, linear((34, 26, 24)), linear((24, 20, 20)))
    _limbs(parts, _arm(d, suit, suit, skin), leg)
    case = parts["arm_r"]
    _loft(case, [_ring(d.torso, y, rx, rz, x=-.264, z=.03, square=5)
                 for y, rx, rz in ((.535, .030, .150), (.56, .042, .168), (.735, .034, .162), (.752, .022, .148))],
          leather)
    for z in (-.02, .08):
        case.tube((-.262, .745, z), (-.262, .79, .03), .008, .008, 4, leather)
    return parts, suit, trousers


def _down_jacket() -> tuple[dict[str, Mesh], tuple, tuple]:
    """A quilted down jacket, jeans, sneakers, a cap and a mask."""
    d, parts = CROWD, {name: Mesh(colors=True) for name in LIMBS}
    jacket, jeans = linear((214, 208, 196)), linear((72, 88, 118))
    skin, hair, cap = linear((232, 190, 160)), linear((58, 40, 30)), linear((38, 56, 52))
    body = parts["body"]
    _pelvis(body, d, jeans)
    # the quilting shows front and back: ridges out at the sides would spike through the arms
    torso = _body(body, d.torso, [(.885, .166, .110, .112), (.945, .194, .138, .140), (1.045, .176, .112, .114),
                                  (1.115, .182, .142, .140), (1.19, .178, .116, .116), (1.275, .186, .146, .142),
                                  (1.37, .190, .130, .132), (1.445, .140, .092, .102),
                                  (1.468, .080, .068, .076)], jacket)
    _strip(body, torso, [(y, -.006, .006) for y in (.945, 1.045, 1.115, 1.19, 1.275, 1.37, 1.445)],
           linear((120, 122, 128)), .006)
    collar = [_ring(d.torso, y, r, r, z=-.008) for y, r in ((1.44, .098), (1.495, .086), (1.485, .050))]
    _loft(body, collar, jacket, bottom=False, top=False)

    head = parts["head"]
    face = _head(head, d, skin, (48, 34, 28))
    _hair(head, d, hair, ((0, 1.645), (32, 1.64), (80, 1.57), (125, 1.51), (180, 1.48)), volume=.012)
    mask = linear((238, 240, 242))
    _strip(head, face, [(1.466, -.030, .030), (1.492, -.056, .056), (1.535, -.052, .052)], mask, .022)
    for s in (1, -1):
        a, b = (.05 * s, 1.524, _depth(face, .05 * s, 1.524) + .02), (.116 * s, 1.55, -.004)
        head.face([a, b, (b[0], b[1] + .008, b[2]), (a[0], a[1] + .008, a[2])][::s], mask)
    dome = [(1.632, .134, .130, .140), (1.718, .100, .094, .106)]
    crown = [_ring(d.head, y, rx, front, back, z=-.006) for y, rx, front, back in dome] + [[(0, 1.752, -.008)]]
    _loft(head, crown, cap)
    peak = [(-.094, 1.642, .098), (-.064, 1.630, .184), (0, 1.628, .206), (.064, 1.630, .184), (.094, 1.642, .098)]
    under = [(x, y - .014, z) for x, y, z in peak]
    head.face(peak, cap)
    head.face(under[::-1], cap)
    for i in range(len(peak) - 1):
        head.face([under[i], under[i + 1], peak[i + 1], peak[i]], cap)

    leg = _leg(d, jeans, slim=1.06)
    _shoe(leg, d, linear((190, 66, 52)), linear((236, 234, 228)), width=1.08)
    _limbs(parts, _arm(d, jacket, jacket, skin, thick=1.28, inset=-.012, puff=(1.22, 1.14)), leg)
    return parts, jacket, jeans


def _woman() -> tuple[dict[str, Mesh], tuple, tuple]:
    """Long hair, a short jacket over a flared skirt, tights and a tote."""
    d, parts = CROWD, {name: Mesh(colors=True) for name in LIMBS}
    jacket, skirt = linear((170, 62, 58)), linear((40, 40, 46))
    skin, hair, tights = linear((236, 194, 168)), linear((62, 38, 28)), linear((62, 48, 50))
    canvas, leather = linear((216, 200, 166)), linear((62, 42, 36))
    body = parts["body"]
    _body(body, d.torso, [(SKIRT_HEM, .200, .204, .208), (.80, .172, .140, .150), (.93, .150, .106, .122),
                          (1.02, .116, .082, .084)], skirt, square=2.0)
    torso = _body(body, d.torso, [(.965, .140, .100, .102), (1.06, .126, .086, .088), (1.17, .146, .106, .098),
                                  (1.27, .166, .118, .102), (1.36, .186, .096, .100), (1.42, .156, .078, .090),
                                  (1.462, .058, .050, .056)], jacket)
    _strip(body, torso, [(1.27, -.004, .004), (1.36, -.028, .028), (1.42, -.040, .040), (1.455, -.030, .030)],
           linear((244, 238, 228)), .007)

    head = parts["head"]
    _head(head, d, skin, (52, 32, 28), lip=(190, 76, 84), lashes=True, ears=False)
    _hair(head, d, hair, ((0, 1.628), (32, 1.622), (80, 1.40), (125, 1.375), (180, 1.325)), volume=.024, long=True,
          sweep=.25, light=linear((86, 56, 40)))
    head.face([(-.105, 1.37, -.06), (.105, 1.37, -.06), (.105, 1.54, -.06), (-.105, 1.54, -.06)], hair)

    leg = _leg(d, tights, lining=skirt, slim=.82)
    _shoe(leg, d, leather, leather, width=.86)
    _limbs(parts, _arm(d, jacket, jacket, skin, thick=.86, inset=.022), leg)
    tote = parts["arm_l"]
    bag = [_ring(d.torso, y, rx, rz, x=.268, z=.035, square=5)
           for y, rx, rz in ((.475, .032, .118), (.50, .040, .128), (.70, .022, .145))]
    _loft(tote, bag, canvas, top=False)
    tote.face(bag[-1], leather)
    for x in (.252, .284):
        for z, grip in ((-.04, .015), (.11, .055)):
            tote.tube((x, .695, z), (.262, .80, grip), .007, .007, 4, leather)
    return parts, jacket, skirt


def _long_coat() -> tuple[dict[str, Mesh], tuple, tuple]:
    """A long coat whose skirts go with the legs, a scarf and short boots."""
    d, parts = CROWD, {name: Mesh(colors=True) for name in LIMBS}
    coat, trousers = linear((98, 112, 96)), linear((150, 134, 110))
    skin, hair, scarf = linear((222, 172, 140)), linear((32, 26, 26)), linear((204, 142, 52))
    boot = linear((70, 46, 34))
    body = parts["body"]
    _pelvis(body, d, trousers)
    torso = _body(body, d.torso, [(.93, .164, .112, .114), (1.04, .150, .100, .102), (1.17, .170, .114, .112),
                                  (1.28, .196, .122, .118), (1.375, .214, .108, .114), (1.425, .186, .090, .102),
                                  (1.462, .070, .058, .066)], coat, square=2.8)
    wrap = [(1.395, .090, .088, .092), (1.445, .110, .110, .102), (1.484, .060, .062, .060)]
    _loft(body, [_ring(d.torso, y, rx, front, back, z=-.006) for y, rx, front, back in wrap], scarf, bottom=False,
          top=False)
    _strip(body, torso, [(1.09, .018, .088), (1.17, .020, .086), (1.28, .022, .084), (1.375, .016, .076),
                         (1.425, .012, .072)], scarf, .022)
    _strip(body, torso, [(1.17, -.074, -.008), (1.28, -.078, -.010), (1.375, -.075, -.006), (1.425, -.072, -.004)],
           scarf, .018, front=False)
    for y in (1.0, 1.12, 1.24):
        _strip(body, torso, [(y, -.052, -.030), (y + .022, -.052, -.030)], linear((46, 40, 34)), .008)

    head = parts["head"]
    _head(head, d, skin, (34, 26, 26))
    _hair(head, d, hair, ((0, 1.624), (32, 1.612), (80, 1.55), (125, 1.49), (180, 1.47)), volume=.027,
          sweep=-.3)

    leg = _leg(d, trousers, hem=.16)
    _shoe(leg, d, boot, linear((36, 28, 24)))
    shaft = [_ring(d.leg, y, r, r * 1.05, x=LEG_X, z=z) for y, r, z in ((.095, .052, -.012), (.19, .056, -.004))]
    _loft(leg, shaft, boot, bottom=False)
    # half a coat round each leg, flat where the two meet: too close to see a slit, too far apart to be welded
    half = np.radians((0, 50, 90, 130, 180))
    tails = [[(max(x, .0002), y, z) for x, y, z in _ring(half, y, rx, depth, square=2.8)]
             for y, rx, depth in ((.55, .204, .142), (.93, .167, .115), (.985, .140, .095))]
    _loft(leg, tails, coat)
    _limbs(parts, _arm(d, coat, coat, skin, thick=1.14, inset=-.004), leg)
    return parts, coat, trousers


def build_pedestrians() -> None:
    """The crowd's nodes of props.glb."""
    crowd = {"person_a": _office_worker, "person_b": _down_jacket, "person_c": _woman, "person_d": _long_coat}
    for name, build in crowd.items():
        parts, top, trousers = build()
        whole = Mesh(uvs=True, colors=True)
        # second half: 1 = top, 2 = trousers or skirt, so the game can dress each pedestrian; 0 = keep the colour
        clothing = {top: 1, trousers: 2}
        for part, mesh in parts.items():
            whole.pos += mesh.pos
            whole.sizes += mesh.sizes
            whole.col += mesh.col
            whole.uv0 += [(LIMBS[part], clothing.get(colour, 0)) for colour in mesh.col]
        whole.object(name, paint(), smooth=42)


def build_character(path) -> None:
    """character.glb: the player as separate nodes with their origins at the joints."""
    reset_scene()
    for name, mesh in _player().items():
        mesh.object(name, paint(), location=JOINTS[name], smooth=42)
    export_glb(path)

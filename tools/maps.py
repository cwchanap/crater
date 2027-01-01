"""The night light map, the detailed minimaps and the whole-city overview."""
import io

import numpy as np
import shapely
from PIL import Image, ImageDraw

from area import BOUNDS
from common import polygons, rng
from districts.shinjuku import CONCOURSE

# px a metre of both, so that a wider map keeps their sharpness
SCALE = 0.5
# of the minimap's palette
COLOURS = 56
# the light a big screen throws, as a whole moving picture: cool white
SCREEN_COLOUR = (190, 205, 255)
# the light each colour of the game's sign palette (src/signs.ts) casts
SIGN_COLORS = [(255, 70, 92), (255, 148, 40), (255, 222, 86), (96, 255, 148),
               (70, 214, 255), (96, 130, 255), (255, 72, 170), (255, 244, 232)]


def image_size(finer: int = 1, bounds=BOUNDS) -> tuple[int, int, float]:
    """Width and height (px) of an image of the bounds drawn `finer` times over, and its px a metre."""
    x0, z0, x1, z1 = bounds
    px = SCALE * finer
    return round((x1 - x0) * px), round((z1 - z0) * px), px


def _png(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()


def overview(sheets) -> bytes:
    """All the sections east of the western grid, at eight metres per pixel. The bay shows through the gaps."""
    west, north, east, south = shapely.total_bounds([shapely.box(*box) for _, box, _ in sheets])
    image = Image.new("RGBA", (round((east - west) / 8), round((south - north) / 8)))

    def pixels(box, x, z, scale):
        return tuple(round((v - origin) * scale) for v, origin in zip(box, (x, z, x, z)))

    for path, (x, z, *_), tiles in sheets:
        with Image.open(path) as sheet:
            for box in tiles:
                left, top, right, bottom = pixels(box, west, north, 1 / 8)
                tile = sheet.crop(pixels(box, x, z, SCALE)).convert("RGB")
                image.paste(tile.resize((right - left, bottom - top), Image.Resampling.LANCZOS), (left, top))
    return _png(image.quantize(128, dither=Image.Dither.NONE))


def glow(lamps: list, signs: list, screens: list, edges: list, concourse, in_nightlife, stores: list, bounds=BOUNDS) -> bytes:
    """Additive soft lights from lamps, signs, big screens, shopfronts, the stores one can enter and the concourse, tone
    mapped to 8 bits."""
    width, height, px = image_size(bounds=bounds)
    light = np.zeros((height, width, 3), np.float32)

    def splat(x, z, color, strength, radius):
        cx, cz = (x - bounds[0]) * px, (z - bounds[1]) * px
        sigma = radius * px
        reach = int(sigma * 2.2) + 1
        i0, i1 = max(int(cx) - reach, 0), min(int(cx) + reach + 1, width)
        j0, j1 = max(int(cz) - reach, 0), min(int(cz) + reach + 1, height)
        if i0 >= i1 or j0 >= j1:
            return
        gx = np.exp(-((np.arange(i0, i1) + 0.5 - cx) / sigma) ** 2)
        gz = np.exp(-((np.arange(j0, j1) + 0.5 - cz) / sigma) ** 2)
        light[j0:j1, i0:i1] += np.outer(gz, gx)[..., None] * (np.asarray(color, np.float32) / 255 * strength)

    for x, z in zip(lamps[0::3], lamps[1::3]):
        splat(x, z, (255, 176, 96), 0.42, 11.0)
    for s in signs:
        splat(s["x"] + s["nx"] * 2.0, s["z"] + s["nz"] * 2.0, SIGN_COLORS[s["c"]], 0.08 + 0.008 * s["w"] * s["h"], 9.0)
    for s in screens:
        # the larger the picture, the further out its light reaches
        size = (s["w"] * s["h"]) ** 0.5
        for out, strength, radius in ((0.6, 0.55, size), (1.6, 0.3, 2.2 * size)):
            splat(s["x"] + s["nx"] * size * out, s["z"] + s["nz"] * size * out, SCREEN_COLOUR, strength, radius)
    g = rng("shopfronts")
    for e in edges:
        for along in np.arange(min(3.0, e["len"] / 2), e["len"], 6.0):
            p = e["a"] + e["u"] * along + e["n"] * 2.0
            if in_nightlife(*p):
                color = g.choice([(255, 180, 100), (255, 208, 150), (255, 90, 130), (255, 90, 130), (90, 180, 255), (190, 110, 255)])
                splat(p[0], p[1], color, 0.13, 7.0)
            else:
                splat(p[0], p[1], (255, 200, 140), 0.05, 7.0)
    # the stores one can enter pour cool white light over their pavement
    for store in stores:
        for x in np.array((-0.28, 0.0, 0.28)) * store["kind"].size[0]:
            splat(*store["frame"].point(x, 1.6), (208, 230, 255), 0.3, 3.5)
    shapely.prepare(concourse)
    x0, z0, x1, z1 = CONCOURSE
    for x, z in np.stack(np.meshgrid(np.arange(x0, x1, 9.0), np.arange(z0, z1, 9.0)), -1).reshape(-1, 2):
        if concourse.contains(shapely.Point(x, z)):
            splat(x, z, (210, 224, 255), 0.11, 9.0)
    # a broad wash, so whole districts read as bright and not only the sources
    broad = [Image.fromarray(light[..., k]).resize((width // 10, height // 10), Image.BOX)
             .resize((width, height), Image.BICUBIC) for k in range(3)]
    light += 0.4 * np.maximum(np.stack([np.asarray(b) for b in broad], -1), 0.0)
    mapped = 1.0 - np.exp(-light * 1.1)
    return _png(Image.fromarray((mapped * 255).astype(np.uint8), "RGB"))


def minimap(layers: dict, deck, footprints: list, floors, bounds=BOUNDS) -> bytes:
    """North-up dark map without text, drawn at double size and scaled down. `footprints`: (polygon, height);
    `floors`: what one can walk indoors, lighter than the walls around it."""
    width, height, px = image_size(2, bounds)
    image = Image.new("RGB", (width, height), (30, 34, 46))
    draw = ImageDraw.Draw(image)

    def fill(geom, color):
        for poly in polygons(geom, 2.0):
            outline = [(np.asarray(ring.coords) - bounds[:2]) * px for ring in (poly.exterior, *poly.interiors)]
            if not poly.interiors:
                draw.polygon(outline[0].ravel().tolist(), fill=color)
                continue
            # through a mask just large enough, so that the holes keep what is under them
            left, top = np.floor(outline[0].min(axis=0)).astype(int).tolist()
            right, bottom = np.ceil(outline[0].max(axis=0)).astype(int).tolist()
            mask = Image.new("L", (right - left + 1, bottom - top + 1), 0)
            mask_draw = ImageDraw.Draw(mask)
            for k, ring in enumerate(outline):
                mask_draw.polygon((ring - (left, top)).ravel().tolist(), fill=0 if k else 255)
            image.paste(color, (left, top, left + mask.width, top + mask.height), mask)

    fill(layers["park"], (30, 66, 46))
    fill(layers["water"], (34, 66, 108))
    fill(layers["path"], (58, 58, 66))
    fill(layers["gravel"], (96, 92, 82))
    fill(layers["road"], (92, 100, 120))
    fill(deck, (84, 72, 62))
    for geom, top in footprints:
        fill(geom, (58, 68, 96) if top < 60 else (102, 120, 164))
    fill(floors, (140, 128, 112))
    smooth = image.resize((width // 2, height // 2), Image.LANCZOS)
    return _png(smooth.quantize(COLOURS, dither=Image.Dither.NONE))


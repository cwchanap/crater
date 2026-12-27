"""stores.glb: every kind of store one can walk into (docs/stores.md), each in its own frame under its own names."""
from pathlib import Path

import store_donki
import store_konbini
import store_yen100
from meshes import export_glb, reset_scene
from store_kit import store_materials

SHOPS = (store_konbini.SHOP, store_donki.SHOP, store_yen100.SHOP)


def build_stores(path: Path) -> None:
    """stores.glb with the nodes of docs/stores.md."""
    reset_scene()
    materials = store_materials()
    for shop in SHOPS:
        shop.build(materials)
    export_glb(path, normals=False)

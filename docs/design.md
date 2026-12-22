# Crater: walkable Shinjuku in the browser

A hobby game: walk around a recognisable, atmospheric Shinjuku built from open data. Priorities, in order:
it feels good to walk in, it looks like Shinjuku (dense, neon, towers to the west), it is easy to extend to other
districts, it is cheap to run (static files, no server). KISS and YAGNI apply everywhere: no ECS, no physics engine,
no state library, no plugin system.

## Shape

    data/raw (downloaded)  ->  tools/prepare.py (shapely)  ->  data/work/*.json
                           ->  tools/build_world.py (Blender bpy)  ->  public/world/*   ->  src/ (Three.js, TypeScript, Vite)

`public/world/` is the only contract between the pipeline and the game. The game knows nothing about OSM or PLATEAU.
Moving to another district means editing `tools/area.py` and re-running the pipeline.

Coordinates everywhere after `prepare.py`: metres, +X east, +Y up, -Z north, origin at Shinjuku Station
(`ORIGIN` in `tools/area.py`). Play bounds about x -1130..860, z -1000..665.

Simplifications: the ground is flat (y = 0). The west exit's two-level streets and the underground city are out of
scope. JR/Odakyu/Keio tracks become one elevated deck (top y = 6, underside 4.8) that the player walks beneath;
this keeps east and west connected everywhere and matches how the real concourses sit under the tracks. Koshu-kaido
passes under it too. Subways are ignored.

## Data

| Source | Used for | Licence |
|---|---|---|
| PLATEAU 2023 (MLIT), via Pacific Spatial Solutions' "flateau" GeoPackages | building footprints, measured height, storeys, usage | CC BY 4.0 / PLATEAU site policy |
| OpenStreetMap, via Overture Maps 2026-12-16 | roads, rail, landmark building parts, trees, lamps, crossings, vending machines, signals, parks | ODbL |
| Overture Places | shop names on signs | CDLA-Permissive 2.0 |

Rules:
- Buildings come from PLATEAU. For Overture buildings that have height-bearing parts and are landmarks/towers
  (about 60 m and up), use the Overture parts and drop the PLATEAU footprints they cover (>50%), because PLATEAU LOD1
  extrudes a whole podium to tower height (e.g. Busta/JR Miraina Tower at 64,-170 north-up is 18,000 m2 at 134 m, and
  Sumitomo Building's atrium). Keep a small, commented override table for footprints that are still wrong.
- PLATEAU footprints mostly over the rail deck (platform roofs, station halls) sit ON the deck, no collision below.
- Signs: only confident places (>= 0.75) of public-facing kinds: food, drink, shops, karaoke, arcades, cinemas, hotels,
  convenience stores, banks. Never people, clinics, lawyers/accountants, religious or adult businesses.

## Contract: `public/world/`

- `city.glb` — meshopt-compressed. Buildings merged into ~250 m chunks (node names `buildings_<i>_<j>`), material
  `building`. Attributes: `TEXCOORD_0` = (metres along the wall, metres above ground), `COLOR_0` = facade tint,
  `TEXCOORD_1` = (style + seed, floor height in m) where style is an int and seed is in [0, 0.99).
  Styles: 0 roof, 1 glass office, 2 concrete/tile office, 3 apartments, 4 shop/entertainment, 5 house/small mixed,
  6 plain (no windows: decks, plant rooms, monuments).
  Ground and infrastructure nodes, one per material name: `sidewalk`, `road`, `marking`, `path`, `park`, `water`,
  `rail_deck`, `rail_track`, `concourse` (floor under the station part of the deck). Ground layers are separated in height by a
  few cm so nothing z-fights. Triangle budget for the file ~1.2 M, size budget ~8 MB.
- `props.glb` — small instanced models modelled in Blender, one node each, origin at the base, facing +Z, vertex-coloured
  with plain materials; emissive parts use a material whose name starts with `glow_`: `tree_a`, `tree_b`, `lamp`,
  `vending`, `signal`, `person_*` see below.
- `character.glb` — the player, low-poly stylised person ~1.7 m tall, separate named nodes with pivots at the joints for
  code animation: `body`, `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`.
- `collision.json` — `{ polygons: [[height, x0, z0, x1, z1, ...], ...] }` solid footprints from the ground (metres, 1 decimal).
  Includes a few bridge/deck piers if modelled. Nothing the player should walk under.
- `glow.png` — 1024 px wide top-down night light map covering the bounds: warm street lamps, coloured light spilled from signs and
  shopfronts, brightest in Kabukicho / Shinjuku-dori / the west exit camera shops. The game samples it by world xz to light ground, lower walls
  and characters at night. This replaces hundreds of real lights.
- `minimap.png` — 1024 px wide north-up map covering the bounds, dark theme, no text.
- `world.json`:

      { "bounds": {minX,maxX,minZ,maxZ},
        "attribution": [string],
        "landmarks": [{ "id","name","nameJa","x","z","spawn": [x,z,yawRadians],"height" }],
        "streets": [{ "name","nameEn"?, "points":[x,z,...] }],              // for the "where am I" label
        "areas": [{ "name","nameJa","x","z","r" }],                           // Kabukicho, Nishi-Shinjuku, ...
        "signs": [{ "t": text, "x","y","z","nx","nz", "w","h", "v": 0|1, "c": 0..7 }],
                 // centre, outward normal in xz, size in m; v=1 vertical blade sign projecting from the wall; c = palette index
        "props": { "tree": [x,z,scale,...], "lamp": [x,z,yaw,...], "vending": [x,z,yaw,...], "signal": [x,z,yaw,...] },
        "walks": [[x,z,x,z,...], ...] }                                        // open-air lines pedestrians can follow

  All spawn points, walks and props must be clear of collision polygons.

## Game (`src/`)

One small module per concern, plain classes/functions, `main.ts` wires them: `world` (load), `materials` (facade shader),
`signs`, `props`, `player`, `camera`, `collision`, `crowd`, `sky` (day/night), `input` (keyboard/mouse + touch), `hud`.

- Third-person by default, first-person toggle. Walk, run, hop. Slides along walls. Camera never ends up inside a building.
- Night is the default mood; day is a toggle. Night: lit windows, shopfront glow at street level, neon signs, glow map, bloom.
- Light crowd of instanced pedestrians on the walk lines.
- HUD: area/street name (Japanese + English), round minimap with heading, landmark fast-travel menu, controls hint, attribution.
- Works on a laptop at 60 fps and on a phone with touch controls.
- Served as static files from any relative path (`base: './'`), and has to run inside a sandboxed iframe with a strict
  CSP: no external requests at all, pointer lock may be refused (drag-to-look must always work), localStorage may throw.

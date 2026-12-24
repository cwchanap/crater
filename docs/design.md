# Crater: walkable Shinjuku in the browser

A hobby game: walk around a recognisable, atmospheric Shinjuku built from open data. Priorities, in order:
it feels good to walk in, it looks like Shinjuku (dense, neon, towers to the west), it is easy to extend to other
districts, it is cheap to run (static files, no server). KISS and YAGNI apply everywhere: no ECS, no physics engine,
no state library, no plugin system.

## Shape

    data/raw (downloaded)  ->  tools/prepare.py (shapely)  ->  data/work/city.json
                           ->  tools/build_world.py (Blender bpy)  ->  public/world/*   ->  src/ (Three.js, TypeScript, Vite)

`prepare.py` also plans the station under the streets (`tools/station.py` and the `station_*.py` beside it, to
`station.json` and `data/work/station_mesh.json`), which `tools/build_station.py` turns into `station.glb`.

`public/world/` is the only contract between the pipeline and the game. The game knows nothing about OSM or PLATEAU.
`tools/build.sh` runs the whole pipeline, with `tools/test_scatter.py` and `tools/test_walks.py` before and `tools/check_world.py` at the end of it.

Moving to another district takes more than the bounding box:

- `tools/area.py`: bounding box, origin, play bounds, PLATEAU wards and a current Overture release.
- `tools/shinjuku.py`: everything else particular to the place: area names, landmarks and their spawn points, the
  Ichibangai gate, station name board, shrine and Gyoen gate placement, building overrides (podium heights, clamps,
  colours), nightlife boxes and bar alleys, the station passage and concourse, sign hot spots and streets with stacked
  signs, and the places `check_world.py` walks to.
- The hand-built models (`landmarks.py`, `shrine.py`, `monuments.py`), the calls to them in `prepare.py` and
  `build_world.py`, the shrine hall that `buildings.py` swaps for one and the gate placement in `guide.py` (a sign
  gantry facing north up its street, with the first spawn across the avenue) are Shinjuku's: remove or replace them.
- Delete `data/raw`, so the downloads are made again for the new box, and re-run `tools/build.sh`.

Coordinates everywhere after `prepare.py`: metres, +X east, +Y up, -Z north, origin at Shinjuku Station
(`ORIGIN` in `tools/area.py`). Play bounds about x -1130..860, z -1000..665.

Simplifications: the ground is flat (y = 0). The west exit's two-level streets are out of scope; the station halls
under the ground are in, see [station.md](station.md). JR/Odakyu/Keio tracks become one elevated deck (top y = 6,
underside 4.8) that the player walks beneath; this keeps east and west connected everywhere and matches how the real
concourses sit under the tracks. Koshu-kaido passes under it too. Subway platforms and trains are not modelled.

## Data

| Source | Used for | Licence |
|---|---|---|
| PLATEAU 2023 (MLIT), via Pacific Spatial Solutions' "flateau" GeoPackages | building footprints, measured height, storeys, usage | CC BY 4.0 / PLATEAU site policy |
| OpenStreetMap, via Overture Maps 2026-12-16 | roads, rail, landmark building parts, trees, lamps, crossings, vending machines, signals, parks | ODbL |
| Overture Places | shop names on signs | CDLA-Permissive 2.0 |
| PLATEAU 2025 underground model (MLIT), LOD4 | the station halls and stairs (`data/raw/station.parquet`) | CC BY 4.0 / PLATEAU site policy |

Overture deletes a release after 60 days, so `tools/fetch_overture.py` keeps only what the pipeline reads (the
bounding box plus a small margin, and the columns it uses) and those layer files, `data/raw/*.parquet`, about 2.4 MB,
are kept with DVC, like the finished `public/world/` (see the README). A file that exists is not fetched again. The
PLATEAU GeoPackages stay available, so they are not stored and `tools/fetch_plateau.py` downloads them.

Rules:
- Buildings come from PLATEAU. For Overture buildings that have height-bearing parts and are landmarks/towers
  (about 60 m and up), use the Overture parts and drop the PLATEAU footprints they cover (>50%), because PLATEAU LOD1
  extrudes a whole podium to tower height (e.g. Busta/JR Miraina Tower at 64,-170 north-up is 18,000 m2 at 134 m, and
  Sumitomo Building's atrium). Keep a small, commented override table for footprints that are still wrong.
- PLATEAU footprints mostly over the rail deck (platform roofs, station halls) sit ON the deck, no collision below.
- In the bar alleys (Golden Gai, Omoide Yokocho) low buildings are style 5, small mixed-use, at their measured height.
- Hanazono Shrine's main hall is not extruded: an original shrine model stands on its footprint.
- Signs: only confident places (>= 0.75) of public-facing kinds: food, drink, shops, karaoke, arcades, cinemas, hotels,
  convenience stores, banks. Never people, clinics, lawyers/accountants, religious or adult businesses,
  offices, or things that are not shops (bare building names, smoking areas, ticket stands).
- Buildings facing Kabukicho's main streets carry blade signs stacked from 4 m to near the roof. No sign may pass
  into a building, and the same name does not repeat within 18 m. About 4,500 signs in all.
- Street labels use real street names only: mapped ways named after taxi ranks, station exits, bridges or passages
  are left out.
- Relief (`tools/relief.py`) gives the painted walls depth: canopies, awnings and tiled eaves, balconies, fascias,
  copings, posts, AC units, lanterns, rooftop billboards. It follows the measures of `src/facade.ts`, mostly near where
  people walk. A face that carries the wall's pattern has the `TEXCOORD_0` of the wall behind it (just below 0 where it
  turns a corner). Collision ignores relief, so below 2.6 m nothing stands out more than 0.12 m; it keeps clear of
  neighbouring buildings, lamp poles, tree trunks and signs (the deeper it is, the wider the gap beside a sign), and no
  face looks down where the camera would take it for a low ceiling. Tree crowns are sized down to fit beside walls and
  signs (`tools/scatter.py`).

## Contract: `public/world/`

`station.glb` and `station.json` are described in [station.md](station.md), `store.glb` and the `stores` of `world.json`
(convenience stores one can walk into) in [stores.md](stores.md). The ground has a hole over each open
stairwell (its parapets are in `collision.json`), and a landmark below ground carries `"sheet"`.

- `city.glb` — meshopt-compressed. Buildings merged into ~250 m chunks (node names `buildings_<i>_<j>`), material
  `building`. Attributes: `TEXCOORD_0` = (metres along the wall, metres above ground), `COLOR_0` = facade tint,
  `TEXCOORD_1` = (style + seed, floor height in m) where style is an int and seed is in [0, 0.99).
  Styles: 0 roof, 1 glass office, 2 concrete/tile office, 3 apartments, 4 shop/entertainment, 5 house/small mixed,
  6 plain (no windows: decks, plant rooms, monuments), 7 lit trim (bulbs, lanterns, billboard panels: glows in its
  vertex colour, and `TEXCOORD_0.x` is the glow strength instead of a distance). No normals: the chunks are shaded
  flat, and corners that share every attribute are welded. A face that looks down is drawn as a soffit with
  downlights, except in style 0, which stays matte.
  Ground and infrastructure nodes, one per material name: `sidewalk`, `road`, `marking`, `path`, `park`, `water`,
  `rail_deck`, `rail_track`, `concourse` (floor under the station part of the deck). The ground is nearly level: road at
  y = 0, paint 15 mm above it, everything beside the road 20 mm up behind its kerb; the rails stand 16 cm above the
  deck. The depth buffer cannot tell such layers apart far away, so the game also gives them fixed polygon offsets.
  The layers are cut from one drawing on a 1/16 m grid, so neighbours share their edges and every point inside the
  bounds, stairwells apart, has ground under it. Triangle budget for the file ~1.2 M, size budget ~8 MB.
- `props.glb` — small instanced models modelled in Blender, one node each, origin at the base, facing +Z, vertex-coloured
  with plain materials; emissive parts use a material whose name starts with `glow_`: `tree_a` (zelkova), `tree_b`
  (ginkgo), `lamp`, `vending`, `signal`, `signal_ped`, `person_a` .. `person_d`, `car_*` (see Traffic). A node
  `<name>_far` is a light stand-in of the same silhouette and colour, for the trees and the vehicles: the game draws a
  tree in full only within 55 m of the player, a vehicle within 60 m of the camera. On `vending`, `TEXCOORD_0.x` = 1
  marks vertices that keep their colour; the rest, its white shell, takes a colour per machine (trees get a slight tint of their own).
  Pedestrians carry `TEXCOORD_0` = (limb, clothing), whole numbers:
  limb 0 torso and head, 1 `arm_l`, 2 `arm_r`, 3 `leg_l`, 4 `leg_r`; clothing 0 keep the vertex colour, 1 top,
  2 trousers or skirt. Clothing 1 on a leg is a long coat's skirt, which follows that leg only part of the way. The
  game swings arms about y = 1.39 and legs about 0.9, and folds the legs at the knee (0.48). They are an office worker
  (`person_a`, dressed in one dark cloth), someone in a down jacket and cap, a woman with a tote and someone in a long
  coat and scarf; at most 900 triangles each.
- `character.glb` — the player, low-poly stylised person ~1.7 m tall, separate named nodes with pivots at the joints for
  code animation: `body`, `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`. Arm and leg pivots at the same heights as the
  pedestrians'; the game folds them at the elbow (y = 1.125) and knee (0.48), so the mesh has rings there. At most
  3,000 triangles.
- `collision.json` — `{ polygons: [[height, x0, z0, x1, z1, ...], ...] }` solid footprints from the ground (metres, 1 decimal, 2 round
  the stores).
  Includes deck columns, gate posts and, at height 0.1, pond water (paths and bridges across it are cut out). Outer
  rings only. Nothing the player should walk under.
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
        "props": { "tree": [x,z,scale,...], "lamp": [x,z,yaw,...], "vending": [x,z,yaw,...],
                   "signal": [x,z,yaw,...], "signal_ped": [x,z,yaw,...] },
        "walks": [[x,z,x,z,...], ...],                                         // open-air lines pedestrians can follow
        "traffic": { "lanes": [{ "p": [x,z,...], "v": m/s, "next": [lane, ...],
                                 "turn"?: -1|0|1, "group"?: g, "cross"?: [lane, ...], "yield"?: [lane, ...] }],
                     "groups": [[offset s, phase 0|1], ...],
                     "signals": [g, ...], "pedSignals": [g, ...],
                     "crossings": [walk, from, to, g, ...] } }                 // see Traffic

  All spawn points, walks and props must be clear of collision polygons.

## Traffic

Cars drive on the left, on the roads of class tertiary and up; smaller streets stay for walking. The pipeline
works out where a car can go (`tools/traffic.py`, with `roadgraph` for the network, `lanes` for the lines,
`crosswalks` for the crossings with lights and `kerbs` for where walk lines meet the road), the game only moves cars
along those lines.

- A lane is a polyline in driving direction, one per painted lane, ending at the stop line. Where lanes meet, the way
  across (a *turn lane*, the only kind with `turn`: -1 left, 0 straight on, 1 right) is a lane of its own: one lane in,
  one `next`. Consecutive lanes share their end point.
- `cross`: the turn lanes that would touch this one, so that only one of the two may be in use (symmetric; turn lanes
  from the same approach lane are left out). `yield`: those of them that go first when both could (a right turn waits
  for oncoming traffic, a small road for a big one); never circular.
- `group` on a lane that ends at a signal: the lights it obeys. A group is one direction of one junction, or all of
  one pedestrian crossing: it is green, amber and red on a fixed city-wide cycle, shifted by `offset` seconds and by
  half a cycle in phase 1. The state is a pure function of time (`src/lights.ts`, in TypeScript for the cars and
  walkers and in GLSL for the lamps), so nothing is stored.
- The pedestrian light of a crossing goes by the cars it stops: the green walking figure from 1 s after their red
  begins, flashing (2 a second) from 10 s before their green, the red standing figure from 2 s before it until then.
- Cars stop short of the paint as people walk it, so a diagonal's stop lines lie further back.
- A crosswalk is signalled if a signal is mapped within 30 m of it, or if it runs over a trunk or primary road with two
  lanes or more in a direction. A junction of streets is lit if a signal is mapped within 30 m, if both roads have two
  lanes or more in a direction, or if a signalled crosswalk is its own (less than 20 m of lane would be between them).
  Any other signalled crosswalk is a crossing by itself: the lanes end at its stop line and a straight turn lane leads
  over it. If the same road has a lit junction within 150 m, the two are green together.
- `signals`: the group each pole of `props.signal` shows, in the same order; -1 for one that belongs to no lights
  (steady green). Every lit stop line has a pole that faces it.
- `pedSignals`: for each post of `props.signal_ped`, the group of the cars its crossing stops. A post stands on the
  pavement at an end of a lit crossing, beside the crosswalk and facing back across the road, so that it is read from
  the other side. The walk lines' crossings get theirs first (one post serves those that run side by side), then the
  painted crosswalks just past a stop line that still have none. There is none where there is no room (a median is
  painted as road), nor for a painted crosswalk whose cars do not all go by the same lights, nor where the far half of a
  road has other lights than the near one and the near one's would not show (`tools/scatter.py`;
  `tools/check_world.py` counts how many crossings of either kind have one facing each end).
- `crossings`: where a walk line runs over the road (see Walks): the walk's index, metres along it where the road starts
  and ends, and the group of the cars it stops (-1: none, look before you cross), four numbers each. The mouths of small
  streets are among them, though they have no lanes. Two lit stretches
  of one walk with the same timing and only a median between them (under 12 m, straight on, 40 m in all at most) are
  one, so that nobody is left standing on it (`tools/kerbs.py`).
- Lanes only begin (no lane leads there) and end (`next` is empty) at the edge of the play area. The network is closed:
  a car that leaves comes back in at another edge.

`props.glb` holds the vehicles: `car_taxi`, `car_sedan`, `car_kei`, `car_van`, `car_truck`, `car_bus`, each with a
`_far` stand-in, facing +Z, origin on the ground at the centre of the body. `TEXCOORD_0.x` is a whole number: on
painted parts 0 for the body colour (tinted per car) and 1 for what keeps its own colour; on `glow_` parts 0 headlamps
and lit signs, 1 tail lamps (brighter when braking), 2 left and 3 right indicators. On `signal` the glowing parts are
0 green, 1 amber, 2 red; on `signal_ped` 3 the green walking and 4 the red standing figure, each with the lens behind
it, which glows dimly in the same colour. The lit lamp of every signal also carries a halo (`props.ts`, one draw call for
all of them) that does not show from behind. A vehicle signal's is at least a few pixels wide, so that its colour reads
from 150 m and more, and fades out by about 320 m. A pedestrian signal's is for across the street: none within 9 m,
where the figure reads by itself, gone by 140 m, and off in the dark half of a blink.

In the game `traffic.ts` moves the whole city's fleet as plain numbers (car following, lights, giving way, stopping for
the player and anyone on the road) and `vehicles.ts` draws what is in view. Pedestrians set off only on the walking
figure, and only with time to get across before the cars have green; where there is no light they look first, and a car
that has let people pass for a while gets its turn. Cars are solid to the player and stop for anyone in their way. No
lane changes, parking or accidents.

## Walks

**Pedestrians stand on the drawn road (the `road` ground of city.glb) only on a crossing**: a painted crosswalk, or the
mouth of a small street (not tertiary or up) that a pavement carries on across, about square to it and 10 m at most.
`check_world.py` holds the walk lines to this, and `test/walkers.world.test.ts` the crowd.

- `tools/walks.py` lays the lines: mapped footways, pedestrian streets and paths; a pavement beside the roads of class
  tertiary and up; and one just off each edge of residential, living and unclassified streets, about 1 m out, less where
  walls are close, none where there is no room. Nobody walks in such a street where neither side has any.
  `scatter.py` then sets the lamps clear of the lines.
- `tools/kerbs.py` joins the crosswalks to those, and moves what would run along the road to its kerb or cuts it, so no
  line begins or ends on the road; one that reaches a road without a crosswalk ends there. No crossing is longer than
  40 m: nobody gets further within one red.
- The paint of a crosswalk reaches the kerbs, over a median too. Its stripes lie along the road, or across the walk
  where that runs too far from square to the road for stripes along it to stay apart.
- In the game `roadSurface.ts` says whether a point is on the road, and `walkers.ts` neither puts nor pushes anyone
  there off a crossing. On one they keep to the paint, and they wait for it on the pavement. However they are shoved,
  they stay within 2 m of where their line has got them.

## Game (`src/`)

One small module per concern, plain classes/functions, `main.ts` wires them: `world` (load), `scene` (model and
materials), `facade` and `ground` (their shaders), `shading` (shared uniforms), `signs` (with `signLayout`), `boards`,
`props`, `places` (the street and the station's floors: where one can be, see docs/station.md), `underground` (the station
in the running game, drawn by `station` and `stationSigns`), `player`, `camera`, `collision`, `roadSurface`, `crowd`
(draws the `walkers`), `vehicles` (draws the `traffic`, which runs on the `network`), `lights`, `sky` (day/night), `post`
(bloom), `quality`, `input` (keyboard/mouse + touch), `hud` (with `plan`, the minimap below ground), `math`, and for the
stores `stores` (with `storeRooms`), `shop` (with `goods`) and `shopPanel` (with `packs`).

- Third-person by default, first-person toggle. Walk, run, hop. Slides along walls. Camera never ends up inside a building.
  Within about 1.2 m of a wall, tilting down brings it closer instead of higher, so it stays near 3.1 m, under the
  canopies, awnings and eaves (which collision.json does not know).
- Night is the default mood; day is a toggle. Night: lit windows, shopfront glow at street level, neon signs, glow map, bloom.
- Light crowd of instanced pedestrians on the walk lines.
- HUD: area/street name (Japanese + English), round minimap with heading, landmark fast-travel menu, controls hint, attribution.
- Works on a laptop at 60 fps and on a phone with touch controls.
- Served as static files from any relative path (`base: './'`), and has to run inside a sandboxed iframe with a strict
  CSP: no external requests at all, pointer lock may be refused (drag-to-look must always work), localStorage may throw.

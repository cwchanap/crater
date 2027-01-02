# Crater: walkable Tokyo in the browser

A hobby game built from open data. Walk from Shinjuku south through Yoyogi and Harajuku to Shibuya, or east via Yotsuya,
along the Chuo Line or over the Marunouchi Line to Tokyo Station, and from there to Ueno, through all of Minato City with
Odaiba, and to Shinagawa and Haneda Airport, or along the Ginza Line from Shibuya to Asakusa. The walks also reach
Yanaka, Tsukiji and the canals and islands of Koto, and the map takes one to the middle of Osaka. Priorities, in order: it feels
good to walk in, it looks like the place (dense, neon, towers in Nishi-Shinjuku, forest at Meiji Shrine, the Scramble
Crossing), it is easy to extend to other districts, it is cheap to run (static files, no server). KISS and YAGNI apply
everywhere: no ECS, no physics engine, no state library, no plugin system.

## Shape

    data/raw (downloaded)  ->  tools/prepare.py (shapely)          ->  data/work/city.json, public/world/ (JSON, images)
                           ->  tools/build_world.py (Blender bpy)  ->  data/work/ (models)
                           ->  tools/compress.mjs (meshopt)        ->  public/world/ (models)
                           ->  src/ (Three.js, TypeScript, Vite)

`prepare.py` also plans the station under the streets (`tools/station.py` and the `station_*.py` beside it, to
`station.json` and `data/work/station_mesh.json`), which `tools/build_station.py` turns into `station.glb`.

`public/world/` holds the western city and the shared models. For Shinjuku and Shibuya the game also reads
`data/west/`, so corrections can ship between city builds. Edit the two files in `tools/districts/` and run
`python tools/west.py` with the western Overture data to refresh the guide. It uses the same pins, camera targets,
local sights and streets as `prepare.py`. The gate in Kabukicho and the underground arrivals still come from the map.

`python tools/build_west.py` rebuilds the additional buildings against the published `public/world/` and
`data/raw/`. Each point identifies an Overture footprint absent or only partly covered in the published city.
Use the mapped height when present and the matching PLATEAU 2020 survey height otherwise. The mesh,
collision and minimap share a footprint trimmed around existing streets, walks, signs, props and walls.
Four Shinjuku roofs also have mapped building parts above the existing roofline. These add no ground footprint.
When changing the underlying city, check those lots again and drop any that the new survey fills.

`tools/build.sh` runs the western pipeline, with its unit tests (`tools/test_*.py`) before and `tools/check_world.py` at
the end of it.

`tools/yotsuya.py` and `tools/tokyo.py` build the [eastern walk](../README.md#shinjuku-to-tokyo-station)
independently of that DVC snapshot. Vite packages their output from `data/yotsuya/` and `data/tokyo/`.
At startup `src/tokyo.ts` joins their guides, collision shapes and maps to the western city. The five sections of
Shinjuku-dori and the station have rectangular bounds in west-to-east order. They use the same streaming distances
as the western squares. Only the shared portion of two adjacent edges is open to walkers.

`tools/ueno.py` builds the streets from Kanda to Ueno, `tools/haneda.py` those from Shinagawa to the airport,
`tools/chuo_line.py` those along the Chuo Line from Sendagaya to Ochanomizu, `tools/marunouchi_streets.py` those from
Akasaka to Ginza, `tools/ginza_streets.py` Aoyama, Toranomon, Nihombashi and Asakusa and `tools/minato.py` the rest of Minato
City, in three or four parts each and the last in nine, with the western city's own modules, run on another area
(`tools/mapped.py`):
`CRATER_AREA` picks it from `AREAS` in `tools/area.py`, and with it the districts (`tools/districts/ueno.py`) and the
models made by hand (`monuments_ueno.py`, `landmarks_ueno.py`). An area can be a strip: `rows` or `boxes` say which tiles it
has. Of a house or a viaduct on a seam each side draws what lies on its own ground. Only the western city and the sections
laid out by hand draw their houses whole: the builder of an area beside one names its guide in `BESIDE`, to leave those out.
None has signals, traffic, shops to walk into or underground,
so each is a guide like the other eastern sections (`data/ueno/ueno.json`) and its tiles, of 500 m or 250 m. This is the
way to add the next mapped part of Tokyo: an area, a district, what its railway needs of `mapped.Line`, its name in
`src/sections.ts` and its stop in `index.html`. `test/sections.test.ts` then walks it from end to end.

Three things came with Minato City, for any area. Temples, shrines and graveyards are laid out by `tools/precincts.py` within
the district's `HALLS`: halls under sweeping roofs, as many as a footprint takes, their courts, posts with their names, and
rows of stones; `NAMED_HALLS` tells what the map does not. `tools/skyways.py` has the guideway of the Yurikamome, the monorail and
the roads that climb to the Rainbow Bridge, which are level or slope between heights of our own, with their stations. And
`tools/rainbow.py` is the bridge. One walks over it on a sheet, as on a platform of the railway, but an `open` one: the camera
looks over its railings and rises over its steps behind someone on the way down, and people in the street pass under it.
`tools/sea.py` makes the bay and its far shore, one model that is always there and lies just under the tiles. Over it the haze
thins (`bay` of a district, `src/sky.ts`). The matching `sea-map.png` sits behind the map tiles so water between islands
has the same colour as the sea at the shore.

`tools/wards.py` uses the same mapped builder for the walks between lines and out to Tokyo Bay. `tools/ward_tiles.py`
sets out their ground in rectangles, leaving the existing sections in place. The small extensions to Aoyama, Azabu,
Shirokane and Shinagawa share their parents' guides and images. The 43 other walks have their own districts in the Landmarks list.
`tools/ward_sources.py` converts pinned OpenStreetMap and PLATEAU tiles to the street and building records used by
the builder. The walks and their side trips are in `tools/districts/wards.py`. The first places in each list are the
numbered stops in walking order. The count separates them from the side trips. `west_wards.py` beside it has the walks of
Shinjuku, Shibuya, Shinagawa and Toshima, and their models are in `tools/monuments_west_wards.py` and
`tools/landmarks_west_wards.py`. What the models of all wards share is in `tools/monuments_kit.py`. The walks of these four
wards have the tracks and platforms of their lines as scenery. No train stops there yet.

The nine wards span several trips. After the rail entrances are in place, `src/central.ts` adds destinations
and adjusts the numbered walks using `data/central/guide.json`. The map and Places use the same amended route.
`tools/central.py` checks the nine wards' land against the union of the actual tiles, including the western city.
It cuts address and bridge labels at section boundaries so that crossing a seam changes the district code.
`BRIDGES` in `tools/ward_tiles.py` puts the label and the crossing on the same line. Where the survey leaves water
between sidewalks and traffic lanes, the deck width lets `tools/streets.py` fill those gaps on both sides of a join.
Rebuild both sections when moving a shared deck, including Asakusa for Komagata and Odaiba for Nozomi.
Named sights and shopping streets take priority over a block, with the older circular labels outside the mapped area.
The location badge uses the area order within each district. `src/wayfinding.ts` indexes that order once per loaded map.
The Places map labels each split block once, using the widest visible part with room for its name.
Names stay clear of the map controls and credits. Pins remain selectable when their names do not fit.
The extra buildings use one set of plans for their geometry, collision and map outlines on both sides of a seam.

Osaka (`tools/osaka.py`, three areas in `data/osaka/`) is built like a part of Tokyo and has the same game metres, in which it lies
20 km west of Shinjuku. That is out of sight and out of walking reach, and near enough for a float to tell whole
centimetres. So nothing but the map has to know of cities: `src/cities.ts` tells by x alone which one a place is in. The map
shows one city at a time, with a switch between them, and leaves out the distances from one to the other. What only Tokyo has
yet, its trains, bikes, apartments and stores, cannot be picked for Osaka. To add a part of Osaka, go on as for Tokyo with `_in_osaka` in `tools/area.py`.
A further city needs its place on that axis, far from the others, a line in `CITIES`, and its stretch of the axis in `cityAt`.

The Marunouchi and the Ginza Line lie under many of these sections and are none of them: `line.json` in `data/marunouchi/` and
in `data/ginza/` has a box for each of a line's models, which `addLine` puts in `tiles.under`. They stream like tiles, but no
ground, sign or shop is ever theirs. Every builder of streets reads both lines' `street.json` (`tools/metro_street.py`) to
leave their stairs open and to make the parapets solid; the models draw them. What is under the street has the material `metro`
(`src/metro.ts`), which makes its own light.

At eight metres per pixel or farther out, Places draws the western grid, the bay and a single overview of the eastern
sections. Osaka is small enough to do without one. The overview leaves the water between the islands transparent. At street scale `src/cityMap.ts` fetches the
detailed map of each section when its ground first comes into view. Places shows the matching part of the overview
while the streets load and draws arriving sheets once per frame. A fetched picture is released when the street
minimap, Places and Bikes have all stopped showing it. Each canvas stays below the 16.8 megapixel limit of older
iPhones. The shaders get the light map as a square of 4 km round the player, painted anew every 500 m.

The city is one map, and it only grows. Everything heavy (meshes, sign lettering, moving cars) is there only around
the player, so the size of the map costs download space, not frame rate. To add a district:

- `tools/area.py`: grow the bounding box and play bounds, add the PLATEAU wards it touches. Delete `data/raw`, so the
  downloads are made again for the new box.
- `tools/districts/`: each district module lists area names, landmarks and their
  spawn points, building overrides (podium and tower heights, clamps, colours), nightlife boxes and alleys, how many
  signs it gets, its sign hot spots, streets with stacked signs and names that are no shop's, how busy its streets are,
  and the places `check_world.py` walks to. `tools/districts/__init__.py` joins them, and the pipeline reads the joined
  lists. Shinjuku's also places its gate, shrine, park gate and station.
- `tools/monuments_<district>.py` plans what is modelled by hand there (where it stands, which buildings it replaces,
  what is solid) and `tools/landmarks_<district>.py` builds it in Blender, both found by their names.
  `tools/handmade.py` is what the plans share and `tools/drawing.py` what the builders do; a large model has a file of
  its own beside them (`meiji.py`, `gymnasium.py`, `townscape.py`).
- `AT_LEAST` in `tools/check_world.py`: how much of everything the district has at least. `index.html`: its stop on the
  title's line, unless it is in another city.

Coordinates everywhere after `prepare.py`: metres, +X east, +Y up, -Z north, origin at Shinjuku Station
(`ORIGIN` in `tools/area.py`). The western grid spans x -1130..860, z -1000..4000. Shinjuku-dori starts at
x 860 and joins the station square at x 5520. The station covers x 5520..6520, z 470..1470.

Simplifications: the ground is flat (y = 0), so Shibuya's valley and slopes do not show. The west exit's two-level
streets are out of scope; the station halls under Shinjuku are in, see [station.md](station.md). JR/Odakyu/Keio tracks
become one elevated deck (top y = 6, underside 4.8) that the player walks beneath, also through Harajuku, where the real
line runs in a cutting; this keeps east and west connected everywhere and matches how the real concourses sit under the
tracks. Round Shinjuku Station its ground is solid but for the streets and JR's concourses, see
[station.md](station.md). Koshu-kaido passes under it too. With no cutting there is no bridge over one: a railway tunnel
of up to 40 m, or one of a main road of up to 60 m, stays open. A line that shows for a few hundred metres only has no
deck (`NO_RAIL`, the Inokashira Line). The expressways are viaducts higher up, without their ramps. The Yamanote Line
between Shinjuku and Shibuya has its platforms and trains one can ride, see [railway.md](railway.md); Shinjuku's other
platforms can be walked too, but have no trains. The inside of the Meiji Shrine forest is closed to visitors, as it is
in reality: a solid canopy, with single trees along its paths and edges.

## Data

| Source | Used for | Licence |
|---|---|---|
| PLATEAU 2023 (MLIT), via Pacific Spatial Solutions' "flateau" GeoPackages | building footprints, measured height, storeys, usage | CC BY 4.0 / PLATEAU site policy |
| PLATEAU 2020 (MLIT), via indigo-lab and fukuda-A-HU | Shinjuku-dori buildings, the ward walks, buildings across the bay and additional building heights | CC BY 4.0 |
| PLATEAU 2025 (MLIT), via Hikage | Tokyo Station building footprints, heights and roof faces | Public Data License 1.0 / CC BY 4.0 |
| PLATEAU 2022 (MLIT), via Pacific Spatial Solutions | Osaka's buildings | CC BY 4.0 / PLATEAU site policy |
| OpenStreetMap, via Overture Maps 2026-12-16 | roads, rail, landmark building parts, trees, lamps, crossings, vending machines, signals, parks | ODbL |
| OpenStreetMap, via Shogo Hirasawa's Tokyo vector tiles | streets, rail, water, land cover and signs on the new walks and extensions | ODbL / CC BY 4.0 |
| Overture Places | shop names on signs | CDLA-Permissive 2.0 |
| 2020 Census small-area boundaries (e-Stat Japan), via Geolonia | Neighborhood outlines and labels in Shinjuku, Shibuya, Chiyoda, Minato, Koto, Taito and Chuo, and the distant shoreline | CC BY 4.0 |
| PLATEAU 2025 underground model (MLIT), LOD4 | the station halls and stairs (`data/raw/station.parquet`) | CC BY 4.0 / PLATEAU site policy |

Overture deletes a release after 60 days, so `tools/fetch_overture.py` keeps only what the pipeline reads (the
bounding box plus a small margin, and the columns it uses) and those layer files, `data/raw/*.parquet`, about 5.7 MB,
are kept with DVC, like the finished `public/world/` (see the README). A file that exists is not fetched again. The
PLATEAU GeoPackages stay available, so they are not stored and `tools/fetch_plateau.py` downloads them.

Rules:
- Buildings come from PLATEAU. For Overture buildings that have height-bearing parts and are landmarks/towers (about
  60 m and up), use the Overture parts and drop the PLATEAU footprints they cover (>50%), because PLATEAU LOD1
  extrudes a whole podium to tower height (e.g. Busta/JR Miraina Tower at 64,-170 north-up is 18,000 m2 at 134 m, and
  Sumitomo Building's atrium). A part without a height does not count. What is still wrong is listed in the district's
  file: a named building whose height is missing or wrong (`KNOWN_HEIGHT`), added from the map where PLATEAU has
  nothing, and a tower that LOD1 draws as wide as its podium, with its own outline (`PLATEAU_CLAMP`).
- A building that nobody has measured gets the height of its storeys. The survey gives an annex the storeys of its whole
  house, so a footprint too small for its number gets only one.
- PLATEAU footprints mostly over the rail deck (platform roofs, station halls) sit ON the deck, no collision below. Over
  the Yamanote Line's tracks and platforms they are lifted or cut away ([railway.md](railway.md)).
- In the bar alleys (Golden Gai, Omoide Yokocho, Nonbei Yokocho) low buildings are style 5, small mixed-use, at their
  measured height.
- Back streets have small bars (style 5) and homes (style 9) side by side. Of the houses where the survey says only that
  people live there, or nothing, two in three have a bar (`BARS`), if a street, an alley or a lane passes them and they
  stand in no park or garden.
- Hanazono Shrine's main hall is not extruded: an original shrine model stands on its footprint.
- Signs: only confident places (>= 0.75) of public-facing kinds: food, drink, shops, karaoke, arcades, cinemas, hotels,
  convenience stores, banks. Never people, clinics, lawyers/accountants, religious or adult businesses,
  offices, or things that are not shops (bare building names, smoking areas, ticket stands).
- Buildings along the sign streets (Kabukicho's main streets, Takeshita Street, Center-gai) carry blade signs stacked
  from 4 m to near the roof. No sign may pass into a building, and the same name does not repeat within 18 m. 8,600
  signs in all.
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

`station.glb` and `station.json` are described in [station.md](station.md), `stores.glb` and the `stores` of `world.json`
(the shops one can walk into) in [stores.md](stores.md), the `bikes` in [bikes.md](bikes.md), `railway.json` and
`train.glb` in [railway.md](railway.md). The apartments to rent are not in it but in the game, see
[apartments.md](apartments.md). The ground has a hole over each open
stairwell (its parapets are in `collision.json`), and a landmark below ground carries `"sheet"`.

- `tiles/<i>_<j>.glb` — the city cut into squares of 500 m (`i` counts east from `minX`, `j` south from `minZ`),
  meshopt-compressed, all in the city's own coordinates. The game holds those around the player and drops the others.
  Whatever lies across an edge belongs to the tile its middle is in. Buildings are merged into 250 m chunks for culling
  (node names `buildings_<a>_<b>`), material `building`. Attributes: `TEXCOORD_0` = (metres along the wall, metres
  above ground), `COLOR_0` = facade tint, `TEXCOORD_1` = (style + seed, floor height in m) where style is an int and
  seed is in [0, 0.99). Styles: 0 roof, 1 glass office, 2 concrete/tile office, 3 apartments, 4 shop/entertainment,
  5 house/small mixed, 6 plain (no windows: decks, plant rooms, monuments), 7 lit trim (bulbs, lanterns, billboard
  panels: glows in its vertex colour, and `TEXCOORD_0.x` is the glow strength instead of a distance), 8 big screen (a
  moving picture: `TEXCOORD_0` runs 0..1 across and up it, and `TEXCOORD_1.y` is its width over its height), 9 home (as
  5, with front doors and garages where that has shops and bars). No normals: the chunks are shaded flat, and corners
  that share every attribute are welded, so the two sides of a thin sheet stand a little apart. A face that looks down
  is drawn as a soffit with downlights, except in style 0, which stays matte.
  Ground and infrastructure nodes, at most one per material name and tile: `sidewalk`, `road`, `marking`, `path`,
  `gravel` (the paths of Meiji Shrine's grounds), `park`, `water`, `rail_deck`, `rail_track`, `concourse` (floor under
  Shinjuku Station's part of the deck), `viaduct` (the expressways: slab, parapets and pillars, with `TEXCOORD_0` for the
  joints along their edges and the lamps underneath) and `canopy` (the closed forest: treetops as one lumpy surface, with
  `COLOR_0`). The ground is nearly level:
  road at y = 0, paint 15 mm above it, everything beside the road 20 mm up behind its kerb; the rails stand 16 cm above
  the deck. The depth buffer cannot tell such layers apart far away, so the game also gives them fixed polygon offsets.
  The layers are cut from one drawing on a 1/16 m grid, so neighbours share their edges, across tiles too, and every
  point inside the bounds has ground under it, but for the stairwells and the stores, whose floor is in `stores.glb`.
  Budget for a tile: 1.4 MB and 220,000 triangles.
- `skyline.glb` — what stands in for the tiles that are not loaded, always there: one node `skyline_<i>_<j>` per tile
  with material `building` and the same attributes. Every building from about 18 m up as a plain prism with the walls,
  tint, style, seed and floors it has in its tile, so that the windows stay where they are when one takes over from the
  other; every model made by hand that is as high, as it is; the canopy as a low prism. No ground: the game lays a plain
  square under a tile that is not there. At most 2.2 MB.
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
  the stores). They lose corners that are within 0.35 m, but walls and posts no thicker than twice that keep them all, with 2 decimals.
  Includes deck columns, gate posts and, at height 0.1, pond water (paths and bridges across it are cut out). Outer
  rings only. Nothing the player should walk under.
- `glow.png` — top-down night light map covering the bounds at 0.5 px a metre: warm street lamps, coloured light spilled
  from signs, shopfronts and big screens, brightest in Kabukicho, Shinjuku-dori, the west exit camera shops and around
  the Scramble Crossing. The game samples it by world xz to light ground, lower walls and characters at night. This
  replaces thousands of real lights.
- `minimap.png` — north-up map covering the bounds at 0.5 px a metre, dark theme, no text, with a palette to keep it
  small.
- `world.json`:

      { "bounds": {minX,maxX,minZ,maxZ},
        "attribution": [string],
        "tiles": { "size": 500, "names": ["<i>_<j>", ...] },                  // the files under tiles/
        "districts": [{ "id","code","name","nameJa","box": [minX,minZ,maxX,maxZ],     // cover the bounds, north to south
                        "bay"?: [minX,minZ,maxX,maxZ] }],                     // open water, over which the haze is thinner
        "landmarks": [{ "id","district","name","nameJa","x","z","spawn": [x,z,yawRadians],"height","viewDistance"? }],
        "streets": [{ "name","nameEn"?, "points":[x,z,...] }],              // for the "where am I" label
        "areas": [{ "name","nameJa","x","z","r","rings"? }],                  // optional list of x,z outlines
        "signs": [{ "t": text, "x","y","z","nx","nz", "w","h", "v": 0|1, "c": 0..7, "k"?: 0..7 }],
                 // centre, outward normal in xz, size in m; v=1 vertical blade sign projecting from the wall; c = palette index;
                 // k = its look (lightbox, neon, ...), picked by the text where it is left out
        "boards": [[x,z,x,z, lower edge], ...],                                // what hangs over a way, for the camera to pass under
        "props": { "tree": [x,z,scale,...], "lamp": [x,z,yaw,...], "vending": [x,z,yaw,...],
                   "signal": [x,z,yaw,...], "signal_ped": [x,z,yaw,...] },
        "walks": [[x,z,x,z,...], ...],                                         // lines pedestrians can follow at street level
        "busy": [0..1, ...],                                                   // how busy each walk is
        "traffic": { "lanes": [{ "p": [x,z,...], "v": m/s, "next": [lane, ...],
                                 "turn"?: -1|0|1, "group"?: g, "cross"?: [lane, ...], "yield"?: [lane, ...] }],
                     "groups": [[start s, green s, cycle s], ...],
                     "signals": [g, ...], "pedSignals": [g, ...],
                     "crossings": [walk, from, to, g, ...] } }                 // see Traffic

  All spawn points, walks and props must be clear of collision polygons.
  A landmark's x and z position its map pin. Where the arrival camera looks past the pin, `viewDistance` gives
  the distance to the subject for camera tilt. At Shibuya the pin is in the crossing and the view faces Q-FRONT.

## Traffic

Cars drive on the left, on the roads of class tertiary and up; smaller streets stay for walking. The pipeline
works out where a car can go (`tools/traffic.py`, with `roadgraph` for the network, `lanes` for the lines,
`crosswalks` for the crossings with lights and `kerbs` for where walk lines meet the road), the game only moves cars
along those lines.

- A lane is a polyline in driving direction, one per painted lane, ending at the stop line. Where lanes meet, the way
  across (a *turn lane*, the only kind with `turn`: -1 left, 0 straight on, 1 right) is a lane of its own: one lane in,
  one `next`. Consecutive lanes share their end point.
- `cross`: the turn lanes that would touch this one, also those of the junction next door, so that only one of the two
  may be in use (symmetric; turn lanes from the same approach lane are left out). `yield`: those of them that go first
  when both could (a right turn waits for oncoming traffic, a small road for a big one); never circular.
- `group` on a lane that ends at a signal: the lights it obeys. A group is one direction of one junction, or all of
  one pedestrian crossing: `[start, green, cycle]` turns green `start` seconds into every `cycle`, stays so for `green`
  seconds, is amber for 3 s and then red. The state is a pure function of time (`src/lights.ts`, in TypeScript for the
  cars and walkers and in GLSL for the lamps), so nothing is stored. The city runs on a cycle of 52 s, half for each
  direction.
- The pedestrian light of a crossing goes by the cars it stops: the green walking figure from 1 s after their red
  begins, flashing (2 a second) from 10 s before their green, the red standing figure from 2 s before it until then.
- At a scramble crossing (`SCRAMBLES` in a district's file) the cars of both directions stop together while people walk
  every way, diagonals included. Its cycle is twice as long, so that crowds gather, and its walks obey a group of their
  own that is green from the first direction's start to the second one's end: its red is when people go. Nobody sets off
  before the last car is out of the junction. Where only one direction has cars, it has the time of both, and
  the arms without cars have no signal poles.
- At a scramble every waiting lane ends right behind the zebra of its arm, has a stop line, and takes its phase from its
  heading there. A slip road mapped on top of a carriageway is left out, as is an unused U-turn bay beside a scramble.
- Cars stop short of the paint as people walk it, so a diagonal's stop lines lie further back, and one that would lie on
  another crosswalk is moved off it. A change in the number of lanes belongs to a junction only within 15 m of it.
- A crosswalk is signalled if a signal is mapped within 30 m of it, or if it runs over a trunk or primary road with two
  lanes or more in a direction. A junction of streets is lit if a signal is mapped within 30 m, if both roads have two
  lanes or more in a direction, or if a signalled crosswalk is its own (less than 20 m of lane would be between them).
  Any other signalled crosswalk is a crossing by itself: the lanes end at its stop line and a straight turn lane leads
  over it. If the same road has a lit junction within 150 m, the two are green together.
- `signals`: the group each pole of `props.signal` shows, in the same order; -1 for one that belongs to no lights
  (steady green). Every lit stop line has a pole that faces it.
- `pedSignals`: for each post of `props.signal_ped`, the group of the cars its crossing stops, at a scramble that of its
  walks. A post stands on the pavement at an end of a lit crossing, beside the crosswalk and facing back across the
  road, so that it is read from the other side. The walk lines' crossings get theirs first (one post serves those that
  run side by side), then the painted crosswalks just past a stop line that still have none. There is none where there
  is no room (a median is painted as road), nor for a painted crosswalk whose cars do not all go by the same lights,
  nor where the far half of a road has other lights than the near one and the near one's would not show
  (`tools/scatter.py`; `tools/check_world.py` counts how many crossings of either kind have one facing each end).
- `crossings`: where a walk line runs over the road (see Walks): the walk's index, metres along it where the road starts
  and ends, and the group of the cars it stops (-1: look before you cross, as there are no lights or the cars come by
  two different ones), four numbers each. The mouths of small streets are among them, though they have no lanes. Two lit
  stretches of one walk with the same timing and only a median between them (under 12 m, straight on, 40 m in all at
  most) are one, so that nobody is left standing on it (`tools/kerbs.py`).
- Lanes only begin (no lane leads there) and end (`next` is empty) at the edge of the play area.

`props.glb` holds the vehicles: `car_taxi`, `car_sedan`, `car_kei`, `car_van`, `car_truck`, `car_bus`, each with a
`_far` stand-in, facing +Z, origin on the ground at the centre of the body. `TEXCOORD_0.x` is a whole number: on
painted parts 0 for the body colour (tinted per car) and 1 for what keeps its own colour; on `glow_` parts 0 headlamps
and lit signs, 1 tail lamps (brighter when braking), 2 left and 3 right indicators. On `signal` the glowing parts are
0 green, 1 amber, 2 red; on `signal_ped` 3 the green walking and 4 the red standing figure, each with the lens behind
it, which glows dimly in the same colour. The lit lamp of every signal also carries a halo (`props.ts`, one draw call for
all of them) that does not show from behind. A vehicle signal's is at least a few pixels wide, so that its colour reads
from 150 m and more, and fades out by about 320 m. A pedestrian signal's is for across the street: none within 9 m,
where the figure reads by itself, gone by 140 m, and off in the dark half of a blink.

In the game `traffic.ts` moves the cars as plain numbers (car following, lights, giving way, stopping for the player and
anyone on the road) and `vehicles.ts` draws what is in view. There are cars only on the lanes within about 700 m of the
player, as many per kilometre everywhere: a lane that comes into that range is filled out of sight, one that leaves it
is emptied, and a car that drives out of it is taken away, while others come in by the roads from outside. Pedestrians
set off only on the walking figure, and only with time to get across before the cars have green; where there is no light
they look first, and a car that has let people pass for a while gets its turn. Cars are solid to the player and stop for
anyone in their way. No lane changes, parking or accidents.

## Walks

**Pedestrians stand on the drawn road (the `road` ground of the tiles) only on a crossing**: a painted crosswalk, or the
mouth of a small street (not tertiary or up) that a pavement carries on across, about square to it and 10 m at most.
`check_world.py` holds the walk lines to this, and `test/walkers.world.test.ts` the crowd.

- `tools/walks.py` lays the lines: mapped footways, pedestrian streets and paths, but for what goes upstairs for more
  than 30 m (a shorter stretch is a bridge in a garden, drawn flat; the avenues of `PATH_WIDTHS` are walked whatever
  level the map gives them); a pavement beside the roads of class tertiary and up; and one just off each edge of
  residential, living and unclassified streets, about 1 m out, less where walls are close, none where there is no room.
  Nobody walks in such a street where neither side has any. Buildings are solid across their courtyards, as in
  `collision.json`.
- What is made by hand may bring lines of its own (`Monument.walks`), as JR's concourses do.
- `tools/kerbs.py` joins the crosswalks to those, and moves what would run along the road to its kerb or cuts it, so no
  line begins or ends on the road; one that reaches a road without a crosswalk ends there. No crossing is longer than
  40 m, as nobody gets further within one red, or turns a corner out on the road, where no one light speaks for all
  the cars.
- A line over a crosswalk goes on along the pavement it leads to, and shares it where another line has it already. One
  that still comes to less than 20 m is left out, and nobody uses that crosswalk.
- `tools/scramble.py` lays the lines over a scramble side by side, far enough inside the edges of each zebra that
  whoever strays from their line is still on the paint.
- The paint of a crosswalk reaches the kerbs, over a median too, and two that meet at a corner each go on to the
  pavement. Its stripes lie along the road, or across the walk where that runs too far from square to the road for
  stripes along it to stay apart.
- `tools/scatter.py` sets the lamps clear of the lines: along the kerbs, and beside the paths through the parks, just
  beyond the edge of the path, on both sides where that is 8 m or more from the line. `check_world.py` wants a lamp
  within 16 m of nine tenths of those paths.
- In the game `roadSurface.ts` says whether a point is on the road, and `walkers.ts` neither puts nor pushes anyone
  there off a crossing. On one they keep to the paint, and they wait for it on the pavement. However they are shoved,
  they stay within 2 m of where their line has got them.

## Game (`src/`)

One small module per concern, plain classes/functions, `main.ts` wires them: `world` (load), `tiles` (which part of
the city is there), `scene` (model and materials), `facade` and `ground` (their shaders), `shading` (shared uniforms),
`signs` (with `signLayout`), `boards`, `props`, `places` (the street and the station's floors: where one can be, see
docs/station.md), `underground` (the station in the running game, drawn by `station` and `stationSigns`), `player`,
`camera`, `collision`, `roadSurface`, `crowd` (draws the `walkers`), `vehicles` (draws the `traffic`, which runs on
the `network`), `lights`, `sky` (day/night), `post` (bloom), `quality`, `input` (keyboard/mouse + touch), `hud` (with
`plan`, the minimap below ground, and `placesPanel` with its `bigMap`, which `panZoom` moves and on which `railMap` draws the railways), `settingsPanel` (what Esc opens), `wayfinding` (which area, street and district one is in), `cities` (Tokyo or Osaka), `line`
(the line with a stop for each district, on the title and the travel board, and with one for each station aboard a train), `travel` (the dark
between two places), `progress` (where the walk was left, see docs/progress.md) with `startButtons`, `notices` (the prompt and what has just happened), `dom`, `task` and `math`, for the stores `stores`
(with `storeRooms`, `storeModel` and `storeLabels`), `shop` (with `goods`) and `shopPanel` (with `packs`), for the restaurants among
them `meals`, `dining` and `dishes`, for the bikes `bikes`, `rental` and `ride`,
for the Yamanote Line `railway` and what it uses (see docs/railway.md), and for the apartments `apartments` (the list and
the layouts), `homes`, `apartmentRoom`, `interior` (with `furniture`), `entrances` and `leasePanel` (with `floorPlan`).
The shopping malls are `malls` with the modules that docs/malls.md lists, and `wallOpenings`, which cuts their doors into the city.
`dialog` is what the dialogs of stores, apartments, malls and the phone share. The phone is `phone`, with an app in each of
`homesApp`, `bagApp` and `gamesApp` (see docs/phone.md), the last with a module for each game in `src/games/` (see
docs/games.md). The gallery is `gallery` (drawn by `paper`), with `catalogue`, `collection`, `sightseeing`, `photoCamera` and
`photos` behind it (see docs/gallery.md).

- Third-person by default, first-person toggle. They always turn to where they go. The camera starts locked to the
  player: looking around turns them too, and the keys to the sides and back turn them that way while the view stays as it
  is. Unlocked (L), it circles them freely. Walk, run, hop. Slides along walls. Camera never ends up inside a building.
  Within about 1.2 m of a wall, tilting down brings it closer instead of higher, so it stays near 3.1 m, under the
  canopies, awnings and eaves (which collision.json does not know).
- Tiles within about 700 m are loaded, nearest first, and dropped beyond 900 m (450 and 650 m on phones), so the memory
  in use does not grow with the map. While one walks, a new tile is handed to the GPU a mesh per frame; under the title
  and on a trip as many as the frame has time for. What comes in while the city is hidden below ground is handed over
  all the same, so that there is no wait on the way up. Sign lettering comes and goes with its tile.
- Fast travel goes dark for a moment, under the name of the place, until what is around the new spot is there, but
  for 12 s at most.
- Night is the default mood; day is a toggle. Night: lit windows, shopfront glow at street level, neon signs, glow map, bloom.
- A crowd of instanced pedestrians on the walk lines, as dense as `busy` says: packed on Takeshita Street and at the
  Scramble Crossing, a few people in the back streets.
- HUD: district code and area number, area and street name (Japanese, with its reading in the language of the player), round minimap with heading (landmarks
  out of its reach show at its rim up to 1 km away), fast travel from a Places panel,
  controls hint, attribution. In Shinjuku, Shibuya, Chiyoda, Minato, Koto, Taito and Chuo, mapped sights, parks and shopping streets
  take precedence over census neighborhoods. Outside the mapped outlines the nearest local sight or entrance
  by distance relative to its radius wins. A landmark named like an area has its arrival point inside it.
  The Places map fills the screen. It opens on the 1.8 km round the player, is dragged and zoomed from single stores
  out to the whole city. It shows one layer at a time: landmarks, trains, bike stations, apartments or stores. From afar
  it names the districts, closer in the areas and the things themselves (the thresholds are at the top of `bigMap.ts`).
  The trains' layer dims the city, has no other names, and draws lines that share a way side by side, each in its own lane
  (`LANES` in `railMap.ts`: a new line that runs along another needs one). The list at the side has what the layer shows and
  is hidden until asked for; that of the landmarks goes by district. What is tapped on it, or next
  to its middle on Enter, says what
  it is and leads there. Crowded numbers are shifted away from the player and connected to the original pins. The list
  gives straight-line distances to landmarks. For the eastern districts it shows distance along the yellow route up to the
  **Other places** heading, then estimated distance from the start via the nearest point on the route. Choose a sight in its own district to face it. At the
  start of a walk from another district, the player faces down the walk. The title's stops are written out
  in `index.html`, as it shows before `world.json` is there.
- Works on a laptop at 60 fps and on a phone with touch controls.
- Served as static files from any relative path (`base: './'`, see [Hosting](#hosting)), and has to run inside a
  sandboxed iframe with a strict CSP: no external requests at all, pointer lock may be refused (drag-to-look must always
  work), localStorage may throw.

## Hosting

A Cloudflare Worker with static assets and no code (`wrangler.jsonc`) serves `dist/`, the world files with it. Requests
for static assets and their storage are free, code and world go live together, and only changed files are uploaded.
R2 would add a bucket, an upload step and a way to keep the two in step, for no gain at this size.

Its limits are 20,000 files (100,000 on the paid plan) of 25 MiB each. At today's 0.6 MB per 500 m tile:

| | Area | Tiles | Size of the tiles |
|---|---|---|---|
| Shinjuku to Shibuya | 10 km² | 40 | 24 MB |
| The 23 wards | 628 km² | 2,500 | 1.5 GB |
| Tokyo without its islands | 1,800 km² | 7,200 | 4.3 GB |

The tiles fit, then. What does not grow that far are the files that cover the whole map: `world.json`, `collision.json`,
`glow.png`, `minimap.png` and `skyline.glb`, 10 MB together and all loaded before the walk starts. At about ten times
today's area `glow.png` passes 25 MiB, and the wait at the start is too long well before that, wherever they are hosted.
They have to be cut up like the tiles before the map grows much further.

Move `world/` to R2 when a deploy with the whole world becomes too slow, or when the world should be updated without the
game. The game asks for everything under one base URL (`loadWorld('./world/')` in `main.ts`), so little changes there.

The files keep Cloudflare's default caching: the browser asks each time whether its copy is still good, so nobody
starts a walk on tiles from before the last deploy. A page that was open during a deploy keeps its `world.json` and gets
the new tiles with it, until it is reloaded.

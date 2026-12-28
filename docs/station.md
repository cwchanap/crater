# Shinjuku Station, underground

The walkable network under the city, rebuilt from the surveyed 3D model that MLIT publishes: the JR east-west free
passage, the east exit concourse, the Metro Promenade, the west-side subway passages down to Shinjuku-nishiguchi, the
Subnade mall and its arm to Seibu-Shinjuku. About 25,000 m2 on several levels, joined to the street by its real stairs.

Not in the survey, so not here: JR's ticketed concourses, the Odakyu and Keio stations, the west exit plaza and
everything south of about z = -78. Where the survey stops, the opening is closed with a shutter and nothing is invented
behind it, but for four stairs (`STATION_STAIRS`): one at the west end of the free passage stands in for the west exit
plaza, so that the passage can be walked from side to side, and one behind each of JR's gates below ground.

Those are the West, East and Central East Gates (`STATION_GATES`), where the survey has the openings and the game puts open
rows of machines. In the real station JR's concourse goes on from them at the same level. The game has it at street level,
so a small hall behind each gate, level with the floor in front of it, has a stair up to that concourse.

## JR's concourses, under the tracks

These are part of the city, not of `station.glb`: at street level, under the rail deck. `tools/monuments_shinjuku.py`
plans them from the `JR_` tables of `tools/districts/shinjuku.py`, which were read off the footways, gates and stairs that
OpenStreetMap has for the real ones (B1 in the north, 2F in the south), and `tools/landmarks_shinjuku.py` builds them.
Whatever is no passage there is solid. The gates are open, and so are the stairs (`JR_STAIRS`) up to all of platforms 1 to 16
([railway.md](railway.md)). Shops, posters and lockers along the walls are made up. The boards over the gates and
passages are listed as `boards` in `world.json`, so that the camera passes under them.

Which gate, stair and platform is where was checked against JR East's list of platforms and the places of the stairs along
them. What differs, because everything lies on one level under one deck:

- The passage to platforms 5 and 6 leads up to the south concourse; the real one passes below it. So all of the station
  north of Koshu-kaido can be walked without going over a platform.
- Central West Gate leads out to the lane beside the Odakyu building, and the gate to the Odakyu Line in the south to the
  open ground before it. The gates to the Odakyu and Keio lines beside Central West Gate are only named on the boards.
- Some stairs stand a few metres beside the real ones, so that they come up in the middle of their platform.
- The three gates below ground have namesakes in the street above them, where the real station has only the ones below.
- An island has at most one flight for each passage it can be reached from, where the real one may have a stair, an
  escalator and a lift.

## Source

PLATEAU 2025 Shinjuku-ku CityGML v5 (MLIT, PLATEAU site policy, CC BY 4.0 compatible), one file of the zip,
`udx/ubld/53394536_ubld_6697_op.gml`: LOD4 floors, ceilings, walls, doors, closure surfaces, and one installation object
that holds the steps and pillars. Lat/lon plus elevation (T.P. metres).

`tools/fetch_station.py` reads only that member out of the 770 MB zip by HTTP range and writes the polygons, without the
XML, to `data/raw/station.parquet` (DVC). Building the world needs only the parquet.

## Heights

The game's street is flat at y = 0, the real one falls 9 m from the west exit to Yasukuni-dori. So
`y = elevation - street(x, z)`, where `street` is a smooth surface through the real tops of the street exits. Level
floors tilt by two or three degrees at most, stairs still arrive exactly at y = 0, and everything stays under the
ground. Ceilings are the surveyed ones, raised to 2.6 m over the floor where lower (so that every sign fits), and
kept at least 0.4 m below the street, except over stairwells.

## Exits

`tools/districts/shinjuku.py` lists the exits by hand (name, position of the top landing, open or closed). An exit is open when its
top lands on pavement in the game; one that would come up inside a building is closed with a shutter at its foot, except
the JR East Exit and the Central East Exit, whose way out is cut through the ground floor of Lumine Est like the
station passage. Each open exit makes a hole in the ground layers, a 1.05 m parapet round three sides of it (solid in
collision.json), and an entrance sign. Street props, walk lines and signs keep clear of it, and buildings are cut back
2 m in front of its mouth. Exit heights are read from the survey; two thin surveyed walls across stair feet are left
out (`STATION_OPEN`).

## Contract: `public/world/station.glb`

Meshopt-compressed like the tiles, positions only (the shaders work from world position). One mesh per material and
100 m tile, named `<material>_<i>_<j>`; the material name says what it is:

`station_floor`, `station_steps`, `station_ceiling`, `station_wall`, `station_pillar`, `station_shopfront` (doors and
windows of shops, glazed), `station_shutter` (closed ends), `station_gate` (ticket gates, vertex coloured), and
`stairwell` (what stands at street level: parapets and entrance frames; it is drawn with the city, not the station).

At most 1.5 MB and 200,000 triangles.

## Contract: `public/world/station.json`

    { "sheets": [{ "id": string,
                   "points": [x,y,z, ...], "triangles": [a,b,c, ...],   // the walkable floor, stairs as ramps
                   "walls": [[x,z, x,z, ...], ...],                      // solid outlines that bound it, and pillars
                   "wallFloors": [[y, ...], ...],                        // per wall, the floor it stands on at each point
                   "headroom": number }],                                // lowest usual ceiling above the floor
      "holes": [[x,z, ...], ...],       // open stairwells in the street
      "walks": [{ "sheet": index, "points": [x,z, ...] }],              // lines pedestrians can follow
      "signs": [{ "ja","en", "x","y","z", "nx","nz", "w","h", "style": "jr"|"metro"|"subnade"|"exit"|"entrance",
                  "arrow"?: "left"|"right"|"up" }],
      "areas": [{ "name","nameJa","level": "B1", "ring": [x,z, ...] }] } // for the place plate

A sheet never lies over itself in plan, so inside one sheet (x, z) gives one floor height; overlapping levels are
different sheets. Walls close a sheet everywhere except where one walks out of it: onto another sheet, or out to the
street at the top of an open stair. Landmarks in `world.json` may carry `"sheet": index` for a spawn below ground.

A wall stops only those whose floor is within 1 m of the one it stands on: levels cross in plan, and a flight passing
over or under a wall of another level goes free. To the camera it is as high as its sheet's `headroom`. What the model would draw in the way there, up to 2 m over the floor,
is cut away (`Passages` in `tools/station_walls.py`). The two ways to the Marunouchi Line's gates
are cut through the promenade's walls the same way (`Opening` there; where they are stands in `PROMENADE` of
`tools/marunouchi.py`, and [railway.md](railway.md) says what lies behind). `test/walk.test.ts` walks the built files with the game's own code:
out and back in by every exit, onto every sheet.

## In the game

The player is on the street or on one sheet, and collision, floor height and camera ceiling all come from that place.
Leaving the triangles of a sheet means being on whichever other place has a floor within a step of that height; walking
into a hole in the street means being on the sheet under it, and nobody stands in the street over one. Nothing else
decides it: no triggers, no loading.

The station is drawn while the player is in it or near an open stairwell, the city while the player is on the street or
near one, so usually only one of the two costs anything. Below ground the light does not depend on the time of day.

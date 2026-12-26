# The Yamanote Line

A train one can really ride, between Shinjuku, Yoyogi, Harajuku and Shibuya, both ways. The player walks up the stairs of
a station, waits, walks into the car, stands, walks about or sits while the live city goes by, and pays the real fare at
the gate on the way out. The railway is a module of its own in the pipeline (`tools/railway.py` and the
`railway_*.py` beside it) and in the game (`src/railway.ts` and what it uses): another line later is more data.

## What decides what

- **One timetable.** Where every train is, which doors are open and what comes next is a pure function of the game clock
  (as `lights.ts` is for the signals). Trains, doors, platform signs, the screens in the cars and the name plate all read it,
  so they cannot disagree and nothing is stored. On each track a train every 120 s; at most 25 m/s, 0.85 m/s² up and down;
  20 s at a stop with the doors open for most of it.
- **A car is a floor that moves.** Someone aboard is held in the car's own frame (which train, which car, x and z in it).
  Walking, walls and the camera work there as on any floor, and the frame carries them along. The cars are straight, 20 m
  each, and one walks from car to car through the gangways.
- **Platforms and the stairs up to them are sheets**, as the station's floors are (see [station.md](station.md)), only
  above the street: walking decides where one is, with no triggers and no loading. The city stays in view from them.
- **Nobody falls onto the tracks.** The platform's edge is a wall, open only where an open door of a standing train is.
- Trains come from beyond the map and leave it. Who is still aboard after the last station is put down on its platform before
  the train goes on.

## Data

Both tracks and all platforms are OpenStreetMap's (`segment` and `infrastructure` of `data/raw`).

| Station | Inner loop, south | Outer loop, north | To the next stop |
|---|---|---|---|
| JY17 Shinjuku | 14, doors left | 15 | 580 m |
| JY18 Yoyogi | 2, doors left | 1 | 1562 m |
| JY19 Harajuku | 1, doors left | 2 | 1360 m |
| JY20 Shibuya | 2, doors right | 1 | |

Trains keep left. An outline is cut back from the track to leave the train its room, so that the gap at the doors is about
10 cm. The train is modelled after the E235: 11 cars, 220 m, 2.95 m wide, four doors a side, seats along the sides.
Fares are JR East's for an IC card: ¥199 between Shinjuku and Shibuya, ¥155 between any other two.

What stands on the rail deck over a track or platform (station halls, platform roofs) is lifted or cut so that there is
room for trains and people under it, as the real concourses lie over the real platforms. Shinjuku's platforms 13 to 16 are
reached by the stairs of JR's concourses, opened and lengthened up to the platform; the platforms of the other lines there
stay shut. Yoyogi, Harajuku and Shibuya have one entrance with gates each, under the deck; Shibuya's is the Hachiko Gate,
facing the Scramble Crossing.

## Contract: `public/world/railway.json`

    { "line": { "code": "JY", "name", "nameJa", "color": "#rrggbb" },
      "stations": [{ "id", "code": "JY17", "name", "nameJa" }],               // north to south
      "fares": [[yen, ...], ...],                                              // from station to station
      "rail": 6.16,                                                            // y of the rails' top
      "train": { "cars": 11, "length": 20, "width": 2.95, "height": 3.62,      // one car, m
                 "floor": 1.13,                                                // over the rails
                 "doors": [z, ...], "doorWidth": 1.3,                          // the same on both sides
                 "aisle": [x0, z0, x1, z1],                                    // what can be walked on, gangways included
                 "walls": [[x, z, x, z, ...], ...],                            // solid inside: sides, seats, partitions
                 "seats": [[x, z, yaw], ...] },
      "tracks": [{ "id": "inner"|"outer", "name": "for Shibuya & Shinagawa", "nameJa",
                   "points": [x, z, ...],                                      // the way the trains go, across the whole map
                   "stops": [{ "station": index, "platform": "14", "sheet": index,
                               "s": m,                                         // along the track, where the train's middle stops
                               "doors": -1|1 }] }],                            // the side that opens: -1 left, 1 right
      "sheets": [ ... ], "walks": [ ... ], "areas": [ ... ],                   // as in station.json; "sheet" counts within this file
      "feet": [[x, z, ...], ...],                                              // where a flight takes the street's place
      "gates": [{ "station": index, "line": [x, z, x, z], "out": [nx, nz] }],
      "signs": [{ "kind": "name"|"departures"|"platform"|"gate"|"way", "station": index, "platform"?,
                  "ja"?, "en"?, "x","y","z", "nx","nz", "w","h", "arrow"? }] }

The car's frame: origin on the rails' top in the middle of the car, +Z the way the train goes, +X to its left. Car 0 leads.
Inside a sheet y rises from 0 at the foot of a flight to the platform (`rail` + `floor`). A `feet` ring covers the lower part
of a flight, from its foot to where it is over head height; around the rest the street goes on, or is solid.

Platforms, stairs, gates and roofs are part of the tiles. What hangs over a way is also in the `boards` of `world.json`.

## Contract: `public/world/train.glb`

Meshopt-compressed, in the car's frame, vertex-coloured, emissive parts in materials whose names start with `glow_`:
`car` (a middle car with its interior, without door leaves), `cab` (the leading car; the last one is the same turned round),
`car_far` and `cab_far` (the outside only, doors drawn on, windows lit by `glow_window`), and `door` (one leaf, in the middle of
its half of a doorway, closed; it slides along Z). Panels meant to change are nodes of their own: `screen` (over a door, inside) and
`dest` (the destination, on the side and front). At most 700 kB.

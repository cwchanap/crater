# The railways

Trains one can really ride, both ways: the Yamanote Line on two sections, Shinjuku–Shibuya and Ueno–Shinagawa, the Chuo
Line and the Marunouchi Line from Shinjuku to Tokyo, the Keikyu Line from Shinagawa to Haneda Airport and the Ginza Line from
Shibuya to Asakusa. The player takes the stairs of a station, waits, walks into the car, stands, walks about or sits while
the live city goes by, and pays the real fare at the gate on the way out. The railway is a module of its own in the pipeline (`tools/railway.py` and the
`railway_*.py` beside it) and in the game (`src/railway.ts` and what it uses): another line is more data.

## What decides what

- **One timetable.** Where every train is, which doors are open and what comes next is a pure function of the game clock
  (as `lights.ts` is for the signals). Trains, doors, platform signs, the screens in the cars and the name plate all read it,
  so they cannot disagree and nothing is stored. On each track a train every 120 s; at most 25 m/s on the Yamanote Line, 0.85 m/s² up and down;
  20 s at a stop with the doors open for most of it.
- **A car is a floor that moves.** Someone aboard is held in the car's own frame (which train, which car, x and z in it).
  Walking, walls and the camera work there as on any floor, and the frame carries them along. The cars are straight, 20 m
  each, and one walks from car to car through the gangways.
- **Platforms and the stairs up to them are sheets**, as the station's floors are (see [station.md](station.md)), only
  above the street: walking decides where one is, with no triggers and no loading. The city stays in view from them.
- **Nobody falls onto the tracks.** The platform's edge is a wall, open only where an open door of a standing train is.
- Trains come from beyond the map and leave it. Who is still aboard after the last station is put down on its platform before
  the train goes on. Nobody gets on there: its platform, 15 in Shinjuku and 2 in Shibuya, says that it is for arrivals only.

## In the game

- `timetable.ts` where the trains are and what their doors do, from the clock. `consist.ts` the track, the cars on their
  bogies, and the frame of the train that whoever is aboard is kept in. `fare.ts` and `riders.ts` what a ride costs and
  who else is on it. No drawing in any of them.
- `aboard.ts` the player in a train: walls, seats, doors that shut on a doorway, the walk out at the end of the line.
  `player.ts` moves whoever has such a floor under them.
- `railway.ts` wires it: the line's sheets among the station's, on and off through the doors, the edge of the platform
  (a wall but at the open doors of a train), the gates and the fare, the seat prompt.
- `trains.ts` draws the trains: cars in full within 75 m, their stand-ins to 900 m, lit inside day and night.
  `passengers.ts` draws those aboard near the camera and those on the platforms, `railSigns.ts` the boards.
- `carCamera.ts` in a car the camera keeps to the aisle, under the straps, and trails between the seats' ends. It follows
  someone out or in through a door and only then is outside the car.
- `ridePlate.ts` what the name plate says: the platform and where its trains go, then the stations of the ride, the next
  one, and the side its doors are on, as seen facing forwards in the train.

## Data

### Shinjuku to Shibuya

Both western tracks and all western platforms are OpenStreetMap's (`segment` and `infrastructure` of `data/raw`).

| Station | Inner loop, south | Outer loop, north | To the next stop |
|---|---|---|---|
| JY17 Shinjuku | 14, doors left | 15 | 709 m |
| JY18 Yoyogi | 2, doors left | 1 | 1447 m |
| JY19 Harajuku | 1, doors right | 2 | 1474 m |
| JY20 Shibuya | 2, doors right | 1, doors right | |

The platforms of JR's other lines in Shinjuku and Yoyogi are there too, without trains: 1 to 12, 13 and 16, and Yoyogi's 3
and 4 of the Chuo-Sobu Line. Each is the map's outline, built out to the mapped track along either side of it, and has the
signs of its line. Shinjuku counts its platforms from the east, Yoyogi from the west.

The other doors open on the left. Trains keep left. An outline is cut back from the track to leave the train its room,
so that the gap at the doors is about 10 cm, more round a curve. The train is modelled after the E235: 11 cars, 220 m,
2.95 m wide, four doors a side, seats along the sides. Fares are JR East's for an IC card: ¥199 between Shinjuku and
Shibuya, ¥155 between any other two.

What stands on the rail deck over a track or platform (station halls, platform roofs) is lifted so that nothing comes
under 10.9 m, 3.6 m over a platform, or cut away where too little of it would be left (`tools/railway_clear.py`); of a
low one that stands almost wholly over them, a platform's roof in the data, nothing stays. What is lifted far from the
rest of its building stands on columns. A building in the street beside the line that reached up through it ends under
the deck. The expressway that crosses the line is raised to 12.2 m for the same reason.

Shinjuku's platforms are reached by the stairs of JR's concourses (`JR_STAIRS`), each in the middle between the tracks on
either side of its island. The tracks of all lines there are kept free of buildings, as ours are.
Harajuku and Shibuya have one entrance with gates each, under the deck; Shibuya's is the Hachiko Gate, facing the
Scramble Crossing. Where the trains stop, the platforms and their entrances are in the `RAIL_STATIONS` tables of
`tools/districts/`. The rail deck is open over each flight, and has no parapet at the edges of the map, where the trains
go on.

Yoyogi has its three real gates and two passages, after JR East's floor map, and OpenStreetMap for the stairs of the south
side. Along the tracks the map is good to about 10 m.

- **North Gate**, in the ground floor of the building west of the tracks: a passage under all platforms, at z 650. Four
  stairs, the four escalators.
- **West Gate**, the main one, under the station's building at the square, and **East Gate**, whose passage runs out under the
  other lines: one hall between them, with four stairs and the three elevators.
- The escalators do not move and are walked as stairs are; the elevators are shut.
- The real station stands on an embankment, so the ground under the tracks is solid from z 515 to 808, but for the entrances
  and the street through it (`tools/railway_halls.py`). `check_railway.py` measures what is left open.
- Not as in reality: all flights climb the same 7.3 m in 12.2 m, the south passage is wider than the real one for its
  elevator, platform 2's trains stop some 25 m too far north, and the fronts of the gates and the platforms' roofs are the
  game's own.

### Ueno to Shinagawa

The eastern outer loop runs south, the inner loop north. Arrivals only on platform 2 at Shinagawa
and platform 2 at Ueno. There is no train between the eastern and western sections.

| Station | South | North | Doors | Modelled access | OSM feature |
|---|---|---|---|---|---|
| JY05 Ueno | 3 | 2 | left | Shinobazu Gate | [Entrance](https://www.openstreetmap.org/node/7040879661) |
| JY04 Okachimachi | 2 | 3 | left | North Gate | [Entrance](https://www.openstreetmap.org/node/7093693307) |
| JY03 Akihabara | 3 | 2 | left | Electric Town Gate | [Gate](https://www.openstreetmap.org/node/12923457390) |
| JY02 Kanda | 2 | 3 | left | North Gate | [Gate](https://www.openstreetmap.org/node/13205550551) |
| JY01 Tokyo | 5 | 4 | left | Marunouchi North | [Entrance](https://www.openstreetmap.org/node/7087262566) |
| JY30 Yurakucho | 3 | 2 | left | Kyobashi Exit | [Gate](https://www.openstreetmap.org/node/6284573851) |
| JY29 Shimbashi | 4 | 5 | left | North Gate | [Gate](https://www.openstreetmap.org/node/13186540327) |
| JY28 Hamamatsucho | 3 | 2 | left | North Gate | [Gate](https://www.openstreetmap.org/node/9085594660) |
| JY27 Tamachi | 3 | 2 | left | South Gate | [Gate](https://www.openstreetmap.org/node/11204808024) |
| JY26 Takanawa Gateway | 2 | 1 | right | North Gate | [Gate](https://www.openstreetmap.org/node/11185797078) |
| JY25 Shinagawa | 2 | 1 | right | Central Gate (estimated) | [Unnamed entrance](https://www.openstreetmap.org/node/9954223256) |

`tools/shinagawa_rail.py` uses Mini Tokyo 3D for station names, order and area centres. It joins the
two Yamanote tracks from [the OSM extract](../data/shinagawa/osm.json), filling the gaps around
Hamamatsucho and Akihabara with the Mini Tokyo 3D alignment and a parallel curve. It smooths the tracks for 20 m cars
and adjusts spacing through tight sections.

The extract preserves the source IDs and coordinates of 20 platform outlines, including both islands.
The train stops halfway along its own platform, accounting for staggered platforms at Yurakucho and
Shimbashi. The model trims the edges for passing cars and extends short outlines to fit all 44 doors
and the stair landing. The platform numbers are configured here and checked against OSM references.
The facing side of each platform determines which doors open.

Each intermediate station centres an open lane on a mapped ticket validator. The build keeps the
pavement in front of the whole row clear of buildings. At Tokyo and
Shinagawa the walk passes through the mapped entrance to a nearby modelled row. The stairs, concourses,
gate widths, stopping marks and common deck height are approximations. The sources do not establish
survey accuracy or a complete JR East entrance inventory. Other rail lines are scenery.

The [JR East IC fares from March 2026](https://www.jreast.co.jp/2026unchin-kaitei/assets/pdf/kansen.pdf)
are ¥155 for 1–3 km, ¥199 for 4–6 km and ¥209 for 7–10 km. Tokyo to Shinagawa rounds up from
6.8 km to 7 km, so the fare is ¥209 in either direction. Only Ueno to Shinagawa is
longer than 10 km: its ¥242 is worked out from the rate per kilometre in JR East's application for these fares.

The whole section is planned once and written to `data/shinagawa/line.json` by `tools/shinagawa.py`, which draws what lies in
the tile of Tokyo Station. `tools/ueno.py` draws it north of there and `tools/yamanote.py` in Ginza and Minato City. It shares the western train and rail height. At startup
`src/tokyo.ts` appends its stations, platforms, signs, fares and both tracks, adjusting indices.
The timetable, route display and neighbouring station signs follow each track's own stops.

### Shinagawa to Haneda Airport

The Keikyu Line, planned by `tools/keikyu.py` and drawn by it and `keikyu_mesh.py`; its data is in
`data/keikyu/haneda.json`. A track can have a `line` and a `train` of its own, else it has the Yamanote's, and `heights`
of its rails, else they lie at the common `rail`.

| Station | To the airport | To Shinagawa | Modelled access |
|---|---|---|---|
| KK01 Shinagawa | 1, doors left | 2, arrivals only | Takanawa Gate, to the street |
| KK11 Keikyu Kamata | 1, doors right | 4, doors right | Central Gate |
| KK16 Haneda Airport Terminal 3 | 1, arrivals only | 2, doors left | Ticket Gates, on the ground floor |

The tracks are OpenStreetMap's to Haneda, with the other beside it. They climb from Shinagawa over JR's tracks, run on a
viaduct, and go under the street past Kojiya. Trains start and end in the tunnels past Shinagawa and Terminal 3. In reality
the station at Kamata has two floors, one for each direction: here it is one island. The line passes nine more stations on
the viaduct without stopping, whose platforms and name boards are there; those in the tunnel are not.

Terminal 3's station is planned as if it stood on a viaduct and then turned upside down: the platforms lie as far under the
hall (7.29 m) as the others stand over the street. Down there the lamps of the tunnel light the scene instead of the sun
(`Sky.show`).

The train is modelled after the 1000 series: 8 cars of 18 m, three doors a side, at up to 33 m/s.
Fares are Keikyu's for an IC card: ¥228 to Kamata, ¥327 to the airport, ¥230 between those two.

### Shinjuku to Tokyo

The Chuo Line, planned by `tools/chuo.py`; its data is in the `railway` of `data/chuo/ochanomizu.json`. The orange rapid
trains run through, the yellow local ones beside them stop everywhere as far as Ochanomizu.

| Station | Rapid to Tokyo | Rapid to Shinjuku | Local to Ochanomizu | Local to Shinjuku | Modelled access |
|---|---|---|---|---|---|
| JC05, JB10 Shinjuku | 8 | 12, arrivals only | 13 | 16, arrivals only | the station's own gates |
| JB11 Yoyogi | | | 4 | 3 | the station's own gates |
| JB12 Sendagaya | | | 2 | 1 | Ticket Gates |
| JB13 Shinanomachi | | | 1 | 2 | Ticket Gates |
| JC04, JB14 Yotsuya | 1 | 2 | 3 | 4 | Yotsuya Gate |
| JB15 Ichigaya | | | 2 | 1 | Ticket Gates |
| JB16 Iidabashi | | | 2 | 1 | West Gate |
| JB17 Suidobashi | | | 2 | 1 | East Gate |
| JC03, JB18 Ochanomizu | 4 | 1 | 3, turns back | 3 | Hijiribashi Gate |
| JC02 Kanda | 5 | 6 | | | South Gate |
| JC01 Tokyo | 2, turns back | 2 | | | Marunouchi Central |

The tracks and platforms are OpenStreetMap's. All of it lies on the common deck, 6.16 m up: in reality the line runs in a
cutting at Yotsuya and along the moat, through a short tunnel at Akasaka Palace, and three floors up at Tokyo. It crosses
the Yamanote Line and itself on the level, where the real one has flyovers: the `offset` of each track in `SERVICES` is
chosen so that no two trains are ever at a crossing at once, which `test/chuo.test.ts` holds. A track with `after` starts
with the trains that came in on another one: they stand for a while and go back. The other platforms at Ochanomizu
and Tokyo have no trains, and say so.

A track can stop at a station of the western city: such a stop has the station's id (`at`) and its number on the line
(`code`) in place of an index and a sheet, and `src/tokyo.ts` finds the platform there and takes it off the `others`.
`through` has the fares to those stations.

Both trains are modelled after the E233 and E231 series, with the 11 cars of the Yamanote Line's: really 12 and 10. They
run at up to 28 m/s. Fares are from JR's table for IC cards, by the kilometres from Tokyo: ¥242 from Shinjuku.

### Shinjuku to Tokyo under the streets

The Marunouchi Line, planned by `tools/marunouchi.py`; `data/marunouchi/line.json` has it in its `railway`, and `tools/metro_mesh.py`
makes its models. Both tracks are OpenStreetMap's, moved apart where the map has them closer than two trains need.

| Station | To Tokyo | To Shinjuku | Platforms | Entrances from the street |
|---|---|---|---|---|
| M08 Shinjuku | 2, trains start here | 1, arrivals only | one between the tracks | West and East Gate in the Metro Promenade |
| M09 Shinjuku-sanchome | 2 | 1 | one between the tracks | 1 |
| M10 Shinjuku-gyoemmae | 2 | 1 | two beside them | 1 |
| M11 Yotsuya-sanchome | 2 | 1 | two beside them | 1 |
| M12 Yotsuya | 2 | 1 | two beside them, in the open | Akasaka Gate, in the street |
| M13 Akasaka-mitsuke | 4 | 2 | one over the other, shared with the Ginza Line | 2 |
| M14 Kokkai-gijidomae | 2 | 1 | two beside them | 2 |
| M15 Kasumigaseki | 2 | 1 | one between the tracks | 1 |
| M16 Ginza | 4 | 3 | one between the tracks | 2 |
| M17 Tokyo | 2, arrivals only | 1, trains start here | one between the tracks | 2 |

Under the street the concourses lie 5.6 m down and the platforms 11.2 m, at Akasaka-mitsuke a second pair at 16.8 m. Each
station has a concourse with its gates over the middle of the platforms; the real ones are larger and have many more ways
out. Yotsuya is in a cutting, 4.1 m down, as the ground is flat here and the real one comes out of a hillside. In Shinjuku the platform
lies under the station that was there before (`station.md`): `PROMENADE` names the two places where its walls are opened
(`Opening` in `tools/station_walls.py`), and `doors` where they are, so that the game draws both sides near them.

The train is modelled after the 2000 series: 6 cars of 18 m, 2.78 m wide, three doors a side, at up to 21 m/s. Fares are Tokyo
Metro's for an IC card since March 2026: ¥178 up to 6 km, ¥209 beyond, ¥252 beyond 11 km. Under the street no sun reaches,
so the material `metro` is lit by its own lamps.

### Shibuya to Asakusa

The Ginza Line, planned by `tools/ginza_line.py` and put in `data/ginza/`. It is built as the Marunouchi Line is: the plan of
each says where its stations are and where their stairs come up, `tools/metro.py` lays the platforms, halls and stairs out,
and `tools/metro_line.py` writes the data and the models of the line that `CRATER_AREA` names. The track to Asakusa is
OpenStreetMap's, the other runs beside it. Trains to Asakusa stop at platform 2 and those to Shibuya at platform 1, but at 5
and 4 in Omotesando and at 3 and 1 in Akasaka-mitsuke.

| Station | Platforms | Entrances from the street |
|---|---|---|
| G01 Shibuya, where trains start and end | one between the tracks, 13 m up | two halls in the street |
| G02 Omotesando | two beside the tracks, with the Hanzomon Line on their other sides | 4 |
| G03 Gaiemmae | two beside the tracks | 3 |
| G04 Aoyama-itchome | two beside the tracks | 4 |
| G05 Akasaka-mitsuke | the Marunouchi Line's station | |
| G06 Tameike-sanno | one between the tracks | 4 |
| G07 Toranomon | two beside the tracks, right under the street | 1 for each |
| G08 Shimbashi | two beside the tracks | 3 |
| G09 Ginza | one between the tracks | 5 |
| G10 Kyobashi | two beside the tracks | 2 |
| G11 Nihombashi | one between the tracks | 4 |
| G12 Mitsukoshimae | one between the tracks | 4 |
| G13 Kanda | one between the tracks | 4 |
| G14 Suehirocho | two beside the tracks, right under the street | 1 for each |
| G15 Ueno-hirokoji | two beside the tracks, right under the street | 1 for each |
| G16 Ueno | two beside the tracks | 2 |
| G17 Inaricho | two beside the tracks, right under the street | 1 for each |
| G18 Tawaramachi | two beside the tracks, right under the street | 1 for each |
| G19 Asakusa, where trains start and end | two beside the tracks | 4 |

Five of them have no hall under the street, as in reality: their platforms lie 5.6 m down, each with gates of its own, and
whoever takes the wrong stairs has to cross the street. A platform where trains only arrive says so.

Shibuya's station stands over Meiji-dori, under its white roof (`tools/metro_viaduct.py`). It is no part of the western city:
the city leaves the room for it, as for any stairs, and closes a back lane of the map that ran through the old station. Its
two stairs are hollow: from where they are 4 m up one walks under them, and below that they are closed (`Stair.closed`). To
the west the trains go on into Mark City. To the east they come down beside Hikarie on a ramp of about 10 % and are under the
street from there on: really they go straight into the hillside, but here the ground is flat.

At Akasaka-mitsuke the stops have an `at`, as those of the Chuo Line in the western city. `through` has the fares from and to
the Marunouchi Line's stations, none between two that are one station. The train is modelled after the 1000 series: 6 cars of
16 m, 2.55 m wide, three doors a side, at up to 18 m/s.

## Contract: `public/world/railway.json`

    { "line": { "code": "JY", "name", "nameJa", "color": "#rrggbb" },
      "stations": [{ "id", "code": "JY17", "name", "nameJa" }],               // north to south
      "fares": [[yen, ...], ...],                                              // from station to station
      "rail": 6.16,                                                            // y of the rails' top
      "train": { "cars": 11, "length": 20, "width": 2.95, "height": 3.62,      // one car, m
                 "floor": 1.13,                                                // over the rails
                 "doors": [z, ...], "doorWidth": 1.3,                          // the same on both sides
                 "bogie"?: 6,                                                  // m from a car's middle to each bogie, 7 if not given
                 "top"?: 33,                                                   // m/s it runs at, 25 if not given
                 "cab": 8.15,                                                  // a leading car's partition, ahead of its middle
                 "walls": [[x, z, x, z, ...], ...],                            // solid inside; the doorways are left open
                 "seats": [[x, z, yaw], ...] },
      "tracks": [{ "id": "inner"|"outer", "name": "for Shibuya & Shinagawa", "nameJa",
                   "points": [x, z, ...],                                      // the way the trains go, across the whole map
                   "stops": [{ "station": index, "platform": "14", "sheet": index,
                               "s": m,                                         // along the track, where the train's middle stops
                               "doors": -1|1 }],                               // the side that opens: -1 left, 1 right
                   "heights"?: [y, ...] }],                                    // of the rails at each point, `rail` if not given
      "others": [{ "station": index, "platform": "7", "sheet": index,           // a side of a platform without trains
                   "name": "for Tokyo", "nameJa",
                   "code": "JC05", "color": "#rrggbb",                         // the station's number on its line
                   "points": [x, z, ...],                                     // its track, as far as the platform reaches
                   "heights"?: [y, ...] }],                                   // as a track's
      "sheets": [ ... ], "walks": [ ... ],                                      // as in station.json; "sheet" counts within this file
                                                                               // "open": true is a way in the open: one sees over its walls
                                                                               // "hollow": true is a flight one walks under, from where it is 4 m up
      "feet": [[x, z, ...], ...],                                              // where a flight takes the street's place
      "gates": [{ "station": index, "ja", "en", "line": [x, z, x, z], "out": [nx, nz],
                  "below"?: true,                                              // in the underground station, not in the street
                  "sheet"?: index }],                                          // on that of the line's own floors
      "doors"?: [[x, z], ...],                                                 // from the underground station to a line as deep
      "signs": [{ "kind": "name"|"departures"|"platform"|"gate"|"way", "station": index, "platform"?,
                  "ja"?, "en"?, "x","y","z", "nx","nz", "w","h", "arrow"?,
                  "color"?, "code"?, "left"?, "right"? }] }                    // of another line

The car's frame: origin on the rails' top in the middle of the car, +Z the way the train goes, +X to its left. Car 0 leads.
Inside a sheet y rises from 0 at the foot of a flight to the platform (`rail` + `floor`). A `feet` ring covers the lower part
of a flight, from its foot to where it is over head height; around the rest the street goes on, or is solid.

`seats` face the aisle, `yaw` as the player's (ahead is `(-sin, -cos)`). `headroom` is over a sheet's platform, which is
above the street: the game may not take these sheets for underground ones.

The signs are lettered by the game, those of a station when the player comes within 400 m of them. `name`: the station,
along a platform; `platform`: its number (`ja` and `en` begin with it); `departures`: over the head of a flight,
lettered by the game from its timetable; `way`: out (`出口`) or up to a platform, one for each side of an island, as with
`departures`; `gate`: the name on the board over an entrance's gates. A sign read from both sides is listed twice; a
`way` is read only from the side it faces. At the platform where a track ends the game letters `降車専用`, arrivals only, in
place of where its trains go. JR's gates in Shinjuku have boards of their own in the city and so no `gate` sign. A sign
of another line has that line's `color`, a `name` also the station's `code` there and, if no trains of it run, the next
stations to the `left` and `right`: on an island that two lines share, each side is of the line it faces. And over the head
of a flight a `platform` sign hangs where ours has `departures`. It is 0.5 m high or more, those along the platform are
lower: when a section or a line brings that platform its trains, the game makes a departure board of it (`join` in
`src/tokyo.ts`).

Platforms, stairs, gates and roofs are part of the tiles. What hangs over a way is also in the `boards` of `world.json`,
and so is the end of the rail deck over each flight: the camera ducks under them, and `railway.json` does not repeat them.

## Contract: `public/world/train.glb`

Meshopt-compressed, in the car's frame, vertex-coloured, emissive parts in materials whose names start with `glow_`:
`car` (a middle car with its interior, without door leaves), `cab` (the leading car; the last one is the same turned round),
`car_far` and `cab_far` (the outside only, doors drawn on, windows lit by `glow_window`), and `door` (one leaf, closed, at
the height it has in a car but with its middle at x = z = 0: the game puts two in every doorway, a quarter of its width to
either side of it, and slides them apart along Z). Panels meant to change are nodes of their own, with `TEXCOORD_0` from 0
to 1 across and up each: `screen` (over every door, inside), `dest` (the destination, on the sides) and `dest_front` (on
the front of `cab`). Faces that are only seen from inside have the material `cabin`, which the car's own lamps light at
night. The windows are open. At most 700 kB.

### Posters

`src/posters.webp` (DVC) is a single texture for the Yamanote Line. Its first four rows each hold three
512 × 136 prints for the car windows. The last row holds six 256 × 336 prints for the platforms. Keep this layout
when replacing the art. `carPosters` in `src/railSigns.ts` fits the panels made by `_boards` in `tools/train.py`;
if their positions change, move the prints with them. Each platform print hangs beside a station name board.
Without the texture the trains keep their painted panels and the stations show just their signs.

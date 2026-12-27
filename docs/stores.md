# Stores you can walk into

Where the map has a shop of one of these kinds and its building has the room, it can be entered:

| Kind       | What it is                              | Sites | Room (m)        |
| ---------- | --------------------------------------- | ----- | --------------- |
| `konbini`  | convenience stores                      | 186   | 9 x 7.5 x 2.9   |
| `donki`    | Don Quijote, its ground floor           | 4     | 12 x 11 x 3.4   |
| `yen100`   | 100-yen shops: Daiso, Can Do and Seria  | 9     | 9 x 9 x 2.9     |
| `gyudon`   | beef bowls: Yoshinoya, Matsuya, Sukiya  | 38    | 7 x 8 x 2.9     |
| `ramen`    | ramen shops                             | 76    | 5 x 8 x 2.9     |

Each is a real room in its real building: the doors slide open, you walk in without a cut or a loading screen, pick
things off the shelves into a basket, and pay at the till. The street stays in view through the window, and the shop is
lit up seen from outside.

In a restaurant you buy a meal ticket at the machine by the door, take any seat, and the dish for the ticket is put
before you; you eat it bite by bite and get up. Getting up before the first bite keeps the ticket, which is good in that
restaurant only and is kept, like the purse, when the game is closed.

## Approaches weighed

1. **A room cut into the building (chosen).** The pipeline leaves the shopfront out of the building's wall and a notch
   out of its footprint in `collision.json`, so the player simply walks in and none of the walking code changes. One
   shop model of each kind is drawn at all of its sites. It costs a rebuild of the city, and only buildings with room for the shop get one.
2. A fade to a shared interior elsewhere, as a separate place. Every site works, but it is a cut in a city that has none,
   and map, traffic and loading by distance would all need telling where the player "really" is.
3. A shopping menu at the shopfront. Cheapest, but nobody enters anything.

The kinds were weighed the same way: one module for each kind in the pipeline and one table in the game, over a second
system beside the convenience stores (twice the code for the same basket and till) and over one shop with other colours
(a Don Quijote without its narrow, piled-up aisles is none).

For the restaurants, a ticket and a seat were chosen over buying a meal like goods at a till (nobody would sit down) and
over a waiter who takes orders (a second member of staff who walks, for the same meal). Ramen and beef bowl shops do sell
tickets at a machine. Eating changes nothing but the purse: there is no hunger to keep up with.

Simplifications: one interior for every store of a kind, one member of staff, and no other customers unless the player works
there ([jobs.md](jobs.md)). The dish appears on the table, and nobody carries it there. Real names are on the sign outside,
as on the other signs; inside, products carry everyday words, no brands. Prices include tax. Buying fills a bag; nothing in
it is eaten or used yet. The player sets out with ¥5,000; the cash machine in a convenience store or a Don Quijote pays out
their wages, and nothing else. Inside, the street quiets under the fridge hum. Basket changes rustle and successful payments
and withdrawals beep.

## Contract

Local frame of a store: origin on the ground in the middle of its front, on the wall line; +Z out to the street, +X to
the right of someone looking in from outside, so the room is z -DEPTH..0. World = rotated by `yaw` about Y as three.js does
(local +Z becomes (sin yaw, cos yaw)), then moved to (x, z).

`world.json` has

    "stores": { "kinds": { "<kind>": {
                  "size": [width, depth, height],        // of the room inside, m
                  "door": [x0, x1],                      // the way in, on z = 0
                  "spots": [{ "id", "kind", "x", "z", "w", "d", "seat"? }],     // the strip of floor to use it from: its
                                                         // middle, and its size along x and z
                  "labels": [{ "t", "x", "y", "z", "yaw", "w", "h", "bg", "fg" }] } },     // boards with words: the lines of
                                                         // text, the middle, degrees it is turned by (0 faces the street),
                                                         // its size, ground and ink
                "sites": [{ "kind", "name", "x", "z", "yaw" }] }

The kinds of spot are `shelf`, `till` and `atm` in a shop, and in a restaurant `ticket` (the machine), `seat`, and two
of kind `crew`, which are the staff's alone: `pass`, where a dish leaves the kitchen, and `staff`, where they come in. A spot of kind `seat` is the floor
beside one, and has

    "seat": { "x", "y", "z", "yaw", "dish": [x, y, z] }    // the middle of its top; degrees, the way one faces on it:
                                                         // 0 looks in from the street, -90 to the right; and where
                                                         // the dish is put

Shelf ids are those of the kind in `src/goods.ts`. What a kind sells at the till itself, the hot snacks and coffee of a
convenience store, is its shelf `counter`, which has no spot. The game letters the labels, so the model needs no textures.

`collision.json`: the building's footprint has the room cut out of it; what is left of the front beside the door is a thin
footprint as high as the building; the fittings are footprints of their own height (the footprints round a store have
centimetres, the rest decimetres). Nothing tells the walking code that it is indoors, apart from the room's ceiling, which
`places.ts` gives to the camera. However high the room, the camera stays below 2.2 m (`SHOP_CAP`), so that looking down never
puts the rail over the door or a board hung over an aisle in its way: what hangs over a way hangs higher than that. The
boards with words are thin walls to it, and to nothing else (`boardWalls`), so it never sees the player through one, nor just their head over one.
What hangs in the doorway itself, like the letters of a ramen shop's noren, it goes under as people do (`overDoors`).

The city's tiles: the wall is open over the shopfront (`width` wide, `FRONT_HEIGHT` = 3 m high), with no relief there, and the
ground layers are cut away under each room (5 cm inside it), so the shop's own floor, 3 cm up, is the only ground there.
The skyline has no shopfronts.

The name over the door is one of `world.json`'s `signs`: as wide as the shop, from the top of the shopfront up.

The layout of each kind (room, door, fittings, spots, labels) and the names it goes by on the map are in
`tools/store_kinds.py`, read by the pipeline and by the models.

`stores.glb`: one shop of each kind in the local frame, vertex-coloured with its light painted in (the game draws it unlit):

- `<kind>` room and fittings, material `paint`, and `glow_*` for what shines (lamp panels, fridges, the light boxes):
  there the colour is the material's emission, and the vertex colours carry only how strongly it shines;
  `glass` is the material of the window and of the doors' panes;
- `<kind>_glass` the window, `<kind>_door_l` and `<kind>_door_r` the sliding leaves, at their closed place, which open by
  moving apart by half the door's width;
- `<kind>_clerk` the member of staff, origin at their feet;
- `dish_<meal>` the crockery of a meal of `src/meals.ts`, origin on the table under its middle, its near side towards +Z,
  and `dish_<meal>_food` what is in it, which sinks as it is eaten;
- `<kind>_far` a light stand-in for all of it (at most 400 triangles), drawn from 45 m.

## In the game

`stores.ts` draws the shops of the tiles that are loaded, in full near the camera, slides the doors and says which store
and spot the player is at. `storeLabels.ts` letters the boards. `shop.ts` is the shopping itself: purse, basket and bag,
as plain data kept in localStorage where that is allowed. `goods.ts` has what each kind is called, its colours and
its range, and `meals.ts` what the restaurants serve. `shopPanel.ts` has the screens, the ticket machine's among them.
`dining.ts` is a meal from the ticket to getting up, `dishes.ts` draws the dish and `player.ts` moves the hands. E (or the
button that shows) uses what is in front of you; B opens the bag, an
app of the phone (docs/phone.md).

## Adding a kind

1. `tools/store_kinds.py`: a `Kind`, with its layout and the names on the map. `prepare.py` finds the sites, those of the
   kinds listed first in `KINDS` first, and `check_world.py` walks into every one of them; it wants the kind's line in
   `STORES_AT_LEAST` and `MAX_STORE_TRIANGLES`.
2. `tools/store_<kind>.py`: its model, from the shelves, counters, packs and front of `tools/store_kit.py`, and its line in
   `tools/build_stores.py`. `build_world.py models` builds the models alone.
3. `src/goods.ts`: a `Trade` with a shelf for every shelf spot, and `src/packs.ts` for any new shape of pack.

A restaurant has a `ticket` spot and `seat`s in place of shelves and a till, stools, ticket machine and dishes from
`tools/store_food.py`, and in its `Trade` the `meals`. A new meal is a line in `DISHES` of `store_kinds.py`, its model in
`store_food.py`, and its entry with a picture in `src/meals.ts`.

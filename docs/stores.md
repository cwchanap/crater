# Convenience stores you can walk into

The city has 186 convenience stores where the map has one. Each is a real room in its real building: the doors
slide open, you walk in without a cut or a loading screen, pick things off the shelves into a basket, and pay at the
till. The street stays in view through the window, and the shop is lit up seen from outside.

## Approaches weighed

1. **A room cut into the building (chosen).** The pipeline leaves the shopfront out of the building's wall and a notch
   out of its footprint in `collision.json`, so the player simply walks in and none of the walking code changes. One
   shop model is drawn at every site. It costs a rebuild of the city, and only buildings with room for the shop get one.
2. A fade to a shared interior elsewhere, as a separate place. Every site works, but it is a cut in a city that has none,
   and map, traffic and loading by distance would all need telling where the player "really" is.
3. A shopping menu at the shopfront. Cheapest, but nobody enters anything.

Simplifications: one interior for every store, one member of staff, and no other customers unless the player works there
([jobs.md](jobs.md)). Real names are on the sign
outside, as on the other signs; inside, products carry everyday words, no brands. Prices include tax. Buying fills a bag;
nothing is eaten or used yet. The player sets out with ¥5,000; the store's cash machine pays out their wages, and nothing else. Inside, the street quiets under the fridge hum. Basket changes rustle and successful payments and withdrawals beep.

## Contract

Local frame of a store: origin on the ground in the middle of its front, on the wall line; +Z out to the street, +X to
the right of someone looking in from outside, so the room is z -DEPTH..0. World = rotated by `yaw` about Y as three.js does
(local +Z becomes (sin yaw, cos yaw)), then moved to (x, z).

`world.json` has

    "stores": { "size": [width, depth, height],          // of the room inside, m
                "door": [x0, x1],                        // the way in, on z = 0
                "spots": [{ "id", "kind": "shelf"|"till"|"atm", "x", "z", "w", "d" }],   // the strip of floor to use it from:
                                                         // its middle, and its size along x and z
                "sites": [{ "name", "x", "z", "yaw" }] }

Shelf ids are the shelves of `src/goods.ts`: `rice`, `bakery`, `drinks`, `snacks`, `noodles`, `magazines`. The hot
snacks and coffee (`counter`) are sold at the till.

`collision.json`: the building's footprint has the room cut out of it; what is left of the front beside the door is a thin
footprint as high as the building; the fittings are footprints of their own height (the footprints round a store have
centimetres, the rest decimetres). Nothing tells the walking code that it is indoors, apart from the room's ceiling, which
`places.ts` gives to the camera.

The city's tiles: the wall is open over the shopfront (`width` wide, `FRONT_HEIGHT` = 3 m high), with no relief there, and the
ground layers are cut away under each room (5 cm inside it), so the shop's own floor, 3 cm up, is the only ground there.
The skyline has no shopfronts.

The name over the door is one of `world.json`'s `signs`: as wide as the shop, from the top of the shopfront up.

The layout (room, door, fittings, spots) is in `tools/stores.py`, read by the pipeline and by the model.

`store.glb`: one shop in the local frame, vertex-coloured with its light painted in (the game draws it unlit):

- `store` room and fittings, material `paint`, and `glow_*` for what shines (lamp panels, fridges, the light boxes):
  there the colour is the material's emission, and the vertex colours carry only how strongly it shines;
  `glass` is the material of the window and of the doors' panes;
- `store_glass` the window, `store_door_l` and `store_door_r` the sliding leaves, at their closed place, which open by
  moving apart by half the door's width;
- `store_clerk` the member of staff, origin at their feet;
- `store_far` a light stand-in for all of it (at most 400 triangles), drawn from 45 m.

## In the game

`stores.ts` draws the shops of the tiles that are loaded, in full near the camera, slides the doors and says which spot
the player is at. `shop.ts` is the shopping itself: purse, basket and bag, as plain data kept in localStorage where that
is allowed. `goods.ts` is the range. `shopPanel.ts` has the screens. E (or the button that shows) uses what is in front
of you; B opens the bag, an app of the phone (docs/phone.md).

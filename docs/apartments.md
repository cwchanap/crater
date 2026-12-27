# Apartments to rent

Six buildings of the city have an apartment to rent. You pay at the street door, go up, and are in a furnished room on
the floor it says, with the live city outside its window. It stays yours, and Places takes you home from anywhere.

| Apartment | Where | Layout | Floor | Rent | View |
| --- | --- | --- | --- | --- | --- |
| Kabukicho Heights 1303 | Kabukicho | studio | 13th | ¥98,000 | the neon of Kabukicho |
| Maison Yoyogi 805 | Yoyogi 2-chome | studio | 8th | ¥112,000 | the towers of Nishi-Shinjuku |
| Gyoen Parkside 902 | Shinjuku Gyoen | one bedroom | 9th | ¥238,000 | the garden and the Docomo tower |
| Corpo Harajuku 601 | Harajuku | one bedroom | 6th | ¥265,000 | the shops of Harajuku |
| Shibuya South Residence 1204 | Sakuragaoka | one bedroom | 12th | ¥288,000 | the towers round Shibuya Station |
| Scramble Terrace 1101 | Center-gai | penthouse | 11th | ¥640,000 | the Scramble Crossing and 109 |

The buildings are the map's own. Their names, and that anything in them is to let, are made up.

## Choices

- **The room is where it would be.** It stands inside its building at the height of its floor, not in a separate place.
  The walls of the city are drawn from outside only, so from within the building does not hide the view, and the city
  needs no rebuild for it. Traffic, crowds and signs go on below, by day and by night.
- **A short fade between the street and the room**, under the name of the building, in place of stairs or a lift.
- **Pay once.** The rent is a month's, taken from the purse of the stores, and there are no bills after that: a clock
  would punish looking around, as with the bikes. Rent as many as you like. They are kept in localStorage
  (`crater.homes`), as the purse is.
- **It has to be earned.** The cheapest apartment is about eight shifts in a store ([jobs.md](jobs.md)).
- **The bed changes the time of day**, night to morning and day to night.
- The [sound pack](sound.md) covers the lease, lift, door, sleep and the room by day and night.
- Buying furniture and balconies remain outside this release.

## Contract

`src/apartments.ts` lists the apartments and the three layouts; a `world.json` with `apartments` of its own (the test
city's) replaces the list. An apartment's `x`, `z` and `yaw` are a point on the building's outer wall and the way that
faces. The street entrance is there on the ground, and the middle of the window right above it at the floor's height `y`.

The frame of a room is that of a store: origin in the middle of the window wall, `SET_BACK` m inside the building's, +Z out
over the street and +X to the right of someone outside who looks in. The room is `z` -depth to 0.

To add one, pick a wall at least as wide as the layout, with the building behind it as deep as that and higher than its
ceiling, open ground before it and 60 m of view. `test/apartments.world.test.ts` checks all of it against the built city.

## In the game

- `apartmentRoom.ts` the room as a place to walk in, which takes the place of the city's (`places.ts`) while one is there:
  what is solid, what the camera may do, and whether the door or the bed is within reach.
- `furniture.ts` what each kind of furniture is made of: plain boxes, drums and balls.
- `interior.ts` builds the room as one mesh when one first goes in (about half a second, in the dark of the fade). No
  lights of three.js: how much of the lamps and of the window reaches each corner is worked out then, shadows included,
  and the two are mixed by the time of day.
- `entrances.ts` the lit doors at street level, with the agent's plate for as long as the apartment is free. Collision
  does not know them, so below 2.6 m nothing stands out more than 0.12 m.
- `homes.ts` which are rented, which one the player is at or in, and what E does there. No drawing.
- `leasePanel.ts` the agent's sheet, with a plan that `floorPlan.ts` draws from the same layout as the room.
- `homesApp.ts` the phone's list of them (docs/phone.md), from where one goes in, goes to the door, or moves out. Each has
  its photo in `src/photos/<id>.jpg`: a new apartment needs one, which `test/phone.test.ts` checks.
- `hud.ts` and `placesPanel.ts` have a house for each: red for rent, green for the player's own.

A bike waits in the street when its rider goes home by Places. Parked before the door, it comes first for E while it is the
nearer of the two.

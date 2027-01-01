# Rental bikes

The city has the bike share stations that the map has: 69 of Docomo Bike Share (red) and HELLO CYCLING (yellow), under
their real names and with as many places as they really have, between 3 and 12. You take a bike at one, ride it anywhere in
the street, and return it at any station of the same service.

## Where the stations are from

OpenStreetMap, through Overture's `infrastructure` layer, has them as `bicycle_rental`, most with the id of the
operator's own open data (GBFS), a name and a capacity. `gbfs:system_id` says whose they are. Three of LUUP and a few
without a name are left out. Docomo Bike Share has traded as NOLL since March 2026; the bikes on the street and the map
still have the old name, and so has the game. The fares are those of the first half hour in December 2026.

A mapped point is often inside a building or on the road, so `tools/bikes.py` puts each station on the nearest free ground
that is long enough, facing out from a wall or square to a street. A place less counts as 1.5 m further, so a station
gives up a few of its places before it moves away. Three in five are within 5 m of their real spot, the furthest is
17 m off.

## Choices

- **Pay once, no clock.** A ride costs the real price of the first half hour out of the purse of the stores. A meter
  would punish looking around, which is what the game is for.
- **One prompt at the racks** (E, or a tap) rents, returns, gets off and gets on again.
- **An app on the phone finds them.** Bikes has the stations by distance, on a map and in a list, with how many bikes each
  has just now, and leads to the one chosen. On a bike it has only those that take it back, with their free places. The one
  it was just taken from is not among them until the bike has been ridden off. A bike left in the street is on it too, to go
  back to. Renting and paying stay at the racks.
- **Easy to find.** The nearest station is held at the rim of the minimap within 1 km. The map (M) has a layer with them all,
  and the nearest first in its list, which leads to its bikes. On a bike both have only those that take it back.
- **A bike may be left anywhere.** It stays there, with a ring on the minimap. Renting another sends it home, so nobody is
  ever stuck, and only one bike is out at a time.
- **A station always has a bike to rent.** If its last one is returned elsewhere, another takes its place on the rack.
- **The station you rent at does not take the bike back** until you have ridden away from it, so that pressing E twice does
  not waste the fare.
- A bike that is out is still out on the next visit (`progress.md`). The lock clicks on rental and return. The wheel sound follows ground speed.

## Contract

The frame of a station is that of a store: origin on the ground in the middle of its front, where one stands to take a
bike, +Z away from the bikes, +X to the right of someone looking at them. Seen so, the sign takes the first `SIGN` m
from the left and the places follow, `PITCH` m each and `DEPTH` m deep. These three are in `tools/bikes.py` and
`src/rental.ts`.

`world.json` has

    "bikes": [{ "service": "docomo"|"hello", "name", "x", "z", "yaw",
                "docks": places, "bikes": how many of them have a bike at first }]

always with a bike to take and a free place. `collision.json` has the ground the bikes and the sign stand on, 1 m high, so
that the camera sees over it. Nothing else stands there or before it, and no walk or lane leads through.

`props.glb` (`tools/bicycles.py`), all vertex-coloured like the other props, with TEXCOORD_0.x = 1 on what keeps its own
colour and 0 on what the game tints for the service. A bike faces +Z, its origin on the ground between the wheels.

- `bike` the frame with everything fixed to it; `bike_wheel` one wheel round its hub; `bike_crank` the cranks round their
  axle. They go to `REAR`, `FRONT` and `CRANK` of `src/bikes.ts`;
- `bike_far` all of it in some 80 triangles;
- `bike_dock` what holds one bike, its origin in the middle of the front of the place;
- `bike_sign` the board, whose upper part the game letters.

## In the game

- `ride.ts` how a bike moves: W pedals, Shift goes faster, S brakes and then backs up. Under a locked camera (L) it turns to
  where that looks, and A and D turn the camera, no faster than the bike can follow. Under a free one A and D steer the
  bike, which takes the camera along, so one can look around on the way. No drawing, no walls.
- `rental.ts` which bikes stand where, the one that is out, and what E does here. No drawing either.
- `bikes.ts` draws the stations within 260 m, in full within 45 m, and the bike under the player.
- `player.ts` moves whoever is on a `Ride` and sits them on it, hands on the bar and feet on the pedals.
- `notices.ts` the prompt and the line about what has just happened, for the stores and the bikes.
- `bikesApp.ts` the phone's app ([phone.md](phone.md)).
- `hud.ts` has a diamond on the minimap for each station. On a bike, the nearest one that takes it back is held at the rim.

Going into a store or down into the station gets the player off, and the bike waits outside.

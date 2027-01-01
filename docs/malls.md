# Shopping malls

Three malls at Shinjuku Station are open from the street to the top floor: Lumine Est, Flags and Takashimaya.

| Mall | Floors | Shops and counters | Doors to the street |
| --- | --- | --- | --- |
| Lumine Est | B2 to 8F | 244 | 5 |
| Flags | B1 to 10F | 16 | 2 |
| Takashimaya | B1 to 14F | 632 | 2 |

Places has each of them under Shinjuku. The plate shows the floor and the shop one is at, the minimap the floor's plan.

## Choices

- **The shops are the real ones, and stand where they really do.** Floors, shops and what they sell are from the malls'
  own floor guides of January 2027. In Lumine Est and Takashimaya the places of shops, escalators and lifts were read off
  the maps in them, which is right within a few metres (on Lumine Est's ground floor only in their order); no picture of
  theirs is in the repo. OpenStreetMap has too few of the shops, and Google's terms do not let its positions be kept.
  Flags shows no map, so the order of the shops on its floors is ours.
- **Plans are made of rectangles.** A shop with a corner cut out is its largest rectangle, or two side by side with the
  same name. The smallest counters are a little larger than they are, and a few with no way in on the map face another
  aisle. Two pairs of escalators stand for all of them.
- **Shops of one kind are fitted out alike.** There are 13 kinds (`ShopKind`), each with its furniture, colours and
  goods. Nothing is a copy of a brand's interior or logo; names are written in the game's own letters.
- **Real heights, real footprints.** A mall fills the building that stands in the city, and one walks in at its doors
  without a break. What the maps leave blank, such as stockrooms, is closed, and there are windows where a hall reaches
  the outer wall.
- **Escalators on foot, lifts through a menu.** The steps carry whoever stands on them. At a lift **E** opens the floor
  guide, and a floor in it is a short fade away.
- **The city's files stay as they are.** Openings are cut into its walls and ground as the tiles come in, so neither
  Blender nor an upload is needed to open another mall.
- Not in this release: roofs, seats in the cafes and restaurants, jobs, and ways from the basements into the station.

## How it works

| Module | |
| --- | --- |
| `data/malls/*.json` | floors, shops, halls, escalators, lifts and doors of each mall |
| `src/mallPlan.ts` | the format, and what is worked out from it: walls, flights |
| `src/mallShops.ts` | the furniture of a shop by its kind: boxes to draw and to bump into |
| `src/mallGround.ts` | walking there: floors, escalators, doors, what is in reach, the camera's limits |
| `src/mallModel.ts`, `src/mallPainter.ts` | the meshes of one floor |
| `src/malls.ts` | the malls in the running game: entering and leaving, which floors are drawn, shoppers |
| `src/wallOpenings.ts` | cuts openings into the tiles of the city |
| `src/mallGoods.ts` | what each kind of shop sells, for the same dialog as the [stores](stores.md) |
| `src/mallMap.ts`, `src/floorGuide.ts` | the plan on the minimap, the menu at the lifts |

Only the floor one is on is drawn, with the ones its escalators lead to, a few milliseconds of work in each frame. From the
street that is the ground floor behind a door nearby. The city stays round the building but for the walls inside it.

All lengths are in the mall's own frame: `at` is its origin and turn in the city, +x and +z run as the building lies, and
y = 0 is the street. A shop is its name, its kind, its rectangle and the side that is open to an aisle (`n` is -z, `e` +x).
The `halls` of a floor are all one can see of it, and `shell` is the whole building.

## To add one

1. Write `data/malls/<name>.json` and add it to `MALLS` in `src/malls.ts`. Take the outline from the building in
   `data/raw/` or `public/world/collision.json`, and the floors from the mall's guide, whose address goes in `source`.
2. `bun run test test/malls.test.ts` walks every floor: each shop, lift, escalator and door has to be reached on foot.
3. Look at it: `__crater.visit('<id>', '3F')` stands before a lift there.

A new kind of shop is a name in `ShopKind`, its furniture in `mallShops.ts` and its shelf in `mallGoods.ts`.
The till sells all that is on the shelf too, since in the smallest shops there is nowhere to stand but at the till.

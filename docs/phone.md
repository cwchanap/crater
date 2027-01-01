# The player's phone

P (or the phone button) takes out a phone, on which the player manages what is theirs. It stands at the right of the view
with the city beside it; on a real phone its screen is the whole screen. Its home screen has the hour, the place, the purse
and the apps:

- **Homes** the player's apartments and those for rent. One goes in, goes to the door, or moves out. Moving out asks once and
  pays nothing back. Renting stays at the door ([apartments.md](apartments.md)).
- **Bag** what was bought in the stores. B opens it directly.
- **Map** the Places panel, with the map of the whole city.
- **Bikes** the rental bike stations round the player, with the bikes left at each, and the player's own ride
  ([bikes.md](bikes.md)).
- **Jobs** what is at the bank, what the player has worked, and the nearest stores to work in ([jobs.md](jobs.md)).
- **Games** six small games ([games.md](games.md)).
- **Gallery** the landmarks, stations and restaurants the player has been to, over the whole screen ([gallery.md](gallery.md)).

The hour is 14:00 by day and 21:00 by night, as the game has only the two. Not there: bills, paying rent from the phone, and
the character holding it.

## Adding an app

`phone.ts` is the phone, and knows nothing of what is in the apps. An app is one module with a `PhoneApp`: its names, its
icon (a pictogram of `index.html`), its colour (dark enough for white text), and `open(phone)`, which

- fills the screen with `phone.show(title, content, refresh)`, for each of its pages. `appPage`, `heading`, `button` and
  `both` make the parts that look the same everywhere. `refresh` may be left out. It is called each frame while the page is
  shown, with the seconds that went by in the city since the last (never more than 0.1, however long the frame took), for what
  changes meanwhile: aboard a train the distances do;
- calls `phone.close()` before anything that happens in the city, such as a trip.

Add it to the list given to `new Phone` in `main.ts`; that is also where it gets what it needs of the game, as callbacks.
Its styles go in `phone.css`.

## Pictograms

The HUD's buttons and key hints are pictures, as on a station's signs. All are `<symbol>`s at the top of `index.html`, 24 by 24
in `currentColor`, used by `<use href="#i-name">` there and by `pictogram(name)` in scripts. Each control keeps its name
in words for a mouse over it and for screen readers. In the HUD, yellow means that something is switched on.

`src/photos/` has the rooms by day and the home screen's two wallpapers, all shot in the game.

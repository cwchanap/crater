# Keeping the player's progress

Opening the page again goes on where the last visit left off: **Continue at Harajuku** instead of **Start walking**, with the
city around that place already there behind the title.

## Choices

- **It saves by itself.** Every 5 s of play, when the page is hidden or closed, and at the end of a shift. There is no save button and
  one walk per browser.
- **In the browser (localStorage), with no account and no server.** The game is static files. A save does not follow the player to
  another device, and clearing the site's data clears it. A private window or a sandboxed frame may have no storage: then the walk
  lasts as long as the page.
- **A train is left at its next stop.** The trains run by a clock that starts anew, so whoever was aboard is on the platform of the
  stop it stood at or was coming to. A ride that is not paid for yet still is paid at the gate.
- **A shift is not gone on with, but is paid.** What it had earned goes to the bank on the next visit, as when walking out of the store.
- **Small things are not kept:** the basket (as when leaving a store), a meal being eaten, a game open on the phone, and the camera.
- **Start over** on the title erases it all but the settings (sound and language), after asking once more, and loads the page again. The
  button that erases takes no press for its first 0.6 s, as it comes up under the finger of a double tap.

## How it is put together

| Key in localStorage | Module | What | When |
|---|---|---|---|
| `crater.walk` | `progress.ts` | place, floor or apartment, time of day, the rented bike, an unpaid ride, wages not paid yet | as above |
| `crater.shop` | `shop.ts` | purse, bank, bag | on every payment |
| `crater.homes` | `homes.ts` | apartments rented | on renting and moving out |
| `crater.tickets` | `dining.ts` | meal tickets | on buying and eating |
| `crater.work` | `jobs.ts` | shifts and what they brought in | after a shift |
| `crater.games` | `games/records.ts` | best results | on a new one |
| `crater.gallery` | `collection.ts` | landmarks seen, gates passed, restaurants and dishes ([gallery.md](gallery.md)) | on each of them |
| `crater.sound` | `sound.ts` | sound on or off: a setting, which starting over leaves | on switching it |
| `crater.language` | `language.ts` | the language of the screens ([languages.md](languages.md)): a setting, too | on picking one |

The photos of the gallery are too large for that: `photos.ts` keeps them in the browser's IndexedDB. **Start over** erases them too.

`keep` in `main.ts` gathers the walk and `goOn` puts the player back into it. `startButtons.ts` has the buttons of the title.

- A new feature that is changed by single events keeps its own key, starting with `crater.`: **Start over** then erases it too. What
  changes all the time goes into `Walk`. A key for a setting is to be added to `SETTINGS` in `progress.ts`.
- Places go by id or by where they stand in the city, never by their number, which changes when the city grows. A floor or an apartment
  that is there no more leaves the player in the street by it.
- Anything that is not in the shape of `Walk` counts as a first visit. There are no versions and no conversions: changing the shape
  starts everybody at Shinjuku Station again, with their money and homes.

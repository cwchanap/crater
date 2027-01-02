# The gallery

The Gallery app on the phone opens the player's collection over the whole screen, printed on old Japanese paper: a postcard for
each landmark, a train ticket for each station and a matchbox for each restaurant. What is still to come is there too, in plain
brown card, so that one sees what is left.

## What counts

- **Landmarks** when the player has looked at one for a moment, from about as close as where **Go there** would take them and with
  nothing large in between. That takes a photo of the player before it, once: in the light of the hour, on foot or on a bike, and
  with the player in it in first person too. Arriving by fast travel counts as well. It waits while another notice is up, and
  until there is 2 m of room behind the player for the camera. None is taken from inside a building. The landmarks that only
  mark an entrance of a station are left out: the stations have a page of their own.
- **Stations** each time the player walks through a ticket gate, in and out apart. Stations of one name are one ticket, with
  a count for each of their lines' parts on the card that opens. Changing trains inside the gates does not count. On the page of a line the ticket
  is that line's, and **Go there** leads to its entrance.
- **Restaurants** each time the player goes in, and each dish from its first bite. The bar at the bottom adds up
  the dishes everywhere. Those in the malls have no seats or meals yet, so they are not on the page.

Opening one shows its numbers and leads there. Nothing is earned with it. What the player did before there was a gallery was not
kept, so it starts empty.

## How it is put together

- `collection.ts` keeps the counts under `crater.gallery` in localStorage, by the landmark's id, the railway station's id and the
  address of the restaurant. `photos.ts` keeps the photos in IndexedDB, as 200 of them would not fit there. Without storage both
  last as long as the page.
- `catalogue.ts` lists all there is to collect, from `world.json`, the malls and `railway.json`: what is added to
  the city is in the gallery too. A landmark whose Japanese name
  ends in 駅 or 停留場 is left out by itself. One for another entrance of a station needs the station's number as id, or a place in
  `ENTRANCES` of `sightseeing.ts`.
- `sightseeing.ts` decides when a landmark has been seen and how its photo is framed. `photoCamera.ts` draws one more frame with a
  camera of its own and copies the middle of the canvas, as a JPEG of 480 by 320 (20 to 50 KB).
- `gallery.ts` is the screen and `paper.ts` the printing. Designs are picked by a hash of the landmark's id, the station's name or
  the restaurant's name and address, so a card looks the same wherever it stands in a list. Styles are in `gallery.css`, the font (Kaisei Decol) is loaded when the gallery is first opened.
- `main.ts` tells the collection what has happened: `collect` looks each frame for a sight and a restaurant, `railway.ts` reports
  the gates and `dining.ts` the first bite.

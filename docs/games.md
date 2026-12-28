# The games on the phone

Games is an app of the player's phone ([phone.md](phone.md)) with small games to pass the time: in the street, in a room or on
the train. They cost nothing and earn nothing. The names, rules and pictures are the game's own, none taken from the
well-known games they are like.

- **Bento Box** three in a line with twelve orders. Each wants so many of some foods, in so many moves. Four in a line leave
  chopsticks, which clear a line; five or a corner leave wasabi, which clears a square. An order filled unlocks the next.
- **Fireworks** three in a line against the clock. There are no orders and no powers: sixty seconds, time back for four and five,
  and more points in a chain. What goes is sent up over the river.
- **Long Train** a snake. Each passenger adds a car, and every fifth a building, and speed. It is won when the town is full.
- **High-Rise** falling blocks, on a site of 8 by 12, with parts of one to five rooms. Light shows where the part comes down.
- **Double Tickets** two alike become one of twice the number, up to 2048 and on.
- **Sudoku** three levels, with notes and hints. Each puzzle is made on the spot (in a few ms) and has one solution.

All are played with a finger, with the mouse and with the keyboard. P, E and B stay the phone's, so no game uses them.

A game waits when the player leaves it or puts the phone away, and goes on from its pause card; several can wait at once. They are
gone when the page is left, but the best results are kept in the browser (`crater.games`), those of games that were never finished too.

## How it fits together

- `src/gamesApp.ts` the app: the list, and the page before a game with its rules and levels.
- `src/games/session.ts` one go at a game: the page round it, with the figures over the board, the notices (never over the board), the pause and the end.
- `src/games/records.ts` the best results.
- `src/games/miniGame.ts` what a game is to the app (`MiniGame`), what it gets from it (`Stage`), and what the games share, such as
  swipes and a sharp canvas.
- `src/games/` a module for each game. Its rules are in a class that knows nothing of the screen and takes its luck as an
  argument (`MatchBoard`, `Track`, `Site`, `Tickets`, `puzzle`), so that the tests can play it.
- `src/games/art.ts` the covers and pieces from `src/games/art/`, and the firework patterns. `src/games.css` the styles.

The time in a game is the time of the city: `Phone.update` passes on the seconds of each frame. So `window.__crater.step` plays
the games too. Games send [sound cues](sound.md) through the stage, sharing the walk’s mute setting.

## Adding a game

One module with a `MiniGame`, added to the list in `src/games/games.ts`. `play(stage, choice)` puts its board in `stage.field`,
and buttons, if it has any, in `stage.controls`, and returns what to call each frame and for each key. It tells the page its
figures with `stats`, says something in passing with `tell`, what it comes to with `score` as soon as it does, and ends with `over`.

- `choices` are levels to pick from, as in Sudoku. With `next` they follow each other, as in Bento Box, and `record` counts how far
  the player has come.
- In a window less than 520 px high the phone lies on its side, with the board at the right. `.fit` keeps a board as big as there
  is room for. The end-to-end test checks each game in the list at six sizes.

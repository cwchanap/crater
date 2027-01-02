# Languages

The game is in Japanese, English and Traditional Chinese. The buttons for it are on the title and in the settings, and change what
is on the screen at once.

## Choices

- **Menus in one language, names as they are in Tokyo.** Buttons, notices and prompts are in the player's language alone. What is
  written in the city, as a station, a street, a shop shelf or a dish, keeps its Japanese name, with its `reading` small under it: what
  it is called in the player's language. Nothing is under it in Japanese, or where both are the same. The till of a shift on a small
  screen has room for one of the two: what the customer calls it.
- **Signs in the city stay Japanese,** as they are there. The announcements on the trains are in Japanese
  and English, whatever the language.
- **The first visit** takes the first language of the browser that the game has, or else English. Any Chinese is taken for
  Traditional Chinese, as that is nearer than English. A language that was picked is kept in the browser (`crater.language`), and
  **Start over** leaves it.

## How to add a text

There are no files of translations. A text stands in all three languages where it is used, always in the order Japanese, English,
Chinese, so that it is read and changed together, and the type `Words` does not let one be left out.

- **In TypeScript** as `t(['お財布', 'Purse', '錢包'])` (`language.ts`). Data has `Words`, as `names: ['コーラ', 'Cola', '可樂']`, and whoever draws
  it calls `t`. Call `t` when something is drawn, never while a module loads: the language can change later.
- **In index.html** as `data-text="設定|Settings|設定"`, and as `data-label` for the label of a button that has only a picture.
- **A name** with `named(words)`, which makes both lines, or `signed(words)` where they go into lines that are there already. Mark the
  Japanese line with `lang="ja"`: each language has its own fonts (`--text` in `style.css`), as the same character looks different in
  Japanese and in Chinese.
- What is on the screen for long and is not drawn again by itself asks `onLanguage` to be told of a change.

## How to add a name of the city

`world.json`, the guides in `data/` and the railways have `name` and `nameJa`. `nameOf` in `cityNames.ts` makes `Words` of them. The
Chinese follows from the Japanese by `data/names.zh.json`:

- `characters` has the Japanese forms of characters, each followed by the Traditional Chinese one: 渋谷 is 澀谷.
- `phrases` has common parts of names: 駅 is 站.
- `names` has whole names, for those with kana in them: 思い出横丁 is 回憶橫丁.

A new name all in kanji needs nothing more. One with kana needs a line in `names`, which `test/language.test.ts` asks for. Until it
has one the game shows the English name.

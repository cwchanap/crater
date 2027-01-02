# crater

A walkable Tokyo in the browser. Explore the underground halls of Shinjuku Station, ride the Yamanote Line
through Harajuku to Shibuya or the Chuo Line past the National Stadium and Tokyo Dome to Tokyo Station, take the
Marunouchi Line there under Akasaka, Kasumigaseki and Ginza, or walk via Yotsuya. The yellow trains of the Ginza Line run
from Shibuya by Omotesando, Ginza and Nihombashi to Asakusa. From Tokyo Station, walk or ride south to Shinagawa, or north
through Akihabara to Ueno. Explore the palace gates, Yanaka and the Sumida riverbanks, cross the Rainbow Bridge from
Minato to Odaiba, or follow Koto's canals from Kameido to the bay. From Shinagawa the old Tokaido and the red trains
of the Keikyu Line lead on through Kamata to Haneda Airport. The map also takes you to Osaka: the lights of Dotonbori,
Shinsaibashi and the streets round Namba Station down to Tsutenkaku.
The game uses TypeScript, Three.js and Vite.
Three shopping malls at Shinjuku Station are open on every floor: Lumine Est, Flags and Takashimaya.
Blender's Python module builds the world from open data.

## Run it

Needs [Bun](https://bun.com) 1.4 or newer, and a browser with WebGL 2. Fetch the western city, shared
models, posters and sound files first via [DVC](#assets-dvc).

    bun install
    bun run dev          # http://127.0.0.1:5173

The dev server listens on this machine only. To try it on a phone on the same network, use
`bun run dev --host`.

    bun run build        # typecheck, then a static site in dist/
    bun run preview      # serve dist/ locally
    bun run deploy       # build and put it online, see Deploy
    bun run test         # unit tests
    bun run test:coverage # the same with a coverage report; fails below 90%
    bun run test:e2e     # builds the game and plays it in headless Chromium (Playwright)
    bun run lint         # ESLint
    bun run format       # Prettier; format:check only reports
    bun run bench        # frame rate and hitches at landmarks and on a long run, on this computer (after bun run build)

Keep the `run`: bare `bun test` and `bun build` are Bun's own test runner and bundler, not these scripts.

The end-to-end tests need a browser once, `bunx playwright install chromium` (or point `CHROME=` at your own). They
run on `public/world` if you have fetched it and on a small generated world otherwise; `FIXTURE=1` forces the latter.
`bun install` sets up a pre-commit hook that lints and formats what you commit, and CI checks pull requests and `main`.

`dist/` uses relative URLs, so it can be hosted from any folder. It has to be served over HTTP; opening
`index.html` from disk does not work.

## Deploy

The game is at <https://crater.cwchanap.dev>, served by a Cloudflare Worker named `crater` (`wrangler.jsonc`). It has no
code of its own: it is the files of `dist/`, world included, as static assets.

Cloudflare builds every push to GitHub (Workers Builds). `main` goes live; any other branch gets a public preview address,
which Cloudflare writes on its pull request. The build fetches the world, posters and sounds from Drive
(`scripts/fetch-assets.mjs`) with the build secret `GDRIVE_CREDENTIALS_DATA`: the JSON key of a Google service account that
the Drive folder is shared with as a viewer. Without it the build stops, and the live game stays as it is. The build command
there is `bun run build`, which the previews need, and the deploy command `bun run deploy`. That one also works alone on a
clean checkout: it fetches, builds, checks that no file is missing and uploads. After the build command it builds a second
time, with the files already there.

To deploy from a computer:

    bunx wrangler login  # once per computer
    dvc pull public.dvc src/sfx.dvc src/posters.webp.dvc
    bun run deploy       # typecheck, build, check, upload what changed

Why the world is not in R2, and when it would have to move there, is in [docs/design.md](docs/design.md#hosting).

## Controls

| Action              | Keyboard and mouse                   | Touch                          |
| ------------------- | ------------------------------------ | ------------------------------ |
| Walk                | WASD or arrow keys                   | Left thumb (virtual stick)     |
| Run                 | Shift                                | Push the stick far, or Run     |
| Hop                 | Space                                | Jump                           |
| Look                | Drag, or click to capture the mouse  | Right thumb                    |
| Zoom                | Mouse wheel                          | Pinch                          |
| First / third person| V                                    | View                           |
| Lock / free camera  | L                                    | Lock                           |
| Day / night         | N                                    | Day / Night                    |
| Places (fast travel)| M, Esc to close                      | Places, or tap the minimap     |
| Move the map        | Drag, or arrow keys on the map       | Drag                           |
| What the map shows  | Landmarks, Trains, Bikes, Apartments or Stores, at its edge | Their pictures along the top |
| Pick on the map     | Click, or Enter for what is in the middle | Tap                       |
| Zoom the map        | Mouse wheel, + and -                 | Pinch                          |
| Shop (in a store)   | E at a shelf, till or ATM            | Tap the prompt                 |
| Part-time job       | E at a store's staff door, by the end of the counter | Tap the prompt |
| Eat (restaurant)    | E at the ticket machine, then a seat | Tap the prompt                 |
| Phone               | P, Esc to put it away                | Phone                          |
| Settings (sound)    | Esc                                  | Settings (the gear)            |
| Bag                 | B, or click the purse                | Phone, or tap the purse        |
| Apartment           | E at its street door, front door or bed | Tap the prompt              |
| Rental bike         | E at a station; W, Shift, S; A D steer | Tap the prompt; the left stick |
| Yamanote Line       | Walk in and out by the doors; E at a seat | Tap the prompt at a seat    |

The **Gallery** on the phone collects the landmarks you have seen, with a photo of each, the stations whose gates you walked
through and the restaurants and dishes you have tried. See [the gallery](docs/gallery.md).

The game saves by itself in the browser: the title offers to continue, or to start over. See
[what is kept](docs/progress.md).

It is in English, Japanese and Traditional Chinese: pick one on the title or in the **Settings**. See [how to add a
text](docs/languages.md).

Sound starts with **Start walking**. Open **Settings** (Esc or the gear) and toggle **Sound** to mute or
restore it. The browser remembers the choice and pauses playback in a hidden tab.

Vite bundles the short effects and ambience loops in `src/sfx/`. See [sound prompts and timing](docs/sound.md). The effects use
OpenAI Sound and the bilingual Yamanote announcements use ElevenLabs. The loops use crossfades. To hear them in the fixture world, run
`dvc pull src/sfx.dvc` before the tests. Without the pack the game runs silently and the toggle says **None here**.

## Assets (DVC)

[DVC](https://dvc.org) tracks the world in `public/`, rail posters in `src/posters.webp`, audio in `src/sfx/` and source data in `data/raw/`.
Git holds the corresponding `.dvc` files. The assets live in the
[Crater folder on Google Drive](https://drive.google.com/drive/folders/1W3NAIf-d6dVOWgW1WIh3J-rJnImI9NzL).

    alias dvc="uv run --no-project --python 3.12 --with-requirements requirements-dvc.txt dvc"
    dvc remote modify --local gdrive_storage gdrive_client_id "$GDRIVE_CLIENT_ID"          # once per clone:
    dvc remote modify --local gdrive_storage gdrive_client_secret "$GDRIVE_CLIENT_SECRET"  # a Desktop OAuth client
    dvc pull

After changing them, for example by rebuilding the world, push the files before the commit that points at them:

    dvc add src/posters.webp  # for changes to the Yamanote posters
    dvc add src/sfx       # for audio changes, or dvc add public data/raw for a world rebuild
    dvc push
    git commit

Without a browser, use a service account that the folder is shared with: `dvc remote modify --local gdrive_storage
gdrive_use_service_account true`, and its key's JSON in `GDRIVE_CREDENTIALS_DATA`. `.dvc/config.local` holds these
settings and stays out of git.

## The map

**M** opens the map over the whole screen. It shows one kind of thing at a time: landmarks, trains, rental bikes, apartments or
stores. **Trains** has every line in its colour with its stations; tap a line's badge to have it stand out alone. Tap anything
on the map for a card that leads there. The list of what is shown is hidden until its button beside **✕** is pressed. For
landmarks a district is chosen at its top, and the button beside it has the map show all of that district again.

Below, **M → Yotsuya → SJ** means: open the map and its list, choose the district Yotsuya, then pick SJ.

## Shinjuku to Tokyo Station

Choose **M → Yotsuya → SJ** to start at Shinjuku Station East Exit facing along the walk. The yellow line runs 6.65 km
to Tokyo Station's Marunouchi square. Head east along Shinjuku Chuo-dori, turn left on Meiji-dori,
then right by Isetan onto Shinjuku-dori. Pass Shinjuku Gyoen, Yotsuya Station and Kojimachi. At Hanzomon turn right
along the Imperial Palace moat. Follow Uchibori-dori past Sakuradamon, then turn right onto Gyoko-dori
for Tokyo Station. Blue signs point in both directions along the extension. **M → Yotsuya** shows the whole walk.
Choose **TY** to go straight to Marunouchi, or pick one of the seven numbered stops in between.
Distances in this list follow the yellow line from Shinjuku. Districts without a walking route give straight-line distances from the player.

**M → Tokyo Station** still takes you straight to the 1 km² station area. Cross the station
on foot via the signed passage north of the red brick building. The stops cover the Marunouchi and Yaesu
entrances, Gyoko-dori, JP Tower, the Shin-Marunouchi Building and the Yamanote gates inside Marunouchi North.

## The Chuo Line

**By train:** take an orange rapid train from platform 8 at Shinjuku by Yotsuya, Ochanomizu and Kanda to Tokyo, or a
yellow local one from platform 13, which also stops at Yoyogi, Sendagaya, Shinanomachi, Ichigaya, Iidabashi and Suidobashi
and ends at Ochanomizu. There the orange trains to Tokyo stop across the platform.

**On foot** the yellow line has three parts, each a district of its own, 10.6 km in all:

- **Jingu Gaien**, 4.2 km from Yoyogi: by the Metropolitan Gymnasium, the National Stadium, the Memorial Picture Gallery
  and Akasaka Palace to St. Ignatius Church at Yotsuya.
- **Iidabashi**, 2.9 km: along the old castle moat past Ichigaya to the Canal Cafe, up Kagurazaka and to Tokyo Daijingu.
- **Ochanomizu**, 3.5 km: by Tokyo Dome and its amusement park to Suidobashi, along the Kanda River to Hijiri-bashi, Yushima
  Seido and the Holy Resurrection Cathedral.

These are mapped streets with real shop names, without traffic. The ground is flat and the line stands on a viaduct all
the way, where the real one runs in a cutting by the moat. The south end of the stadium reaches over the edge of the map.

## The Marunouchi Line

**By train:** the red trains run from Shinjuku (M08) to Tokyo (M17) in 12 minutes, through ten stations. In Shinjuku go down
to the Metro Promenade and follow the red signs to the West or East Gate; everywhere else stairs under a white roof
with a red band lead down from the pavement. At Yotsuya the line comes up into the open for a moment, and its gates are in
the street. **M** lists each station with the district it is in.

**On foot** three parts of the city over the line are mapped streets with real shop names:

- **Akasaka**: Misuji-dori, the Sanno torii and Hie Shrine, Benkei Bridge over the old castle moat.
- **Kasumigaseki**: the National Diet Building, the ministries and Hibiya Park.
- **Ginza**: Sukiyabashi, the Wako clock at the 4-chome crossing and Chuo-dori.

There is no traffic in them and the ground is flat.

## The Ginza Line

**By train:** the yellow trains run from Shibuya (G01) to Asakusa (G19) in 25 minutes, through nineteen stations. Shibuya's is
up over Meiji-dori, with a hall in the street on either side of it. Elsewhere stairs lead down from the pavement. At
Toranomon, Suehirocho, Ueno-hirokoji, Inaricho and Tawaramachi the platforms lie right under the street, and each side has
stairs of its own: read on the roof over them where the trains go. Change to the Marunouchi Line at Akasaka-mitsuke, across
the platform.

**On foot** four parts of the city along the line are mapped streets with real shop names:

- **Aoyama**: from Miyamasuzaka and Aoyama-dori by the stone lanterns of Omotesando to Gaiemmae, with Jingu Stadium and the
  four rows of ginkgos before the Memorial Picture Gallery.
- **Toranomon**: from Tameike to the Kasumigaseki Building, Kotohira-gu Shrine and the towers of Toranomon Hills.
- **Nihombashi**: Takashimaya, the bridge under the expressway with its kirin and lions, Mitsukoshi and the stock exchange.
- **Asakusa**: Kappabashi with its great chef, Higashi Hongan-ji among some forty small temples, Kaminarimon, Nakamise,
  Senso-ji and its pagoda, and Azuma Bridge with the Skytree beyond.

In Places, use **Trains** to travel to stations. **G07 Toranomon** opens onto the streets of
**KS Kasumigaseki** and **G12 Mitsukoshimae** onto **UE Ueno**. There is no traffic and the ground is flat.
The ginkgos stand in their autumn gold all year.

## Tokyo Station to Shinagawa

Choose **M → Tokyo Station → Tokyo · Yamanote Line** for the gates, or any other station in the list of its district: Yurakucho
in Ginza, Shimbashi and Hamamatsucho in Shimbashi, Tamachi in Mita, Takanawa Gateway and Shinagawa in Shinagawa.
Walk through a gate and up to platform 5 for Shinagawa. Return from platform 1 there: the trains go on through Tokyo to Ueno.
The Shibuya section is a separate service.

On foot, the yellow line runs beside the tracks to Yurakucho and goes on through the streets of Minato City (below), past every
one of these stations. You can also walk from the plaza at Tokyo Station through the centre door of the north dome. Tracks,
platforms and one approach per station use OpenStreetMap data. The viaduct and the station interiors are simplified. See [the
railway notes](docs/railway.md) for data and assumptions.

## Chiyoda, Minato, Koto, Taito and Chuo

Press **M** for Places, open the **Landmarks** list and choose a district by name. The two-letter codes below match the street badges.
Pick a stop on the yellow line, or choose a side trip under **Other places**. The 20 new walks total 39.457 km,
with 97 route stops and 41 side trips. The older districts have 42 more places to visit.

| Ward | Where to start in Places | Previous coverage | Area added | Census areas covered |
|---|---|---:|---:|---:|
| Chiyoda | **KD** Kudan for Nippon Budokan, **JB** Jimbocho for Book Town and the palace gates | 67.95% | 3.637 km² | 116 / 116 |
| Minato | **SH** Shiba Park for Tokyo Tower, **OD** Odaiba for the Rainbow Bridge | 99.76% | 0.048 km² | 118 / 118 |
| Koto | **KY** Kiyosumi for the gardens, **TO** Toyosu for the market, **WK** Wakasu for Tokyo Gate Bridge | 1.33% | 41.472 km² | 157 / 157 |
| Taito | **YN** Yanaka for Ueno Park, **MW** Minowa for Senzoku, **KR** Kuramae for the shrines | 23.80% | 7.676 km² | 108 / 108 |
| Chuo | **NG** Ningyocho for Suitengu, **TJ** Tsukiji for Kabukiza, **TS** Tsukishima for Monja Street | 23.38% | 6.868 km² | 100 / 100 |

For the East Gardens, start at **JB** Hirakawa Gate or pick Kitahanebashi or Ote Gate from **Other places**.
At Ote Gate, turn right inside the first gate to reach the second. From Yasukuni on **KD**, turn around and
follow the yellow line through Shinmon towards Kudanshita.

Koto has twelve walks. Inland, take **KY** Kiyosumi or **MN** Monzen-nakacho for the canals, **KA** Kameido
for the shrines, **OJ** Ojima for the greenway or **SN** Sunamachi for the Arakawa. The lock gate on
**OJ** is a side trip to the Edogawa bank. Along the waterfront, **TO** Toyosu, **TM** Tatsumi, **AR** Ariake
and **AO** Aomi cover the market, sports venues, exhibition halls and museums. From **KB** Shin-kiba, head
south to **WK** Wakasu and cross Tokyo Gate Bridge to **UM** Umi-no-Mori.

For a short loop in Chuo, go southeast from **TS 5** Kachidoki View Tower, cross Reimei Bridge and take the
covered Triton Bridge back. On **TJ 5** Kachidoki Bridge, both sidewalks pass under the four control towers.
In Taito, head east from **MW 8** Taito Riverside Stadium to either arm of the X-shaped Sakura Bridge.
From **KR 6** World Bags & Luggage Museum, walk northeast to Komagata Bridge. The east landing is in Sumida.

The comparison uses the union of game tiles before and after the new walks and four extensions to existing districts.
The tiles cover all 92.81 km² inside the five wards' 2020 census outlines after excluding water-only areas. This
includes building footprints and canals. The streets, architecture and waterfront approximate the surveys used to
build them. To see the Rainbow Bridge from the water, choose **Odaiba → Daiba Battery No. 6 (island)**. This
island is a game viewpoint. Use Places to leave it. The **Odaiba** district also covers DiverCity in Aomi, Koto.

## Toshima, Shinjuku, Shibuya and Shinagawa

Another 23 walks fill the rest of these four wards, 59.2 km in all with 126 route stops and 59 side trips.
The older streets of Shinjuku, Harajuku, Shibuya and the Old Tokaido have 12 more places to visit.

| Ward | Where to start in Places | Previous coverage | Area added | Census areas covered |
|---|---|---:|---:|---:|
| Toshima | **IK** Ikebukuro for the theatre and Jiyu Gakuen Myonichikan, **IE** Sunshine City, **ZS** Zoshigaya for Kishimojin | 0% | 12.969 km² | 83 / 83 |
| Shinjuku | **WA** Waseda for Okuma Auditorium, **UG** Ushigome for Akagi Shrine, **TB** Takadanobaba for the parks | 28.35% | 13.075 km² | 154 / 154 |
| Shibuya | **UH** Uehara for Tokyo Camii, **DK** Daikanyama for T-Site, **EB** Ebisu for Garden Place | 52.78% | 7.126 km² | 80 / 80 |
| Shinagawa | **TG** Togoshi for the shopping street, **KO** Musashi-Koyama for the arcade, **YS** Yashio for the harbour parks | 14.29% | 19.179 km² | 130 / 130 |

In Toshima, **NS** Nagasaki leads to the Tokiwaso manga museum, **SU** Sugamo to Koganji and its shopping street, and **OS**
Otsuka along the tram. The rest of Shinjuku is in **OA** Ochiai, **KT** Kita-Shinjuku and **AB** Akebonobashi, and that of Shibuya in **HG**
Hatagaya. In Shinagawa, **MG** Meguro, **SA** Osaki and **OI** Oimachi follow the railway south, and **TZ** Tennozu the canals.

The tracks, platforms and trams on these walks are scenery. Trains still stop only at the stations in the railway list.
Measured like the five wards above, the tiles now cover all 161.50 km² of the nine wards, in 1,046 census areas.

## Minato City

These nine walks through Minato and its neighbours total 24 km.

- **Nogizaka**, 2.0 km: from Nogi Shrine by the National Art Center and through Aoyama Cemetery to the Nezu Museum.
- **Roppongi**, 1.4 km: from Tokyo Midtown over Roppongi Crossing to Roppongi Hills and Keyakizaka. Azabudai Hills, Suntory
  Hall, the Okura and Akasaka Hikawa Shrine lie beside it.
- **Azabu-Juban**, 1.9 km: through its shopping street to Zenpukuji, up to Arisugawa Park and down to Hiroo.
- **Shiba Park**, 0.8 km: through the gates of Zojoji to Tokyo Tower. Atago Shrine is a hill, which does not show, to the north.
- **Shimbashi**, 4.2 km from Yurakucho: SL Square, Shiodome with its big clock, Hama-rikyu Gardens and Hamamatsucho.
- **Mita**, 3.2 km from Hamamatsucho: along the piers and canals to Keio University and Tamachi.
- **Odaiba**, 5.4 km from Tamachi: up the stairs in Shibaura, over the Rainbow Bridge beside the road, 48 m above the bay,
  out to the old battery and along the beach, in sight of Fuji Television, to the Statue of Liberty.
- **Shirokane**, 1.7 km: from Meiji Gakuin down Platinum Street to the Teien Art Museum.
- **Shinagawa**, 3.6 km from Tamachi: by Takanawa Okido, the graves of the 47 ronin at Sengakuji and Takanawa Gateway City.

These are mapped streets, buildings and gardens with real shop names; twenty sights are modelled by hand, and temples and
shrines have their halls, gates and graveyards. There is no traffic and the ground is flat: neither the hills of Azabu nor
their slopes show. The monorail and the Yurikamome have their tracks and stations up in the air, but no trains.

## Tokyo Station to Ueno

Choose **M → Ueno → 1 Tokyo** to start at the Marunouchi North gates. The yellow line runs 6.5 km through the passage
under the tracks, up to Kanda Station, over Manseibashi with its brick arches, along Akihabara's Electric Town, past
Okachimachi and down Ameyoko to Ueno Station, then through Ueno Park by the statue of Saigo Takamori and Benten-do on
Shinobazu Pond to the great fountain. Or ride: platform 4 at Tokyo, by Kanda, Akihabara and Okachimachi.

The Ueno district also lists Kanda Myojin in Chiyoda, the Ameyoko Center Building in Taito, and Kiyomizu Kannon-do and
Ueno Toshogu in the park. Look under **Other places** for these side trips. Their distances are estimates from the start of the walk
via the nearest point on the yellow line. Distances above that heading follow the yellow line from its first stop. The badge shows the local sight or the
address block. Electric Town is in Sotokanda in Chiyoda. The block named Akihabara lies across the ward line in Taito.

These are the mapped streets, pavements and buildings with the real names of the shops on their signs, as in Shinjuku and
Shibuya. The advertisements on the big screens and posters of Electric Town are made up. There is no traffic, and the
ground is flat: Ueno's hill does not show.

## Shinagawa to Haneda Airport

**By train:** go in at the Takanawa Gate of the Keikyu Line (**M → Old Tokaido → 1 Shinagawa**), up to platform 1, and
ride over the roofs to Keikyu Kamata and through the tunnel to Haneda Airport Terminal 3. It is a line of its own, with
its own fare: go out through one line's gates and in through the other's to change.

**On foot** the yellow line has three parts, each a district of its own, 15.9 km in all:

- **Old Tokaido**, 5.2 km: over Yatsuyama Bridge and down the old highway through Shinagawa-juku, by Shinagawa Shrine, the
  red bridge of Ebara Shrine, the great Jizo of Honsenji and the statue of Sakamoto Ryoma, to Suzugamori.
- **Kamata**, 5.9 km: along Mihara-dori, through the shopping street of Umeyashiki and the Asuto arcade to Keikyu Kamata,
  and on to Kojiya.
- **Haneda Airport**, 4.8 km: by the rows of torii of Anamori Inari, the great torii by the river and Haneda Innovation
  City to Terminal 3. Its hall with the check-in counters, the lane of old Edo upstairs and the deck before the aircraft
  can be walked through.

These too are mapped streets with real shop names. There is no traffic, the ground is flat, and the trains stop at three
stations only. The aircraft and their airlines are made up and stand still. Terminals 1 and 2 are scenery over the runways.

## Osaka

**M** has a switch between **Tokyo** and **Osaka** in its corner. Osaka is reached only from there: pick a district and a sight,
and press **Go there**. The same switch leads back to Tokyo.

It is the middle of the city that is called Minami, 2.9 km² from Amerikamura to Shinsekai, in three districts with a walk each:

- **Shinsaibashi**: from Midosuji under the roof of Shinsaibashi-suji, by Daimaru and Big Step to Triangle Park in Amerikamura.
- **Namba**: from Ebisu Bridge with its runner along Dotonbori, by Hozen-ji and its lane to Namba Station and Namba Parks.
- **Shinsekai**: from Den Den Town to Tsutenkaku, along Jan-Jan Yokocho and the gate of Tennoji Zoo.

These are mapped streets and buildings with real shop names, and the sights are modelled by hand. There are no trains,
traffic, bikes, apartments or shops to walk into there yet.

## Rebuild the eastern districts

The extensions in `data/yotsuya/`, `data/tokyo/`, `data/shinagawa/`, `data/ueno/`, `data/keikyu/`, `data/chuo/`,
`data/marunouchi/`, `data/ginza/`, `data/minato/`, `data/wards/`, `data/central/` and `data/osaka/` ship in Git alongside the existing DVC snapshot.
The street models stream as you approach, and a section's maps are fetched when they come into view. The guides and the distant
skyline load at startup.
Rebuild them with Python 3.13, the packages in `tools/requirements.txt` and Bun.

    bun install --cwd tools --frozen-lockfile
    python tools/yotsuya.py
    python tools/shinagawa.py   # also builds Tokyo Station, and plans the railway as far as Ueno
    CRATER_AREA=ueno python tools/fetch_plateau.py
    CRATER_AREA=ueno python tools/ueno.py
    CRATER_AREA=tokaido python tools/fetch_plateau.py   # and so for kamata and haneda
    CRATER_AREA=tokaido python tools/haneda.py
    CRATER_AREA=gaien python tools/fetch_plateau.py   # and so for iidabashi and ochanomizu
    CRATER_AREA=gaien python tools/chuo_line.py
    CRATER_AREA=akasaka python tools/fetch_plateau.py   # and so for kasumigaseki and ginza
    CRATER_AREA=akasaka python tools/marunouchi_streets.py
    CRATER_AREA=aoyama python tools/fetch_plateau.py   # and so for toranomon, nihombashi and asakusa
    CRATER_AREA=aoyama python tools/ginza_streets.py
    CRATER_AREA=metro python tools/metro_line.py   # and for ginza_line; before all others if an entrance has moved
    CRATER_AREA=odaiba python tools/fetch_plateau.py   # and so for the other eight parts of Minato City
    CRATER_AREA=odaiba python tools/minato.py
    # After rebuilding the parent maps for Aoyama, Azabu, Shirokane and Shinagawa
    for part in $(PYTHONPATH=tools python -c 'from area import WARD_PARTS; print(*WARD_PARTS)'); do
        CRATER_AREA="$part" python tools/wards.py || break
    done
    CRATER_AREA=odaiba python tools/sea.py
    CRATER_AREA=namba python tools/fetch_plateau.py   # one file of 1.2 GB for all of Osaka
    CRATER_AREA=namba python tools/osaka.py   # and so for shinsaibashi and shinsekai
    bun tools/east-skyline.mjs
    python tools/central.py
    python tools/build_central.py

Rebuild the shared skyline after changing any set of models. It keeps the tall facades of each section in one mesh.

For just one of the new walks, use e.g. `CRATER_AREA=kudan python tools/wards.py`. The builder caches the pinned
street and building tiles in `data/work/vectors/`. The four `*_edge` builds append to existing guides and map images.
Rebuild the parent first with `tools/ginza_streets.py` for Aoyama or `tools/minato.py` for Azabu, Shirokane and
Shinagawa. Both Aoyama builds read `public/world/collision.json` to avoid placing buildings over the western map.
Fetch it with `dvc pull public.dvc` if it is missing. Run each edge build once after its parent,
for example `CRATER_AREA=azabu_edge python tools/wards.py`.

`data/central/` connects the nine wards across the walks. After rebuilding the individual sections,
`central.py` checks the 1,046 non-water census areas against the tiles, clips the address labels at joins, and
updates the walk distances and arrival views. It also builds `overview.png` from the finished minimaps, including
the two sections beyond Shinagawa. The first run caches census data in `data/work/census/`.
If a walk has moved, check its anchors in `route_repairs` against the new path.
`build_central.py` builds the extra buildings from the reviewed footprints, which the map and collision use too.
Where an existing building ends at a section boundary, the extension shares its wall, height and finish.
The shrine halls, Karamon gate and Tokyo Bunka Kaikan are part of the Ueno tiles. Hibiya Public Hall is in Kasumigaseki.

The Yotsuya generator caches 18 pinned PLATEAU tiles in `data/work/bldg/`. It projects building outlines
into game metres and trims them to leave room for the main walk. The road axes and crossings, moat,
park and gatehouse are stylised approximations. The new route does not simulate vehicle traffic.

The Shinagawa generator caches railway data and PLATEAU building tiles under `data/work/`.
It reads the checked-in `data/shinagawa/osm.json`. To recreate that extract from pinned snapshots,
run `python tools/shinagawa_osm.py` before building the line. It makes the line's data and draws only what is in the tile of
Tokyo Station; the rest of the viaduct is drawn by the sections it runs through (`tools/yamanote.py`): Ueno, Ginza,
Shimbashi, Mita, Shinagawa and the way to Haneda. Build them too after a change to the line.

Ueno comes out of the western city's own pipeline (below), told by `CRATER_AREA=ueno` to work on the second area of
`tools/area.py`. Its extract of Overture Maps is checked in under `data/ueno/overture/`, since Overture takes old releases
down; `tools/fetch_overture.py` makes it anew. The build takes about a minute and a half.

The way to Haneda is built the same way in three areas, `tokaido`, `kamata` and `haneda`, which share the extract in
`data/keikyu/overture/`. They can be built at the same time, each takes about a minute. The last also makes the railway's
data and its train. So are the streets along the Chuo Line, in `gaien`, `iidabashi` and `ochanomizu` with `data/chuo/`, whose
last part also makes the line's data and its two trains. Kanda and Tokyo Station draw their own piece of it: after a change
in `tools/chuo.py` build Ueno and Shinagawa anew too.

The Marunouchi and the Ginza Line are under all of these, so they are built on their own: `tools/marunouchi.py` and
`tools/ginza_line.py` say how each of their stations is laid out and where its stairs come up, `tools/metro.py` plans the
tracks, platforms and halls from that, and `tools/metro_line.py` makes `line.json`, a model for each station with half of the
tunnels beside it, and the train. It also writes `street.json`, where the stairs come up, which every builder of streets
reads, the western city's too: after moving an entrance build the section it is in. The streets of `akasaka`, `kasumigaseki`
and `ginza` share the extract in `data/marunouchi/overture/`, those of `aoyama`, `toranomon`, `nihombashi` and `asakusa` the
one in `data/ginza/overture/`, and each line takes its tracks from the same place.

Minato City has nine areas: `nogizaka`, `roppongi`, `azabu`, `shiba`, `shimbashi`, `mita`, `shirokane`, `shinagawa` and
`odaiba`, with one extract in `data/minato/overture/`. Four can be built at the same time in about a minute. `tools/sea.py`
makes the water and the far shore round them, where no tile is, and has to run again when an area on the bay gets other tiles.

Osaka has three areas, `shinsaibashi`, `namba` and `shinsekai`, with one extract in `data/osaka/overture/`. They can be built at
the same time.

For Tokyo Station the Shinagawa generator downloads a pinned 2.4 MB extract to `data/work/marunouchi.json`. The generator projects
the footprints into the same coordinates as the western walk and uses upper roof faces to separate towers
from podiums. The station facades, GranRoof, rail deck, streets, plaza and walking routes are approximations.

## Rebuild the world

The files in `public/world/` are generated; their format is the contract in [docs/design.md](docs/design.md).

    PYTHON=/path/to/python tools/build.sh
    python tools/build_world.py models   # only the street props, the people and the stores, in seconds
    python -m unittest discover -s tools # the pipeline's own tests, in a second

This needs Python 3.13 with `tools/requirements.txt` (which includes Blender as the `bpy` module) and Bun.
Source data that `dvc pull` did not bring is downloaded into `data/`, about 350 MB of it PLATEAU GeoPackages.

`build.sh` runs the pipeline's tests, empties `public/world/` and takes these steps, about 8 minutes in all on 4 cores
without a GPU, downloads aside:

| Step | Makes | Time |
|---|---|---|
| `fetch_overture.py`, `fetch_plateau.py`, `fetch_station.py` | what is missing in `data/raw/` | download |
| `prepare.py`, the station | `station.json`, `data/work/station_mesh.json` | 2.3 min |
| `prepare.py`, the city | `data/work/city.json`, `world.json`, `collision.json`, `glow.png`, `minimap.png` | 2.5 min |
| `build_world.py` | the tiles and the skyline (in `data/work/`), `props.glb`, `character.glb`, `stores.glb` | 1.3 min |
| `compress.mjs`, `build_station.py` | `tiles/`, `skyline.glb`, `station.glb` | 10 s |
| `check_world.py` | nothing: it holds the result against the contract | 1.5 min |

The city comes to about 37 MB: the 40 tiles 24 MB (the largest 1 MB), `glow.png` 2.5 MB, `world.json` 2.3 MB, the
skyline and `collision.json` 2 MB each, and `minimap.png` 1 MB.

To add a district, grow the box and bounds in `tools/area.py` (with the PLATEAU wards they touch), delete `data/raw/`
so that it is downloaded again, and write `tools/districts/<name>.py` after its neighbours: its box, areas, landmarks
and their spawn points, how many signs it gets, and what the data gets wrong there (`KNOWN_HEIGHT`, `KNOWN_LOOK`,
`PLATEAU_CLAMP` for a tower drawn as wide as its podium, `NOT_SIGNS`, `BUSY`). Add it to `DISTRICTS` in
`tools/districts/__init__.py`, north to south. Read the sign texts it brings (`world.json`) before publishing:
they are real names, and the game shows no people, clinics, offices or religious or adult businesses. What is modelled
by hand goes in `tools/monuments_<name>.py` and `tools/landmarks_<name>.py`, which the pipeline finds by their
names, see [docs/design.md](docs/design.md). `tools/check_world.py` wants its row in `AT_LEAST`, and `index.html` its
stop.

## Layout

- `src/` the game, one module per concern. `main.ts` wires them together.
- `docs/` how the parts fit: `design.md`, the station (`station.md`), the walk-in stores
  (`stores.md`), the rental bikes (`bikes.md`), the railways (`railway.md`), the apartments to rent
  (`apartments.md`), the shopping malls (`malls.md`), the player's phone (`phone.md`), the games on it (`games.md`), the
  gallery of what the player has been to (`gallery.md`), what is kept until the next visit (`progress.md`) and the
  languages (`languages.md`).
- `tools/` the data and Blender pipeline.
- `test/` unit tests.
- `e2e/` end-to-end tests and the generated world they fall back on.

`window.__crater` is a small hook for automated testing (`setPose`, `setTime`, `step`, `renderOnce`, `holdResolution`, `stats`,
`stop`, `start`).

## Data and credits

- Kanda to Ueno: buildings adapted from MLIT [Project PLATEAU](https://www.mlit.go.jp/plateau/) 2023 via Pacific Spatial
  Solutions ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); streets, parks and railways ©
  [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)) and shop names
  ([CDLA-Permissive 2.0](https://cdla.dev/permissive-2-0/)) via [Overture Maps](https://overturemaps.org/).
- Shinagawa to Haneda: buildings adapted from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0);
  streets, parks, the Keikyu Line's tracks and platforms and the airport's runways © OpenStreetMap contributors (ODbL 1.0)
  and shop names (CDLA-Permissive 2.0) via Overture Maps.
- Sendagaya to Ochanomizu: buildings adapted from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0);
  streets, parks, the moat and the Chuo Line's tracks and platforms © OpenStreetMap contributors (ODbL 1.0) and shop names
  (CDLA-Permissive 2.0) via Overture Maps.
- Akasaka to Ginza: buildings adapted from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0); streets, parks
  and the Marunouchi Line's tracks © OpenStreetMap contributors (ODbL 1.0) and shop names (CDLA-Permissive 2.0) via Overture
  Maps. The line's stations are laid out by hand.
- Aoyama, Toranomon, Nihombashi and Asakusa: buildings adapted from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions
  (CC BY 4.0); streets, parks and the Ginza Line's tracks © OpenStreetMap contributors (ODbL 1.0) and shop names
  (CDLA-Permissive 2.0) via Overture Maps. The line's stations and the sights are laid out by hand.
- Minato City: buildings, also those across the bay, adapted from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY
  4.0); streets, parks, water, the Rainbow Bridge, the monorail and the Yurikamome © OpenStreetMap contributors (ODbL 1.0) and
  shop names (CDLA-Permissive 2.0) via Overture Maps.
- Osaka: buildings adapted from MLIT Project PLATEAU 2022 via Pacific Spatial Solutions (CC BY 4.0); streets, parks, water and
  railways © OpenStreetMap contributors (ODbL 1.0) and shop names (CDLA-Permissive 2.0) via Overture Maps. The sights are
  modelled for this project.
- Ueno–Shinagawa station names, order, locations and line geometry adapted from
  [Mini Tokyo 3D](https://github.com/nagix/mini-tokyo-3d/tree/51eb1f61f54046dd63eb25ab6903079ef09c7a7e/data),
  © 2019–2026 Akihiko Kusanagi ([MIT](data/shinagawa/LICENSE.txt)), using Public Transportation Open Data Center data.
  Tracks, platforms and selected gates and entrances © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)), extracted from the
  [archived OSM snapshots](https://github.com/ryuki-lab/tokyo-station-map/tree/a8341e124ee8768824ee1f7e3c89b8dd744e6609/stations).
  Buildings adapted from MLIT [Project PLATEAU 2020](https://www.geospatial.jp/ckan/dataset/plateau-tokyo23ku-citygml-2020)
  via [indigo-lab](https://github.com/indigo-lab/plateau-tokyo23ku-building-mvt-2020/tree/977530a04d3c0b0d8c8acc92928bc58c037da976)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- Tokyo Station buildings adapted from MLIT's [Project PLATEAU Chiyoda 2025](https://www.geospatial.jp/ckan/dataset/plateau-13101-chiyoda-ku-2025)
  via [Hikage](https://github.com/tame0522works-art/hikage/tree/a9c1c803fe664d5fd8b48a29d3f58b4b0c14c8a3)
  (CityGML meshes 53394611 and 53394621, [Public Data License 1.0](https://www.mlit.go.jp/plateau/site-policy/),
  compatible with [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- Shinjuku-dori buildings adapted from MLIT [Project PLATEAU](https://www.mlit.go.jp/plateau/) 2020 via
  [indigo-lab](https://github.com/indigo-lab/plateau-tokyo23ku-building-mvt-2020) and
  [fukuda-A-HU](https://github.com/fukuda-A-HU/vrc-plateau-tiles-data/tree/5e24f7d1ba0a7aff9a3fbc88ddd0c9719b302108)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The source includes GSI Tiles
  (Geospatial Information Authority of Japan). The game uses a flat ground plane.
- Western building footprints and heights come from PLATEAU 2023, MLIT Japan (CC BY 4.0), via Pacific Spatial Solutions.
  Additional buildings in the nine wards use OpenStreetMap footprints via
  Overture Maps and heights from the map or the PLATEAU tiles below.
- The new ward walks and bay use [MLIT Project PLATEAU 2020 building tiles](https://github.com/indigo-lab/plateau-tokyo23ku-building-mvt-2020/tree/977530a04d3c0b0d8c8acc92928bc58c037da976)
  via indigo-lab ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We joined the roof outlines and adapted
  the heights and facades.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), via Overture Maps Foundation
  and [Shogo Hirasawa's Tokyo vector tiles](https://github.com/ShogoHirasawa/UNVT_for_Tokyo-to/tree/a2e15842b8dce92229451822b4812149022fb342)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We adapted roads, bridges, land cover, water and place names.
- Shop names: Overture Maps Places (CDLA-Permissive 2.0).
- Underground station: PLATEAU 2025 underground model, MLIT Japan (CC BY 4.0).
- Shopping malls: floors, shop names and where the shops of Lumine Est and Takashimaya stand as their own floor guides gave them
  in January 2027. Where the shops of Flags stand, and how any shop looks inside, is made up. The game has no link to the malls
  or the shops.
- The neighborhoods in Shinjuku, Shibuya, Chiyoda, Minato, Koto, Taito and Chuo use Japan's [2020 Census small-area boundaries](https://www.e-stat.go.jp/) via
  [Geolonia](https://github.com/geolonia/e-stat-boundary-2020/tree/3ea8f0df8344af4f5cdea871cdb8ab3bb1d5c8ca)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We clipped the outlines to the game and adapted the labels.

The game's Places panel shows these credits. Facades, painted boards and street
furniture are procedural or modelled for this project; the painted boards carry everyday words (居酒屋, 喫茶,
薬 …), no names or brands.

The gallery is set in [Kaisei Decol](https://github.com/Font-Kai/Kaisei) © 2020 The Kaisei Project Authors
([SIL Open Font License 1.1](https://openfontlicense.org/)).

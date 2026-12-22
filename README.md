# crater

A walkable Shinjuku in the browser: real building footprints and heights, streets and shop names from open
data, turned into a night (or day) city you can stroll through. TypeScript, Three.js and Vite; the world files
are built with Blender's Python module.

## Run it

Needs [Bun](https://bun.com) (the version in `package.json`), and a browser with WebGL 2. The world files are not
in git: fetch them first, see [Assets](#assets-dvc).

    bun install
    bun run dev          # http://127.0.0.1:5173

The dev server listens on this machine only. To try it on a phone on the same network, use
`bun run dev --host`.

    bun run build        # typecheck, then a static site in dist/
    bun run build:claude # the same site in dist-claude/, packed so a Claude artifact can host it
    bun run preview      # serve dist/ locally
    bun run test         # unit tests: collision, camera, yaw helpers, sign layout, crowd walking and fading, resolution
    bun run test:browser # builds and drives the game in headless Chrome (CHROME=/path if not /usr/bin/google-chrome)
    bun run bench        # frame rate and hitches at every landmark on this computer (after bun run build)

Keep the `run`: bare `bun test` and `bun build` are Bun's own test runner and bundler, not these scripts.

`dist/` uses relative URLs, so it can be hosted from any folder. It has to be served over HTTP; opening
`index.html` from disk does not work.

## Controls

| Action              | Keyboard and mouse                   | Touch                          |
| ------------------- | ------------------------------------ | ------------------------------ |
| Walk                | WASD or arrow keys                   | Left thumb (virtual stick)     |
| Run                 | Shift                                | Push the stick far, or Run     |
| Hop                 | Space                                | Jump                           |
| Look                | Drag, or click to capture the mouse  | Right thumb                    |
| Zoom                | Mouse wheel                          | Pinch                          |
| First / third person| V                                    | View                           |
| Day / night         | N                                    | Day / Night                    |
| Places (fast travel)| M, Esc to close                      | Places, or tap the minimap     |

## Assets (DVC)

`public/` (the generated world) and `data/raw/` (the source data cut down to the play area) are tracked by
[DVC](https://dvc.org): git holds `public.dvc` and `data/raw.dvc`, the files are in the
[Crater folder on Google Drive](https://drive.google.com/drive/folders/1W3NAIf-d6dVOWgW1WIh3J-rJnImI9NzL).

    alias dvc="uv run --no-project --python 3.12 --with-requirements requirements-dvc.txt dvc"
    dvc remote modify --local gdrive_storage gdrive_client_id "$GDRIVE_CLIENT_ID"          # once per clone:
    dvc remote modify --local gdrive_storage gdrive_client_secret "$GDRIVE_CLIENT_SECRET"  # a Desktop OAuth client
    dvc pull

After changing them, for example by rebuilding the world, push the files before the commit that points at them:

    dvc add public data/raw
    dvc push
    git commit

Without a browser, use a service account that the folder is shared with: `dvc remote modify --local gdrive_storage
gdrive_use_service_account true`, and its key's JSON in `GDRIVE_CREDENTIALS_DATA`. `.dvc/config.local` holds these
settings and stays out of git.

## Rebuild the world

The files in `public/world/` are generated; their format is the contract in [docs/design.md](docs/design.md).

    PYTHON=/path/to/python tools/build.sh
    python tools/build_world.py models   # only the street props and people, in a second

This needs Python 3.13 with `tools/requirements.txt` (which includes Blender as the `bpy` module) and Bun.
Source data that `dvc pull` did not bring is downloaded into `data/`.

## Layout

- `src/` the game, one module per concern. `main.ts` wires them together.
- `tools/` the data and Blender pipeline.
- `test/` unit tests and the browser smoke test.

`window.__crater` is a small hook for automated testing (`setPose`, `setTime`, `step`, `renderOnce`, `holdResolution`, `stats`,
`stop`, `start`).

## Data and credits

- Building footprints and heights: PLATEAU 2023, MLIT Japan (CC BY 4.0), via Pacific Spatial Solutions.
- Map data: © OpenStreetMap contributors (ODbL), via Overture Maps Foundation.
- Shop names: Overture Maps Places (CDLA-Permissive 2.0).

The same lines are shown in the game's Places panel, from `world.json`. Facades, painted boards and street
furniture are procedural or modelled for this project; the painted boards carry everyday words (居酒屋, 喫茶,
薬 …), no names or brands.

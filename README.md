# crater

A walkable Shinjuku in the browser: real building footprints and heights, streets and shop names from open
data, turned into a night (or day) city you can stroll through. TypeScript, Three.js and Vite; the world files
are built with Blender's Python module.

## Run it

Needs Node 20.19+ or 22.12+, and a browser with WebGL 2.

    npm i
    npm run dev          # http://127.0.0.1:5173

The dev server listens on this machine only. To try it on a phone on the same network, use
`npm run dev -- --host`.

    npm run build        # typecheck, then a static site in dist/
    npm run build:claude # the same site in dist-claude/, packed so a Claude artifact can host it
    npm run preview      # serve dist/ locally
    npm test             # unit tests: collision, camera, yaw helpers, sign layout, crowd walking and fading, resolution
    npm run test:browser # builds and drives the game in headless Chrome (CHROME=/path if not /usr/bin/google-chrome)
    npm run bench        # frame rate and hitches at every landmark on this computer (after npm run build)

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

## Rebuild the world

The files in `public/world/` are generated; their format is the contract in [docs/design.md](docs/design.md).

    PYTHON=/path/to/python tools/build.sh

This needs Python 3.13 with `tools/requirements.txt` (which includes Blender as the `bpy` module) and Node 22.
Source data is downloaded into `data/` when missing.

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

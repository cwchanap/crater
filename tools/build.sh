#!/usr/bin/env bash
# Rebuild public/world/ from scratch: download (if missing), prepare, build in Blender, compress, check.
#   PYTHON=/path/to/python tools/build.sh      (needs tools/requirements.txt and Bun)
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHON="${PYTHON:-python3}"
export CRATER_AREA=west

"$PYTHON" -m unittest discover -s tools
rm -rf public/world
mkdir -p data/raw data/work public/world
"$PYTHON" tools/fetch_overture.py
"$PYTHON" tools/fetch_plateau.py
"$PYTHON" tools/fetch_station.py
[ -d tools/node_modules ] || bun install --cwd tools --frozen-lockfile

"$PYTHON" tools/prepare.py
"$PYTHON" tools/build_world.py > data/work/blender.log || { tail -40 data/work/blender.log; exit 1; }
grep '^\[build' data/work/blender.log
bun tools/compress.mjs data/work/tiles public/world/tiles
bun tools/compress.mjs data/work/skyline.glb public/world/skyline.glb
"$PYTHON" tools/build_station.py > data/work/station.log || { tail -40 data/work/station.log; exit 1; }
bun tools/compress.mjs data/work/station.glb public/world/station.glb
"$PYTHON" tools/check_world.py

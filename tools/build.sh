#!/usr/bin/env bash
# Rebuild public/world/ from scratch: download (if missing), prepare, build in Blender, compress, check.
#   PYTHON=/path/to/python tools/build.sh      (needs tools/requirements.txt and Node 22)
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHON="${PYTHON:-python3}"

mkdir -p data/raw data/work public/world
"$PYTHON" tools/fetch_overture.py
"$PYTHON" tools/fetch_plateau.py
[ -d tools/node_modules ] || npm --prefix tools install --no-audit --no-fund

"$PYTHON" tools/prepare.py
"$PYTHON" tools/build_world.py > data/work/blender.log || { tail -40 data/work/blender.log; exit 1; }
grep '^\[build' data/work/blender.log
node tools/compress.mjs data/work/city.glb data/work/city.packed.glb
mv data/work/city.packed.glb public/world/city.glb
"$PYTHON" tools/check_world.py

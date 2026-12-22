"""Download the PLATEAU building GeoPackages of the wards in area.py into data/raw/, skipping ones already there."""
import os
import shutil
import urllib.request

from area import PLATEAU_WARDS, RAW

# Pacific Spatial Solutions' "flateau" conversion of MLIT's PLATEAU 3D city models, hosted on Source Cooperative
BASE = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/pacificspatial/flateau/gpkg"


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for ward in PLATEAU_WARDS:
        target = RAW / f"{ward}.gpkg"
        if target.exists():
            continue
        partial = target.with_suffix(".part")
        with urllib.request.urlopen(f"{BASE}/{ward}.gpkg") as response, open(partial, "wb") as f:
            shutil.copyfileobj(response, f, 1 << 20)
        os.replace(partial, target)
        print(f"{ward}: {target.stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()

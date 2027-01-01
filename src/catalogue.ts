/** All there is to collect in the city (docs/gallery.md), as the gallery lists it. What the player has of it is in collection.ts. */
import { TRADES } from './goods';
import type { Meal } from './meals';
import { isSight } from './sightseeing';
import { addressOf } from './storeRooms';
import { locate, stationEntrance } from './wayfinding';
import type { District, Landmark, RailLine, RailwayData, StoreSite, WorldData } from './world';

/** One of the stations of a name, with gates of its own. */
export interface StationPart {
  id: string;
  /** Its number, "JY17". */
  code: string;
  line: RailLine;
}

/** All stations of one name. */
export interface Station {
  name: string;
  nameJa: string;
  parts: StationPart[];
  /** The codes of the lines whose trains stop there, which may share the gates of one. */
  lines: Set<string>;
  /** Where one gets to who wants to go there. */
  entrance: Landmark;
}

export interface Restaurant {
  site: StoreSite;
  address: string;
  /** The id of its district, and the name of the part of it where it stands. */
  district: string;
  area: string;
  meals: readonly Meal[];
}

export interface Catalogue {
  districts: readonly District[];
  sights: Landmark[];
  lines: RailLine[];
  stations: Station[];
  restaurants: Restaurant[];
}

function stationsOf({ landmarks }: Pick<WorldData, 'landmarks'>, railway: RailwayData): Station[] {
  const stations = new Map<string, Station>();
  railway.stations.forEach(({ id, code, name, nameJa, line = railway.line }, number) => {
    let station = stations.get(nameJa);
    if (!station) {
      const [x, z] = railway.gates.find((gate) => gate.station === number)?.line ?? [0, 0];
      const entrance = stationEntrance(landmarks, nameJa, { code, x, z });
      stations.set(nameJa, (station = { name, nameJa, parts: [], lines: new Set(), entrance }));
    }
    station.parts.push({ id, code, line });
  });
  for (const { line = railway.line, stops } of railway.tracks) {
    for (const stop of stops) stations.get(railway.stations[stop.station].nameJa)!.lines.add(line.code);
  }
  return [...stations.values()];
}

export function catalogue(data: WorldData, railway: RailwayData): Catalogue {
  const lines = new Map([railway.line, ...railway.tracks.flatMap(({ line }) => line ?? [])].map((line) => [line.code, line]));
  return {
    districts: data.districts,
    sights: data.landmarks.filter(isSight),
    lines: [...lines.values()],
    stations: stationsOf(data, railway),
    restaurants: data.stores.sites.flatMap((site) => {
      const { meals } = TRADES[site.kind];
      if (!meals) return [];
      const { area, district } = locate(data, site.x, site.z);
      return { site, address: addressOf(site), district: district.id, area: (area ?? district).name, meals };
    }),
  };
}

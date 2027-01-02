import lots from '../data/central/footprints.json';
import { areas, credit, english, landmarks, repairs, replaced, streets } from '../data/central/guide.json';
import type { Bounds } from './collision';
import type { Landmark, Street, WorldData } from './world';

const names: Record<string, string> = english;
const footprints = lots.map((lot) => lot.shape);

/** A through street may have a different translation, or none, on the next map. */
export function streetNames(rows: Street[]): Street[] {
  return rows.filter((s) => s.name !== 'Itocia地下歩道').map((s) => (names[s.name] ? { ...s, nameEn: names[s.name] } : s));
}

/** Some buildings straddle the join. Paint their outline on both maps and let the canvases clip it. */
export function centralFootprints({ minX, minZ, maxX, maxZ }: Bounds) {
  return footprints.filter((row) => row.some((x, i) => i % 2 === 1 && x >= minX && x <= maxX && row[i + 1] >= minZ && row[i + 1] <= maxZ));
}

/** Add the places after the through routes and station exits are in order. */
export function applyCentralGuide(
  city: Pick<WorldData, 'areas' | 'attribution' | 'districts' | 'landmarks' | 'streets'>,
  polygons: number[][],
) {
  polygons.push(...footprints);
  city.attribution.push(credit);
  city.areas = [...areas, ...city.areas.filter((a) => !replaced.some(([x, z]) => a.x === x && a.z === z))];
  city.streets.push(...streets);
  // Keep the yellow map line and the distances in Places on the same path.
  for (const { id, changes, ...update } of repairs) {
    const district = city.districts.find((d) => d.id === id)!;
    const route = district.route!;
    const points = [...route.points];
    for (const change of changes) points.splice(change.at, change.remove, ...change.via);
    district.route = { ...route, points, ...update };
  }
  for (const mark of landmarks) {
    // the small city of the tests has not all districts
    if (!city.districts.some((d) => d.id === mark.district)) continue;
    const entry = { ...mark, spawn: [...mark.spawn] as Landmark['spawn'] };
    const i = city.landmarks.findIndex((m) => m.id === mark.id);
    if (i < 0) city.landmarks.push(entry);
    else city.landmarks[i] = entry;
  }
}

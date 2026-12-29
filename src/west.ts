import { areas, credit, landmarks, streets } from '../data/west/guide.json';
import neighbourhoods from '../data/west/neighbourhoods.json';
import { districtAt } from './wayfinding';
import type { Landmark, WorldData } from './world';

/** The same western guide as the asset build, also available between city builds. Keep the dynamically placed
 * Kabukicho gate, the underground arrivals and every landmark outside the two guides. */
export function applyWestGuide(city: Pick<WorldData, 'areas' | 'attribution' | 'districts' | 'landmarks' | 'signs' | 'streets'>): void {
  const shinjuku = city.landmarks.find((l) => l.id === 'kabukicho_gate')?.district;
  const shibuya = city.landmarks.find((l) => l.id === 'scramble')?.district;
  if (!shinjuku && !shibuya) return;

  const covered = (a: { x: number; z: number }) => {
    const id = districtAt(city.districts, a.x, a.z).id;
    return id === shinjuku || id === shibuya;
  };
  city.areas = city.areas.filter((a) => !covered(a)).concat(areas.filter(covered), neighbourhoods.filter(covered));
  city.attribution = city.attribution.filter((a) => !a.startsWith('Shibuya neighborhood labels'));
  if (!city.attribution.includes(credit)) city.attribution.push(credit);
  if (shinjuku && shibuya) city.streets = [...streets];

  for (const mark of landmarks) {
    const district = mark.district === 'shinjuku' ? shinjuku : shibuya;
    if (!district) continue;
    const current = city.landmarks.find((l) => l.id === mark.id);
    const entry = { ...mark, district, spawn: [...mark.spawn] as Landmark['spawn'] };
    if (current) Object.assign(current, entry);
    else city.landmarks.push(entry);
  }
  if (shibuya && !city.signs.some((s) => s.t === '神泉駅')) {
    city.signs.push({ t: '神泉駅', x: -614.6, y: 9, z: 3641.2, nx: 0.07, nz: 1, w: 14, h: 2.2, v: 0, c: 7 });
  }
}

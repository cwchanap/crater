import { areas, board, credit, crossing as pin, station } from '../tools/districts/shibuya.json';
import { districtAt } from './wayfinding';
import type { WorldData } from './world';

/** Apply the authored guide to the published city. A full city build already places the station and its board. */
export function applyShibuyaGuide(city: Pick<WorldData, 'areas' | 'attribution' | 'districts' | 'landmarks' | 'signs'>): void {
  const crossing = city.landmarks.find((l) => l.id === 'scramble');
  if (!crossing) return;

  const { district } = crossing;
  city.areas = city.areas.filter((a) => districtAt(city.districts, a.x, a.z).id !== district).concat(pin, areas);
  if (!city.attribution.includes(credit)) city.attribution.push(credit);

  // The original subject is Q-FRONT. Keep its distance for the camera when moving the pin into the crossing.
  const [x, z] = crossing.spawn;
  crossing.viewDistance ??= Math.hypot(crossing.x - x, crossing.z - z);
  crossing.x = pin.x;
  crossing.z = pin.z;

  if (city.landmarks.some((l) => l.id === station.id)) return;
  const { standX, standZ, ...exit } = station;
  const yaw = Number(Math.atan2(standX - exit.x, standZ - exit.z).toFixed(3));
  city.landmarks.push({ ...exit, district, spawn: [standX, standZ, yaw] });
  city.signs.push({ ...board, t: exit.nameJa, v: 0, c: 7 });
}

/** DOM heads-up display, styled after Tokyo station signage: place plate, minimap, places panel. */
import type { Apartment } from './apartments';
import type { CityMap } from './cityMap';
import { element, make } from './dom';
import { TRADES } from './goods';
import { ordinal, type Homes } from './homes';
import { segmentDistance } from './math';
import type { Places } from './places';
import { drawMallFloor } from './mallMap';
import type { MallGround } from './mallGround';
import { PlacesPanel } from './placesPanel';
import { StationPlan } from './plan';
import type { RailPlace } from './railway';
import { RidePlate } from './ridePlate';
import { SERVICES, type RentedBike } from './rental';
import type { TimeOfDay } from './sky';
import { drawArrow, drawDiamond, drawHouse, drawRing, locate } from './wayfinding';
import type { BikeStation, Landmark, RailwayData, StationData, StoreSite, WorldData } from './world';

const MAP_METRES = 120;
/** Halls are small beside streets, so the plan below ground is drawn closer. */
const PLAN_METRES = 55;
/** Landmarks further off than this are left off the minimap: at its rim, all of the city's would be noise. */
const RIM_METRES = 1000;
/** How far in from the edge of the minimap the middle of its N is, and how far from that a diamond is clear of it, in pixels. */
const NORTH_INSET = 10;
const NORTH_CLEAR = 17;

export interface Pose {
  x: number;
  z: number;
  /** Camera heading, which is "up" on the minimap. */
  heading: number;
  /** Character heading. */
  facing: number;
  /** The sheet of the station the player is down on, or null when up in the city. */
  below: number | null;
  /** The store the player is in. */
  store: number | null;
  /** The apartment they are in, or at the street door of. */
  home: Apartment | null;
  indoors: boolean;
  /** The floor of a mall they are on, and the shop there. */
  mall: { ground: MallGround; shop: { name: string; kind: string } | null } | null;
  /** The bike station they are at, and the bike they have out. */
  station: number | null;
  /** Where on the line, if on a platform of it or aboard. */
  rail: RailPlace | null;
  bike: Pick<RentedBike, 'service' | 'x' | 'z' | 'ridden'> | null;
}

export class Hud {
  private readonly minimap = element<HTMLCanvasElement>('minimap');
  private readonly key = element('map-key');
  /** The kinds of store the key lists. */
  private keyed = '';
  private readonly panel: PlacesPanel;
  private readonly hint = element('hint');
  private nextPlateAt = 0;
  private readonly plan: StationPlan;
  private readonly line: RidePlate;

  constructor(
    private readonly data: WorldData,
    private readonly map: CityMap,
    travel: (landmark: Landmark) => void,
    station: StationData,
    private readonly halls: Pick<Places, 'areaAt'>,
    railway: RailwayData,
    private readonly homes: Pick<Homes, 'isRented'>,
    visit: (home: Apartment) => void,
    cycle: (station: BikeStation) => void,
    shop: (store: StoreSite) => void,
  ) {
    this.line = new RidePlate(railway);
    // on a small screen the purse stands under the plate, however tall that is with what it carries
    const plate = element('plate');
    new ResizeObserver(() => element('hud').style.setProperty('--plate', `${plate.offsetHeight}px`)).observe(plate);
    this.panel = new PlacesPanel(data, map, railway, homes, { travel, visit, cycle, shop });
    this.plan = new StationPlan(station.sheets);
  }

  setTime(time: TimeOfDay): void {
    const next = time === 'night' ? ['昼', 'Day'] : ['夜', 'Night'];
    element('time-ja').textContent = next[0];
    element('time-en').textContent = next[1];
    const button = element('btn-time');
    button.setAttribute('aria-label', `Switch to ${next[1].toLowerCase()}`);
    button.querySelector('use')!.setAttribute('href', time === 'night' ? '#i-sun' : '#i-moon');
  }

  dismissHint(): void {
    this.hint.classList.add('gone');
  }

  get placesOpen(): boolean {
    return this.panel.open;
  }

  togglePlaces(pose: Pose): void {
    if (this.panel.open) this.panel.close();
    else this.panel.show(pose);
  }

  /** What the colours of the stores on the minimap stand for. */
  private listStores(shown: ReadonlySet<string>): void {
    const kinds = Object.keys(TRADES).filter((kind) => shown.has(kind));
    if (kinds.join() === this.keyed) return;
    this.keyed = kinds.join();
    this.key.hidden = !kinds.length;
    this.key.replaceChildren(
      ...kinds.map((kind) => {
        const item = document.createElement('li');
        item.textContent = TRADES[kind].en;
        item.style.setProperty('--kind', TRADES[kind].pin);
        return item;
      }),
    );
  }

  private drawMinimap(pose: Pose): void {
    const canvas = this.minimap;
    const size = canvas.clientWidth;
    if (!size) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    if (canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const radius = size / 2;
    /** Whether it shows the city, not a floor of the station or of a mall. */
    const up = pose.below === null && !pose.mall;
    const perMetre = radius / (up ? MAP_METRES : PLAN_METRES);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#10141d';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(radius, radius);
    ctx.rotate(pose.heading);
    if (pose.mall) drawMallFloor(ctx, pose.mall.ground, pose.x, pose.z, perMetre);
    else if (pose.below === null) {
      // as far as its corners, whichever way it is turned
      const reach = (radius * Math.SQRT2) / perMetre;
      this.map.draw(ctx, pose.x, pose.z, perMetre, reach, 'minimap');
      this.map.drawRoutes(ctx, pose.x, pose.z, perMetre, reach);
    } else {
      this.plan.draw(ctx, pose.below, pose.x, pose.z, perMetre);
    }
    ctx.restore();

    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    // the stores one can walk into, those on the map only
    const shown = new Set<string>();
    if (up) {
      ctx.strokeStyle = '#f6f4ee';
      ctx.lineWidth = 1;
      for (const site of this.data.stores.sites) {
        const dx = (site.x - pose.x) * perMetre;
        const dz = (site.z - pose.z) * perMetre;
        if (Math.hypot(dx, dz) > radius - 6) continue;
        shown.add(site.kind);
        ctx.fillStyle = TRADES[site.kind].pin;
        ctx.beginPath();
        ctx.rect(radius + dx * cos - dz * sin - 3, radius + dx * sin + dz * cos - 3, 6, 6);
        ctx.fill();
        ctx.stroke();
      }
    }
    this.listStores(shown);

    if (up) {
      for (const home of this.data.apartments) {
        const dx = (home.x - pose.x) * perMetre;
        const dz = (home.z - pose.z) * perMetre;
        if (Math.hypot(dx, dz) > radius - 8) continue;
        drawHouse(ctx, radius + dx * cos - dz * sin, radius + dx * sin + dz * cos, 7, this.homes.isRented(home));
      }
    }

    // landmarks, held at the rim when far away
    this.data.landmarks.forEach((landmark) => {
      const dx = (landmark.x - pose.x) * perMetre;
      const dz = (landmark.z - pose.z) * perMetre;
      let x = dx * cos - dz * sin;
      let y = dx * sin + dz * cos;
      const out = Math.hypot(x, y);
      const beyond = out > radius - 7;
      if (beyond) {
        if (Math.hypot(landmark.x - pose.x, landmark.z - pose.z) > RIM_METRES) return;
        x *= (radius - 7) / out;
        y *= (radius - 7) / out;
      }
      ctx.fillStyle = beyond ? '#ffd40088' : '#ffd400';
      ctx.beginPath();
      ctx.arc(radius + x, radius + y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    // over the landmarks, which crowd the rim
    if (up) this.drawBikes(ctx, pose, radius, perMetre);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nx = radius + sin * (radius - NORTH_INSET);
    const ny = radius - cos * (radius - NORTH_INSET);
    ctx.fillStyle = '#e8342a';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('N', nx, ny + 0.5);
    drawArrow(ctx, radius, radius, pose.heading - pose.facing, 1, '#ffd400');
  }

  /**
   * Bike stations as diamonds in the colour of their service. The nearest is held at the rim, on a bike the nearest that
   * takes it back; with a bike left somewhere it is that bike instead, as a ring.
   */
  private drawBikes(ctx: CanvasRenderingContext2D, pose: Pose, radius: number, perMetre: number): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const { bike } = pose;
    const away = (at: { x: number; z: number }): number => Math.hypot(at.x - pose.x, at.z - pose.z);
    /** Where on the map something is, or on its rim if that is where it is to be held; else null. */
    const place = (at: { x: number; z: number }, held: boolean): [x: number, y: number] | null => {
      const out = away(at) * perMetre;
      const k = out > radius - 7 ? (radius - 7) / out : 1;
      if (k < 1 && !held) return null;
      const dx = (at.x - pose.x) * perMetre * k;
      let dz = (at.z - pose.z) * perMetre * k;
      // what is held is kept south of the N, which would hide it
      const north = NORTH_INSET - radius;
      if (held && Math.hypot(dx, dz - north) < NORTH_CLEAR) dz = north + Math.sqrt(NORTH_CLEAR ** 2 - dx ** 2);
      return [radius + dx * cos - dz * sin, radius + dx * sin + dz * cos];
    };
    let wanted: BikeStation | null = null;
    if (!bike || bike.ridden) {
      for (const station of this.data.bikes) {
        if (bike && station.service !== bike.service) continue;
        // on foot one from the far end of the city is of no use
        if (!bike && away(station) > RIM_METRES) continue;
        if (!wanted || away(station) < away(wanted)) wanted = station;
      }
    }
    for (const station of this.data.bikes) {
      const at = place(station, station === wanted);
      if (!at) continue;
      const { colour } = SERVICES[station.service];
      drawDiamond(ctx, at[0], at[1], station === wanted ? 7 : 5, colour, station === wanted ? 2 : 1);
    }
    if (!bike || bike.ridden) return;
    const [x, y] = place(bike, true)!;
    drawRing(ctx, x, y, 5, SERVICES[bike.service].colour);
  }

  private setText(id: string, text: string): void {
    const node = element(id);
    if (node.textContent !== text) node.textContent = text;
  }

  private setPlate(nameJa: string, name: string, code: string, number: string, lead = ''): void {
    this.setText('area-ja', nameJa);
    const en = element('area-en');
    // a narrow screen leaves the lead out (style.css)
    if (en.textContent !== lead + name) en.replaceChildren(...(lead ? [make('span', { className: 'far' }, lead)] : []), name);
    this.setText('area-code', code);
    this.setText('area-number', number);
    // style.css shrinks a long name to fit the plate
    element('plate').style.setProperty('--chars', String(nameJa.length));
  }

  /** What stands where the street's name would: the store, the bike station or the apartment building one is at. */
  private site({ store, station, home, indoors, mall }: Pose): [name: string, kind: string] | null {
    if (mall) return mall.shop ? [mall.shop.name, TRADES[mall.shop.kind].en] : [...mall.ground.mall.floors[mall.ground.level].theme];
    if (store !== null) {
      const { name, kind } = this.data.stores.sites[store];
      return [name, TRADES[kind].en];
    }
    if (home && indoors) return [`${home.nameJa} ${home.number}`, `Your home, ${ordinal(home.storey)} floor`];
    if (home) return [home.nameJa, this.homes.isRented(home) ? 'Your home' : 'Apartment for rent'];
    if (station === null) return null;
    const { name, service } = this.data.bikes[station];
    return [name, SERVICES[service].en];
  }

  private updatePlate(pose: Pose): void {
    const { x, z, below, rail } = pose;
    const head = this.line.show(rail);
    if (head) return this.setPlate(head.nameJa, head.name, head.code, head.number, head.lead);
    const { district, area, number } = locate(this.data, x, z);
    if (below !== null) {
      const hall = this.halls.areaAt(x, z);
      this.setPlate(hall?.nameJa ?? '新宿駅', hall?.name ?? 'Shinjuku Station', district.code, hall?.level ?? 'B1');
      element('street').hidden = true;
      return;
    }
    if (pose.mall) {
      const { mall, level } = pose.mall.ground;
      const [what, kind] = this.site(pose)!;
      this.setPlate(mall.nameJa, mall.name, district.code, mall.floors[level].label);
      this.setText('street-ja', what);
      this.setText('street-en', kind);
      element('street').hidden = false;
      return;
    }
    const { nameJa, name } = area ?? district;
    // away from every area the badge is the district's stop on the line: its code alone
    if (area) this.setPlate(nameJa, name, district.code, String(number).padStart(2, '0'));
    else this.setPlate(nameJa, name, '', district.code);
    let street: WorldData['streets'][number] | undefined;
    let nearest = 28;
    for (const s of this.data.streets) {
      for (let i = 0; i + 3 < s.points.length; i += 2) {
        const d = segmentDistance(x, z, s.points[i], s.points[i + 1], s.points[i + 2], s.points[i + 3]);
        if (d < nearest) {
          nearest = d;
          street = s;
        }
      }
    }
    const site = this.site(pose);
    this.setText('street-ja', site?.[0] ?? street?.name ?? '');
    this.setText('street-en', site ? site[1] : street?.nameEn && street.nameEn !== street.name ? street.nameEn : '');
    // a street that only repeats the name above it is left out
    element('street').hidden = !site && (!street || street.name === nameJa);
  }

  /** Redraws at once, for a caller that will screenshot rather than wait for the next frame. */
  refresh(pose: Pose): void {
    this.nextPlateAt = 0;
    this.update(0, pose);
  }

  update(now: number, pose: Pose): void {
    this.drawMinimap(pose);
    if (now >= this.nextPlateAt) {
      this.nextPlateAt = now + 250;
      this.updatePlate(pose);
    }
  }
}

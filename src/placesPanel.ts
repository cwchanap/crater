/**
 * The Places panel: the map of the city over the whole screen (bigMap.ts), which shows one kind of thing at a time, and a list
 * of those at its side, shown when asked for. Whatever is on either can be travelled to.
 */
import type { Apartment } from './apartments';
import { BigMap, type Covered, type Layer, type Spot } from './bigMap';
import type { CityMap } from './cityMap';
import { nameOf } from './cityNames';
import { Track } from './consist';
import { element, make, pictogram } from './dom';
import { TRADES } from './goods';
import type { Homes } from './homes';
import type { Pose } from './hud';
import { reading, relabel, signed, t, worded, type Words } from './language';
import { yawFromDirection } from './math';
import { yen } from './notices';
import { RailMap, type MapLine, type MapStation, type MapStop } from './railMap';
import { SERVICES } from './rental';
import { distanceText, locate, stationEntrance } from './wayfinding';
import type { BikeStation, District, Landmark, RailwayData, StoreSite, WorldData } from './world';

type Whereabouts = Pick<Pose, 'x' | 'z' | 'facing' | 'bike'>;

/** What the list is headed with. */
const TITLES: Record<Layer, Words> = {
  landmark: ['名所', 'Landmarks', '景點'],
  station: ['鉄道', 'Trains', '鐵路'],
  bikes: ['レンタル自転車', 'Rental bikes', '共享單車'],
  home: ['部屋', 'Apartments', '公寓'],
  store: ['お店', 'Stores', '商店'],
};

export class PlacesPanel {
  private readonly dialog = element<HTMLDialogElement>('places');
  private readonly sheet = element('places-sheet');
  private readonly canvas = element<HTMLCanvasElement>('overview');
  private readonly map: BigMap;
  private readonly rail: RailMap;
  private readonly card = element('spot');
  /** All one can go to, and which of it stands for each landmark, station, apartment and store. */
  private spots = new Map<Landmark | MapStation | BikeStation | Apartment | StoreSite, Spot>();
  private readonly list = element<HTMLOListElement>('place-list');
  private readonly district = element<HTMLSelectElement>('district');
  private readonly lines = element('rail-lines');
  private layer: Layer = 'landmark';
  /** Where the player was when the panel was opened, and their bike. */
  private at: Whereabouts = { x: 0, z: 0, facing: 0, bike: null };
  /** The number in `data.districts` of the one whose landmarks are listed. */
  private chosen = 0;

  constructor(
    private readonly data: WorldData,
    map: CityMap,
    railway: RailwayData,
    private readonly homes: Pick<Homes, 'isRented'>,
    private readonly go: {
      travel(landmark: Landmark): void;
      visit(home: Apartment): void;
      cycle(station: BikeStation): void;
      shop(store: StoreSite): void;
    },
  ) {
    this.rail = new RailMap(railway);
    this.map = new BigMap(this.canvas, map, data, this.rail, {
      pick: (spot) => this.pick(spot),
      choose: (district) => this.choose(district),
      covered: () => this.covered(),
    });
    this.dialog.querySelectorAll<HTMLInputElement>('#layers input').forEach((input) => {
      input.addEventListener('change', () => this.turnTo(input.value as Layer));
    });
    this.district.addEventListener('change', () => this.choose(this.district.selectedIndex));
    // picking the one that is chosen already is no change
    element('district-show').addEventListener('click', () => this.choose(this.chosen));
    this.lines.replaceChildren(...this.rail.lines.map((line) => this.lineButton(line)));
    relabel(this.lines);
    element('map-in').addEventListener('click', () => this.map.zoom(1));
    element('map-out').addEventListener('click', () => this.map.zoom(-1));
    element('map-me').addEventListener('click', () => this.map.toPlayer());
    element('map-city').addEventListener('click', () => {
      this.pick(null);
      this.map.toCity();
    });
    const toggle = element('map-list');
    toggle.addEventListener('click', () => {
      const hidden = this.sheet.classList.toggle('map-only');
      toggle.setAttribute('aria-expanded', String(!hidden));
    });
    element('places-close').addEventListener('click', () => this.close());
    // game keys are ignored while the panel is open, so the key that opened it is handled here
    this.dialog.addEventListener('keydown', (e) => {
      // with Ctrl or Cmd they are the browser's own zoom
      const steps = e.ctrlKey || e.metaKey ? 0 : { '+': 1, '=': 1, '-': -1 }[e.key];
      if (steps) this.map.zoom(steps);
      if (e.code !== 'KeyM' || e.repeat) return;
      // stop here, or the game's own handler would open the panel again
      e.stopPropagation();
      this.close();
    });
    this.dialog.addEventListener('close', () => this.map.close());
    element('attribution').replaceChildren(...data.attribution.map((line) => make('p', { textContent: line })));
  }

  get open(): boolean {
    return this.dialog.open;
  }

  /** Opens on the streets round the player, with the landmarks of their district numbered: the one the street plate names. */
  show(at: Whereabouts): void {
    this.at = at;
    const here = this.data.districts.indexOf(locate(this.data, at.x, at.z).district);
    this.district.replaceChildren(
      ...this.data.districts.map((district, i) =>
        make('option', {
          textContent: signed(nameOf(district)).join(' ').trim() + (i === here ? t([' · 現在地', ' · Here', ' · 目前位置']) : ''),
        }),
      ),
    );
    this.dialog.showModal();
    this.spots = this.allSpots();
    this.map.open(at, [...this.spots.values()]);
    this.follow(null);
    this.pick(null);
    this.choose(here, false);
    this.dialog.querySelector<HTMLInputElement>('#layers input:checked')!.focus();
  }

  close(): void {
    this.dialog.close();
  }

  /** Has the map and the list show things of one kind alone. */
  private turnTo(layer: Layer): void {
    this.layer = layer;
    this.pick(null);
    this.follow(null);
    this.fill();
    this.map.show(layer);
  }

  /** How much of the map's edges lies under its buttons, the lines and the credits, in pixels. */
  private covered(): Covered {
    const box = (selector: string): DOMRect => this.dialog.querySelector(selector)!.getBoundingClientRect();
    const map = this.canvas.getBoundingClientRect();
    const layers = box('#layers');
    // down the left side, or on a phone along the top
    const beside = layers.height > layers.width;
    // the line that is always there: opened the credits are for reading, and the map does not make way for them
    const foot = this.lines.hidden ? box('#credits summary') : this.lines.getBoundingClientRect();
    return {
      left: beside ? layers.right - map.left : 0,
      top: beside ? 0 : layers.bottom - map.top,
      right: map.right - Math.min(box('.zoom').left, beside ? box('#map-list').left : Infinity),
      bottom: map.bottom - foot.top,
    };
  }

  private allSpots(): PlacesPanel['spots'] {
    const { landmarks, bikes, apartments, stores } = this.data;
    const { go } = this;
    const { bike } = this.at;
    return new Map<Landmark | MapStation | BikeStation | Apartment | StoreSite, Spot>([
      ...landmarks.map((l) => {
        const { x, z } = l;
        const [nameJa, about] = signed(nameOf(l));
        // the start of a walk from another district looks down the street, as from the list
        const travel = (): void => go.travel(this.stops().find(({ landmark }) => landmark === l)?.place ?? l);
        return [l, { kind: 'landmark', x, z, nameJa, about, go: travel }] as const;
      }),
      ...this.rail.stations.map((station) => [station, this.stationSpot(station, station.stops)] as const),
      // whoever rides is led only to those that take the bike back
      ...bikes
        .filter(({ service }) => !bike?.ridden || service === bike.service)
        .map((station) => {
          const { x, z, name, service } = station;
          const { names, colour } = SERVICES[service];
          const about = `${t(TITLES.bikes)} · ${t(names)}`;
          return [station, { kind: 'bikes', x, z, nameJa: name, about, colour, service, go: () => go.cycle(station) }] as const;
        }),
      ...apartments.map((home) => {
        // one for rent leads to its door, the player's own inside
        const rented = this.homes.isRented(home);
        const rent = yen(home.rent);
        const about = t(
          rented
            ? ['あなたの部屋 · 中に入る', 'Your home · go in', '你的住處 · 進入']
            : [`空室 · 月${rent}`, `For rent · ${rent} a month`, `出租 · 每月${rent}`],
        );
        const nameJa = `${home.nameJa} ${home.number}`;
        return [home, { kind: 'home', x: home.x, z: home.z, nameJa, about, rented, go: () => go.visit(home) }] as const;
      }),
      ...stores.sites.map((store) => {
        const { names, pin } = TRADES[store.kind];
        const { x, z, name } = store;
        return [store, { kind: 'store', x, z, nameJa: name, about: t(names), colour: pin, go: () => go.shop(store) }] as const;
      }),
    ]);
  }

  /** A station with these of its lines. It is where the first of them stops, and leads to the gates there. */
  private stationSpot(station: MapStation, stops: readonly MapStop[]): Spot {
    const [{ x, z }] = stops;
    // the suffix last: a name in names.zh.json is without it
    const [ja, en, zh] = nameOf(station);
    const name: Words = [`${ja}駅`, `${en} Station`, `${zh}站`];
    return {
      kind: 'station',
      x,
      z,
      nameJa: name[0],
      about: [reading(name), stops.map(({ code }) => code).join(', ')].filter(Boolean).join(' · '),
      station,
      stops,
      part: (some) => this.stationSpot(station, some),
      go: () => this.go.travel(stationEntrance(this.data.landmarks, station.nameJa, stops[0])),
    };
  }

  /** What was tapped on the map, with a button to go there. */
  private pick(spot: Spot | null): void {
    this.map.pick(spot);
    this.card.hidden = !spot;
    if (!spot) return;
    const go = make('button', { type: 'button', className: 'go' }, t(['ここへ行く', 'Go there', '前往這裡']));
    go.addEventListener('click', () => this.leave(spot.go));
    const about = make(
      'p',
      {},
      make('b', { lang: 'ja', textContent: spot.nameJa }),
      make('span', { textContent: spot.about }),
      make('span', { className: 'distance', textContent: this.away(spot) }),
    );
    this.card.replaceChildren(about, go);
  }

  private leave(go: () => void): void {
    this.close();
    go();
  }

  private stops() {
    const { id, route } = this.data.districts[this.chosen];
    const own = this.data.landmarks.filter((l) => l.district === id);
    if (!route) return own.map((place, i) => ({ landmark: place, place, label: String(i + 1), distance: this.away(place) }));
    const stops = route.stops.map(({ id: stop, label, metres }) => {
      const landmark = this.data.landmarks.find((l) => l.id === stop)!;
      let place = landmark;
      // A walk that comes from another district starts with a look along it. The district's own sights are looked at.
      if (metres === 0 && landmark.district !== id) {
        const [x, z, nextX, nextZ] = route.points;
        place = { ...place, spawn: [x, z, yawFromDirection(nextX - x, nextZ - z)] };
      }
      const distance = metres < 1000 ? distanceText(metres) : `${(metres / 1000).toFixed(2)} km`;
      return { landmark, place, label, distance };
    });
    const numbered = stops.filter(({ label }) => /^\d+$/.test(label)).length;
    const line = new Track(route.points);
    const others = own.filter((l) => !route.stops.some((s) => s.id === l.id));
    // to what lies off the walk an estimate from its start as well: along it, and straight on to where one arrives
    const beside = others.map((place, i) => {
      const [x, z] = place.spawn;
      const along = line.nearest(x, z);
      const [leaveX, leaveZ] = line.at(along);
      const far = distanceText(Math.round((along + Math.hypot(x - leaveX, z - leaveZ)) / 10) * 10);
      return { landmark: place, place, label: String(numbered + i + 1), distance: t([`約${far}`, `about ${far}`, `約${far}`]) };
    });
    return [...stops, ...beside];
  }

  /** How far something is from the player, as the crow flies. */
  private away({ x, z }: { x: number; z: number }): string {
    return distanceText(Math.hypot(x - this.at.x, z - this.at.z));
  }

  /** Lists the landmarks of a district, and has the map go there unless told not to. */
  private choose(index: number, go = true): void {
    this.chosen = index;
    this.district.selectedIndex = index;
    if (go) this.pick(null);
    this.fill();
    this.map.choose(new Map(this.stops().map(({ landmark, label }) => [this.spots.get(landmark)!, label])), go);
  }

  /** Fills the list with what the map shows. */
  private fill(): void {
    const { layer } = this;
    const district = this.data.districts[this.chosen];
    const route = this.routeOf(district);
    const landmarks = layer === 'landmark';
    const title = t(TITLES[layer]);
    element('side-title').replaceChildren(make('span', {}, title));
    element('district-row').hidden = !landmarks || this.data.districts.length < 2;
    const note = element('route-note');
    note.hidden = !landmarks || !route;
    note.replaceChildren(...(route ? [make('b', { textContent: route.name }), make('span', { textContent: route.caption })] : []));
    const name = t(nameOf(district));
    const about = route ? `${route.name}. ${route.caption}` : t([`${name}の地図`, `Map of ${name}`, `${name}的地圖`]);
    this.canvas.setAttribute('aria-label', landmarks ? about : t([`地図上の${title}`, `${title} on the map`, `地圖上的${title}`]));
    this.list.replaceChildren(...(landmarks ? this.landmarks() : layer === 'station' ? this.stations() : this.nearby(layer)));
    this.list.scrollTop = 0;
  }

  /** What a district's walk is called, which world.json has in English only. */
  private routeOf({ route }: District): { name: string; caption: string } | null {
    if (!route) return null;
    const ends = [route.stops[0], route.stops[route.stops.length - 1]];
    const [from, to] = ends.map(({ id }) => nameOf(this.data.landmarks.find((l) => l.id === id)!));
    return {
      name: t([`${from[0]} → ${to[0]}`, route.name, `${from[2]} → ${to[2]}`]),
      caption: t([`${from[0]}から歩いた距離`, route.caption, `從${from[2]}步行的距離`]),
    };
  }

  private landmarks(): HTMLLIElement[] {
    const { route } = this.data.districts[this.chosen];
    const rows = this.stops().map(({ place, label, distance }) => {
      const mark = make('b', { className: 'number', textContent: label });
      if (/^[A-Z]{2}$/.test(label)) mark.classList.add('terminus');
      return this.item(mark, signed(nameOf(place)), distance, () => this.go.travel(place));
    });
    // Side trips include the distance from the yellow line to the arrival point.
    if (route && route.stops.length < rows.length)
      rows.splice(
        route.stops.length,
        0,
        this.divider(t(['そのほかの場所', 'Other places', '其他地點']), t(['出発点から', 'From walk start', '從起點算起'])),
      );
    return rows;
  }

  /** Every line with its stations in the order of the ride. */
  private stations(): HTMLLIElement[] {
    return this.rail.lines.flatMap((line) => [
      this.divider(...signed(nameOf(line))),
      ...line.stations.map((station) => {
        const stop = station.stops.find((s) => s.line === line)!;
        const mark = make('b', { className: 'number code', textContent: stop.code });
        mark.style.setProperty('--of', line.color);
        return this.item(mark, signed(nameOf(station)), this.away(stop), () =>
          this.go.travel(stationEntrance(this.data.landmarks, station.nameJa, stop)),
        );
      }),
    ]);
  }

  /** The nearest first. */
  private nearby(layer: 'bikes' | 'home' | 'store'): HTMLLIElement[] {
    const away = ({ x, z }: Spot): number => Math.hypot(x - this.at.x, z - this.at.z);
    return [...this.spots.values()]
      .filter((spot) => spot.kind === layer)
      .sort((a, b) => away(a) - away(b))
      .map((spot) => {
        const mark = make('b', { className: 'number', innerHTML: pictogram({ bikes: 'bike', home: 'house', store: 'basket' }[layer]) });
        // an apartment's is in home.css
        if (spot.colour) mark.style.background = spot.colour;
        if (spot.service) mark.style.color = SERVICES[spot.service].ink;
        const item = this.item(mark, [spot.nameJa, spot.about], this.away(spot), spot.go);
        item.className = spot.rented ? 'home rented' : layer;
        return item;
      });
  }

  private divider(name: string, note: string): HTMLLIElement {
    return make('li', { className: 'divider' }, make('b', { textContent: name }), make('span', { textContent: note }));
  }

  /** The button that has a line stand out on the map. */
  private lineButton(line: MapLine): HTMLButtonElement {
    const badge = make('b', { textContent: line.code });
    badge.style.setProperty('--of', line.color);
    const name = nameOf(line);
    const button = worded(make('button', { type: 'button' }, badge, worded(make('span'), 'text', name)), 'label', name);
    button.addEventListener('click', () => {
      const on = button.getAttribute('aria-pressed') !== 'true';
      this.pick(null);
      this.follow(on ? line : null);
      this.map.follow(on ? line : null);
    });
    return button;
  }

  /** Has the buttons of the lines say which one stands out. */
  private follow(line: MapLine | null): void {
    this.lines.hidden = this.layer !== 'station';
    [...this.lines.children].forEach((button, i) => button.setAttribute('aria-pressed', String(this.rail.lines[i] === line)));
  }

  private item(mark: HTMLElement, [name, about]: readonly [string, string], distance: string, go: () => void): HTMLLIElement {
    const button = make(
      'button',
      { type: 'button' },
      mark,
      make('span', { className: 'name', lang: 'ja', textContent: name }),
      make('span', { className: 'about', textContent: about }),
      make('span', { className: 'distance', textContent: distance }),
    );
    button.addEventListener('click', () => this.leave(go));
    return make('li', {}, button);
  }
}

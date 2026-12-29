/**
 * The Places panel: the map of the city over the whole screen (bigMap.ts), and a tab for each district with its bike station,
 * landmarks and apartments to travel to.
 */
import type { Apartment } from './apartments';
import { BigMap, type Spot } from './bigMap';
import type { CityMap } from './cityMap';
import { Track } from './consist';
import { element, make, pictogram } from './dom';
import { TRADES } from './goods';
import type { Homes } from './homes';
import type { Pose } from './hud';
import { buildLine } from './line';
import { yawFromDirection } from './math';
import { yen } from './notices';
import { SERVICES } from './rental';
import { distanceText, districtAt, locate } from './wayfinding';
import type { BikeStation, Landmark, StoreSite, WorldData } from './world';

type Whereabouts = Pick<Pose, 'x' | 'z' | 'facing' | 'bike'>;

const HOUSE = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 2 1.5 9.5H4V18h4.5v-5h3v5H16V9.5h2.5Z"/></svg>';

export class PlacesPanel {
  private readonly dialog = element<HTMLDialogElement>('places');
  private readonly canvas = element<HTMLCanvasElement>('overview');
  private readonly map: BigMap;
  private readonly card = element('spot');
  /** All one can go to, and which of it stands for each landmark, station and apartment. */
  private spots = new Map<Landmark | BikeStation | Apartment | StoreSite, Spot>();
  private readonly list = element<HTMLOListElement>('place-list');
  private readonly tabs: HTMLButtonElement[];
  /** Marks the tab of the district the player is in. */
  private readonly mark = make(
    'span',
    { className: 'here' },
    make('span', { lang: 'ja', textContent: '現在地' }),
    make('small', { textContent: ' Here' }),
  );
  /** Where the player was when the panel was opened, and their bike. */
  private at: Whereabouts = { x: 0, z: 0, facing: 0, bike: null };
  /** Numbers in `data.districts`: the one the player is in, and the one whose tab is chosen. */
  private here = 0;
  private chosen = 0;

  constructor(
    private readonly data: WorldData,
    map: CityMap,
    private readonly homes: Pick<Homes, 'isRented'>,
    private readonly go: {
      travel(landmark: Landmark): void;
      visit(home: Apartment): void;
      cycle(station: BikeStation): void;
      shop(store: StoreSite): void;
    },
  ) {
    const line = element('districts');
    this.tabs = buildLine(line, data.districts, 'button');
    this.tabs.forEach((tab, i) => {
      tab.type = 'button';
      tab.id = `tab-${data.districts[i].id}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'district-panel');
      tab.addEventListener('click', () => this.choose(i));
    });
    line.addEventListener('keydown', (e) => {
      const step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = (this.chosen + step + this.tabs.length) % this.tabs.length;
      this.choose(next);
      this.tabs[next].focus();
    });
    // more tabs than fit: a mouse without a sideways wheel gets to the last ones too
    line.addEventListener('wheel', (e) => void (line.scrollLeft += e.deltaX ? 0 : e.deltaY), { passive: true });
    this.map = new BigMap(this.canvas, map, data, {
      pick: (spot) => this.pick(spot),
      choose: (district) => this.choose(district),
      covered: () => this.covered(),
    });
    element('map-in').addEventListener('click', () => this.map.zoom(1));
    element('map-out').addEventListener('click', () => this.map.zoom(-1));
    element('map-me').addEventListener('click', () => this.map.toPlayer());
    element('map-city').addEventListener('click', () => {
      this.pick(null);
      this.map.toCity();
    });
    const toggle = element('map-list');
    toggle.addEventListener('click', () => {
      const hidden = element('district-panel').classList.toggle('map-only');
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

  /** Opens on the district the player is in, the one the street plate names. */
  show(at: Whereabouts): void {
    this.at = at;
    this.here = this.data.districts.indexOf(locate(this.data, at.x, at.z).district);
    this.tabs[this.here].append(this.mark);
    this.dialog.showModal();
    this.spots = this.allSpots();
    this.map.open(at, [...this.spots.values()]);
    this.pick(null);
    this.choose(this.here, false);
    this.tabs[this.here].focus();
  }

  close(): void {
    this.dialog.close();
  }

  /** How much of the map's right and bottom lies under its buttons and the credits, in pixels. */
  private covered(): { right: number; bottom: number } {
    const map = this.canvas.getBoundingClientRect();
    const buttons = this.dialog.querySelector('.zoom')!.getBoundingClientRect();
    // the line that is always there: opened the credits are for reading, and the map does not make way for them
    const credits = this.dialog.querySelector('#credits summary')!.getBoundingClientRect();
    return { right: map.right - buttons.left, bottom: credits.height };
  }

  private allSpots(): PlacesPanel['spots'] {
    const { landmarks, bikes, apartments, stores } = this.data;
    const { go } = this;
    return new Map<Landmark | BikeStation | Apartment | StoreSite, Spot>([
      ...landmarks.map((l) => {
        const { x, z, name, nameJa } = l;
        // the start of a walk from another district looks down the street, as from the list
        const travel = (): void => go.travel(this.stops().find(({ landmark }) => landmark === l)?.place ?? l);
        return [l, { kind: 'landmark', x, z, nameJa, about: name, go: travel }] as const;
      }),
      ...bikes.map((station) => {
        const { en, colour } = SERVICES[station.service];
        const { x, z, name } = station;
        return [
          station,
          { kind: 'bikes', x, z, nameJa: name, about: `Rental bikes · ${en}`, colour, go: () => go.cycle(station) },
        ] as const;
      }),
      ...apartments.map((home) => {
        // one for rent leads to its door, the player's own inside
        const rented = this.homes.isRented(home);
        const about = rented ? 'Your home · go in' : `For rent · ${yen(home.rent)} a month`;
        const nameJa = `${home.nameJa} ${home.number}`;
        return [home, { kind: 'home', x: home.x, z: home.z, nameJa, about, rented, go: () => go.visit(home) }] as const;
      }),
      ...stores.sites.map((store) => {
        const { en, pin } = TRADES[store.kind];
        const { x, z, name } = store;
        return [store, { kind: 'store', x, z, nameJa: name, about: en, colour: pin, go: () => go.shop(store) }] as const;
      }),
    ]);
  }

  /** What was tapped on the map, with a button to go there. */
  private pick(spot: Spot | null): void {
    this.map.pick(spot);
    this.card.hidden = !spot;
    if (!spot) return;
    const go = make(
      'button',
      { type: 'button', className: 'go' },
      make('span', { lang: 'ja', textContent: 'ここへ行く' }),
      make('small', { textContent: 'Go there' }),
    );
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
      const metres = along + Math.hypot(x - leaveX, z - leaveZ);
      return { landmark: place, place, label: String(numbered + i + 1), distance: `about ${distanceText(Math.round(metres / 10) * 10)}` };
    });
    return [...stops, ...beside];
  }

  /** How far something is from the player, as the crow flies. */
  private away({ x, z }: { x: number; z: number }): string {
    return distanceText(Math.hypot(x - this.at.x, z - this.at.z));
  }

  private apartments(): Apartment[] {
    const { apartments, districts } = this.data;
    return apartments.filter(({ x, z }) => districtAt(districts, x, z) === districts[this.chosen]);
  }

  private stations(): BikeStation[] {
    const { bikes, districts } = this.data;
    return bikes.filter(({ x, z }) => districtAt(districts, x, z) === districts[this.chosen]);
  }

  /**
   * The bike station nearest to the player, or in another district to its first landmark; null in one without any. Whoever
   * rides is led to one that takes the bike back.
   */
  private station(): BikeStation | null {
    const here = this.chosen === this.here;
    const from = here ? this.at : this.stops()[0].place;
    const { bike } = this.at;
    const fits = ({ service }: BikeStation): boolean => !bike?.ridden || service === bike.service;
    const stations = this.stations().filter(fits);
    // near a border the nearest may be over it
    const among = here && this.stations().length ? this.data.bikes.filter(fits) : stations;
    const away = ({ x, z }: BikeStation): number => Math.hypot(x - from.x, z - from.z);
    return among.reduce<BikeStation | null>((a, b) => (a && away(a) <= away(b) ? a : b), null);
  }

  /** Lists the places of a district, and has the map go there unless told not to. */
  private choose(index: number, go = true): void {
    this.chosen = index;
    this.tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      // the line is one stop of the Tab key, and the arrows move along it
      tab.tabIndex = i === index ? 0 : -1;
    });
    // the line scrolls sideways where it has no room for all of them
    this.tabs[index].scrollIntoView({ block: 'nearest', inline: 'center' });
    element('district-panel').setAttribute('aria-labelledby', this.tabs[index].id);
    const station = this.station();
    const stops = this.stops();
    const homes = this.apartments();
    const { name, route } = this.data.districts[index];
    const rows = stops.map(({ place, label, distance }) => {
      const mark = make('b', { className: 'number', textContent: label });
      if (/^[A-Z]{2}$/.test(label)) mark.classList.add('terminus');
      return this.item(mark, place.nameJa, place.name, distance, () => this.go.travel(place));
    });
    if (route && route.stops.length < rows.length) {
      // Side trips include the distance from the yellow line to the arrival point.
      const divider = make(
        'li',
        { className: 'off-route' },
        make('b', { textContent: 'Other places' }),
        make('span', { textContent: 'Estimate from walk start' }),
      );
      rows.splice(route.stops.length, 0, divider);
    }
    this.list.replaceChildren(...(station ? [this.bikes(station)] : []), ...rows, ...homes.map((home) => this.home(home)));
    this.list.scrollTop = 0;
    const note = element('route-note');
    note.hidden = !route;
    note.replaceChildren(...(route ? [make('b', { textContent: route.name }), make('span', { textContent: route.caption })] : []));
    this.canvas.setAttribute('aria-label', route ? `${route.name}. ${route.caption}` : `Map of ${name}`);
    if (go) this.pick(null);
    this.map.choose(
      {
        labels: new Map(stops.map(({ landmark, label }) => [this.spots.get(landmark)!, label])),
        homes: homes.map((home) => this.spots.get(home)!),
        station: station && this.spots.get(station)!,
        all: [...stops.map(({ landmark }) => landmark), ...homes, ...this.stations(), ...(station ? [station] : [])],
      },
      go,
    );
  }

  private bikes(station: BikeStation): HTMLLIElement {
    const { colour, ink } = SERVICES[station.service];
    const mark = make('b', { className: 'number', innerHTML: pictogram('bike') });
    Object.assign(mark.style, { background: colour, color: ink });
    return this.listed(station, mark, 'bikes');
  }

  private home(home: Apartment): HTMLLIElement {
    const mark = make('b', { className: 'number', innerHTML: HOUSE });
    return this.listed(home, mark, this.homes.isRented(home) ? 'home rented' : 'home');
  }

  /** The line for something that is the same in the list as on the map. */
  private listed(place: BikeStation | Apartment, mark: HTMLElement, className: string): HTMLLIElement {
    const spot = this.spots.get(place)!;
    const item = this.item(mark, spot.nameJa, spot.about, this.away(spot), spot.go);
    item.className = className;
    return item;
  }

  private item(mark: HTMLElement, japanese: string, english: string, distance: string, go: () => void): HTMLLIElement {
    const button = make(
      'button',
      { type: 'button' },
      mark,
      make('span', { className: 'ja', lang: 'ja', textContent: japanese }),
      make('span', { className: 'en', textContent: english }),
      make('span', { className: 'distance', textContent: distance }),
    );
    button.addEventListener('click', () => this.leave(go));
    return make('li', {}, button);
  }
}

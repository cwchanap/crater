/** The Places panel: a tab for each district, with that part of the map, its bike stations, landmarks and apartments to travel to. */
import type { Apartment } from './apartments';
import type { CityMap } from './cityMap';
import { element, make, pictogram } from './dom';
import type { Homes } from './homes';
import type { Pose } from './hud';
import { buildLine } from './line';
import { yawFromDirection } from './math';
import { yen } from './notices';
import { SERVICES } from './rental';
import { distanceText, districtAt, drawArrow, drawDiamond, drawHouse, locate, mapView } from './wayfinding';
import type { BikeStation, Landmark, WorldData } from './world';

type Whereabouts = Pick<Pose, 'x' | 'z' | 'facing' | 'bike'>;

interface Pixel {
  x: number;
  y: number;
}

const BADGE_RADIUS = 8.5;
const HOUSE = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 2 1.5 9.5H4V18h4.5v-5h3v5H16V9.5h2.5Z"/></svg>';

/** How far (CSS pixels) the middle of a number stays from that of the player's arrow, and of a house. */
const OFF_PLAYER = 23;
const OFF_HOUSE = 19;

/** Look for the closest free spot for each number, in list order. The arrow and the houses are fixed: `taken`, each with the room it needs. */
function badges(pins: Pixel[], taken: (Pixel & { room: number })[], width: number, height: number): Pixel[] {
  const placed: Pixel[] = [];
  function place({ x, y }: Pixel): Pixel {
    for (let radius = 0; radius <= 80; radius += 2) {
      for (let i = 0; i < (radius ? 16 : 1); i++) {
        const angle = (i * Math.PI) / 8;
        const u = x + radius * Math.sin(angle);
        const v = y - radius * Math.cos(angle);
        // Leave room for the outline and a small gap, in CSS pixels.
        if (u < 10 || v < 10 || u > width - 10 || v > height - 10) continue;
        if (taken.some((t) => Math.hypot(u - t.x, v - t.y) < t.room)) continue;
        if (placed.every((p) => Math.hypot(u - p.x, v - p.y) >= 20)) return { x: u, y: v };
      }
    }
    return { x, y };
  }
  for (const pin of pins) placed.push(place(pin));
  return placed;
}

export class PlacesPanel {
  private readonly dialog = element<HTMLDialogElement>('places');
  private readonly canvas = element<HTMLCanvasElement>('overview');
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
    private readonly map: CityMap,
    private readonly homes: Pick<Homes, 'isRented'>,
    private readonly go: { travel(landmark: Landmark): void; visit(home: Apartment): void; cycle(station: BikeStation): void },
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
    // the canvas changes its shape with the screen
    new ResizeObserver(() => this.drawMap()).observe(this.canvas);
    element('places-close').addEventListener('click', () => this.close());
    // game keys are ignored while the panel is open, so the key that opened it is handled here
    this.dialog.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat) return;
      // stop here, or the game's own handler would open the panel again
      e.stopPropagation();
      this.close();
    });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.close();
    });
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
    this.choose(this.here);
    this.tabs[this.here].focus();
  }

  close(): void {
    this.dialog.close();
  }

  private stops() {
    const { id, route } = this.data.districts[this.chosen];
    const { landmarks } = this.data;
    const beside = (place: Landmark, i: number) => ({ place, label: String(i + 1), distance: this.away(place) });
    if (route) {
      const stops = route.stops.map(({ id, label, metres }) => {
        let place = landmarks.find((l) => l.id === id)!;
        // At the start of a walk face along the first leg, leaving the landmark's own view intact.
        if (metres === 0) {
          const [x, z, nextX, nextZ] = route.points;
          place = { ...place, spawn: [x, z, yawFromDirection(nextX - x, nextZ - z)] };
        }
        const distance = metres < 1000 ? distanceText(metres) : `${(metres / 1000).toFixed(2)} km`;
        return { place, label, distance };
      });
      // what lies off the walk, but not a station of the walk again for its other line
      const names = new Set(stops.map(({ place }) => place.name));
      const others = landmarks.filter((l) => l.district === id && !names.has(l.name));
      const numbered = stops.filter(({ label }) => /^\d+$/.test(label)).length;
      return [...stops, ...others.map((place, i) => beside(place, numbered + i))];
    }
    return landmarks.filter((l) => l.district === id).map(beside);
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

  private choose(index: number): void {
    this.chosen = index;
    this.tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      // the line is one stop of the Tab key, and the arrows move along it
      tab.tabIndex = i === index ? 0 : -1;
    });
    element('district-panel').setAttribute('aria-labelledby', this.tabs[index].id);
    const station = this.station();
    this.list.replaceChildren(
      ...(station ? [this.bikes(station)] : []),
      ...this.stops().map(({ place, label, distance }) => {
        const mark = make('b', { className: 'number', textContent: label });
        return this.item(mark, place.nameJa, place.name, distance, () => this.go.travel(place));
      }),
      ...this.apartments().map((home) => this.home(home)),
    );
    // whichever of the two scrolls on this screen
    this.list.scrollTop = 0;
    this.dialog.querySelector('.sheet')?.scrollTo(0, 0);
    const { name, route } = this.data.districts[index];
    this.canvas.setAttribute('aria-label', route ? `${route.name}. ${route.caption}` : `Map of ${name}`);
    this.drawMap();
  }

  private bikes(station: BikeStation): HTMLLIElement {
    const { en, colour, ink } = SERVICES[station.service];
    const mark = make('b', { className: 'number', innerHTML: pictogram('bike') });
    Object.assign(mark.style, { background: colour, color: ink });
    const item = this.item(mark, station.name, `Rental bikes · ${en}`, this.away(station), () => this.go.cycle(station));
    item.className = 'bikes';
    return item;
  }

  /** One for rent, which leads to its door, or the player's own, which leads inside. */
  private home(home: Apartment): HTMLLIElement {
    const rented = this.homes.isRented(home);
    const mark = make('b', { className: 'number', innerHTML: HOUSE });
    const about = rented ? 'Your home · go in' : `For rent · ${yen(home.rent)} a month`;
    const item = this.item(mark, `${home.nameJa} ${home.number}`, about, this.away(home), () => this.go.visit(home));
    item.className = rented ? 'home rented' : 'home';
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
    button.addEventListener('click', () => {
      this.close();
      go();
    });
    return make('li', {}, button);
  }

  /** The part of the minimap's picture that holds the chosen district's landmarks, and the player if there. */
  private drawMap(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    const ratio = window.devicePixelRatio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);

    const stops = this.stops();
    const landmarks = stops.map((s) => s.place);
    const { route } = this.data.districts[this.chosen];
    // The route passes through both station districts. Leave room for the player at either end.
    const here = this.chosen === this.here || (route && landmarks.some((l) => l.district === this.data.districts[this.here].id));
    const apartments = this.apartments();
    // the one in the list may be over a border
    const listed = this.station();
    const stations = [...new Set([...this.stations(), ...(listed ? [listed] : [])])];
    const shown = [...landmarks, ...apartments, ...stations];
    // Keep the ends of north–south walks and their badges clear of the caption.
    const mapHeight = route ? height - (height > 190 ? 62 : 24) : height;
    const view = mapView(here ? [...shown, this.at] : shown, route ? width - 24 : width, mapHeight, this.data.bounds);
    const px = (x: number): number => width / 2 + (x - view.x) * view.scale;
    const pz = (z: number): number => mapHeight / 2 + (z - view.z) * view.scale;
    this.map.draw(ctx, view.x - width / 2 / view.scale, view.z - mapHeight / 2 / view.scale, view.scale);

    // At the scale of a whole route the line baked into the minimap is less than one pixel wide.
    if (route) {
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < route.points.length; i += 2) ctx.lineTo(px(route.points[i]), pz(route.points[i + 1]));
      ctx.stroke();
      ctx.fillStyle = '#10141dd9';
      ctx.fillRect(0, mapHeight, width, height - mapHeight);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f6f4ee';
      if (height > 190) {
        ctx.font = '700 16px system-ui, sans-serif';
        ctx.fillText(route.name, width / 2, height - 44, width - 20);
      }
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(route.caption, width / 2, height > 190 ? height - 24 : height - 6);
    }
    const pins = landmarks.map(({ x, z }) => ({ x: px(x), y: pz(z) }));
    const player = here ? { x: px(this.at.x), y: pz(this.at.z) } : null;
    const taken = apartments.map(({ x, z }) => ({ x: px(x), y: pz(z), room: OFF_HOUSE }));
    if (player) taken.push({ ...player, room: OFF_PLAYER });
    const numbers = badges(pins, taken, width, mapHeight);
    // Draw the links first so they never cross a number or a house.
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    numbers.forEach(({ x, y }, i) => {
      const pin = pins[i];
      if (Math.hypot(pin.x - x, pin.y - y) <= BADGE_RADIUS) return;
      ctx.moveTo(pin.x, pin.y);
      ctx.lineTo(x, y);
    });
    ctx.stroke();
    // the one in the list stands out
    for (const station of stations) {
      const size = station === listed ? 7 : 4.5;
      drawDiamond(ctx, px(station.x), pz(station.z), size, SERVICES[station.service].colour, station === listed ? 2 : 1);
    }
    for (const home of apartments) drawHouse(ctx, px(home.x), pz(home.z), 8, this.homes.isRented(home));
    ctx.lineWidth = 1;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#16181d';
    numbers.forEach(({ x, y }, i) => {
      ctx.fillStyle = '#ffd400';
      ctx.beginPath();
      ctx.arc(x, y, BADGE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16181d';
      ctx.fillText(stops[i].label, x, y + 0.5);
    });
    // white, to stand out from the pins
    if (player) drawArrow(ctx, player.x, player.y, -this.at.facing, 1.1, '#fff');
  }
}

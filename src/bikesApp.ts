/**
 * The phone's app for rental bikes: the stations round the player with the bikes left at each, and the bike the player has
 * out. On a bike it has the stations that take it back. Renting, paying and returning stay at the racks (rental.ts).
 */
import { boundsOf, cityAt, farOff } from './cities';
import type { CityMap } from './cityMap';
import { make, pictogram } from './dom';
import type { Pose } from './hud';
import { t, type Words } from './language';
import { say, yen } from './notices';
import { appPage, button, heading, type Phone, type PhoneApp } from './phone';
import { SERVICES, type Rental, type RentedBike } from './rental';
import { drawArrow, drawPin, drawRing, mapView } from './wayfinding';
import type { BikeStation, WorldData } from './world';

interface Row {
  station: BikeStation;
  /** Its distance on the page. */
  far: Text;
  /** Bikes to rent, or on a bike the places left for it. */
  left: number;
}

interface Pin {
  x: number;
  y: number;
  size: number;
  row: Row;
}

/** CSS pixels: a map lower than this has room for the closest stations only. */
const LOW = 160;
/** How many of the nearest stations the map is sure to hold, and how many metres it is across at least; the same on a low one. */
const HOLDS = { stations: 6, across: 600 };
const HOLDS_LOW = { stations: 1, across: 240 };
/** The size of a pin's head, and of the chosen one. */
const PIN = 11;
const CHOSEN_PIN = 16;
/** CSS pixels kept free at the top of the map, as a pin stands up from where its station is. */
const HEADROOM = 24;
/** Metres the player is carried before the map is drawn anew. */
const MOVED = 3;
/** CSS pixels from the middle of a pin's head within which a press beside it is for it. */
const REACH = 26;

export class BikesApp implements PhoneApp {
  readonly names = ['自転車', 'Bikes', '自行車'] as const;
  readonly icon = 'bike';
  readonly colour = '#2467c9';
  private redraw?: () => void;
  private readonly resize = new ResizeObserver(() => this.redraw?.());

  /** `goTo` leads to a station, and `goToBike` to the bike the player left in the street. */
  constructor(
    private readonly rental: Pick<Rental, 'stations' | 'docks' | 'bike' | 'takesBack'>,
    private readonly map: CityMap,
    private readonly bounds: WorldData['bounds'],
    private readonly on: {
      player(): Pick<Pose, 'x' | 'z' | 'facing'>;
      goTo(station: BikeStation): void;
      goToBike(bike: RentedBike): void;
    },
  ) {
    map.onLoad(() => this.redraw?.());
  }

  open(phone: Phone): void {
    const { bike } = this.rental;
    const rows = this.rows();
    let chosen: Row | undefined = rows[0];
    let pins: Pin[] = [];
    let drawnAt = { x: 0, z: 0 };

    const canvas = make('canvas', { className: 'map' });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t(['まわりのポートの地図', 'Map of the stations around you', '附近租借站的地圖']));
    const list = make('ul', { className: 'stations' });
    const draw = (): void => {
      pins = this.draw(canvas, rows, chosen);
      const { x, z } = this.on.player();
      drawnAt = { x, z };
    };
    const choose = (row: Row): void => {
      chosen = row;
      fill();
      draw();
      const button = list.querySelector<HTMLElement>('.on button')!;
      button.focus({ preventScroll: true });
      button.parentElement!.scrollIntoView({ block: 'nearest' });
    };
    const fill = (): void => list.replaceChildren(...rows.map((row) => this.row(phone, row, row === chosen, () => choose(row))));
    canvas.addEventListener('click', ({ offsetX, offsetY }) => {
      const away = ({ x, y }: Pin): number => Math.hypot(x - offsetX, y - offsetY);
      // of those on top of each other the one that is seen there, which was drawn last
      const on = [...pins].reverse().find((pin) => away(pin) < pin.size);
      const [nearest] = [...pins].sort((a, b) => away(a) - away(b));
      if (on) choose(on.row);
      else if (nearest && away(nearest) < REACH) choose(nearest.row);
    });
    fill();

    const left = document.createTextNode(bike ? this.farOff(bike) : '');
    const title: Words = bike?.ridden
      ? ['返却できる場所', 'Return it here', '可在此還車']
      : ['近くのポート', 'Nearest stations', '附近的租借站'];
    const none = make(
      'p',
      { className: 'none' },
      t(['この街にはまだありません。', 'There are none in this city yet.', '這座城市還沒有。']),
    );
    const page = appPage(this, ...(bike ? [this.own(phone, bike, left)] : []), heading(title, rows.length), rows.length ? list : none);
    page.querySelector('header')!.after(canvas);
    // aboard a train the distances change; the order of the list stays, so that nothing moves away under a finger
    phone.show(t(this.names), page, () => {
      for (const { station, far } of rows) say(far, this.farOff(station));
      if (bike) say(left, this.farOff(bike));
      if (this.away(drawnAt) > MOVED) draw();
    });
    this.redraw = draw;
    // it has a size from here on, and another when the window changes
    this.resize.observe(canvas);
  }

  hide(): void {
    this.resize.disconnect();
    this.redraw = undefined;
    this.map.hide('bikes');
  }

  private away({ x, z }: { x: number; z: number }): number {
    const at = this.on.player();
    return Math.hypot(x - at.x, z - at.z);
  }

  /** A distance that is not broken over two lines. */
  private farOff(place: { x: number; z: number }): string {
    return farOff(this.on.player(), place).replace(' ', '\u00a0');
  }

  /** The stations of use to the player, the nearest first. */
  private rows(): Row[] {
    const { rental } = this;
    const { stations, docks } = rental;
    const riding = rental.bike?.ridden ?? false;
    const city = cityAt(this.on.player());
    return stations
      .map((station, id) => ({
        id,
        station,
        far: document.createTextNode(this.farOff(station)),
        left: docks[id].filter((has) => has !== riding).length,
      }))
      .filter(({ id, station }) => cityAt(station) === city && (!riding || rental.takesBack(id)))
      .sort((a, b) => this.away(a.station) - this.away(b.station));
  }

  /** The bike the player has out. `far` is how far off it was left. */
  private own(phone: Phone, bike: RentedBike, far: Text): HTMLElement {
    const { names, colour, ink } = SERVICES[bike.service];
    const [ja, en, zh] = names;
    const about = bike.ridden
      ? [t([`${ja}のポートに返却できます`, `Return it at any ${en} station`, `可在任一${zh}租借站還車`])]
      : [t(['道に置いてあります · ', 'Left in the street, ', '停放在路邊 · ']), far];
    const title = t(bike.ridden ? ['乗車中', 'You are riding', '騎乘中'] : ['あなたの自転車', 'Your bike', '你的自行車']);
    const words = [make('span', {}, title), make('small', {}, ...about)];
    const go = button('pill', [t(['ここへ戻る', 'Go to it', '前往'])], () => {
      phone.close();
      this.on.goToBike(bike);
    });
    const mark = badge(ink, colour);
    const own = make('div', { className: 'own' }, mark, make('span', { className: 'words' }, ...words), ...(bike.ridden ? [] : [go]));
    Object.assign(own.style, { background: colour, color: ink });
    return own;
  }

  private row(phone: Phone, { station, far, left }: Row, on: boolean, choose: () => void): HTMLLIElement {
    const { names, colour, ink, fare } = SERVICES[station.service];
    const riding = this.rental.bike?.ridden;
    // a full station has one of its bikes taken away for the player's
    const about: Words = !riding
      ? [`${left}台`, `${left} bike${left === 1 ? '' : 's'}`, `${left}輛`]
      : left
        ? [`空き${left}台`, `${left} free`, `${left}個空位`]
        : ['返却できます', 'takes yours too', '仍可還車'];
    const words = make(
      'span',
      { className: 'words' },
      make('span', { lang: 'ja' }, station.name),
      make('small', {}, `${t(names)} · ${t(about)}`),
    );
    const press = button('row', [badge(colour, ink), words, make('b', {}, far)], choose);
    press.setAttribute('aria-expanded', String(on));
    if (!on) return make('li', {}, press);
    const go = button('pill', [t(['ここへ行く', 'Go there', '前往這裡'])], () => {
      phone.close();
      this.on.goTo(station);
    });
    const terms = riding
      ? make('p', {}, t(['ここで返却できます', 'Hand your bike in here', '可在此還車']))
      : make('p', {}, make('b', {}, yen(fare)), t(['1回。ポートで支払います', 'a ride, paid at the rack', '一次，在租借站付款']));
    return make('li', { className: 'on' }, press, make('div', { className: 'do' }, terms, go));
  }

  /** The city round the player, with a pin and a number for each station. Returns where the pins are. */
  private draw(canvas: HTMLCanvasElement, rows: Row[], chosen: Row | undefined): Pin[] {
    const { clientWidth: width, clientHeight: height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) {
      this.map.hide('bikes');
      return [];
    }
    const ratio = window.devicePixelRatio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);

    const { bike } = this.rental;
    const at = this.on.player();
    const city = cityAt(at);
    const bounds = boundsOf(city, this.bounds);
    const parked = bike && !bike.ridden && cityAt(bike) === city ? bike : null;
    const { stations, across } = height < LOW ? HOLDS_LOW : HOLDS;
    const shown = [
      at,
      ...rows.slice(0, stations).map((row) => row.station),
      ...(chosen ? [chosen.station] : []),
      ...(parked ? [parked] : []),
    ];
    const view = mapView(shown, width, height - HEADROOM, bounds, across);
    const px = (x: number): number => width / 2 + (x - view.x) * view.scale;
    const pz = (z: number): number => (height + HEADROOM) / 2 + (z - view.z) * view.scale;
    ctx.save();
    ctx.translate(width / 2, (height + HEADROOM) / 2);
    const reach = Math.max(width, height + HEADROOM) / 2 / view.scale;
    this.map.draw(ctx, view.x, view.z, view.scale, reach, 'bikes');
    this.map.drawRoutes(ctx, view.x, view.z, view.scale, reach);
    ctx.restore();

    const pins: Pin[] = [];
    // the nearer over the further, and the chosen one over all
    for (const row of [...rows.filter((r) => r !== chosen).reverse(), ...(chosen ? [chosen] : [])]) {
      const { station, left } = row;
      const size = row === chosen ? CHOSEN_PIN : PIN;
      const [x, tip] = [px(station.x), pz(station.z)];
      const { colour, ink } = SERVICES[station.service];
      pins.push({ x, y: drawPin(ctx, x, tip, size, colour, ink, String(left)), size, row });
    }
    if (parked) drawRing(ctx, px(parked.x), pz(parked.z), 7, SERVICES[parked.service].colour);
    drawArrow(ctx, px(at.x), pz(at.z), -at.facing, 1.1, '#fff');
    return pins;
  }
}

function badge(background: string, color: string): HTMLElement {
  const mark = make('i', { innerHTML: pictogram('bike') });
  Object.assign(mark.style, { background, color });
  return mark;
}

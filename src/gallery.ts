/**
 * The gallery (docs/gallery.md): over the whole screen, a page of sights for each district, one of stations for each line and
 * one of restaurants for each district that has some, as pieces of old paper (paper.ts). Each opens to tell more, and takes
 * the player there.
 */
import type { Catalogue, Restaurant, Station, StationStop } from './catalogue';
import { nameOf } from './cityNames';
import type { Collection, Passes, Patronage } from './collection';
import { sheetDialog } from './dialog';
import { element, make } from './dom';
import { TRADES } from './goods';
import { language, named, onLanguage, signed, t, type Words } from './language';
import { say } from './notices';
import { dish, escape, ink, matchbox, postcard, ticket } from './paper';
import type { Photos } from './photos';
import type { District, Landmark, StoreSite } from './world';

/** One thing to collect, as it is drawn on its page and opened. */
interface Entry {
  done: boolean;
  /** What it is called to those who do not see it, and how things are with it. */
  name: string;
  state: string;
  card(large?: boolean): string;
  title: readonly [large: string, small: string];
  about: string;
  go(): void;
}

interface Page {
  /** Of a district or line, as a sign has it. */
  title: readonly [large: string, small: string];
  /** The title is no name but words in the player's language. */
  said?: true;
  entries: Entry[];
}

interface Kind {
  pages: Page[];
  /** All there is, each once, and how much of that the player has. */
  total: number;
  done: number;
}

const NAMES: readonly Words[] = [
  ['名所', 'Landmarks', '景點'],
  ['駅', 'Stations', '車站'],
  ['飲食店', 'Restaurants', '餐廳'],
];
const KINDS = ['sight', 'station', 'restaurant'];
/** All dishes there are. */
const MENU = Object.values(TRADES).flatMap(({ meals = [] }) => meals);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const GO: Words = ['ここへ行く', 'Go there', '前往這裡'];
const NOT_YET: Words = ['まだ行っていません', 'not visited yet', '尚未造訪'];

const times = (n: number): string => t([`${n}回`, n === 1 ? 'once' : `${n} times`, `${n}次`]);
/** Those the player has come first. */
const sorted = (entries: Entry[]): Entry[] => [...entries.filter(({ done }) => done), ...entries.filter(({ done }) => !done)];
const count = (entries: Entry[]): number => entries.filter(({ done }) => done).length;

function dateText(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return language() === 'en' ? `${day} ${MONTHS[month - 1]} ${year}` : `${year}年${month}月${day}日`;
}

export class Gallery {
  private readonly dialog = element<HTMLDialogElement>('gallery');
  private readonly opened: () => void;
  private readonly card = element<HTMLDialogElement>('gallery-entry');
  private readonly cardOpened: () => void;
  private readonly entries = element('gallery-entries');
  private readonly tabs: HTMLButtonElement[];
  private kinds: Kind[] = [];
  private kind = 0;
  /** The page each kind is turned to. */
  private readonly at = [0, 0, 0];

  /**
   * `on.opening` hands the keyboard and mouse over to the gallery and `on.closed` takes them back; `on.district` is the id of
   * the district the player is in, and `on.travel` and `on.goToStore` take them elsewhere.
   */
  constructor(
    private readonly all: Catalogue,
    private readonly collection: Pick<Collection, 'sights' | 'gates' | 'restaurants'>,
    private readonly photos: Pick<Photos, 'url'>,
    private readonly on: {
      opening(): void;
      closed(): void;
      district(): string;
      travel(landmark: Landmark): void;
      goToStore(site: StoreSite): void;
    },
  ) {
    const { dialog, card } = this;
    this.opened = sheetDialog(dialog);
    this.cardOpened = sheetDialog(card);
    dialog.addEventListener('close', () => on.closed());
    element('gallery-close').addEventListener('click', () => dialog.close());
    element('gallery-back').addEventListener('click', () => this.turn(-1));
    element('gallery-next').addEventListener('click', () => this.turn(1));
    this.tabs = NAMES.map((name, kind) => {
      const label = make('span');
      const tab = make('button', { type: 'button' }, label, make('b'));
      tab.addEventListener('click', () => this.turnTo(kind));
      const write = (): void => void (label.textContent = t(name));
      write();
      onLanguage(write);
      return tab;
    });
    element('gallery-tabs').replaceChildren(...this.tabs);
  }

  get open(): boolean {
    return this.dialog.open;
  }

  /** Opens it at the page of the district the player is in. */
  show(): void {
    // only now: its letters are of use nowhere else. Without them it has the letters of the rest of the game
    void import('@fontsource/kaisei-decol/700.css').catch(() => {});
    const here = this.on.district();
    const [sights, stations, restaurants] = [this.sights(), this.stations(), this.restaurants()];
    this.kinds = [sights.kind, stations, restaurants.kind];
    for (const [kind, { districts }] of [
      [0, sights],
      [2, restaurants],
    ] as const) {
      const at = districts.findIndex(({ id }) => id === here);
      if (at >= 0) this.at[kind] = at;
    }
    this.kinds.forEach(({ done, total }, kind) => {
      this.tabs[kind].querySelector('b')!.innerHTML = `${done}<i>/${total}</i>`;
    });
    const sum = (of: 'done' | 'total'): number => this.kinds.reduce((all, kind) => all + kind[of], 0);
    // no less than 1 for whoever has something, and 100 is for those who have it all
    const share = sum('done') && Math.max(1, Math.floor((100 * sum('done')) / sum('total')));
    say(element('gallery-share'), `${share}%`);
    this.turnTo(this.kind);
    if (this.open) return;
    this.on.opening();
    this.opened();
    this.dialog.showModal();
  }

  private turn(by: number): void {
    const { pages } = this.kinds[this.kind];
    this.at[this.kind] = (this.at[this.kind] + by + pages.length) % pages.length;
    this.turnTo(this.kind);
  }

  private turnTo(kind: number): void {
    this.kind = kind;
    this.tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === kind)));
    const page = this.kinds[kind].pages[this.at[kind]];
    const [large, small] = page.title;
    element('gallery-page').innerHTML =
      `<b${page.said ? '' : ' lang="ja"'}>${escape(large)}</b> <small>${escape(small)}</small> <em>${count(page.entries)}/${page.entries.length}</em>`;
    this.entries.dataset.kind = KINDS[kind];
    this.entries.replaceChildren(
      ...page.entries.map((entry) => {
        const button = make('button', { type: 'button', innerHTML: entry.card() });
        button.setAttribute('aria-label', entry.state ? `${entry.name}, ${entry.state}` : entry.name);
        button.addEventListener('click', () => this.openCard(entry));
        return button;
      }),
    );
    this.entries.scrollTop = 0;
    this.develop(this.entries);
    this.serve(kind === 2);
  }

  /** Puts the photos into the postcards as they come. */
  private develop(cards: HTMLElement): void {
    for (const photo of cards.querySelectorAll<HTMLElement>('[data-photo]')) {
      void this.photos.url(photo.dataset.photo!).then((url) => {
        if (url) photo.style.backgroundImage = `url("${url}")`;
      });
    }
  }

  /** The strip with all dishes there are, and how often each was eaten in the whole city. */
  private serve(shown: boolean): void {
    const strip = element('gallery-dishes');
    strip.hidden = !shown;
    if (!shown) return;
    const eaten = [...this.collection.restaurants.values()];
    const counts = MENU.map((meal) => {
      const n = eaten.reduce((sum, one) => sum + (one.meals[meal.id] ?? 0), 0);
      return `<span class="${n ? '' : 'none'}" title="${escape(t(meal.names))}">${dish(meal)}<b>×${n}</b></span>`;
    });
    // in a box of its own: the dialog takes a click beside everything that is in it for one to close it
    strip.innerHTML = `<div><small>${t(['全メニュー', 'All dishes', '所有料理'])}</small>${counts.join('')}</div>`;
  }

  private openCard(entry: Entry): void {
    const { card } = this;
    const [title, subtitle] = entry.title;
    card.dataset.kind = this.entries.dataset.kind;
    card.setAttribute('aria-label', entry.name);
    // the button to close it comes first, as the focus goes there and a small screen is scrolled to it
    card.innerHTML = `<button class="close" type="button" aria-label="${t(['閉じる', 'Close', '關閉'])}">×</button>
      <div class="card">${entry.card(true)}</div>
      <div class="facts">
        <h3 lang="ja">${escape(title)}</h3>
        <p class="reading">${escape(subtitle)}</p>
        ${entry.about}
        <button class="go" type="button">${t(GO)}</button>
      </div>`;
    card.querySelector('.close')!.addEventListener('click', () => card.close());
    card.querySelector('.go')!.addEventListener('click', () => {
      card.close();
      this.dialog.close();
      entry.go();
    });
    this.develop(card);
    this.cardOpened();
    card.showModal();
  }

  /** A page for each district that has any of `things`, and those districts. */
  private byDistrict<T>(
    things: readonly T[],
    districtOf: (thing: T) => string,
    entry: (thing: T) => Entry,
  ): { pages: Page[]; districts: District[] } {
    const districts = this.all.districts.filter(({ id }) => things.some((thing) => districtOf(thing) === id));
    const pages = districts.map((district) => ({
      title: signed(nameOf(district)),
      entries: sorted(things.filter((thing) => districtOf(thing) === district.id).map(entry)),
    }));
    return { pages, districts };
  }

  private sights(): { kind: Kind; districts: District[] } {
    const { sights } = this.collection;
    const all = this.all.sights;
    const { pages, districts } = this.byDistrict(
      all,
      ({ district }) => district,
      (landmark) => {
        const name = nameOf(landmark);
        const visit = sights.get(landmark.id);
        const where = this.all.districts.find((district) => district.id === landmark.district)!;
        const first = visit
          ? dateText(visit.date) + t(visit.time === 'day' ? ['（昼）', ', by day', '（白天）'] : ['（夜）', ', at night', '（夜晚）'])
          : t(['まだです', 'Not yet', '尚未']);
        return {
          ...{ done: !!visit, name: t(name), state: visit ? '' : t(NOT_YET), title: signed(name) },
          card: (large) => postcard(landmark, !!visit, large),
          about: `<dl><dt>${t(['エリア', 'District', '地區'])}</dt><dd>${escape(t(nameOf(where)))}</dd><dt>${t(['初めて訪れた日', 'First visit', '首次造訪'])}</dt><dd>${first}</dd></dl>`,
          go: () => this.on.travel(landmark),
        };
      },
    );
    return { kind: { pages, total: all.length, done: all.filter(({ id }) => sights.has(id)).length }, districts };
  }

  private stations(): Kind {
    const passes = (id: string): Passes => this.collection.gates.get(id) ?? { in: 0, out: 0 };
    const sum = ({ parts }: Station): Passes =>
      parts.map(({ id }) => passes(id)).reduce((a, b) => ({ in: a.in + b.in, out: a.out + b.out }));
    const often = (station: Station): number => sum(station).in + sum(station).out;
    const stations = [...this.all.stations].sort((a, b) => often(b) - often(a));
    /** With the ticket of one of its lines, which leads to the entrance for that. */
    const entry = (station: Station, stop: StationStop): Entry => {
      const { parts } = station;
      const name = nameOf(station);
      const both = sum(station);
      const rows = parts.map(({ id, code, line }) => {
        const { in: entered, out } = passes(id);
        return `<tr><td><b style="background:${ink(line)}">${escape(code)}</b> ${escape(t(nameOf(line)))}</td><td>${entered}</td><td>${out}</td></tr>`;
      });
      return {
        ...{ done: often(station) > 0, name: t(name), title: signed(name) },
        state: t(
          often(station)
            ? [`入場${both.in}回、出場${both.out}回`, `${times(both.in)} in, ${times(both.out)} out`, `進站${both.in}次，出站${both.out}次`]
            : ['まだ利用していません', 'not used yet', '尚未使用'],
        ),
        card: () => ticket(station, stop, both),
        about: `<table><tr><th>${t(['改札', 'Gate', '剪票口'])}</th><th>${t(['入場', 'In', '進站'])}</th><th>${t(['出場', 'Out', '出站'])}</th></tr>${rows.join('')}</table>`,
        go: () => this.on.travel(stop.entrance),
      };
    };
    const entries = stations.map((station) => entry(station, station.stops[0]));
    const ofLine = (code: string): Entry[] =>
      stations.flatMap((station) => station.stops.filter(({ line }) => line.code === code).map((stop) => entry(station, stop)));
    const pages: Page[] = [
      { title: [t(['全線', 'All lines', '所有路線']), ''], said: true, entries },
      ...this.all.lines.map((line) => ({ title: signed(nameOf(line)), entries: ofLine(line.code) })),
    ];
    return { pages, total: entries.length, done: count(entries) };
  }

  private restaurants(): { kind: Kind; districts: District[] } {
    const known = (address: string): Patronage => this.collection.restaurants.get(address) ?? { visits: 0, meals: {} };
    const all = [...this.all.restaurants].sort((a, b) => known(b.address).visits - known(a.address).visits);
    const { pages, districts } = this.byDistrict(
      all,
      ({ district }) => district,
      (restaurant: Restaurant) => {
        const { site, address, area, meals } = restaurant;
        const patronage = known(address);
        const { visits } = patronage;
        const dishes = meals.map((meal) => {
          const n = patronage.meals[meal.id] ?? 0;
          return `<li class="${n ? '' : 'none'}">${dish(meal)}<span>${named(meal.names)
            .map((node) => node.outerHTML)
            .join('')}</span><b>×${n}</b></li>`;
        });
        return {
          ...{ done: visits > 0, name: site.name, title: [site.name, t(nameOf(area))] },
          state: visits ? times(visits) : t(NOT_YET),
          card: () => matchbox(restaurant, patronage),
          about: `<p class="visits">${t([`来店${visits}回`, `${visits} visit${visits === 1 ? '' : 's'}`, `造訪${visits}次`])}</p><ul>${dishes.join('')}</ul>`,
          go: () => this.on.goToStore(site),
        };
      },
    );
    return {
      kind: { pages, total: all.length, done: all.filter(({ address }) => known(address).visits).length },
      districts,
    };
  }
}

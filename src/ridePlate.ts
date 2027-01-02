/**
 * What the name plate says on the railway: at a gate and on a platform the station with its number on the line,
 * and aboard the line, its stations with how far the train has come, the next one and the side its doors open on.
 */
import { nameOf } from './cityNames';
import { element, make } from './dom';
import { onLanguage, reading, signed, t, type Words } from './language';
import { buildLine, fillLine } from './line';
import { say } from './notices';
import type { RailPlace } from './railway';
import type { RailTrack, RailwayData } from './world';

/** The words for a train that is coming to a station, near it and at it. */
const CALL: Record<'next' | 'arriving' | 'now', Words> = {
  next: ['次は', 'Next', '下一站'],
  arriving: ['まもなく', 'Arriving at', '即將抵達'],
  now: ['ただいま', 'Now at', '目前停靠'],
};

/** A station's code, JY17, as its sign has it: the letters over the number. */
const badge = (code: string): [letters: string, number: string] => [code.replace(/\d+$/, ''), code.slice(code.search(/\d+$/))];

/** A platform's number as it is on its sign, and where its trains go. */
const platform = (number: string, way: string): [string, string] => [
  `${number}番線`,
  t([way, `Platform ${number} · ${way}`, `${number}號月台 · ${way}`]),
];

export class RidePlate {
  private readonly plate = element('plate');
  private readonly ride = element('ride');
  private readonly next = element('next');
  private readonly line = element('ride-line');
  private stops: HTMLElement[] = [];
  /** Which line's stops are up, and the platform line that is. */
  private shown: number | null = null;
  private platform = '';

  constructor(private readonly data: RailwayData) {
    onLanguage(() => {
      this.shown = null;
      this.platform = '';
    });
  }

  /**
   * Puts the plate to the line's use, and returns what its head says; null off the line, where it is the walk's. `lead`
   * goes before the name, where there is room for it.
   */
  show(place: RailPlace | null): { lines: readonly [name: string, reading: string]; code: string; number: string; lead?: string } | null {
    const aboard = place?.at === 'aboard';
    this.ride.hidden = this.next.hidden = !aboard;
    // in the colour of the line whose platform it is, as the name boards there; else in that of the walk
    const station = place && this.data.stations[place.station];
    const track = place && 'line' in place ? this.data.tracks[place.line] : null;
    const colour = place?.at === 'other' ? place.color : track ? track.line?.color : station?.line?.color;
    if (colour) this.plate.style.setProperty('--line', colour);
    else this.plate.style.removeProperty('--line');
    if (!place || !station) return null;
    const [code, number] = badge(this.codeOf(place.station, track));
    const lines = signed(nameOf(station));
    if (place.at === 'gate') {
      this.street(...signed(nameOf(place)));
      return { lines, code, number };
    }
    if (place.at === 'other') {
      this.street(...platform(place.platform, t(nameOf(place))));
      const [line, stop] = badge(place.code);
      return { lines, code: line, number: stop };
    }
    if (!track) return null;
    // the far end of the way is left out on a narrow screen
    const way = nameOf(track);
    const [near, ...far] = t(way).split(' & ');
    if (place.at === 'platform') {
      if (track.stops[track.stops.length - 1].station === place.station) {
        this.street(...platform(place.platform, t(['降車専用', 'arrivals only', '僅供下車'])));
      } else this.street(...platform(place.platform, near), far);
      return { lines, code, number };
    }
    element('street').hidden = true;
    this.platform = '';
    this.aboard(place, track);
    const line = track.line ?? this.data.line;
    const name = reading(nameOf(line));
    return { lines: [line.nameJa, near], lead: name && `${name} · `, code: line.code, number: line.nameJa[0] };
  }

  /** Writes the line under the name. `far` are further ways the platform's trains go. */
  private street(large: string, small: string, far: string[] = []): void {
    element('street').hidden = false;
    const key = [large, small, ...far].join('|');
    // the walk may have written the line since: it is known by what stands there
    if (key === this.platform && element('street-name').textContent === large) return;
    this.platform = key;
    element('street-name').textContent = large;
    element('street-about').replaceChildren(small, ...far.map((rest) => make('span', { className: 'far' }, ` & ${rest}`)));
  }

  /** The number of a station on the line of a track that stops there. */
  private codeOf(station: number, track: RailTrack | null): string {
    return track?.stops.find((stop) => stop.station === station)?.code ?? this.data.stations[station].code;
  }

  private aboard(place: Extract<RailPlace, { at: 'aboard' }>, track: RailTrack): void {
    const stations = track.stops.map((stop) => stop.station);
    if (this.shown !== place.line) {
      this.shown = place.line;
      const stops = stations.map((i) => ({ ...this.data.stations[i], code: badge(this.codeOf(i, track))[1] }));
      this.stops = buildLine(this.line, stops);
    }
    fillLine(this.line, place.done);
    this.stops.forEach((stop, i) => {
      if (stations[i] === place.station) stop.setAttribute('aria-current', 'true');
      else stop.removeAttribute('aria-current');
    });
    const [name, own] = signed(nameOf(this.data.stations[place.station]));
    say(element('next-call'), t(CALL[place.state]));
    say(element('next-name'), name);
    say(element('next-about'), own);
    const left: Words = ['← お出口は左側', '← Doors open on the left', '← 左側開門'];
    const right: Words = ['お出口は右側 →', 'Doors open on the right →', '右側開門 →'];
    say(element('side'), t(place.side < 0 ? left : right));
  }
}

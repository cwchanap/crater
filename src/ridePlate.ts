/**
 * What the name plate says on the railway: at a gate and on a platform the station with its number on the line,
 * and aboard the line, its stations with how far the train has come, the next one and the side its doors open on.
 */
import { element, make } from './dom';
import { buildLine, fillLine } from './line';
import { say } from './notices';
import type { RailPlace } from './railway';
import type { RailTrack, RailwayData } from './world';

/** The words for a train that is coming to a station, near it and at it. */
const CALL = {
  next: ['次は', 'Next: '],
  arriving: ['まもなく', 'Arriving at '],
  now: ['ただいま', 'Now at '],
} as const;

/** A station's code, JY17, as its sign has it: the letters over the number. */
const badge = (code: string): [letters: string, number: string] => [code.replace(/\d+$/, ''), code.slice(code.search(/\d+$/))];

export class RidePlate {
  private readonly plate = element('plate');
  private readonly ride = element('ride');
  private readonly next = element('next');
  private readonly line = element('ride-line');
  private stops: HTMLElement[] = [];
  /** Which line's stops are up, and the platform line that is. */
  private shown: number | null = null;
  private platform = '';

  constructor(private readonly data: RailwayData) {}

  /**
   * Puts the plate to the line's use, and returns what its head says; null off the line, where it is the walk's. `lead`
   * goes before the name, where there is room for it.
   */
  show(place: RailPlace | null): { nameJa: string; name: string; code: string; number: string; lead?: string } | null {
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
    if (place.at === 'gate') {
      this.street(place.ja, place.en);
      return { nameJa: station.nameJa, name: station.name, code, number };
    }
    if (place.at === 'other') {
      this.street(`${place.platform}番線 ${place.nameJa}`, `Platform ${place.platform} · ${place.name}`);
      const [line, stop] = badge(place.code);
      return { nameJa: station.nameJa, name: station.name, code: line, number: stop };
    }
    if (!track) return null;
    // the far end of the way is left out on a narrow screen
    const [near, ...far] = track.name.split(' & ');
    if (place.at === 'platform') {
      if (track.stops[track.stops.length - 1].station === place.station) {
        this.street(`${place.platform}番線 降車専用`, `Platform ${place.platform} · arrivals only`);
      } else this.street(`${place.platform}番線`, `Platform ${place.platform} · ${near}`, far);
      return { nameJa: station.nameJa, name: station.name, code, number };
    }
    element('street').hidden = true;
    this.platform = '';
    this.aboard(place, track);
    const line = track.line ?? this.data.line;
    const lead = `${line.name} · `;
    return { nameJa: line.nameJa, name: near, lead, code: line.code, number: line.nameJa[0] };
  }

  private street(ja: string, en: string, far: string[] = []): void {
    element('street').hidden = false;
    const key = [ja, en, ...far].join('|');
    // the walk may have written the line since: it is known by what stands there
    if (key === this.platform && element('street-ja').textContent === ja) return;
    this.platform = key;
    element('street-ja').textContent = ja;
    element('street-en').replaceChildren(en, ...far.map((rest) => make('span', { className: 'far' }, ` & ${rest}`)));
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
      this.stops = buildLine(this.line, stops, 'div');
    }
    fillLine(this.line, place.done);
    this.stops.forEach((stop, i) => {
      if (stations[i] === place.station) stop.setAttribute('aria-current', 'true');
      else stop.removeAttribute('aria-current');
    });
    const { name, nameJa } = this.data.stations[place.station];
    const [ja, en] = CALL[place.state];
    say(element('next-ja'), `${ja} ${nameJa}`);
    say(element('next-en'), `${en}${name}`);
    const left = place.side < 0;
    say(element('side-ja'), left ? '← お出口は左側' : 'お出口は右側 →');
    say(element('side-en'), `Doors open on the ${left ? 'left' : 'right'}`);
  }
}

/** Fast travel: the view goes dark under the place's name, the player is moved, and it lifts when the city there is in. */
import { cityOf } from './cities';
import { element } from './dom';
import { language, onLanguage } from './language';
import { buildLine } from './line';
import { clamp } from './math';
import type { District, Landmark } from './world';

/** ms the view takes to go dark (the transition of #travel in style.css). */
const FADE = 250;
/** ms from setting out: a place that has to be waited for stays dark at least MIN and at most MAX. */
const MIN = 600;
const MAX = 12_000;

/** Look up at tall subjects, even when the map pin sits closer than the subject. */
export function arrivalPitch(landmark: Landmark): number {
  if (landmark.sheet !== undefined) return -0.06;
  const [x, z] = landmark.spawn;
  const distance = landmark.viewDistance ?? Math.hypot(landmark.x - x, landmark.z - z);
  return clamp(Math.atan2(landmark.height * 0.45, distance + 10), -0.06, 0.6);
}

/** What the board over the dark says. */
export interface Destination {
  /** The place's name, and under it its reading or what it is. */
  lines: readonly [large: string, small: string];
  /** The large line is no name but words in the player's language. */
  said?: true;
  /** The id of its district. */
  district: string;
}

export interface Panel {
  show(to: Destination): void;
  hide(): void;
}

/**
 * The board in the page: the place's name, over the line of its city with its district's stop marked. The buttons of
 * the game under it are out of reach meanwhile, by keyboard too.
 */
export function travelBoard(districts: readonly District[]): Panel {
  const board = element('travel');
  const hud = element('hud');
  let own: readonly District[] = [];
  let stops: HTMLElement[] = [];
  const line = (): void => {
    stops = buildLine(element('travel-line'), own);
  };
  /** Shows the line of the city a district is in. */
  const turnTo = (to?: District): void => {
    if (!to || own.includes(to)) return;
    own = districts.filter((each) => cityOf(each) === cityOf(to));
    line();
  };
  turnTo(districts[0]);
  onLanguage(line);
  return {
    show({ lines: [large, small], said, district }) {
      const name = element('travel-name');
      name.textContent = large;
      // for its letters (style.css) and for whoever has it read out
      name.lang = said ? language() : 'ja';
      element('travel-about').textContent = small;
      turnTo(districts.find(({ id }) => id === district));
      stops.forEach((stop, i) => (stop.ariaCurrent = own[i].id === district ? 'true' : null));
      board.hidden = false;
      hud.inert = true;
    },
    hide() {
      board.hidden = true;
      hud.inert = false;
    },
  };
}

export interface Trip {
  /** Puts the player at the destination. */
  move(): void;
  /** Whether what is around the player is there to be seen. */
  ready(): boolean;
}

export class FastTravel {
  private trip: Trip | null = null;
  private since = 0;
  private moved = false;

  constructor(
    private readonly panel: Panel,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get active(): boolean {
    return this.trip !== null;
  }

  /** A second trip before the first has ended takes its place. */
  start(to: Destination, trip: Trip): void {
    // whoever is in the dark already does not sit through the fade again
    const dark = this.trip !== null && this.now() - this.since >= FADE;
    this.since = dark ? this.now() - FADE : this.now();
    this.trip = trip;
    this.moved = false;
    this.panel.show(to);
  }

  /** For every frame. */
  update(): void {
    const { trip } = this;
    const elapsed = this.now() - this.since;
    if (!trip || elapsed < FADE) return;
    if (!this.moved) {
      trip.move();
      this.moved = true;
      // a place that is there already needs no wait
      if (trip.ready()) this.cancel();
    } else if (elapsed >= MAX || (elapsed >= MIN && trip.ready())) this.cancel();
  }

  /** Lifts the dark wherever the trip has got to. */
  cancel(): void {
    if (!this.trip) return;
    this.trip = null;
    this.panel.hide();
  }
}

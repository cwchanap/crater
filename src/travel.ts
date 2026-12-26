/** Fast travel: the view goes dark under the place's name, the player is moved, and it lifts when the city there is in. */
import { element } from './dom';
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
export type Destination = Pick<Landmark, 'name' | 'nameJa' | 'district'>;

export interface Panel {
  show(to: Destination): void;
  hide(): void;
}

/**
 * The board in the page: the place's name in both languages, over the line with its district's stop marked. The buttons of
 * the game under it are out of reach meanwhile, by keyboard too.
 */
export function travelBoard(districts: readonly District[]): Panel {
  const board = element('travel');
  const hud = element('hud');
  const stops = buildLine(element('travel-line'), districts, 'div');
  return {
    show({ nameJa, name, district }) {
      element('travel-ja').textContent = nameJa;
      element('travel-en').textContent = name;
      stops.forEach((stop, i) => (stop.ariaCurrent = districts[i].id === district ? 'true' : null));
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

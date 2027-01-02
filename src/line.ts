/**
 * A line with its stops, a district or a station each: on the title sign, on the travel board and on the plate aboard a train.
 * The title shows before world.json is there, so its stops stand in index.html. The look is `.route` and `.stop` in style.css.
 */
import { nameOf } from './cityNames';
import { make } from './dom';
import { reading } from './language';
import type { District } from './world';

/** Fills a line up to `done` (0 to 1) and lights the stops it has reached. */
export function fillLine(line: HTMLElement, done: number): void {
  const stops = line.querySelectorAll('.stop');
  line.style.setProperty('--done', String(done));
  // where the line starts and ends goes by how many there are
  line.style.setProperty('--stops', String(stops.length));
  stops.forEach((stop, i) => stop.classList.toggle('on', done * (stops.length - 1) >= i));
}

/** Puts a stop for each district on a line, fills it all the way and returns the stops. */
export function buildLine(line: HTMLElement, districts: readonly Pick<District, 'code' | 'name' | 'nameJa'>[]): HTMLElement[] {
  const stops = districts.map((district) => {
    const parts = [
      make('b', { textContent: district.code }),
      make('span', { lang: 'ja', textContent: district.nameJa }),
      make('small', { textContent: reading(nameOf(district)) }),
    ];
    const stop = make('div', {}, ...parts);
    stop.className = 'stop';
    return stop;
  });
  line.replaceChildren(...stops);
  fillLine(line, 1);
  return stops;
}

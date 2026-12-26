/**
 * The line through the city with a stop for each district: on the title sign, as the tabs of the Places panel and on
 * the travel board. The title shows before world.json is there, so its stops stand in index.html. The look is `.route`
 * and `.stop` in style.css.
 */
import { make } from './dom';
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
export function buildLine<K extends 'div' | 'button'>(
  line: HTMLElement,
  districts: readonly Pick<District, 'code' | 'name' | 'nameJa'>[],
  tag: K,
): HTMLElementTagNameMap[K][] {
  const stops = districts.map(({ code, name, nameJa }) => {
    const parts = [
      make('b', { textContent: code }),
      make('span', { lang: 'ja', textContent: nameJa }),
      make('small', { textContent: name }),
    ];
    const stop = make(tag, {}, ...parts);
    stop.className = 'stop';
    return stop;
  });
  line.replaceChildren(...stops);
  fillLine(line, 1);
  return stops;
}

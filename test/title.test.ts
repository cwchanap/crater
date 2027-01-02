// @vitest-environment happy-dom
/** The title shows before world.json is there, so index.html has the line's stops written out. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITIES, cityOf } from '../src/cities';
import { element } from '../src/dom';
import { fillLine } from '../src/line';
import { pageBody } from './canvas.fixture';
import { guides } from './eastern';

const read = (path: string): string => readFileSync(path, 'utf8');
const match = (text: string, pattern: RegExp): string[] => pattern.exec(text)?.slice(1) ?? [];

describe('the line on the title sign', () => {
  it('has a stop for each western district followed by the eastern districts, and none in Osaka', () => {
    const [order] = match(read('tools/districts/__init__.py'), /^DISTRICTS = \{"west": \[(.*?)\]/m);
    const districts = order.split(', ').map((file) => {
      const [code, name, nameJa] = match(read(`tools/districts/${file}.py`), /^ID, CODE, NAME, NAME_JA = ".*", "(.*)", "(.*)", "(.*)"$/m);
      return [code, nameJa, name];
    });
    const east = Object.values(guides).filter(({ district }) => cityOf(district) === CITIES[0]);
    districts.push(...east.map(({ district: { code, nameJa, name } }) => [code, nameJa, name]));
    const stops = read('index.html')
      .replaceAll('&amp;', '&')
      .matchAll(/<b>([^<]*)<\/b>\s*<span lang="ja">([^<]*)<\/span>\s*<small data-text="\|([^|]*)\|/g);
    expect([...stops].map((stop) => stop.slice(1))).toEqual(districts);
  });

  it('is lit at its first stop as the page stands, and all the way once the city is in', () => {
    document.body.innerHTML = pageBody();
    const line = element('progress');
    const stops = [...line.querySelectorAll('.stop')];
    const lit = (): boolean[] => stops.map((stop) => stop.classList.contains('on'));
    expect(lit()).toEqual(stops.map((_, i) => i === 0));
    fillLine(line, 1);
    expect(lit()).toEqual(stops.map(() => true));
  });
});

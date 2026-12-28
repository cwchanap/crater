// @vitest-environment happy-dom
/** The title shows before world.json is there, so index.html has the line's stops written out. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { district as gaien } from '../data/chuo/gaien.json';
import { district as iidabashi } from '../data/chuo/iidabashi.json';
import { district as ochanomizu } from '../data/chuo/ochanomizu.json';
import { district as haneda } from '../data/keikyu/haneda.json';
import { district as kamata } from '../data/keikyu/kamata.json';
import { district as tokaido } from '../data/keikyu/tokaido.json';
import { district as south } from '../data/shinagawa/south.json';
import { district as tokyo } from '../data/tokyo/tile.json';
import { district as ueno } from '../data/ueno/ueno.json';
import { district as avenue } from '../data/yotsuya/avenue.json';
import { district as akasaka } from '../data/marunouchi/akasaka.json';
import { district as ginza } from '../data/marunouchi/ginza.json';
import { district as kasumigaseki } from '../data/marunouchi/kasumigaseki.json';
import { element } from '../src/dom';
import { fillLine } from '../src/line';
import { pageBody } from './canvas.fixture';

const read = (path: string): string => readFileSync(path, 'utf8');
const match = (text: string, pattern: RegExp): string[] => pattern.exec(text)?.slice(1) ?? [];

describe('the line on the title sign', () => {
  it('has a stop for each western district followed by the eastern districts', () => {
    const [order] = match(read('tools/districts/__init__.py'), /^DISTRICTS = \{"west": \[(.*?)\]/m);
    const districts = order.split(', ').map((file) => {
      const [code, name, nameJa] = match(read(`tools/districts/${file}.py`), /^ID, CODE, NAME, NAME_JA = ".*", "(.*)", "(.*)", "(.*)"$/m);
      return [code, nameJa, name];
    });
    districts.push(
      ...[avenue, tokyo, south, ueno, tokaido, kamata, haneda, gaien, iidabashi, ochanomizu, akasaka, kasumigaseki, ginza].map(
        ({ code, nameJa, name }) => [code, nameJa, name],
      ),
    );
    const stops = read('index.html')
      .replaceAll('&amp;', '&')
      .matchAll(/<b>([^<]*)<\/b>\s*<span lang="ja">([^<]*)<\/span>\s*<small>([^<]*)<\/small>/g);
    expect([...stops].map((stop) => stop.slice(1))).toEqual(districts);
  });

  it('is lit at its first stop as the page stands, and all the way once the city is in', () => {
    document.body.innerHTML = pageBody();
    const line = element('progress');
    const lit = (): boolean[] => [...line.querySelectorAll('.stop')].map((stop) => stop.classList.contains('on'));
    expect(lit()).toEqual([true, ...Array<boolean>(15).fill(false)]);
    fillLine(line, 1);
    expect(lit()).toEqual(Array<boolean>(16).fill(true));
  });
});

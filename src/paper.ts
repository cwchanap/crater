/**
 * The gallery's entries as old Japanese paper (docs/gallery.md): a postcard for a sight, a train ticket for a station and a
 * matchbox label for a restaurant, drawn in HTML and SVG. What has not been to yet is plain kraft card. Each comes in several
 * designs and colours, which its name decides, so that it always looks the same. The styles are in gallery.css.
 */
import type { Restaurant, Station, StationStop } from './catalogue';
import { nameOf } from './cityNames';
import type { Passes, Patronage } from './collection';
import { reading, t } from './language';
import type { Meal } from './meals';
import type { Landmark, RailLine } from './world';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => ESCAPES[c]);

const hash = (text: string): number => [...text].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7);

/** Letters as large as the card allows: `share` percent of its width (or height) for the whole name, and `most` px at most. */
function fitted(text: string, share: number, most: number, of: 'cqw' | 'cqh' = 'cqw'): string {
  const ems = [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.75 : 1), 0);
  return `font-size:min(${most}px,${(share / Math.max(1, ems)).toFixed(1)}${of})`;
}

/** What a station is known for, 40 by 42. `--in` is the colour of the paper behind it. */
const MOTIFS = {
  towers:
    '<path d="M6 40V16h9v24zM17 40V5h10v35zM29 40V12h6v28z"/><path d="M19.5 10h2v3h-2zM23 10h2v3h-2zM19.5 17h2v3h-2zM23 17h2v3h-2zM8.5 21h1.5v3H8.5zM31 18h1.5v3H31zM19.5 24h2v3h-2zM23 24h2v3h-2zM11.5 21H13v3h-1.5z" fill="var(--in)"/>',
  trees: '<path d="M12 40v-9H3L12 8l9 23h-7v9zM28 40v-7h-7l7.5-19L37 33h-7v7z"/>',
  torii: '<path d="M2 8q18 5 36 0v5q-3 1-6 1.2V18h3v4h-3v18h-5V22H13v18H8V22H5v-4h3v-3.8Q5 14 2 13zM13 14.6V18h14v-3.4q-7 .6-14 0z"/>',
  crossing:
    '<path d="M2 33l5-7h5l-3 7zM12 33l2-7h5l-.5 7zM21.5 33l-.5-7h5l2 7zM31 33l-3-7h5l5 7zM1 35h38v3H1z"/><circle cx="21" cy="4" r="3.2"/><path d="M18 8h6l3 6 3.5 1.5-1 2.5L25 16l-1-2-.5 4 4 7h-4.5L19.5 20 16 25h-4.5l5-8 .5-4-2 1.5V18h-2.5v-5z"/>',
  dome: '<path d="M2 28Q4 12 20 12t18 16z"/><path d="M2 30h36v8H2z"/><path d="M8 32h3v6H8zM15 32h3v6h-3zM22 32h3v6h-3zM29 32h3v6h-3z" fill="var(--in)"/>',
  moat: '<path d="M20 4q9 5 11 13-5-3-11-3T9 17q2-8 11-13z"/><path d="M3 24q4-4 8.5 0t8.5 0 8.5 0 8.5 0v4q-4 4-8.5 0t-8.5 0-8.5 0-8.5 0zM3 33q4-4 8.5 0t8.5 0 8.5 0 8.5 0v4q-4 4-8.5 0t-8.5 0-8.5 0-8.5 0z"/>',
  bridge:
    '<path fill-rule="evenodd" d="M1 14h38v24h-6q0-13-13-13T7 38H1z"/><path d="M3 8h2v6H3zM11 8h2v6h-2zM19 8h2v6h-2zM27 8h2v6h-2zM35 8h2v6h-2zM2 8h36v2H2z"/>',
  brick:
    '<path d="M3 38V20h34v18zM5 20q0-9 5-9t5 9zM25 20q0-9 5-9t5 9zM16 20l4-6 4 6z"/><path d="M17.5 38v-9h5v9zM7 25h3v5H7zM12 25h3v5h-3zM25 25h3v5h-3zM30 25h3v5h-3z" fill="var(--in)"/>',
  lantern:
    '<path d="M14 2h12v4H14zM14 36h12v4H14z"/><path d="M11 7h18q7 14 0 28H11Q4 21 11 7z"/><path d="M8 14h24v1.6H8zM7 21h26v1.6H7zM8 28h24v1.6H8z" fill="var(--in)"/>',
  plane: '<path d="M18 3q2-3 4 0v12l16 11v4l-16-5v8l5 4v3l-7-2-7 2v-3l5-4v-8L2 30v-4l16-11z"/>',
  ship: '<path d="M3 26h34l-5 10H8zM9 24v-8h22v8zM14 14V9h10v5zM17 7V3h4v4z"/><path d="M12 18h3v3h-3zM18.5 18h3v3h-3zM25 18h3v3h-3z" fill="var(--in)"/>',
  bag: '<path fill-rule="evenodd" d="M6 14h28l3 25H3zM13 14q0-11 7-11t7 11h-3q0-8-4-8t-4 8z"/><path d="M12 22h16v2H12z" fill="var(--in)"/>',
  pagoda:
    '<path d="M19 1h2v6h-2zM9 12l11-6 11 6v2H9zM13 14h14v5H13zM6 24l14-6 14 6v2H6zM11 26h18v4H11zM3 35l17-6 17 6v2H3zM9 37h22v3H9z"/>',
  chip: '<path fill-rule="evenodd" d="M9 9h22v22H9zM15 15v10h10V15z"/><path d="M13 3h3v5h-3zM19 3h3v5h-3zM25 3h3v5h-3zM13 32h3v5h-3zM19 32h3v5h-3zM25 32h3v5h-3zM3 13h5v3H3zM3 19h5v3H3zM3 25h5v3H3zM32 13h5v3h-5zM32 19h5v3h-5zM32 25h5v3h-5z"/>',
  diet: '<path d="M15 12l5-10 5 10zM14 13h12v9H14zM2 23h36v15H2z"/><path d="M5 27h2v11H5zM10 27h2v11h-2zM15 27h2v11h-2zM23 27h2v11h-2zM28 27h2v11h-2zM33 27h2v11h-2zM18.5 27h3v11h-3z" fill="var(--in)"/>',
  ginkgo: '<path d="M19 38l.5-15Q6 27 2 15 9 4 19 7l1 6 1-6q10-3 17 8-4 12-17.5 8L21.5 38z"/>',
};

const KNOWN_FOR: Record<string, keyof typeof MOTIFS> = {
  新宿: 'towers',
  代々木: 'trees',
  原宿: 'torii',
  渋谷: 'crossing',
  千駄ケ谷: 'dome',
  信濃町: 'ginkgo',
  四ツ谷: 'bridge',
  市ケ谷: 'moat',
  飯田橋: 'moat',
  水道橋: 'dome',
  御茶ノ水: 'bridge',
  神田: 'torii',
  東京: 'brick',
  品川: 'towers',
  京急蒲田: 'bag',
  羽田空港第3ターミナル: 'plane',
  上野: 'pagoda',
  御徒町: 'bag',
  秋葉原: 'chip',
  有楽町: 'brick',
  新橋: 'bridge',
  浜松町: 'ship',
  田町: 'ship',
  高輪ゲートウェイ: 'torii',
  新宿三丁目: 'bag',
  新宿御苑前: 'trees',
  四谷三丁目: 'lantern',
  赤坂見附: 'moat',
  国会議事堂前: 'diet',
  霞ケ関: 'diet',
  銀座: 'bag',
  表参道: 'trees',
  外苑前: 'ginkgo',
  青山一丁目: 'ginkgo',
  溜池山王: 'torii',
  虎ノ門: 'towers',
  京橋: 'bridge',
  日本橋: 'bridge',
  三越前: 'bag',
  末広町: 'chip',
  上野広小路: 'lantern',
  稲荷町: 'torii',
  田原町: 'pagoda',
  浅草: 'lantern',
};

/** Three colours of ink that go together: the card's, the paper's and another. */
const INKS = [
  ['#c8352b', '#f6e3b4', '#1d3b53'],
  ['#1f6f78', '#fbe7c2', '#d1462f'],
  ['#b8720a', '#fff3d6', '#8c2f1b'],
  ['#2d4a8a', '#f7ead0', '#d9a520'],
  ['#5b7f3a', '#fbf0d0', '#b23a2a'],
  ['#a63d5c', '#fbe6d6', '#2b4a4f'],
];
function inks(text: string): string {
  const [a, b, c] = INKS[hash(text) % INKS.length];
  return `--a:${a};--b:${b};--c:${c}`;
}

/** A line's colour, dark enough to print with. */
export const ink = ({ color }: RailLine): string => `color-mix(in srgb, ${color} 68%, #16181d)`;

const ray = (angle: number): string => `${(90 * Math.cos(angle)).toFixed(1)} ${(90 * Math.sin(angle)).toFixed(1)}`;
/** The rising sun behind a dish. */
const RAYS = `<svg class="rays" viewBox="-50 -50 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${Array.from(
  { length: 12 },
  (_, i) => `<path d="M0 0L${ray((i * Math.PI) / 6)}L${ray(((i + 0.5) * Math.PI) / 6)}z"/>`,
).join('')}</svg>`;

export const dish = ({ art }: Meal): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${art}</svg>`;

/** A postcard with the player's photo, which the gallery puts in; or one's back, still to be written. */
export function postcard(landmark: Landmark, seen: boolean, large = false): string {
  const { id, nameJa } = landmark;
  const design = hash(id) % 4;
  const own = `<small>${escape(reading(nameOf(landmark)))}</small>`;
  const japanese = (share: number, most: number, of?: 'cqh'): string =>
    `<span lang="ja" style="${fitted(nameJa, share, most, of)}">${escape(nameJa)}</span>`;
  if (!seen) return `<div class="postcard blank"><p>${japanese(50, large ? 36 : 19)}${own}</p><i></i></div>`;
  // the name runs down the side of the third design
  const words = design === 2 ? japanese(80, large ? 34 : 18, 'cqh') : japanese(60, large ? 40 : 22);
  return `<div class="postcard" data-design="${design}" style="${inks(id)}"><i data-photo="${escape(id)}"></i><p>${words}${own}</p></div>`;
}

/** A card ticket of one of the station's lines, punched once its gates have been used. */
export function ticket(station: Station, { line, code }: StationStop, { in: entered, out }: Passes): string {
  const { nameJa } = station;
  const used = entered + out > 0;
  const times = used
    ? `<span>${t(['入', 'In', '進'])}<b>${entered}</b></span><span>${t(['出', 'Out', '出'])}<b>${out}</b></span>`
    : `<span>${t(['未使用', 'Not used', '未使用'])}</span>`;
  return `<div class="ticket${used ? '' : ' blank'}" data-design="${hash(nameJa) % 3}" style="--c:${ink(line)}">
    <div class="face">
      <small lang="ja">${escape(line.nameJa)} ${escape(code)}</small>
      <b lang="ja" style="${fitted(nameJa, 64, 31)}">${escape(nameJa)}</b>
      <em>${escape(reading(nameOf(station)))}</em>
      <svg viewBox="0 0 40 42" width="40" height="40" fill="currentColor" aria-hidden="true">${MOTIFS[KNOWN_FOR[nameJa] ?? 'towers']}</svg>
    </div>
    <p>${times}</p>
  </div>`;
}

/** The label of a matchbox: the dish eaten most there, and how often each was. */
export function matchbox({ site, address, area, meals }: Restaurant, { visits, meals: eaten }: Patronage): string {
  const key = site.name + address;
  const ate = meals.filter(({ id }) => eaten[id]).sort((a, b) => eaten[b.id] - eaten[a.id]);
  const counts =
    ate.map((meal) => `<span>${dish(meal)}${eaten[meal.id]}</span>`).join('') ||
    `<small>${t(['まだ何も食べていません', 'Nothing eaten yet', '還沒吃過'])}</small>`;
  return `<div class="matchbox${visits ? '' : ' blank'}" data-design="${hash(key) % 4}" style="${inks(key)}">
    ${RAYS}
    <b lang="ja" style="${fitted(site.name, 76, 21)}">${escape(site.name)}</b>
    <small>${escape(t(nameOf(area)))}</small>
    <i>${dish(ate[0] ?? meals[hash(key) % meals.length])}</i>
    <p>${visits ? counts : ''}</p>
    ${visits ? `<em>${visits}<u>${t(['回', '×', '次'])}</u></em>` : ''}
  </div>`;
}

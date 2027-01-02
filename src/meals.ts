/** What the restaurants serve, and how the ticket machine pictures it. Prices are yen with tax. */
import type { Words } from './language';

export interface Meal {
  /** Also names its model in stores.glb: `dish_<id>`. */
  id: string;
  names: Words;
  price: number;
  /** What a 48 x 48 picture of it has in it, as SVG. */
  art: string;
}

const pork = (x: number, y: number): string =>
  `<ellipse cx="${x}" cy="${y}" rx="5.500" ry="3" fill="#e2a184"/><ellipse cx="${x}" cy="${y}" rx="2.600" ry="1.300" fill="#f6dccb"/>`;
const egg = (x: number, y: number): string =>
  `<ellipse cx="${x}" cy="${y}" rx="4" ry="2.700" fill="#fff"/><circle cx="${x}" cy="${y}" r="1.900" fill="#f2a01f"/>`;
const leek = (x: number, y: number): string =>
  `<g fill="#6fae3d"><circle cx="${x}" cy="${y}" r="1.200"/><circle cx="${x + 3}" cy="${y + 1}" r="1.200"/><circle cx="${x + 1}" cy="${y + 2}" r="1.200"/></g>`;
const SEAWEED = '<path d="M31 9l8 2-2 10-8-2z" fill="#22352a"/>';
const BEEF =
  '<path d="M9 21q3-7 9-5 5-5 10-1 8-2 11 5-6 5-15 5-10 0-15-4z" fill="#8a4f28"/><path d="M13 20q5-3 9 0m3-2q5-2 9 2" stroke="#c98d56" stroke-width="1.600" fill="none"/>';
const MORE_BEEF =
  '<path d="M12 16q12-9 24 0-4 4-12 4t-12-4z" fill="#8a4f28"/><path d="M17 15q7-4 13 0" stroke="#c98d56" stroke-width="1.600" fill="none"/>';

const bowl = (colour: string, filled: string, ...toppings: string[]): string =>
  `<ellipse cx="24" cy="21" rx="20" ry="8" fill="${colour}"/><path d="M4 21q1 20 13 22h14q12-2 13-22z" fill="${colour}"/><ellipse cx="24" cy="21" rx="17.500" ry="6.200" fill="${filled}"/>${toppings.join('')}`;
const beefBowl = (...toppings: string[]): string => bowl('#1f2f5e', '#f7f2e6', BEEF, ...toppings);

const dumpling = (x: number): string =>
  `<path d="M${x - 5} 31q1-12 9-11 6 1 5 11z" fill="#e9c98f"/><path d="M${x - 5} 31h14l-2-4h-9z" fill="#b8783a"/>`;

export const RAMEN: readonly Meal[] = [
  {
    id: 'shoyu',
    names: ['醤油ラーメン', 'Soy sauce ramen', '醬油拉麵'],
    price: 980,
    art: bowl('#b8261c', '#c9803a', SEAWEED, pork(15, 20), egg(27, 23), leek(20, 17)),
  },
  {
    id: 'miso',
    names: ['味噌ラーメン', 'Miso ramen', '味噌拉麵'],
    price: 1080,
    art: bowl('#2a2c30', '#d79a45', pork(16, 20), '<circle cx="28" cy="20" r="4" fill="#f4d35e"/>', leek(21, 23)),
  },
  {
    id: 'tonkotsu',
    names: ['豚骨ラーメン', 'Pork bone ramen', '豚骨拉麵'],
    price: 1020,
    art: bowl('#1f3f6e', '#efe0bd', SEAWEED, pork(16, 21), pork(23, 19), leek(27, 23)),
  },
  {
    id: 'tsukemen',
    names: ['つけ麺', 'Dipping noodles', '沾麵'],
    price: 1100,
    art: '<ellipse cx="17" cy="19" rx="15" ry="6" fill="#2a2c30"/><path d="M2 19q1 15 10 17h10q9-2 10-17z" fill="#2a2c30"/><path d="M5 19q4-9 12-8t12 7q-4 5-12 5-9 0-12-4z" fill="#f1d58a"/><path d="M8 18q6-5 10-2t8 1" stroke="#d3b05c" stroke-width="1.500" fill="none"/><ellipse cx="37" cy="31" rx="10" ry="4" fill="#b8261c"/><path d="M27 31q1 11 7 12h6q6-1 7-12z" fill="#b8261c"/><ellipse cx="37" cy="31" rx="8" ry="2.800" fill="#8a4f28"/>',
  },
  {
    id: 'gyoza',
    names: ['餃子', 'Pan-fried dumplings', '煎餃'],
    price: 420,
    art: `<ellipse cx="24" cy="32" rx="22" ry="8" fill="#f4f1ea"/><ellipse cx="24" cy="31" rx="17" ry="5" fill="#dcd6c8"/>${[10, 18, 26, 34].map(dumpling).join('')}`,
  },
  {
    id: 'ajitama',
    names: ['味玉', 'Seasoned egg', '溏心蛋'],
    price: 150,
    art: '<ellipse cx="24" cy="27" rx="19" ry="14" fill="#d9a468"/><ellipse cx="24" cy="27" rx="15" ry="11" fill="#fff"/><circle cx="24" cy="27" r="7" fill="#f2a01f"/>',
  },
];

export const BEEF_BOWLS: readonly Meal[] = [
  { id: 'gyudon', names: ['牛丼 並', 'Regular beef bowl', '牛丼 中碗'], price: 498, art: beefBowl() },
  { id: 'gyudon_large', names: ['牛丼 大盛', 'Large beef bowl', '牛丼 大碗'], price: 698, art: beefBowl(MORE_BEEF) },
  {
    id: 'negitama',
    names: ['ねぎ玉牛丼', 'Leek and egg beef bowl', '蔥花生蛋牛丼'],
    price: 648,
    art: beefBowl(leek(15, 17), leek(29, 17), leek(21, 21), '<circle cx="24" cy="17" r="4" fill="#f6a41e"/>'),
  },
  {
    id: 'curry',
    names: ['カレー', 'Curry and rice', '咖哩飯'],
    price: 580,
    art: '<ellipse cx="24" cy="29" rx="22" ry="12" fill="#f4f1ea"/><ellipse cx="27" cy="28" rx="16" ry="8" fill="#7a461c"/><path d="M7 28q2-11 12-10 9 1 7 9-2 8-10 8-8 0-9-7z" fill="#fff"/><g fill="#e87a28"><rect x="30" y="24" width="4" height="3"/><rect x="34" y="29" width="4" height="3"/></g><rect x="28" y="30" width="4" height="3" fill="#d8b05c"/>',
  },
];

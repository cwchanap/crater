/**
 * The names of the city's places, streets, stations and trains in the three languages (docs/languages.md). world.json has them in
 * Japanese and English. The Chinese follows from the Japanese, which shares its characters, by data/names.zh.json.
 */
import chinese from '../data/names.zh.json';
import type { Words } from './language';

const { names, phrases } = chinese as unknown as { names: Record<string, string>; phrases: [string, string][] };
/** The Japanese forms of characters, each followed by its Traditional Chinese one. */
const characters = new Map([...chinese.characters.matchAll(/(.)(.)/gu)].map(([, from, to]) => [from, to]));

/** Kana, which no Chinese name has. */
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
/** As in 霞が関 and 四ツ谷, which are 霞關 and 四谷. */
const LINKING = /(?<=\p{Script=Han})[がケヶツ](?=\p{Script=Han})/gu;

/** `name` in Traditional Chinese. Null if it would still have kana in it: then it needs a line in data/names.zh.json. */
export function inChinese(name: string): string | null {
  if (names[name]) return names[name];
  const said = phrases
    .reduce((text, [from, to]) => text.replaceAll(from, to), name)
    .replace(/(.)々/gu, '$1$1')
    .replace(LINKING, '');
  return KANA.test(said) ? null : [...said].map((character) => characters.get(character) ?? character).join('');
}

/** What something in the city is called. */
export const nameOf = ({ name, nameJa }: { readonly name: string; readonly nameJa: string }): Words => [
  nameJa,
  name,
  inChinese(nameJa) ?? name,
];

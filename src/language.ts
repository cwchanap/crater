/**
 * The language of the screens (docs/languages.md). Every text is written in all three right where it is used, as `Words`, and `t`
 * picks the player's. So `t` is to be called when something is drawn, never while a module loads: the language can change later.
 */
import { make } from './dom';

/** The same words in Japanese, in English and in Traditional Chinese. */
export type Words = readonly [japanese: string, english: string, chinese: string];

/** As in `Words`. */
const LANGUAGES = ['ja', 'en', 'zh-Hant'] as const;
export type Language = (typeof LANGUAGES)[number];

const KEY = 'crater.language';

let current: Language = 'en';
const changed = new Set<() => void>();

export const language = (): Language => current;

/** The words in the player's language. */
export const t = (words: Words): string => words[LANGUAGES.indexOf(current)];

/** What goes under a name that is written as it is in Tokyo: the same in the player's language, or nothing if that says no more. */
export const reading = (name: Words): string => (current === 'ja' || t(name) === name[0] ? '' : t(name));

/** The same as the two lines of a sign. */
export const signed = (name: Words): readonly [name: string, reading: string] => [name[0], reading(name)];

/** A name on a screen: as it is written in Tokyo, and its `reading`. */
export function named(name: Words, tag: 'span' | 'b' = 'span'): HTMLElement[] {
  const own = reading(name);
  return [make(tag, { lang: 'ja' }, name[0]), ...(own ? [make('small', {}, own)] : [])];
}

/** Calls `draw` whenever the language changes: for what is on the screen then and is not drawn again by itself. */
export function onLanguage(draw: () => void): void {
  changed.add(draw);
}

/**
 * Writes the words that `root` has as `ja|en|zh`, like index.html: an element's own, and those that are its label. Also for what
 * is made once and may come back to the screen in another language.
 */
export function relabel(root: ParentNode = document): void {
  const words = (text: string): string => t(text.split('|') as unknown as Words);
  for (const node of root.querySelectorAll<HTMLElement>('[data-text]')) node.textContent = words(node.dataset.text!);
  for (const node of root.querySelectorAll<HTMLElement>('[data-label]')) node.setAttribute('aria-label', words(node.dataset.label!));
}

/** The words of `node` or of its label, for `relabel`. */
export function worded<T extends HTMLElement>(node: T, as: 'text' | 'label', words: Words): T {
  node.dataset[as] = words.join('|');
  return node;
}

function speak(language: Language): void {
  current = language;
  document.documentElement.lang = language;
  relabel();
  for (const button of document.querySelectorAll<HTMLElement>('.languages button'))
    button.setAttribute('aria-pressed', String(button.lang === language));
  for (const draw of changed) draw();
}

/** The first of the browser's languages that the game has: any Chinese is nearer to Traditional Chinese than to English. */
export function preferred(wanted: readonly string[]): Language {
  for (const tag of wanted) {
    const found = LANGUAGES.find((language) => tag.toLowerCase().split('-')[0] === language.split('-')[0]);
    if (found) return found;
  }
  return 'en';
}

/** Puts the page into the language picked on an earlier visit, or else the browser's, and minds the buttons that pick one. */
export function startLanguage(storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage): void {
  let kept: string | null = null;
  try {
    kept = storage().getItem(KEY);
  } catch {
    /* private window or sandbox: it lasts as long as the page */
  }
  for (const button of document.querySelectorAll<HTMLElement>('.languages button')) {
    button.addEventListener('click', () => {
      speak(button.lang as Language);
      try {
        storage().setItem(KEY, current);
      } catch {
        /* as above */
      }
    });
  }
  speak(LANGUAGES.find((language) => language === kept) ?? preferred(navigator.languages));
}

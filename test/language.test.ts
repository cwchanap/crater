// @vitest-environment happy-dom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { inChinese, nameOf } from '../src/cityNames';
import { element } from '../src/dom';
import { language, named, onLanguage, preferred, reading, signed, startLanguage, t, type Words } from '../src/language';
import { pageBody } from './canvas.fixture';

const PLACE: Words = ['渋谷', 'Shibuya', '澀谷'];

describe('the language', () => {
  let kept: Map<string, string>;
  const storage = () => ({
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  const press = (words: string): void =>
    [...document.querySelectorAll<HTMLElement>('.languages button')].find((b) => b.textContent === words)!.click();
  const pressed = (): string[] => [...document.querySelectorAll('.languages [aria-pressed=true]')].map((b) => b.textContent!);

  beforeEach(() => {
    kept = new Map();
    document.body.innerHTML = pageBody();
  });

  it('is the first of the browser’s that the game has, or else English', () => {
    expect(['ja-JP', 'zh-TW', 'zh-HK', 'zh', 'en-GB'].map((tag) => preferred([tag]))).toEqual([
      'ja',
      'zh-Hant',
      'zh-Hant',
      'zh-Hant',
      'en',
    ]);
    expect(preferred(['fr-FR', 'ja', 'en'])).toBe('ja');
    expect([preferred(['fr']), preferred([])]).toEqual(['en', 'en']);
  });

  it('changes the page at once, and is kept for the next visit', () => {
    startLanguage(storage);
    expect([language(), t(PLACE), document.documentElement.lang]).toEqual(['en', 'Shibuya', 'en']);
    const drawn = vi.fn();
    onLanguage(drawn);
    press('繁體中文');
    expect([language(), t(PLACE), document.documentElement.lang, drawn.mock.calls.length]).toEqual(['zh-Hant', '澀谷', 'zh-Hant', 1]);
    // on the title and in the settings alike
    expect(pressed()).toEqual(['繁體中文', '繁體中文']);
    expect(element('language-label').textContent).toBe('語言');
    expect(element('settings-close').getAttribute('aria-label')).toBe(
      t(element('settings-close').dataset.label!.split('|') as unknown as Words),
    );
    document.body.innerHTML = pageBody();
    startLanguage(storage);
    expect([language(), element('language-label').textContent]).toEqual(['zh-Hant', '語言']);
    press('日本語');
    expect(element('language-label').textContent).toBe('言語');
  });

  it('lasts as long as the page where nothing can be kept, and is not what the game does not have', () => {
    startLanguage(() => {
      throw new Error('not allowed');
    });
    press('日本語');
    expect(language()).toBe('ja');
    kept.set('crater.language', 'tlh');
    startLanguage(storage);
    expect(language()).toBe('en');
  });

  it('has the reading of a name under it, unless that says no more', () => {
    startLanguage(storage);
    expect([reading(PLACE), signed(PLACE)]).toEqual(['Shibuya', ['渋谷', 'Shibuya']]);
    expect(named(PLACE).map((node) => node.outerHTML)).toEqual(['<span lang="ja">渋谷</span>', '<small>Shibuya</small>']);
    press('日本語');
    expect([reading(PLACE), named(PLACE).length]).toEqual(['', 1]);
    press('繁體中文');
    expect([reading(PLACE), reading(['新宿', 'Shinjuku', '新宿'])]).toEqual(['澀谷', '']);
  });

  it('has all of index.html in three', () => {
    const texts = [...document.querySelectorAll<HTMLElement>('[data-text], [data-label]')].flatMap(({ dataset }) => [
      dataset.text,
      dataset.label,
    ]);
    const written = texts.filter((text) => text !== undefined);
    expect(written.length).toBeGreaterThan(50);
    for (const text of written) expect(text.split('|'), text).toHaveLength(3);
  });
});

describe('the names of the city', () => {
  it('are in Chinese characters, without the kana between them', () => {
    expect(['渋谷', '霞ケ関', '四ツ谷', '代々木'].map(inChinese)).toEqual(['澀谷', '霞關', '四谷', '代代木']);
    expect(nameOf({ name: 'Shibuya', nameJa: '渋谷' })).toEqual(PLACE);
    expect(['遥', '酢', '親疎通り', '氷川坂', '弁天堂'].map(inChinese)).toEqual(['遙', '醋', '親疏通', '冰川坂', '辯天堂']);
    // right in Chinese already
    expect(inChinese('秘峰煙才')).toBe('秘峰煙才');
  });

  it('stay in English where there is no Chinese one', () => {
    expect(inChinese('ふしぎ')).toBeNull();
    expect(nameOf({ name: 'Wonder', nameJa: 'ふしぎ' })).toEqual(['ふしぎ', 'Wonder', 'Wonder']);
  });

  /** Every `nameJa` in a file, however deep, every street, whose `name` is Japanese, and every gate of a station, whose `ja` is. */
  const collect = (value: unknown, into: Set<string>): void => {
    if (!value || typeof value !== 'object') return;
    const { nameJa, streets, gates } = value as { nameJa?: unknown; streets?: unknown; gates?: unknown };
    if (typeof nameJa === 'string') into.add(nameJa);
    if (Array.isArray(streets)) for (const { name } of streets as { name: string }[]) into.add(name);
    if (Array.isArray(gates)) for (const { ja } of gates as { ja: string }[]) into.add(ja);
    for (const part of Object.values(value)) collect(part, into);
  };
  const lacking = (files: string[]): string[] => {
    const found = new Set<string>();
    for (const file of files) collect(JSON.parse(readFileSync(file, 'utf8')), found);
    expect(found.size).toBeGreaterThan(10);
    return [...found].filter((name) => inChinese(name) === null);
  };

  it('are all there for what the repository has: a missing one needs a line in data/names.zh.json', () => {
    const files = readdirSync('data', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.json'));
    expect(lacking(files.map((file) => `data/${file}`))).toEqual([]);
  });

  describe.runIf(existsSync('public/world/world.json'))('as it is built', () => {
    let missing: string[];
    beforeAll(() => void (missing = lacking(['public/world/world.json', 'public/world/railway.json'])));
    it('are all there too', () => expect(missing).toEqual([]));
  });
});

import { describe, expect, it } from 'vitest';
import { layoutHorizontal, layoutVertical, verticalTokens, type Measure } from '../src/signLayout';

// full-width glyphs are 1 em, latin roughly half
const measure: Measure = (text) => [...text].reduce((s, c) => s + (c.charCodeAt(0) < 0x250 ? 0.55 : 1), 0);
const texts = (name: string): string[] => verticalTokens(name, measure).map((t) => t.text);

describe('vertical tokens', () => {
  it('gives each CJK character its own row', () => {
    expect(texts('居酒屋')).toEqual(['居', '酒', '屋']);
    expect(verticalTokens('居酒屋', measure).every((t) => !t.rotate)).toBe(true);
  });

  it('keeps latin words together and turns them', () => {
    const tokens = verticalTokens('BAR 新宿', measure);
    expect(tokens.map((t) => t.text)).toEqual(['BAR', '', '新', '宿']);
    expect(tokens[0].rotate).toBe(true);
    expect(tokens[2].rotate).toBe(false);
  });

  it('turns the long vowel mark so it reads vertically', () => {
    const mark = verticalTokens('ラーメン', measure)[1];
    expect(mark).toMatchObject({ text: 'ー', rotate: true });
  });

  it('leaves short numbers upright', () => {
    expect(verticalTokens('24時間', measure)[0]).toMatchObject({ text: '24', rotate: false });
  });
});

describe('vertical layout', () => {
  const inside = (name: string, w: number, h: number): void => {
    const layout = layoutVertical(name, w, h, measure);
    expect(layout.items.length).toBeGreaterThan(0);
    for (const item of layout.items) {
      expect(item.x).toBeGreaterThan(0);
      expect(item.x).toBeLessThan(w);
      expect(item.y - layout.fontPx / 2).toBeGreaterThanOrEqual(-1);
      expect(item.y + layout.fontPx / 2).toBeLessThanOrEqual(h + 1);
    }
  };

  it('stacks top to bottom within the board', () => {
    const layout = layoutVertical('歌舞伎町', 60, 300, measure);
    const ys = layout.items.map((i) => i.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    inside('歌舞伎町', 60, 300);
  });

  it('breaks a long name into two columns read right to left', () => {
    const layout = layoutVertical('地鶏焼とりや新宿西口本店', 100, 200, measure);
    const columns = [...new Set(layout.items.filter((i) => Math.abs(i.x - 50) > 10).map((i) => Math.sign(i.x - 50)))];
    expect(columns).toEqual([1, -1]);
    inside('地鶏焼とりや新宿西口本店', 100, 200);
  });

  it('keeps a name in one column where two would not letter it much larger', () => {
    const { items } = layoutVertical('歌舞伎町', 100, 186, measure);
    expect(items.map((item) => item.x)).toEqual([50, 50, 50, 50]);
  });

  it('sets small kana up and to the right of their place in a column', () => {
    const { items, fontPx } = layoutVertical('しゅ', 60, 200, measure);
    const [full, small] = items;
    expect(small.x).toBeGreaterThan(full.x);
    expect(small.y - full.y).toBeLessThan(fontPx);
  });

  it('fits whatever it is given', () => {
    inside('A', 40, 200);
    inside('カラオケ館 Karaoke Kan 新宿歌舞伎町本店', 40, 200);
  });
});

describe('horizontal layout', () => {
  it('centres a short name on one line at a comfortable size', () => {
    const layout = layoutHorizontal('松屋', 400, 100, measure);
    expect(layout.items).toHaveLength(1);
    expect(layout.items[0]).toMatchObject({ x: 200, y: 50, squeeze: 1 });
    expect(layout.fontPx).toBeCloseTo(72);
  });

  it('wraps at a space when one line would be tiny', () => {
    const layout = layoutHorizontal('地鶏焼とりや 新宿本店', 250, 120, measure);
    expect(layout.items.map((i) => i.text)).toEqual(['地鶏焼とりや', '新宿本店']);
  });

  it('wraps a long name at the space nearest its middle', () => {
    const { items } = layoutHorizontal('ああ いい うう ええ', 200, 100, measure);
    expect(items.map((item) => item.text)).toEqual(['ああ いい', 'うう ええ']);
  });

  it('leaves a name on one line where two would not letter it much larger', () => {
    const name = 'ああああああああああああ い';
    expect(layoutHorizontal(name, 200, 100, measure).items.map((item) => item.text)).toEqual([name]);
  });

  it('never overflows the board', () => {
    for (const name of ['ミニインドレストランアンドバー新宿西口店', 'Supercalifragilisticexpialidocious']) {
      const layout = layoutHorizontal(name, 200, 50, measure);
      for (const item of layout.items) expect(measure(item.text) * layout.fontPx * item.squeeze).toBeLessThanOrEqual(200.01);
    }
  });
});

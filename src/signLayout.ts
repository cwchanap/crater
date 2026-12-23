/** Pure text layout for sign boards. Sizes are in atlas pixels; `measure` returns advance widths in em. */

export type Measure = (text: string) => number;

export interface Placed {
  text: string;
  /** Centre of the run. */
  x: number;
  y: number;
  /** Rotated a quarter turn clockwise, for latin runs and dashes in vertical text. */
  rotate: boolean;
  /** Horizontal squeeze (<1) used when a run would otherwise overflow. */
  squeeze: number;
}

export interface Layout {
  fontPx: number;
  items: Placed[];
}

export interface Token {
  text: string;
  rotate: boolean;
  /** Height taken in the column, in em. */
  advance: number;
  /** Small kana and punctuation sit up and to the right of the cell centre. */
  nudge: boolean;
}

// marks that are drawn along the line of writing, so they turn with it
const TURNED = new Set([...'ー〜～–—―‐-…（）()「」『』【】〔〕［］[]｛｝{}〈〉《》<>＜＞=＝:：;；~']);
const SMALL = new Set([...'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ、。，．']);
const isAsciiLike = (c: string): boolean => {
  const code = c.codePointAt(0) ?? 0;
  return (code >= 0x21 && code <= 0x24f) || (code >= 0x2018 && code <= 0x201f);
};

/** Splits a name into column cells: CJK one per cell, latin words as one turned run. */
export function verticalTokens(text: string, measure: Measure): Token[] {
  const tokens: Token[] = [];
  const chars = [...text.trim()];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (/\s/.test(c)) {
      tokens.push({ text: '', rotate: false, advance: 0.35, nudge: false });
    } else if (TURNED.has(c)) {
      tokens.push({ text: c, rotate: true, advance: 1, nudge: false });
    } else if (isAsciiLike(c)) {
      let run = c;
      while (i + 1 < chars.length && /[^\s]/.test(chars[i + 1]) && isAsciiLike(chars[i + 1])) run += chars[++i];
      // one or two digits read better upright, as on real shop signs
      if (/^\d{1,2}$/.test(run) || run.length === 1) tokens.push({ text: run, rotate: false, advance: 1, nudge: false });
      else tokens.push({ text: run, rotate: true, advance: measure(run) + 0.1, nudge: false });
    } else {
      tokens.push({ text: c, rotate: false, advance: 1.02, nudge: SMALL.has(c) });
    }
  }
  return tokens;
}

function column(tokens: Token[], x: number, height: number, width: number, maxFont: number): Layout {
  const total = tokens.reduce((s, t) => s + t.advance, 0);
  const fontPx = Math.min(maxFont, height / total);
  let y = (height - total * fontPx) / 2;
  const items: Placed[] = [];
  for (const t of tokens) {
    const h = t.advance * fontPx;
    if (t.text) {
      const nudge = t.nudge ? fontPx * 0.12 : 0;
      const squeeze = t.rotate ? 1 : Math.min(1, width / (Math.max(1, t.text.length * 0.6) * fontPx));
      items.push({ text: t.text, x: x + nudge, y: y + h / 2 - nudge, rotate: t.rotate, squeeze });
    }
    y += h;
  }
  return { fontPx, items };
}

export function layoutVertical(text: string, width: number, height: number, measure: Measure): Layout {
  const tokens = verticalTokens(text, measure);
  const padX = width * 0.1;
  const padY = Math.min(height * 0.05, width * 0.25);
  const usable = height - padY * 2;
  const maxFont = width - padX * 2;
  const offset = (l: Layout): Layout => ({ fontPx: l.fontPx, items: l.items.map((i) => ({ ...i, y: i.y + padY })) });
  const single = column(tokens, width / 2, usable, width, maxFont);
  if (single.fontPx >= maxFont * 0.55 || tokens.length < 4) return offset(single);

  // two columns, read right to left, split at the space nearest the middle if there is one
  const middle = Math.ceil(tokens.length / 2);
  const spaces = tokens.map((t, i) => (t.text ? -1 : i)).filter((i) => i > 0);
  const split = spaces.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? middle;
  const colWidth = (width - padX) / 2;
  const right = column(tokens.slice(0, split), width - padX / 2 - colWidth / 2, usable, colWidth, colWidth * 0.95);
  const left = column(tokens.slice(split), padX / 2 + colWidth / 2, usable, colWidth, colWidth * 0.95);
  const fontPx = Math.min(right.fontPx, left.fontPx);
  return fontPx > single.fontPx * 1.1 ? offset({ fontPx, items: [...right.items, ...left.items] }) : offset(single);
}

function splitLines(text: string): [string, string] | null {
  const chars = [...text];
  if (chars.length < 4) return null;
  const middle = chars.length / 2;
  const breaks = chars.map((c, i) => (/[\s・･\/／|｜]/.test(c) ? i : -1)).filter((i) => i > 0 && i < chars.length - 1);
  if (breaks.length) {
    const at = breaks.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
    return [
      chars.slice(0, at).join('').trim(),
      chars
        .slice(at + 1)
        .join('')
        .trim(),
    ];
  }
  // latin words are not broken; CJK may break anywhere
  if (chars.every(isAsciiLike)) return null;
  const at = Math.ceil(middle);
  return [chars.slice(0, at).join('').trim(), chars.slice(at).join('').trim()];
}

export function layoutHorizontal(text: string, width: number, height: number, measure: Measure): Layout {
  const clean = text.trim();
  const padX = Math.min(width * 0.06, height * 0.4);
  const usable = width - padX * 2;
  const oneSize = Math.min(height * 0.72, usable / Math.max(measure(clean), 0.1));
  const lines = splitLines(clean);
  if (lines && oneSize < height * 0.42) {
    const [a, b] = lines;
    const size = Math.min(height * 0.42, usable / Math.max(measure(a), measure(b), 0.1));
    if (size > oneSize * 1.15) {
      return {
        fontPx: size,
        items: [
          { text: a, x: width / 2, y: height * 0.29, rotate: false, squeeze: 1 },
          { text: b, x: width / 2, y: height * 0.73, rotate: false, squeeze: 1 },
        ],
      };
    }
  }
  // condense long names a little before shrinking them into illegibility
  const fontPx = Math.min(height * 0.72, Math.max(oneSize, Math.min(height * 0.4, oneSize / 0.7)));
  const squeeze = Math.min(1, usable / Math.max(measure(clean) * fontPx, 0.1));
  return { fontPx, items: [{ text: clean, x: width / 2, y: height / 2, rotate: false, squeeze }] };
}

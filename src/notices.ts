/** The two lines the game has for the player: what E does here, and what has just happened. */
import { element, make } from './dom';
import { onPress } from './input';

/** The same words in Japanese and in English. */
export type Words = readonly [japanese: string, english: string];

/** ms a line about what happened stays up. */
const TOLD = 3500;

export const yen = (amount: number): string => `¥${amount.toLocaleString('en-US')}`;

export function say(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export class Notices {
  private readonly button = element('use');
  private readonly toast = element('toast');
  private hush = 0;

  /** `use` is what a press on the prompt does, like E. */
  constructor(use: () => void) {
    onPress(this.button, use);
  }

  /** Shows what E does here, or that it does nothing. */
  offer(words: Words | null): void {
    this.button.hidden = !words;
    if (!words) return;
    say(element('use-ja'), words[0]);
    say(element('use-en'), words[1]);
  }

  /** Whether what happened last is still up. */
  get telling(): boolean {
    return this.toast.classList.contains('shown');
  }

  tell([japanese, english]: Words): void {
    clearTimeout(this.hush);
    this.toast.replaceChildren(make('span', { lang: 'ja' }, japanese), make('small', {}, english));
    this.toast.classList.add('shown');
    this.hush = window.setTimeout(() => this.toast.classList.remove('shown'), TOLD);
  }
}

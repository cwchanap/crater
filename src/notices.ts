/** The two lines the game has for the player: what E does here, and what has just happened. */
import { element } from './dom';
import { onPress } from './input';
import { t, worded, type Words } from './language';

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
    if (words) say(element('use-words'), t(words));
  }

  /** Whether what happened last is still up. */
  get telling(): boolean {
    return this.toast.classList.contains('shown');
  }

  tell(words: Words): void {
    clearTimeout(this.hush);
    // marked, so that it changes with the language while it is up
    worded(this.toast, 'text', words).textContent = t(words);
    this.toast.classList.add('shown');
    this.hush = window.setTimeout(() => this.toast.classList.remove('shown'), TOLD);
  }
}

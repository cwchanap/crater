/** The best results of the phone's games, kept in localStorage where that is allowed. */
import type { MiniGame } from './miniGame';

type Kept = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'crater.games';

export class Records {
  private best: Record<string, number>;

  constructor(private readonly storage: () => Kept = () => localStorage) {
    this.best = this.load();
  }

  /** The best of a game, or of one choice where each has its own. */
  get(game: MiniGame, choice?: number): number | undefined {
    const { id, record } = game;
    if (!record.each) return this.best[id];
    if (choice !== undefined) return this.best[`${id}.${choice}`];
    const all = Object.keys(this.best).filter((key) => key.startsWith(`${id}.`));
    if (!all.length) return undefined;
    return (record.lower ? Math.min : Math.max)(...all.map((key) => this.best[key]));
  }

  /** Whether it is the best so far. Nothing at all is no record. */
  keep(game: MiniGame, choice: number, score: number): boolean {
    const { id, record } = game;
    // another tab may have kept some since
    this.best = { ...this.best, ...this.load() };
    const before = this.get(game, choice);
    if (!score || (before !== undefined && (record.lower ? score >= before : score <= before))) return false;
    this.best[record.each ? `${id}.${choice}` : id] = score;
    try {
      this.storage().setItem(KEY, JSON.stringify(this.best));
    } catch {
      // then only until the page is left
    }
    return true;
  }

  private load(): Record<string, number> {
    try {
      return JSON.parse(this.storage().getItem(KEY) ?? 'null') ?? {};
    } catch {
      // not allowed, or not ours: start anew
      return {};
    }
  }
}

/** The page round a game, without the Games app: what the game tells it is kept to look at. */
import { vi } from 'vitest';
import type { MiniGame, Play, Result, Stage, Stat } from '../src/games/miniGame';
import { mulberry32 } from '../src/math';
import { relabel, type Words } from '../src/language';

export interface Playing {
  play: Play;
  field: HTMLElement;
  controls: HTMLElement;
  /** The figures over the board by their labels. */
  stats: Record<string, string>;
  told: string[];
  results: Result[];
  /** What it told the page that the player had come to. */
  sounds: string[];
  scores: number[];
  /** Lets so many ms go by, in frames. */
  run(ms: number): void;
  keys(...codes: string[]): void;
  /** Presses one of the game's buttons. */
  press(label: string): void;
}

/** Starts a game on its own, with the same luck for the same seed until vi.restoreAllMocks(). */
export function playing(game: MiniGame, choice = 0, seed = 1): Playing {
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed));
  const it: Playing = {
    play: {},
    field: document.createElement('div'),
    controls: document.createElement('div'),
    stats: {},
    told: [],
    results: [],
    sounds: [],
    scores: [],
    run(ms) {
      for (let left = ms; left > 0; left -= 20) it.play.frame?.(Math.min(left, 20));
    },
    keys: (...codes) => codes.forEach((code) => it.play.key!(code, false)),
    press: (label) => [...it.controls.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === label)!.click(),
  };
  document.body.replaceChildren(it.field, it.controls);
  const stage: Stage = {
    field: it.field,
    sound: (cue) => void it.sounds.push(cue),
    controls: it.controls,
    stats: (...stats: Stat[]) => (it.stats = Object.fromEntries(stats.map(([label, value]) => [label[1], value]))),
    tell: (words: Words) => void it.told.push(words[1]),
    score: (score) => void it.scores.push(score),
    over: (result) => void it.results.push(result),
  };
  it.play = game.play(stage, choice);
  relabel(it.controls);
  return it;
}

type Point = readonly [x: number, y: number];
export const finger = (node: Element, type: 'down' | 'move' | 'up' | 'cancel', [clientX, clientY]: Point, pointerId = 1): void =>
  void node.dispatchEvent(new PointerEvent(`pointer${type}`, { clientX, clientY, pointerId, bubbles: true }));
/** A finger on `node` that goes from one point to the next and is lifted. */
export function drag(node: Element, ...points: Point[]): void {
  finger(node, 'down', points[0]);
  for (const point of points.slice(1)) finger(node, 'move', point);
  finger(node, 'up', points.at(-1)!);
}

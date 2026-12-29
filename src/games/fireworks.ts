/** Fireworks: sixty seconds, and every match goes up over the river. */
import { make } from '../dom';
import { fireworksCover, pieceImage, SHELLS } from './art';
import { MatchBoard } from './matchThree';
import { MatchView } from './matchView';
import type { MiniGame } from './miniGame';
import { NightSky } from './nightSky';

const SECONDS = 60;
/** Seconds that a line of four, and a longer one, give back. */
const BONUS = { four: 2, more: 4 };

export const fireworks: MiniGame = {
  id: 'fireworks',
  names: ['花火', 'Fireworks'],
  colour: '#26306e',
  cover: fireworksCover,
  pieces: SHELLS.map((shell) => shell.art),
  how: 'Sixty seconds over the river. Swap shells to line up three and send them up. Four win back 2 seconds, five win back 4, and a chain multiplies the points.',
  keys: 'Arrows to point, Enter and one to swap',
  record: { label: 'Best show', show: (best) => best.toLocaleString('en-US') },
  play(stage) {
    let left = SECONDS * 1000;
    let score = 0;
    let over = false;
    const sky = new NightSky(stage.field, () => stage.sound('burst'));
    const fuse = make('i');
    const board = new MatchBoard(7, 7, SHELLS.length, Math.random);
    const show = (): void =>
      stage.stats(['Seconds', String(Math.max(0, Math.ceil(left / 1000)))], ['Points', score.toLocaleString('en-US')]);
    const view = new MatchView(board, ({ kind }) => pieceImage(SHELLS[kind].art), {
      cleared: ({ gone, lines }, chain) => {
        score += gone.length * 10 * chain;
        stage.score(score);
        const extra = lines.reduce((sum, n) => sum + (n > 4 ? BONUS.more : n > 3 ? BONUS.four : 0), 0);
        left = Math.min(SECONDS * 1000, left + extra * 1000);
        if (extra) stage.tell([`＋${extra}秒`, `${extra} more seconds`]);
        else if (chain > 2) stage.tell(['たまや〜！', `Chain of ${chain}`]);
        const { at, piece } = gone[gone.length >> 1];
        stage.sound('whistle');
        sky.launch(piece.kind, Math.min(3, chain), gone.length, view.node, ((at % board.columns) + 0.5) / board.columns);
        show();
      },
    });
    const end = (): void => {
      over = true;
      view.stop();
      stage.over({
        won: true,
        words: ['花火大会 終了', 'The show is over'],
        line: `${score.toLocaleString('en-US')} points went up over the river.`,
      });
    };
    stage.field.classList.add('night');
    stage.field.append(make('div', { className: 'fuse' }, fuse), make('div', { className: 'fit river' }, view.node));
    show();
    return {
      frame(ms) {
        if (!over) {
          const before = Math.ceil(left / 1000);
          left -= ms;
          if (left > 0 && left <= 5000 && Math.ceil(left / 1000) < before) stage.sound('tick');
          fuse.style.width = `${Math.max(0, left / SECONDS / 10)}%`;
          show();
        }
        view.frame(ms);
        // a move that was made in time still counts
        if (!over && left <= 0 && !view.busy) end();
        sky.draw(ms, view.node);
      },
      key: (code, held) => view.key(code, held),
    };
  },
};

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
  names: ['花火', 'Fireworks', '煙火'],
  colour: '#26306e',
  cover: fireworksCover,
  pieces: SHELLS.map((shell) => shell.art),
  how: [
    '川の上で60秒の花火大会。花火玉を入れかえて3つ並べると打ち上がります。4つで2秒、5つで4秒もどり、連鎖で得点が何倍にもなります。',
    'Sixty seconds over the river. Swap shells to line up three and send them up. Four win back 2 seconds, five win back 4, and a chain multiplies the points.',
    '河面上的六十秒煙火大會。交換煙火球，三個連成一線就會升空。四個可加回2秒，五個加回4秒，連鎖會讓分數加倍。',
  ],
  keys: [
    '矢印キーで選び、Enterのあと矢印キーで入れかえ。',
    'Arrows to point, Enter and one to swap.',
    '方向鍵選擇，按Enter後再按方向鍵交換。',
  ],
  record: { label: ['最高得点', 'Best show', '最佳演出'], show: (best) => best.toLocaleString('en-US') },
  play(stage) {
    let left = SECONDS * 1000;
    let score = 0;
    let over = false;
    const sky = new NightSky(stage.field, () => stage.sound('burst'));
    const fuse = make('i');
    const board = new MatchBoard(7, 7, SHELLS.length, Math.random);
    const show = (): void =>
      stage.stats(
        [['残り秒数', 'Seconds', '秒數'], String(Math.max(0, Math.ceil(left / 1000)))],
        [['得点', 'Points', '分數'], score.toLocaleString('en-US')],
      );
    const view = new MatchView(board, ({ kind }) => pieceImage(SHELLS[kind].art), {
      cleared: ({ gone, lines }, chain) => {
        score += gone.length * 10 * chain;
        stage.score(score);
        const extra = lines.reduce((sum, n) => sum + (n > 4 ? BONUS.more : n > 3 ? BONUS.four : 0), 0);
        left = Math.min(SECONDS * 1000, left + extra * 1000);
        if (extra) stage.tell([`＋${extra}秒`, `${extra} more seconds`, `多了${extra}秒`]);
        else if (chain > 2) stage.tell(['たまや〜！', `Chain of ${chain}`, `${chain}連鎖！`]);
        const { at, piece } = gone[gone.length >> 1];
        stage.sound('whistle');
        sky.launch(piece.kind, Math.min(3, chain), gone.length, view.node, ((at % board.columns) + 0.5) / board.columns);
        show();
      },
    });
    const end = (): void => {
      const points = score.toLocaleString('en-US');
      over = true;
      view.stop();
      stage.over({
        won: true,
        words: ['花火大会 終了', 'The show is over', '煙火大會結束'],
        line: [`川の上に${points}点の花火が上がりました。`, `${points} points went up over the river.`, `河面上綻放了${points}分的煙火。`],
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

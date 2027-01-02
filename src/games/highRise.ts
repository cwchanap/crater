/** High-Rise: a crane lets down parts of a building. A floor that is full lights up and is handed over. */
import { make } from '../dom';
import { highRiseCover } from './art';
import { worded, type Words } from '../language';
import { canvasIn, count, onFinger, type MiniGame } from './miniGame';
import { Site } from './site';
import { drawSite } from './siteView';

/** What so many floors at once count for. */
const WORTH = [0, 1, 3, 6, 10];
const PER_SPEED = 10;

export const highRise: MiniGame = {
  id: 'highrise',
  names: ['高層ビル', 'High-Rise', '高樓大廈'],
  colour: '#8a3f1c',
  cover: highRiseCover,
  how: [
    'クレーンがビルの部品を次々に運んできます。回して積み、1階分をすき間なく埋めましょう。埋まった階は明かりがともって引き渡しです。2階まとめると3階分になります。',
    'The crane brings part after part of a building. Turn them and set them down to fill whole floors: a full one lights up and is handed over. Two at once count as three.',
    '起重機會不斷送來大樓的構件。旋轉並放好它們，把整層填滿：填滿的樓層會亮燈並交屋。一次完成兩層算三層。',
  ],
  keys: ['矢印キーで移動と回転、スペースキーで落とす。', 'Arrows to move and turn, Space to drop.', '方向鍵移動與旋轉，空白鍵放下。'],
  record: { label: ['最高記録（階）', 'Most floors', '最多樓層'], show: String },
  play(stage) {
    const site = new Site(Math.random);
    const canvas = canvasIn(stage.field);
    let floors = 0;
    let since = 0;
    /** ms that the part has stood on something, and that full floors still light up. */
    let resting = 0;
    let full: number[] = [];
    let lighting = 0;
    let over = false;
    const speed = () => Math.floor(floors / PER_SPEED);
    const show = (): void => stage.stats([['階数', 'Floors', '樓層'], String(floors)], [['速さ', 'Speed', '速度'], String(speed() + 1)]);
    const hang = (): void => {
      since = resting = 0;
      if (site.hang()) return;
      over = true;
      stage.over({
        won: false,
        words: ['もう積めません', 'No room left', '沒有空間了'],
        line: [`${floors}階分を引き渡しました。`, `${count(floors, 'floor')} handed over.`, `共交屋${floors}層。`],
      });
    };
    const land = (): void => {
      full = site.land();
      stage.sound('block');
      if (!full.length) return hang();
      site.light(full);
      stage.sound('floor');
      lighting = 380;
      floors += WORTH[full.length];
      stage.score(floors);
      if (full.length > 1) stage.tell([`${full.length}階まとめて！`, `${full.length} floors at once`, `一次完成${full.length}層！`]);
      show();
    };
    const ready = (): boolean => !over && !lighting;
    const act = {
      left: () => ready() && site.move(-1, 0) && (resting = 0),
      right: () => ready() && site.move(1, 0) && (resting = 0),
      turn: () => ready() && site.turn() && (resting = 0),
      down: () => ready() && site.move(0, 1) && (since = 0),
      drop: () => {
        if (!ready()) return;
        site.move(0, site.drop);
        land();
      },
    };

    const press = (label: Words, art: string, does: () => unknown): HTMLElement => {
      const node = worded(make('button', { type: 'button', innerHTML: `<svg viewBox="0 0 24 24">${art}</svg>` }), 'label', label);
      node.addEventListener('click', does);
      return node;
    };
    stage.controls.append(
      press(['左へ', 'Left', '向左'], '<path d="M15 5l-7 7 7 7"/>', act.left),
      press(['回す', 'Turn', '旋轉'], '<path d="M19 12a7 7 0 1 1-2.5-5.4M18 2.5V7h-4.5"/>', act.turn),
      press(['右へ', 'Right', '向右'], '<path d="M9 5l7 7-7 7"/>', act.right),
      press(['落とす', 'Drop', '放下'], '<path d="M12 3v12M6.5 10l5.5 5.5 5.5-5.5M5 20.5h14"/>', act.drop),
    );
    // a finger on the site: sideways moves the part, a tap turns it, a flick down drops it
    let slid = false;
    onFinger(canvas.node, {
      down: () => (slid = false),
      moved(x) {
        const step = 26;
        const steps = Math.trunc(x / step);
        for (let i = 0; i < Math.abs(steps); i++) (x < 0 ? act.left : act.right)();
        slid ||= steps !== 0;
        return [steps * step, 0];
      },
      lifted(x, y) {
        if (slid) return;
        if (y > 40 && y > Math.abs(x) * 1.5) act.drop();
        else if (Math.hypot(x, y) < 12) act.turn();
      },
    });
    show();
    const KEYS: Record<string, () => unknown> = {
      ArrowLeft: act.left,
      KeyA: act.left,
      ArrowRight: act.right,
      KeyD: act.right,
      ArrowUp: act.turn,
      KeyW: act.turn,
      ArrowDown: act.down,
      KeyS: act.down,
      Space: act.drop,
    };
    return {
      frame(ms) {
        if (lighting) {
          lighting = Math.max(0, lighting - ms);
          if (!lighting) {
            site.handOver(full);
            full = [];
            hang();
          }
        } else if (!over) {
          since += ms;
          if (site.fits(0, 1)) {
            if (since > 780 * 0.86 ** speed()) act.down();
          } else if ((resting += ms) > 450) land();
        }
        drawSite(canvas.begin(), site, ready(), full, lighting);
      },
      key(code, held) {
        const does = KEYS[code];
        // held down, a key moves the part on, but does not spin it or drop one after the other
        if (!held || (does !== act.turn && does !== act.drop)) does?.();
        return code in KEYS;
      },
    };
  },
};

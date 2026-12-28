/** High-Rise: a crane lets down parts of a building. A floor that is full lights up and is handed over. */
import { make } from '../dom';
import { highRiseCover } from './art';
import { canvasIn, type MiniGame } from './miniGame';
import { Site } from './site';
import { drawSite } from './siteView';

/** What so many floors at once count for. */
const WORTH = [0, 1, 3, 6, 10];
const PER_SPEED = 10;

export const highRise: MiniGame = {
  id: 'highrise',
  names: ['高層ビル', 'High-Rise'],
  colour: '#8a3f1c',
  cover: highRiseCover,
  how: 'The crane brings part after part of a building. Turn them and set them down to fill whole floors: a full one lights up and is handed over. Two at once count as three.',
  keys: 'Arrows to move and turn, Space to drop',
  record: { label: 'Most floors', show: String },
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
    const show = (): void => stage.stats(['Floors', String(floors)], ['Speed', String(speed() + 1)]);
    const hang = (): void => {
      since = resting = 0;
      if (site.hang()) return;
      over = true;
      stage.over({
        won: false,
        words: ['もう積めません', 'No room left'],
        line: `${floors} ${floors === 1 ? 'floor' : 'floors'} handed over.`,
        score: floors,
      });
    };
    const land = (): void => {
      full = site.land();
      if (!full.length) return hang();
      site.light(full);
      lighting = 380;
      floors += WORTH[full.length];
      if (full.length > 1) stage.tell([`${full.length}階まとめて！`, `${full.length} floors at once`]);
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

    const press = (label: string, art: string, does: () => unknown): HTMLElement => {
      const node = make('button', { type: 'button', ariaLabel: label, innerHTML: `<svg viewBox="0 0 24 24">${art}</svg>` });
      node.addEventListener('click', does);
      return node;
    };
    stage.controls.append(
      press('Left', '<path d="M15 5l-7 7 7 7"/>', act.left),
      press('Turn', '<path d="M19 12a7 7 0 1 1-2.5-5.4M18 2.5V7h-4.5"/>', act.turn),
      press('Right', '<path d="M9 5l7 7-7 7"/>', act.right),
      press('Drop', '<path d="M12 3v12M6.5 10l5.5 5.5 5.5-5.5M5 20.5h14"/>', act.drop),
    );
    // a finger on the site: sideways moves the part, a tap turns it, a flick down drops it
    let from: { x: number; y: number; moved: boolean } | null = null;
    canvas.node.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, y: e.clientY, moved: false };
      canvas.node.setPointerCapture(e.pointerId);
    });
    canvas.node.addEventListener('pointermove', (e) => {
      if (!from) return;
      const step = 26;
      for (let x = e.clientX - from.x; Math.abs(x) >= step; x = e.clientX - from.x) {
        (x < 0 ? act.left : act.right)();
        from.x += Math.sign(x) * step;
        from.moved = true;
      }
    });
    canvas.node.addEventListener('pointerup', (e) => {
      if (!from) return;
      const down = e.clientY - from.y;
      if (down > 40 && down > Math.abs(e.clientX - from.x) * 1.5 && !from.moved) act.drop();
      else if (!from.moved && Math.hypot(e.clientX - from.x, down) < 12) act.turn();
      from = null;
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

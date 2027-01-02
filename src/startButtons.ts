/** The buttons of the title once the city is in: into the walk, on with the one that was left, or all over again. */
import { element } from './dom';
import { onLanguage, t, type Words } from './language';
import { say } from './notices';

/** ms before the button that erases can be pressed: it comes up under the finger that a double tap still has to lift. */
const NOT_YET = 600;

/** `left` is where the last walk was left, in words; null if there is none to go on with. */
export function showStart(left: Words | null, on: { enter(): void; startOver(): void }): void {
  const [start, over, sure] = ['start', 'start-over', 'sure'].map((id) => element(id));
  start.addEventListener('click', on.enter);
  const label = (): void =>
    say(
      start,
      t(left ? [`${left[0]}からつづける`, `Continue at ${left[1]}`, `從${left[2]}繼續`] : ['街へ出る', 'Start walking', '出發散步']),
    );
  label();
  onLanguage(label);
  /** Asks before anything is erased, in place of the buttons. */
  const ask = (asking: boolean): void => {
    start.hidden = asking;
    over.hidden = asking || left === null;
    sure.hidden = !asking;
  };
  const yes = element<HTMLButtonElement>('sure-yes');
  let waiting = 0;
  over.addEventListener('click', () => {
    ask(true);
    yes.disabled = true;
    clearTimeout(waiting);
    waiting = window.setTimeout(() => (yes.disabled = false), NOT_YET);
    element('sure-no').focus();
  });
  const keep = (): void => {
    ask(false);
    over.focus();
  };
  element('sure-no').addEventListener('click', keep);
  document.addEventListener('keydown', ({ key }) => key === 'Escape' && !sure.hidden && keep());
  yes.addEventListener('click', on.startOver);
  ask(false);
  start.focus();
}

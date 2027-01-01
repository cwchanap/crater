/** The buttons of the title once the city is in: into the walk, on with the one that was left, or all over again. */
import { element } from './dom';

/** ms before the button that erases can be pressed: it comes up under the finger that a double tap still has to lift. */
const NOT_YET = 600;

/** `left` is where the last walk was left, in words; null if there is none to go on with. */
export function showStart(left: string | null, on: { enter(): void; startOver(): void }): void {
  const [start, over, sure] = ['start', 'start-over', 'sure'].map((id) => element(id));
  start.addEventListener('click', on.enter);
  if (left !== null) {
    start.querySelector('span')!.textContent = 'つづきから';
    start.querySelector('small')!.textContent = `Continue at ${left}`;
  }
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

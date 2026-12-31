/** The buttons of the title once the city is in: into the walk, on with the one that was left, or all over again. */
import { element } from './dom';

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
  over.addEventListener('click', () => {
    ask(true);
    element('sure-no').focus();
  });
  element('sure-no').addEventListener('click', () => {
    ask(false);
    over.focus();
  });
  element('sure-yes').addEventListener('click', on.startOver);
  ask(false);
  start.focus();
}

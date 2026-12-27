/** What the player sees of a shift on the way round the shop: its clock and earnings, and marks over where they are needed. */
import { Vector3, type PerspectiveCamera } from 'three';
import { element, make } from './dom';
import { oclock } from './jobs';
import { say, yen, type Words } from './notices';
import type { Shift } from './shift';

/** Something to do, over a place in the world. */
export interface Mark {
  words: Words;
  /** A customer, who will not wait for ever. */
  urgent: boolean;
  x: number;
  y: number;
  z: number;
}

/** Of the screen, how near its edge a mark may come: one out of view is kept there, on its side. */
const EDGE = { x: 0.84, top: 0.6, bottom: -0.45 };

export class ShiftHud {
  private readonly bar = element('shift');
  private readonly marks = element('marks');
  private readonly at = new Vector3();

  /** `shift` is null off work. */
  update(shift: Shift | null, marks: readonly Mark[], camera: PerspectiveCamera): void {
    this.bar.hidden = !shift;
    while (this.marks.children.length > marks.length) this.marks.lastChild!.remove();
    while (this.marks.children.length < marks.length) this.marks.append(make('p', {}, make('span', { lang: 'ja' }), make('small')));
    if (!shift) return;
    say(element('shift-clock'), shift.clock);
    say(element('shift-until'), `until ${oclock(shift.hours.from + shift.hours.length)}`);
    say(element('shift-served'), String(shift.served));
    say(element('shift-earned'), yen(shift.pay));
    element('shift-done').style.width = `${(shift.progress * 100).toFixed(1)}%`;
    marks.forEach((mark, i) => this.place(this.marks.children[i] as HTMLElement, mark, camera));
  }

  private place(node: HTMLElement, { words, urgent, x, y, z }: Mark, camera: PerspectiveCamera): void {
    say(node.children[0], words[0]);
    say(node.children[1], words[1]);
    node.classList.toggle('urgent', urgent);
    camera.updateMatrixWorld();
    const seen = this.at.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const behind = seen.z > -0.1;
    const side = Math.sign(seen.x) || 1;
    const { x: px, y: py } = seen.applyMatrix4(camera.projectionMatrix);
    const cx = behind ? side * EDGE.x : Math.max(-EDGE.x, Math.min(EDGE.x, px));
    const cy = behind ? 0 : Math.max(EDGE.bottom, Math.min(EDGE.top, py));
    // where it points: at the place, or off to the side that is on
    node.dataset.way = !behind && cx === px ? 'here' : cx < 0 ? 'left' : 'right';
    // the style sheet keeps it clear of the rest of the screen
    node.style.setProperty('--x', `${((cx + 1) * 50).toFixed(2)}%`);
    node.style.setProperty('--y', `${((1 - cy) * 50).toFixed(2)}%`);
  }
}

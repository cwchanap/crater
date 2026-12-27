/** What the player sees of a shift on the way round the shop: its clock and earnings, and marks over where they are needed. */
import { Vector3, type PerspectiveCamera } from 'three';
import { element, make } from './dom';
import { freeSpot, type Box } from './freeSpot';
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
/** px between a mark and the rest of the screen, its edges and the point of another mark. */
const GAP = 10;
/** px kept free at the sides, where a mark for something out of view has its point. */
const SIDE = 22;
/** px a mark stands over its place, for the point under it. */
const OVER = 9;
/** What a mark must not lie over or under. */
const AROUND = '#shift, #plate, #minimap-button, #tools, #use, #btn-run, #btn-jump, #credit';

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
    if (!marks.length) return;
    const nodes = [...this.marks.children] as HTMLElement[];
    camera.updateMatrixWorld();
    const points = marks.map((mark, i) => this.point(nodes[i], mark, camera));
    // all is measured before anything is moved, which takes one layout
    const taken: Box[] = [...document.querySelectorAll(AROUND)].map((node) => node.getBoundingClientRect()).filter(({ width }) => width);
    const sizes = nodes.map((node) => ({ width: node.offsetWidth, height: node.offsetHeight }));
    const area = { left: SIDE, top: GAP, width: innerWidth - 2 * SIDE, height: innerHeight - 2 * GAP };
    nodes.forEach((node, i) => {
      const { width, height } = sizes[i];
      const { x, y } = points[i];
      const spot = freeSpot({ left: x - width / 2, top: y - height - OVER, width, height }, taken, area, GAP);
      taken.push(spot);
      node.style.transform = `translate(${spot.left.toFixed(1)}px, ${spot.top.toFixed(1)}px)`;
    });
  }

  /** Fills in a mark, and says where on the screen it belongs, in px. */
  private point(node: HTMLElement, { words, urgent, x, y, z }: Mark, camera: PerspectiveCamera): { x: number; y: number } {
    say(node.children[0], words[0]);
    say(node.children[1], words[1]);
    node.classList.toggle('urgent', urgent);
    const seen = this.at.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const behind = seen.z > -0.1;
    const side = Math.sign(seen.x) || 1;
    const { x: px, y: py } = seen.applyMatrix4(camera.projectionMatrix);
    const cx = behind ? side * EDGE.x : Math.max(-EDGE.x, Math.min(EDGE.x, px));
    const cy = behind ? 0 : Math.max(EDGE.bottom, Math.min(EDGE.top, py));
    // where it points: at the place, or off to the side that is on
    node.dataset.way = !behind && cx === px ? 'here' : cx < 0 ? 'left' : 'right';
    return { x: ((cx + 1) / 2) * innerWidth, y: ((1 - cy) / 2) * innerHeight };
  }
}

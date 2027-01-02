/** Double Tickets: slide the tickets together; two alike become one worth twice as much. */
import { make } from '../dom';
import { ticketsCover } from './art';
import { onSwipe, pick, wayOf, type MiniGame, type Random, type Way } from './miniGame';

const SIDE = 4;
const GOAL = 2048;
export interface Ticket {
  id: number;
  worth: number;
}

export class Tickets {
  cells: (Ticket | null)[] = Array(SIDE * SIDE).fill(null);
  score = 0;
  private id = 0;

  constructor(private readonly random: Random) {
    this.add();
    this.add();
  }

  /** Slides everything one way. Gives the tickets that went under another and where, or null if nothing moved. */
  slide(way: Way): { under: { ticket: Ticket; at: number }[]; made: Ticket[] } | null {
    const [across, back] = [way === 'left' || way === 'right', way === 'right' || way === 'down'];
    const cells: (Ticket | null)[] = Array(SIDE * SIDE).fill(null);
    const under: { ticket: Ticket; at: number }[] = [];
    const made: Ticket[] = [];
    for (let line = 0; line < SIDE; line++) {
      const at = (i: number): number => ((n) => (across ? line * SIDE + n : n * SIDE + line))(back ? SIDE - 1 - i : i);
      let to = 0;
      let open: Ticket | null = null;
      for (let i = 0; i < SIDE; i++) {
        const ticket = this.cells[at(i)];
        if (!ticket) continue;
        if (open?.worth === ticket.worth) {
          const both = { id: ++this.id, worth: ticket.worth * 2 };
          under.push({ ticket: open, at: at(to - 1) }, { ticket, at: at(to - 1) });
          cells[at(to - 1)] = both;
          made.push(both);
          this.score += both.worth;
          open = null;
        } else cells[at(to++)] = open = ticket;
      }
    }
    if (cells.every((ticket, i) => ticket === this.cells[i])) return null;
    this.cells = cells;
    return { under, made };
  }

  add(): void {
    const free = this.cells.flatMap((ticket, i) => (ticket ? [] : [i]));
    this.cells[pick(free, this.random)] = { id: ++this.id, worth: this.random() < 0.9 ? 2 : 4 };
  }

  get stuck(): boolean {
    return this.cells.every(
      (ticket, i) =>
        ticket && !(i % SIDE < SIDE - 1 && this.cells[i + 1]?.worth === ticket.worth) && this.cells[i + SIDE]?.worth !== ticket.worth,
    );
  }

  get highest(): number {
    return Math.max(...this.cells.map((ticket) => ticket?.worth ?? 0));
  }
}

export const doubleTickets: MiniGame = {
  id: 'tickets',
  names: ['倍々きっぷ', 'Double Tickets', '倍增車票'],
  colour: '#0f6b6a',
  cover: ticketsCover,
  how: [
    'スワイプすると、きっぷが全部すべります。同じ数字が2枚合わさると、倍の数字の1枚に。まずは2048、そしてその先を目指しましょう。',
    'Swipe to slide all the tickets. Two of the same join into one of twice the number. Work your way up to 2048, and on from there.',
    '滑動可以移動所有車票。兩張相同數字的車票會合成一張加倍的車票。先挑戰2048，再繼續往上。',
  ],
  keys: ['矢印キーかW A S Dですべらせる。', 'Arrows or W A S D to slide.', '方向鍵或W A S D滑動。'],
  record: { label: ['最高得点', 'Best score', '最高分'], show: (best) => best.toLocaleString('en-US') },
  play(stage) {
    const tickets = new Tickets(Math.random);
    const nodes = new Map<number, HTMLElement>();
    const board = make('div', { className: 'tickets' }, ...Array.from({ length: SIDE * SIDE }, () => make('i')));
    stage.field.classList.add('gate');
    let over = false;
    let reached = false;
    const spot = (at: number): string => `translate(${(at % SIDE) * 100}%, ${Math.floor(at / SIDE) * 100}%)`;
    const show = (under: { ticket: Ticket; at: number }[] = [], made: Ticket[] = []): void => {
      for (const { ticket, at } of under) {
        const node = nodes.get(ticket.id)!;
        nodes.delete(ticket.id);
        node.style.transform = spot(at);
        node.classList.add('under');
        setTimeout(() => node.remove(), 130);
      }
      tickets.cells.forEach((ticket, at) => {
        if (!ticket) return;
        let node = nodes.get(ticket.id);
        if (!node) {
          const { worth } = ticket;
          node = make(
            'div',
            { className: `ticket ${made.includes(ticket) ? 'made' : 'new'}` },
            make('span', {}, make('b', {}, String(worth))),
          );
          node.dataset.worth = String(Math.min(worth, 4096));
          node.dataset.digits = String(String(worth).length);
          nodes.set(ticket.id, node);
          board.append(node);
        }
        node.style.transform = spot(at);
      });
      stage.stats(
        [['得点', 'Score', '分數'], tickets.score.toLocaleString('en-US')],
        [['最高のきっぷ', 'Highest', '最大車票'], String(tickets.highest)],
      );
    };
    const slide = (way: Way): void => {
      if (over) return;
      const slid = tickets.slide(way);
      if (!slid) return;
      stage.sound(slid.made.length ? 'punch' : 'slide');
      tickets.add();
      stage.score(tickets.score);
      show(slid.under, slid.made);
      if (!reached && tickets.highest >= GOAL) {
        reached = true;
        stage.tell(['2048達成！', 'You made 2048! Go on', '達成2048！繼續吧']);
      }
      if (!tickets.stuck) return;
      over = true;
      stage.over({
        won: reached,
        words: ['もう動けません', 'No more moves', '無法再移動'],
        line: [
          `最高のきっぷは${tickets.highest}でした。`,
          `Your highest ticket was ${tickets.highest}.`,
          `你最大的車票是${tickets.highest}。`,
        ],
      });
    };
    onSwipe(stage.field, 28, slide, true);
    stage.field.append(make('div', { className: 'fit' }, board));
    show();
    return {
      key(code, held) {
        const way = wayOf(code);
        if (way && !held) slide(way);
        return !!way;
      },
    };
  },
};

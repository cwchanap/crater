/** The sky of Fireworks: the rockets on their way up, and the sparks of those that have opened. */
import { SHELLS, skyline } from './art';
import { canvasIn } from './miniGame';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  colour: string;
  fall: number;
}
interface Rocket {
  x: number;
  top: number;
  from: number;
  age: number;
  kind: number;
  size: number;
}

export class NightSky {
  private readonly canvas: ReturnType<typeof canvasIn>;
  private sparks: Spark[] = [];
  private rockets: Rocket[] = [];

  constructor(
    private readonly field: HTMLElement,
    private readonly onBurst: () => void,
  ) {
    this.canvas = canvasIn(field);
    this.canvas.node.className = 'sky';
  }

  /** Where the board is in the field. The sky is over it, or beside it with the phone on its side. */
  private under(board: HTMLElement): { left: number; top: number; width: number; beside: boolean } {
    const box = this.field.getBoundingClientRect();
    const { left, top, width } = board.getBoundingClientRect();
    return { left: left - box.left, top: top - box.top, width, beside: top - box.top < 60 };
  }

  /** Sends up `count` shells of a kind from over the board, from `along` it (0 to 1). `power` is how many pieces went. */
  launch(kind: number, count: number, power: number, board: HTMLElement, along: number): void {
    const { left, top, width, beside } = this.under(board);
    const { height } = this.field.getBoundingClientRect();
    const up = beside ? height * 0.62 : top;
    for (let i = 0; i < count; i++)
      this.rockets.push({
        x: beside ? left * (0.15 + Math.random() * 0.7) : left + along * width + (Math.random() - 0.5) * 60 * i,
        from: beside ? height * 0.8 : top,
        top: up * (0.4 + Math.random() * 0.2),
        age: -i * 160,
        kind,
        size: Math.min(1.5, 0.75 + power * 0.08) * Math.min(1, up / 190),
      });
  }

  draw(ms: number, board: HTMLElement): void {
    const { g, w, h } = this.canvas.begin();
    skyline(g, w, h, this.under(board).beside);
    g.lineCap = 'round';
    this.rockets = this.rockets.filter((r) => {
      r.age += ms;
      const t = r.age / 420;
      if (t < 0) return true;
      if (t >= 1) {
        this.onBurst();
        this.burst(r);
        return false;
      }
      const y = r.from + (r.top - r.from) * (1 - (1 - t) ** 2);
      g.strokeStyle = 'rgb(255 236 190 / 0.8)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(r.x, y + 16 * (1 - t));
      g.lineTo(r.x, y);
      g.stroke();
      return true;
    });
    g.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter((s) => {
      s.age += ms;
      const slow = Math.exp(-ms / 520);
      s.vx *= slow;
      s.vy = s.vy * slow + s.fall * ms;
      s.x += s.vx * ms;
      s.y += s.vy * ms;
      const alpha = 1 - s.age / s.life;
      if (alpha <= 0) return false;
      g.strokeStyle = s.colour;
      g.globalAlpha = alpha;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(s.x - s.vx * 60, s.y - s.vy * 60);
      g.lineTo(s.x, s.y);
      g.stroke();
      return true;
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private burst({ x, top, kind, size }: Rocket): void {
    const { colour, throws } = SHELLS[kind];
    for (const [vx, vy, fall = 0.00006] of throws)
      this.sparks.push({ x, y: top, vx: vx * size * 0.085, vy: vy * size * 0.085, age: 0, life: 900 + Math.random() * 500, colour, fall });
  }
}

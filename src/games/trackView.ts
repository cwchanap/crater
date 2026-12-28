/** How the town and the train of Long Train look. */
import { COLUMNS, ROWS, type Cell, type Track } from './track';

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/** The train is `t` of the way (0 to 1) from the cells in `before` to where it is. `time`, in ms, is for the passenger, who hops. */
export function drawTrack(
  { g, w, h }: { g: CanvasRenderingContext2D; w: number; h: number },
  track: Track,
  before: readonly Cell[],
  t: number,
  time: number,
): void {
  const s = Math.min((w - 16) / COLUMNS, (h - 12) / ROWS);
  g.translate((w - s * COLUMNS) / 2, (h - s * ROWS) / 2);
  round(g, -5, -5, s * COLUMNS + 10, s * ROWS + 10, 9, '#3a3f38');
  round(g, 0, 0, s * COLUMNS, s * ROWS, 5, '#e6e3d3');
  // the blocks of the town, with its streets between them
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLUMNS; x++) {
      const park = (x * 7 + y * 13) % 17 === 0;
      round(g, x * s + 1.5, y * s + 1.5, s - 3, s - 3, 3, park ? '#c5dba0' : (x + y) % 2 ? '#dedac6' : '#d9d5c0');
    }
  for (const { x, y } of track.buildings) {
    round(g, x * s + 3, y * s + 4, s - 3, s - 3, 3, 'rgb(22 24 29 / 0.3)');
    round(g, x * s + 1, y * s - s * 0.35, s - 2, s * 1.3, 3, '#6b7285');
    round(g, x * s + 1, y * s - s * 0.35, s - 2, s * 0.4, 3, '#9aa2b5');
    g.fillStyle = '#ffe9a0';
    for (const [i, j] of [
      [0.22, 0.2],
      [0.56, 0.2],
      [0.22, 0.52],
      [0.56, 0.52],
    ])
      g.fillRect((x + i) * s, (y + j) * s, s * 0.22, s * 0.17);
  }
  const p = track.passenger;
  if (p) {
    const hop = Math.abs(Math.sin(time / 260)) * s * 0.1;
    round(g, p.x * s + 1, p.y * s + 1, s - 2, s - 2, 4, '#ffd400');
    g.fillStyle = '#16181d';
    g.beginPath();
    g.arc((p.x + 0.5) * s, (p.y + 0.3) * s - hop, s * 0.16, 0, 7);
    g.fill();
    round(g, (p.x + 0.28) * s, (p.y + 0.48) * s - hop, s * 0.44, s * 0.38, s * 0.14, '#16181d');
  }
  // the cars, each between where it was and where it is
  const at = track.cars.map((c, i) => {
    const b = before[i] ?? c;
    return { x: (b.x + (c.x - b.x) * t + 0.5) * s, y: (b.y + (c.y - b.y) * t + 0.5) * s };
  });
  g.strokeStyle = '#2f3430';
  g.lineWidth = s * 0.3;
  g.lineJoin = 'round';
  g.beginPath();
  at.forEach(({ x, y }, i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  for (let i = at.length - 1; i >= 0; i--) {
    const [a, b] = [at[Math.max(0, i - 1)], at[Math.min(at.length - 1, i + 1)]];
    g.save();
    g.translate(at[i].x, at[i].y);
    g.rotate(Math.atan2(a.y - b.y, a.x - b.x));
    round(g, -s * 0.47, -s * 0.36, s * 0.94, s * 0.72, i ? s * 0.12 : s * 0.24, '#f7f7f2');
    round(g, -s * 0.47, -s * 0.36, s * 0.94, s * 0.2, s * 0.08, '#7db800');
    round(g, -s * 0.47, s * 0.16, s * 0.94, s * 0.2, s * 0.08, '#7db800');
    g.fillStyle = '#aab0ae';
    g.fillRect(-s * 0.2, -s * 0.1, s * 0.36, s * 0.2);
    if (!i) {
      round(g, s * 0.2, -s * 0.24, s * 0.19, s * 0.48, s * 0.07, '#16181d');
      g.fillStyle = '#ffd400';
      for (const y of [-0.27, 0.19]) g.fillRect(s * 0.38, y * s, s * 0.08, s * 0.09);
    }
    g.restore();
  }
}

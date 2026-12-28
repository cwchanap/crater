/** How the site of High-Rise looks: the crane, the building, and where the part would come down. */
import { dusk } from './art';
import { COLUMNS, PARTS, ROWS, type Site } from './site';

/** `hanging` is whether a part is on the crane. The floors in `full` flash until they are handed over, `glow` ms from now. */
export function drawSite(
  { g, w, h }: { g: CanvasRenderingContext2D; w: number; h: number },
  site: Site,
  hanging: boolean,
  full: readonly number[],
  glow: number,
): void {
  dusk(g, w, h);
  const s = Math.min((w - 16) / COLUMNS, (h - 12) / (ROWS + 2.1));
  const wide = s * COLUMNS;
  g.translate((w - wide) / 2, h - 7 - s * ROWS);
  // the frame of the site
  g.fillStyle = 'rgb(23 20 38 / 0.72)';
  g.fillRect(0, 0, wide, s * ROWS);
  g.fillStyle = '#f0b429';
  g.fillRect(-4, -s * 1.75, 4, s * (ROWS + 1.75));
  g.fillRect(wide, -s * 1.75, 4, s * (ROWS + 1.75));
  g.fillRect(-4, -s * 1.75, wide + 8, s * 0.22);
  g.fillRect(-4, s * ROWS, wide + 8, 4);
  const room = (x: number, y: number, kind: number, lit: boolean, joined: (dx: number, dy: number) => boolean): void => {
    g.fillStyle = PARTS[kind].colour;
    g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
    g.fillStyle = 'rgb(255 255 255 / 0.18)';
    g.fillRect(x * s, y * s, s + 0.5, s * 0.1);
    g.fillStyle = lit ? '#fff0a8' : '#2b3350';
    g.fillRect((x + 0.24) * s, (y + 0.26) * s, s * 0.52, s * 0.5);
    g.fillStyle = PARTS[kind].colour;
    g.fillRect((x + 0.47) * s, (y + 0.26) * s, s * 0.06, s * 0.5);
    g.fillStyle = '#171426';
    if (!joined(0, -1)) g.fillRect(x * s, y * s, s, 1.5);
    if (!joined(0, 1)) g.fillRect(x * s, (y + 1) * s - 1.5, s, 1.5);
    if (!joined(-1, 0)) g.fillRect(x * s, y * s, 1.5, s);
    if (!joined(1, 0)) g.fillRect((x + 1) * s - 1.5, y * s, 1.5, s);
  };
  const { part } = site;
  if (hanging) {
    // light falls from the part to where it would come down
    const { drop } = site;
    for (const [i, j] of part.rooms) {
      if (part.rooms.some(([a, b]) => a === i && b > j)) continue;
      const [x, y] = [(part.x + i) * s, (part.y + j + 1) * s];
      g.fillStyle = 'rgb(255 240 168 / 0.13)';
      g.fillRect(x, y, s, drop * s);
      g.fillStyle = '#ffe27a';
      g.fillRect(x + 2, y + drop * s - 3, s - 4, 3);
    }
    const middle = part.rooms.reduce((sum, [i]) => sum + i + 0.5, 0) / part.rooms.length;
    const [cx, top] = [(part.x + middle) * s, (part.y + Math.min(...part.rooms.map(([, j]) => j))) * s];
    g.strokeStyle = '#f6f4ee';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx, -s * 1.5);
    g.lineTo(cx, top - s * 0.25);
    g.lineTo(cx - s * 0.4, top);
    g.moveTo(cx, top - s * 0.25);
    g.lineTo(cx + s * 0.4, top);
    g.stroke();
    g.fillStyle = '#c4573a';
    g.fillRect(cx - s * 0.4, -s * 1.8, s * 0.8, s * 0.32);
  }
  site.rooms.forEach((r, i) => {
    if (!r) return;
    const [x, y] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    room(x, y, r.part, r.lit, (dx, dy) => x + dx >= 0 && x + dx < COLUMNS && site.rooms[(y + dy) * COLUMNS + x + dx]?.id === r.id);
  });
  if (full.length) {
    g.fillStyle = `rgb(255 226 122 / ${0.55 * Math.abs(Math.sin(glow / 60))})`;
    for (const floor of full) g.fillRect(0, floor * s, wide, s);
  } else if (hanging)
    for (const [i, j] of part.rooms)
      room(part.x + i, part.y + j, part.kind, true, (dx, dy) => part.rooms.some(([a, b]) => a === i + dx && b === j + dy));
  // what comes next waits by the crane
  const n = s * 0.42;
  const { rooms, colour } = PARTS[site.next];
  g.fillStyle = '#f6f4ee';
  g.fillRect(wide - n * 3.6, -s * 1.4, n * 3.6, s * 1.28);
  g.fillStyle = colour;
  for (const [i, j] of rooms) g.fillRect(wide - n * 3.3 + i * n, -s * 1.17 + j * n, n - 1, n - 1);
}

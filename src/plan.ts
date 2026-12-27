/** The plan of what is under the street for the minimap, drawn once per sheet: the player's sheet bright, the others dim. */
import type { SheetData } from './world';

const PER_METRE = 3;
const EDGE = 2;

interface Drawn {
  canvas: HTMLCanvasElement;
  minX: number;
  minZ: number;
}

const goesUnder = ({ points }: SheetData): boolean => points.some((v, i) => i % 3 === 1 && v < 0);

function drawSheet({ points, triangles, walls }: SheetData): Drawn {
  const xs = points.filter((_, i) => i % 3 === 0);
  const zs = points.filter((_, i) => i % 3 === 2);
  const minX = Math.min(...xs) - EDGE;
  const minZ = Math.min(...zs) - EDGE;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((Math.max(...xs) + EDGE - minX) * PER_METRE);
  canvas.height = Math.ceil((Math.max(...zs) + EDGE - minZ) * PER_METRE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.scale(PER_METRE, PER_METRE);
  ctx.translate(-minX, -minZ);
  ctx.beginPath();
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i] * 3, triangles[i + 1] * 3, triangles[i + 2] * 3];
    // all wound one way, or triangles that share an edge would cancel there
    const turn = (points[b] - points[a]) * (points[c + 2] - points[a + 2]) - (points[c] - points[a]) * (points[b + 2] - points[a + 2]);
    ctx.moveTo(points[a], points[a + 2]);
    for (const p of turn > 0 ? [b, c] : [c, b]) ctx.lineTo(points[p], points[p + 2]);
    ctx.closePath();
  }
  ctx.fillStyle = '#5c647a';
  ctx.fill();
  ctx.strokeStyle = '#c9cede';
  ctx.lineWidth = 0.6;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const wall of walls) {
    ctx.beginPath();
    for (let i = 0; i < wall.length; i += 2) ctx.lineTo(wall[i], wall[i + 1]);
    ctx.stroke();
  }
  return { canvas, minX, minZ };
}

export class StationPlan {
  /** Drawn up front: it takes a fraction of a second, which would show as a hitch on the way down. */
  private readonly drawn: (Drawn | null)[];

  /** Takes all the sheets, as `draw` goes by their index, and leaves out those that stay over the street. */
  constructor(sheets: readonly SheetData[]) {
    this.drawn = sheets.map((sheet) => (goesUnder(sheet) ? drawSheet(sheet) : null));
  }

  /** Draws into a context whose origin is the player, at `scale` pixels per metre, north up. */
  draw(ctx: CanvasRenderingContext2D, current: number, x: number, z: number, scale: number): void {
    const paint = ({ canvas, minX, minZ }: Drawn): void => {
      ctx.drawImage(
        canvas,
        (minX - x) * scale,
        (minZ - z) * scale,
        (canvas.width / PER_METRE) * scale,
        (canvas.height / PER_METRE) * scale,
      );
    };
    ctx.save();
    ctx.globalAlpha = 0.3;
    this.drawn.forEach((sheet, i) => sheet && i !== current && paint(sheet));
    ctx.globalAlpha = 1;
    const own = this.drawn[current];
    if (own) paint(own);
    ctx.restore();
  }
}

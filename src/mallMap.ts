/** The floor of a mall on the minimap: its shops in the colours of their kinds, escalators and lifts. */
import { toWorld } from './storeRooms';
import { shaft, type MallGround } from './mallGround';
import { MALL_SHELVES } from './mallGoods';
import { flightsFrom, frameOf, type Rect } from './mallPlan';

const COLOURS = new Map(MALL_SHELVES.map(({ kind, colour }) => [kind, colour]));

/** Draws into a context whose origin is the player at (x, z), at `scale` pixels per metre, north up. */
export function drawMallFloor(ctx: CanvasRenderingContext2D, ground: MallGround, x: number, z: number, scale: number): void {
  const { mall, level } = ground;
  const floor = mall.floors[level];
  const frame = frameOf(mall);
  const trace = ([x0, z0, x1, z1]: Rect): void => {
    ctx.beginPath();
    for (const [lx, lz] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ]) {
      const [wx, wz] = toWorld(frame, lx, lz);
      ctx.lineTo((wx - x) * scale, (wz - z) * scale);
    }
    ctx.closePath();
  };
  const fill = (rect: Rect, colour: string): void => {
    ctx.fillStyle = colour;
    trace(rect);
    ctx.fill();
  };
  for (const hall of floor.halls) fill(hall, '#8b92a5');
  ctx.strokeStyle = '#e8eaf0';
  ctx.lineWidth = 1;
  for (const [, kind, ...room] of floor.shops) {
    const [x0, z0, x1, z1] = room;
    fill([x0, z0, x1, z1], COLOURS.get(kind)!);
    ctx.stroke();
  }
  for (const { rect } of [...flightsFrom(mall, level), ...flightsFrom(mall, level - 1)]) fill(rect, '#e9ecf2');
  for (const lift of mall.lifts) fill(shaft(lift), '#ffd400');
}

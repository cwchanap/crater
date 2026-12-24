/**
 * The whole picture goes through ACES filmic tone mapping (post.ts), which washes out what is bright. For what has its
 * light painted in and is to be seen as painted, this gives the colour to draw so that it comes out as wanted: three's
 * ACESFilmicToneMapping at exposure 1, undone step by step.
 */
import { Color, Matrix3 } from 'three';
import { clamp } from './math';

const UNDO_INPUT = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const UNDO_OUTPUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();

/** The x that the curve (x (x + .0245786) - .000090537) / (x (.983729 x + .432951) + .238081) takes to y, from 0 to 1. */
function unfit(y: number): number {
  const a = 0.983729 * y - 1;
  const b = 0.432951 * y - 0.0245786;
  const c = 0.238081 * y + 0.000090537;
  return (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** Changes `color`, the linear colour wanted on the screen, into the one to draw. */
export function beforeToneMapping(color: Color): Color {
  color.applyMatrix3(UNDO_OUTPUT);
  color.setRGB(unfit(clamp(color.r, 0, 1)), unfit(clamp(color.g, 0, 1)), unfit(clamp(color.b, 0, 1)));
  color.applyMatrix3(UNDO_INPUT).multiplyScalar(0.6);
  // a few very pure colours lie outside what the mapping can give
  return color.setRGB(Math.max(color.r, 0), Math.max(color.g, 0), Math.max(color.b, 0));
}

/** The crate that new goods come in from the staff room: a folding box, open at the top, full of cups. */
import { BoxGeometry, BufferAttribute, type BufferGeometry, Color } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BLUE = 0x3f6db0;
const LID = 0xf6f4ee;
const CUPS = [0xc8342e, 0x2f7fc0, 0xe0762e, 0xf0b429];

/** A box of one colour round (x, y, z). */
export function block([w, h, d]: readonly [number, number, number], colour: number, x: number, y: number, z: number): BufferGeometry {
  const geometry = new BoxGeometry(w, h, d).translate(x, y, z);
  const { count } = geometry.getAttribute('position');
  const { r, g, b } = new Color(colour);
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: count }, () => [r, g, b]).flat()), 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/** 0.5 m wide, its origin in the middle of the bottom. */
export function crate(): BufferGeometry {
  const parts = [block([0.5, 0.02, 0.34], BLUE, 0, 0.01, 0)];
  for (const z of [-0.17, 0.17]) parts.push(block([0.5, 0.22, 0.02], BLUE, 0, 0.12, z));
  for (const x of [-0.25, 0.25]) parts.push(block([0.02, 0.22, 0.34], BLUE, x, 0.12, 0));
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const [x, z] = [-0.17 + i * 0.113, -0.1 + j * 0.1];
      parts.push(block([0.095, 0.2, 0.09], CUPS[(i + j) % 4], x, 0.14, z), block([0.097, 0.015, 0.092], LID, x, 0.245, z));
    }
  }
  return mergeGeometries(parts);
}

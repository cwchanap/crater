/** The uniform the player wears on a shift: the jacket of character.glb in the shop's teal, with the backpack left behind. */
import { Color, type Mesh } from 'three';

const TEAL = new Color(0x0f8f8c);
const DARK = new Color(0x0a5a5a);
/** In the frame of the body, whose origin is the hips: the top begins at this height, and the back is this far behind. */
const WAIST = 0.05;
const BACK = -0.115;

/** Red cloth is what the jacket is made of, brighter than its hems. */
const isRed = (c: Color): boolean => c.r > 4 * c.g;
const isJacket = (c: Color): boolean => c.r > 0.5 && isRed(c);
const isSkin = (c: Color): boolean => c.r > 0.5 && c.g > 0.4;

/** Gives back what puts the uniform on or takes it off again. */
export function wardrobe(body: Mesh, ...arms: Mesh[]): (on: boolean) => void {
  const changes = [body, ...arms].flatMap((mesh) => {
    const colour = mesh.geometry.getAttribute('color');
    // the limbs bend at their joints (player.ts), so only the body's shape may be touched here
    const position = mesh === body ? mesh.geometry.getAttribute('position') : null;
    if (!colour) return [];
    const own = Array.from({ length: colour.count }, (_, i) => new Color().fromBufferAttribute(colour, i));
    const depth = own.map((_, i) => position?.getZ(i) ?? 0);
    const worn = own.map((c, i) =>
      isSkin(c) || (position && position.getY(i) < WAIST && !isRed(c)) ? c : isJacket(c) || depth[i] < BACK ? TEAL : DARK,
    );
    return [{ colour, position, own, worn, depth }];
  });
  return (on) => {
    for (const { colour, position, own, worn, depth } of changes) {
      (on ? worn : own).forEach(({ r, g, b }, i) => colour.setXYZ(i, r, g, b));
      colour.needsUpdate = true;
      if (!position) continue;
      depth.forEach((z, i) => position.setZ(i, on ? Math.max(z, BACK) : z));
      position.needsUpdate = true;
    }
  };
}

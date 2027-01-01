/**
 * Gathers what a mall's floor is drawn of: boxes and faces with their light painted into the corners, as in the stores
 * (storeModel.ts), so that one mesh needs no lamps and looks the same by day and by night.
 */
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { beforeToneMapping } from './filmic';

export type Vec = readonly [x: number, y: number, z: number];

/** How bright a face is by the way it looks: up, along z, along x, down. */
const TOP = 1;
const ALONG_Z = 0.86;
const ALONG_X = 0.76;
const BOTTOM = 0.55;
/** What is near the floor gets less of the ceiling's light: this much at the foot, all of it from DIM metres up. */
const FOOT = 0.74;
const DIM = 1.4;
/** How bright painted white comes out, and what shines. */
const PAINT = 0.8;
const GLOW = 0.9;

const tone = new Color();
/** Colours as drawn, by what they are: working one out takes a while, and there are few. */
const drawn = new Map<number, readonly [r: number, g: number, b: number]>();

function toned(hex: number, light: number): readonly [number, number, number] {
  const step = Math.round(light * 50);
  const key = hex * 64 + step;
  let found = drawn.get(key);
  if (!found) {
    beforeToneMapping(tone.setHex(hex).multiplyScalar(step / 50));
    drawn.set(key, (found = [tone.r, tone.g, tone.b]));
  }
  return found;
}

export class Painter {
  private readonly position: number[] = [];
  private readonly colour: number[] = [];
  private readonly index: number[] = [];

  /** `floor` is the height light is measured from. */
  constructor(private readonly floor = 0) {}

  get empty(): boolean {
    return !this.index.length;
  }

  private lit(y: number, face: number): number {
    const up = Math.min(1, Math.max(0, (y - this.floor) / DIM));
    return PAINT * face * (FOOT + (1 - FOOT) * up);
  }

  /** A face by its corners, counter-clockwise as seen. */
  quad(corners: readonly [Vec, Vec, Vec, Vec], hex: number, face = TOP, glow = false): void {
    const first = this.position.length / 3;
    for (const [x, y, z] of corners) {
      this.position.push(x, y, z);
      this.colour.push(...toned(hex, glow ? GLOW : face === TOP ? PAINT : this.lit(y, face)));
    }
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** A flat face that looks up, or down. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, hex: number, { down = false, glow = false, light = TOP } = {}): void {
    const at = (x: number, z: number): Vec => [x, y, z];
    const corners: [Vec, Vec, Vec, Vec] = [at(x0, z0), at(x0, z1), at(x1, z1), at(x1, z0)];
    if (down) corners.reverse();
    const first = this.position.length / 3;
    for (const corner of corners) {
      this.position.push(...corner);
      this.colour.push(...toned(hex, glow ? GLOW : PAINT * light));
    }
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number, glow = false): void {
    const up = (ax: number, az: number, bx: number, bz: number, face: number): void =>
      this.quad(
        [
          [ax, y0, az],
          [bx, y0, bz],
          [bx, y1, bz],
          [ax, y1, az],
        ],
        hex,
        face,
        glow,
      );
    up(x0, z1, x1, z1, ALONG_Z);
    up(x1, z0, x0, z0, ALONG_Z);
    up(x1, z1, x1, z0, ALONG_X);
    up(x0, z0, x0, z1, ALONG_X);
    this.flat(x0, z0, x1, z1, y1, hex, { glow });
    // nobody sees under what stands on the floor
    if (y0 > this.floor + 0.3) this.flat(x0, z0, x1, z1, y0, hex, { down: true, glow, light: BOTTOM });
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colour), 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}

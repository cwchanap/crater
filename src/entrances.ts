/**
 * The street entrances of the buildings with an apartment to rent: a lit lobby behind glass doors under a canopy, with
 * the building's name over it, and beside it the agent's plate for as long as the apartment is free. They stand against
 * the city's own walls and nothing a walker could bump into sticks out.
 */
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Apartment } from './apartments';
import type { Homes } from './homes';
import { yen } from './notices';
import { glowMaterial, propMaterial } from './props';
import { patchMaterial, type SharedUniforms } from './shading';
import { FONT } from './signs';

/** m from the player up to which an entrance is drawn. */
const FAR = 300;
/** m: the doorway, and what is under the canopy is no thicker than that of the wall behind it. */
const WIDE = 2.3;
const HIGH = 2.45;

type Box = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: number];

const STONE = 0x4a4642;
const METAL = 0x2b2d30;
const BODY: readonly Box[] = [
  [-WIDE / 2 - 0.22, -WIDE / 2, 0, HIGH + 0.2, -0.1, 0.1, STONE],
  [WIDE / 2, WIDE / 2 + 0.22, 0, HIGH + 0.2, -0.1, 0.1, STONE],
  [-WIDE / 2, WIDE / 2, HIGH, HIGH + 0.2, -0.1, 0.1, STONE],
  // the canopy, over everyone's head
  [-WIDE / 2 - 0.45, WIDE / 2 + 0.45, HIGH + 0.2, HIGH + 0.34, -0.1, 0.95, METAL],
  // the bars of the doors, and their handles
  [-WIDE / 2, WIDE / 2, 0, 0.09, 0, 0.06, METAL],
  [-WIDE / 2, WIDE / 2, 2.06, 2.12, 0, 0.06, METAL],
  [-WIDE / 2, -WIDE / 2 + 0.05, 0, HIGH, 0, 0.06, METAL],
  [WIDE / 2 - 0.05, WIDE / 2, 0, HIGH, 0, 0.06, METAL],
  [-0.03, 0.03, 0, 2.06, 0, 0.06, METAL],
  [-0.12, -0.09, 0.85, 1.35, 0.06, 0.1, 0xc9ced1],
  [0.09, 0.12, 0.85, 1.35, 0.06, 0.1, 0xc9ced1],
  // the panel with the bells
  [WIDE / 2 + 0.05, WIDE / 2 + 0.18, 1.1, 1.45, 0.1, 0.115, 0xb9bec1],
];
const LAMPS: readonly Box[] = [
  [-0.75, -0.5, HIGH + 0.185, HIGH + 0.2, 0.35, 0.6, 0xffd9a0],
  [0.5, 0.75, HIGH + 0.185, HIGH + 0.2, 0.35, 0.6, 0xffd9a0],
];

function boxes(list: readonly Box[]): BufferGeometry {
  return mergeGeometries(
    list.map(([x0, x1, y0, y1, z0, z1, colour]) => {
      const box = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const { r, g, b } = new Color(colour);
      const count = box.attributes.position.count;
      return box.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
    }),
  );
}

function painted(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  paint(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The lobby as seen through the doors: letter boxes on the left, the lift at the back. */
function lobby(ctx: CanvasRenderingContext2D): void {
  const fill = (colour: string, ...rect: [number, number, number, number]): void => {
    ctx.fillStyle = colour;
    ctx.fillRect(...rect);
  };
  const shape = (colour: string, ...points: number[]): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.fill();
  };
  fill('#e8cfa4', 0, 0, 256, 272);
  shape('#f7e6c4', 0, 0, 256, 0, 196, 46, 60, 46);
  shape('#d3b386', 0, 0, 60, 46, 60, 196, 0, 272);
  shape('#dcbf93', 256, 0, 196, 46, 196, 196, 256, 272);
  shape('#8a7059', 0, 272, 60, 196, 196, 196, 256, 272);
  fill('#fff6de', 96, 12, 64, 12);
  // the lift, its light and its button
  fill('#7d7a76', 98, 84, 66, 112);
  fill('#c9c6c0', 103, 90, 27, 106);
  fill('#bdbab4', 132, 90, 27, 106);
  fill('#ffb35c', 124, 70, 14, 8);
  fill('#f4efe3', 172, 138, 7, 14);
  // letter boxes up the left wall
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k < 3; k++) {
      const x = 12 + k * 15;
      const lean = x * 0.42;
      fill(row % 2 === k % 2 ? '#9a9c9c' : '#8b8e8f', x, 92 + row * 17 - lean * 0.35 + 8, 13, 14);
    }
  }
  // a plant by the lift
  fill('#efe9dc', 206, 208, 20, 24);
  ctx.fillStyle = '#4c6b3c';
  for (const [x, y, r] of [
    [216, 192, 17],
    [204, 178, 12],
    [226, 174, 13],
    [215, 160, 11],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

const nameBoard = ({ nameJa, name }: Apartment) =>
  painted(768, 144, (ctx) => {
    ctx.fillStyle = '#26282c';
    ctx.fillRect(0, 0, 768, 144);
    ctx.fillStyle = '#f7ecd2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 66px ${FONT}`;
    ctx.fillText(nameJa, 384, 54, 720);
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText(name.toUpperCase(), 384, 114, 720);
  });

const vacancy = ({ rent }: Apartment) =>
  painted(256, 384, (ctx) => {
    ctx.fillStyle = '#b5472f';
    ctx.fillRect(0, 0, 256, 384);
    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(12, 226, 232, 146);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 92px ${FONT}`;
    ctx.fillText('空室', 128, 88, 232);
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText('FOR RENT', 128, 178, 226);
    ctx.fillStyle = '#1b1d22';
    ctx.font = `800 56px ${FONT}`;
    ctx.fillText(yen(rent), 128, 280, 220);
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText('家賃 / month', 128, 338, 220);
  });

export class Entrances {
  readonly group = new Group();
  private readonly doors: { home: Apartment; group: Group; plate: Mesh }[];

  constructor(
    private readonly homes: Homes,
    uniforms: SharedUniforms,
  ) {
    const lit = (map: CanvasTexture, day: number, night: number): MeshBasicMaterial => {
      const material = new MeshBasicMaterial({ map });
      patchMaterial(material, uniforms, {
        key: `entrance-${day}-${night}`,
        after: { map_fragment: `diffuseColor.rgb *= mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);` },
      });
      return material;
    };
    const body = boxes(BODY);
    const lamps = boxes(LAMPS);
    const stone = propMaterial(uniforms);
    const glow = glowMaterial(uniforms, 0.6, 1.9);
    const inside = lit(painted(256, 272, lobby), 0.5, 1.05);
    const glass = new PlaneGeometry(WIDE, HIGH).translate(0, HIGH / 2, 0.02);
    const name = new PlaneGeometry(2.4, 0.45).translate(0, HIGH + 0.34 + 0.225, 0.95);
    const plate = new PlaneGeometry(0.6, 0.9).translate(-WIDE / 2 - 0.62, 1.55, 0.05);
    this.doors = homes.list.map((home) => {
      const group = new Group();
      group.position.set(home.x, 0, home.z);
      group.rotation.y = home.yaw;
      const free = new Mesh(plate, lit(vacancy(home), 0.8, 1));
      const whole = new Mesh(body, stone);
      whole.castShadow = whole.receiveShadow = true;
      group.add(whole, new Mesh(lamps, glow), new Mesh(glass, inside), new Mesh(name, lit(nameBoard(home), 0.8, 1.1)), free);
      this.group.add(group);
      return { home, group, plate: free };
    });
  }

  update(player: Vector3): void {
    for (const { home, group, plate } of this.doors) {
      group.visible = Math.hypot(home.x - player.x, home.z - player.z) < FAR;
      plate.visible = !this.homes.isRented(home);
    }
  }
}

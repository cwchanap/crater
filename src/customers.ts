/**
 * Draws the customers of a shift (storeDuty.ts) and what they put on the counter. They are the crowd's people, but unlit
 * with their light painted in, as the shop round them is (stores.ts).
 */
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, type Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from './collision';
import { block } from './crate';
import { outfit, VARIANTS, visibility } from './crowd';
import { beforeToneMapping } from './filmic';
import type { PackShape } from './goods';
import { damp, mulberry32 } from './math';
import { flattenModel } from './props';
import { GOODS } from './shop';
import type { Customer, StoreDuty } from './storeDuty';
import { toWorld } from './storeRooms';
import type { StoreKind, StoreSite } from './world';

/** Where the light comes from, as in the shop's own model. */
const LIGHT = new Vector3(0.25, 0.66, 0.7).normalize();
const FLOOR = 0.03;
/** Heights of the shoulders and the hips, tools/people.py's. */
const SHOULDER = 1.39;
const HIP = 0.9;
/** rad the legs swing, and m of a full step. */
const SWING = 0.55;
const STRIDE = 1.35;
/** From the middle of the floor before the till to where the goods lie on the counter, and how high that is. */
const COUNTER = { x: 0.62, y: 1.035, z: 0.62 };

/** The size of each kind of pack a convenience store has, m. */
export const SIZE: Partial<Record<PackShape, [number, number, number]>> = {
  onigiri: [0.05, 0.09, 0.1],
  tray: [0.18, 0.05, 0.24],
  bread: [0.06, 0.1, 0.14],
  bun: [0.11, 0.07, 0.11],
  bottle: [0.07, 0.21, 0.07],
  can: [0.06, 0.11, 0.06],
  carton: [0.08, 0.17, 0.08],
  bag: [0.07, 0.19, 0.15],
  bar: [0.08, 0.03, 0.16],
  cup: [0.1, 0.11, 0.1],
  book: [0.18, 0.02, 0.25],
  skewer: [0.04, 0.03, 0.2],
};

/** Turns a colour to what has to be drawn for it to look so under the shop's lamps, facing (x, y, z). */
function paint(colour: Color, x: number, y: number, z: number): Color {
  const light = 0.92 * (0.66 + 0.34 * Math.max(x * LIGHT.x + y * LIGHT.y + z * LIGHT.z, 0));
  return beforeToneMapping(colour.multiplyScalar(light).addScalar(0.012));
}

function painted(geometry: BufferGeometry, of: (vertex: number, colour: Color) => Color): void {
  const [normal, colour] = [geometry.getAttribute('normal'), geometry.getAttribute('color')];
  const out = new Float32Array(colour.count * 3);
  const c = new Color();
  for (let i = 0; i < colour.count; i++) {
    paint(of(i, c.fromBufferAttribute(colour, i)), normal.getX(i), normal.getY(i), normal.getZ(i)).toArray(out, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(out, 3));
}

/** One of the crowd's people: a mesh per limb, all of one set of vertices. */
class Figure {
  readonly object = new Group();
  /** By limb, props.glb's: the rest of the body, the arms, the legs. */
  private readonly limbs: Mesh[];
  private stride = 0;
  private arm = 0;

  constructor(model: BufferGeometry, [top, trousers]: readonly [number, number], material: MeshBasicMaterial) {
    const rig = model.getAttribute('uv');
    const cloth = [null, new Color(top), new Color(trousers)];
    const whole = new BufferGeometry();
    for (const name of ['position', 'normal', 'color']) whole.setAttribute(name, model.getAttribute(name));
    painted(whole, (i, colour) => colour.copy(cloth[Math.round(rig?.getY(i) ?? 0)] ?? colour));
    const faces: number[][] = [[], [], [], [], []];
    const { array } = model.index!;
    for (let i = 0; i < array.length; i += 3) faces[Math.round(rig?.getX(array[i]) ?? 0)].push(array[i], array[i + 1], array[i + 2]);
    this.limbs = faces.map((index) => {
      const part = new BufferGeometry();
      for (const name of ['position', 'color']) part.setAttribute(name, whole.getAttribute(name));
      part.setIndex(index);
      const mesh = new Mesh(part, material);
      // one's own shop is nearly always in view
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    });
  }

  /** `paying` holds a hand out over the counter. */
  update(dt: number, { x, z, yaw, walked, walking }: Customer, paying: boolean): void {
    this.stride = damp(this.stride, walking ? 1 : 0, 10, dt);
    this.arm = damp(this.arm, paying ? 1 : 0, 6, dt);
    const phase = (walked / STRIDE) * Math.PI * 2;
    const swing = Math.sin(phase) * SWING * this.stride;
    this.object.position.set(x, FLOOR + Math.abs(Math.cos(phase)) * 0.03 * this.stride, z);
    this.object.rotation.y = yaw;
    const [, armL, armR, legL, legR] = this.limbs;
    turn(armL, SHOULDER, -0.7 * swing);
    turn(armR, SHOULDER, 0.7 * swing - 1.05 * this.arm);
    turn(legL, HIP, swing);
    turn(legR, HIP, -swing);
  }

  dispose(): void {
    for (const { geometry } of this.limbs) geometry.dispose();
  }
}

/** Turns a limb about its joint, at this height. */
function turn(limb: Mesh, joint: number, angle: number): void {
  limb.rotation.x = angle;
  limb.position.set(0, joint * (1 - Math.cos(angle)), -joint * Math.sin(angle));
}

export class Customers {
  readonly group = new Group();
  private readonly people: [variant: string, model: BufferGeometry][];
  private readonly figures = new Map<number, Figure>();
  private readonly material = new MeshBasicMaterial({ vertexColors: true });
  private readonly counter = new Mesh(new BufferGeometry(), this.material);
  private laidOut = '';

  /** `models` is props.glb. */
  constructor(
    models: Object3D,
    private readonly room: Pick<StoreKind, 'spots'>,
  ) {
    this.people = VARIANTS.flatMap((name) => {
      const lit = models.getObjectByName(name) && flattenModel(models.getObjectByName(name)!).lit;
      return lit ? [[name, lit] as [string, BufferGeometry]] : [];
    });
    this.counter.frustumCulled = false;
    this.group.add(this.counter);
  }

  /**
   * `duty` is what goes on in the store at `site`, null off work. `view` is where the camera and the player are: nobody is
   * drawn who fills the screen or stands between the two. It is null behind the counter, where all are to be seen.
   */
  update(
    dt: number,
    duty: StoreDuty | null,
    site: StoreSite | null,
    view: { lens: Point; player: Point; firstPerson: boolean } | null,
  ): void {
    this.group.visible = duty !== null;
    for (const [id, figure] of this.figures) {
      if (duty?.customers.some((customer) => customer.id === id)) continue;
      figure.object.removeFromParent();
      figure.dispose();
      this.figures.delete(id);
    }
    if (!duty || !site) return;
    this.group.position.set(site.x, 0, site.z);
    this.group.rotation.y = site.yaw;
    const { atTill, sale } = duty;
    for (const customer of duty.customers) {
      const figure = this.figure(customer.id);
      if (!figure) return;
      figure.update(dt, customer, customer === atTill && (sale?.paid ?? null) !== null);
      const [x, z] = toWorld(site, customer.x, customer.z);
      figure.object.visible = !view || visibility(x, z, view.lens, view.player, view.firstPerson) > 0.5;
    }
    this.layOut(atTill?.goods ?? []);
  }

  private figure(id: number): Figure | undefined {
    const known = this.figures.get(id);
    if (known || !this.people.length) return known;
    const random = mulberry32(id * 7919 + 17);
    const [variant, model] = this.people[Math.floor(random() * this.people.length)];
    const figure = new Figure(model, outfit(variant, random), this.material);
    this.figures.set(id, figure);
    this.group.add(figure.object);
    return figure;
  }

  /** Puts what someone buys side by side on the counter. */
  private layOut(goods: readonly string[]): void {
    const key = goods.join();
    this.counter.visible = goods.length > 0;
    if (key === this.laidOut || !goods.length) return;
    this.laidOut = key;
    const { x, z } = this.room.spots.find((spot) => spot.kind === 'till')!;
    const parts = goods.flatMap((id, i) => {
      const { pack, colors } = GOODS.get(id)!;
      const [w, h, d] = SIZE[pack]!;
      const [px, pz] = [x + COUNTER.x + (i % 2) * 0.06, z + COUNTER.z + (i - (goods.length - 1) / 2) * 0.24];
      const band = [w + 0.004, h * 0.4, d + 0.004] as const;
      return [
        block([w, h, d], new Color(colors[0]).getHex(), px, COUNTER.y + h / 2, pz),
        block(band, new Color(colors[1]).getHex(), px, COUNTER.y + h * 0.45, pz),
      ];
    });
    this.counter.geometry.dispose();
    this.counter.geometry = mergeGeometries(parts);
    painted(this.counter.geometry, (_, colour) => colour);
  }
}

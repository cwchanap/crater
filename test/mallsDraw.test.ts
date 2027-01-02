// @vitest-environment happy-dom
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Raycaster,
  Texture,
  Vector3,
  type Object3D,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VARIANTS } from '../src/crowd';
import { element } from '../src/dom';
import { FloorGuide } from '../src/floorGuide';
import { TRADES } from '../src/goods';
import { Painter } from '../src/mallPainter';
import { MallGround } from '../src/mallGround';
import { drawMallFloor } from '../src/mallMap';
import { LevelModel, mallMaterials, Mannequins, Steps } from '../src/mallModel';
import { doorInCity, flightsFrom, frameOf, streetFloor, type Mall } from '../src/mallPlan';
import { Malls, MALLS } from '../src/malls';
import { createSharedUniforms } from '../src/shading';
import { toWorld } from '../src/storeRooms';
import { carve, type Cut } from '../src/wallOpenings';
import { fakeCanvas, pageBody } from './canvas.fixture';

const flags = MALLS.find(({ id }) => id === 'flags')!;
const street = streetFloor(flags);

function people(): Object3D {
  return new Group().add(
    ...VARIANTS.map((name) => {
      const person = new Mesh(new BoxGeometry(0.4, 1.7, 0.2), new MeshStandardMaterial({ name: 'paint' }));
      person.name = name;
      return person;
    }),
  );
}

let canvases: ReturnType<typeof fakeCanvas>;
beforeEach(() => {
  document.body.innerHTML = pageBody();
  canvases = fakeCanvas();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('openings in the city', () => {
  const cut: Cut = { x: 0, z: 0, yaw: 0, w: 2, d: 1, y0: 0, y1: 3 };
  const wall = () => new PlaneGeometry(10, 8).translate(0, 4, 0);
  const hit = (mesh: Mesh, x: number, y: number): boolean =>
    new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1)).intersectObject(mesh).length > 0;

  it('go through a wall, which stays as it was all round them', () => {
    const geometry = wall();
    expect(carve(geometry, new Matrix4(), [cut])).toBeNull();
    const mesh = new Mesh(geometry);
    expect([hit(mesh, 0, 1), hit(mesh, 0.9, 2.9), hit(mesh, 1.1, 1), hit(mesh, 0, 3.1), hit(mesh, -4, 7)]).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
    // the picture on it runs on: u goes with x
    const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
    for (let i = 0; i < position.count; i++) expect(uv.getX(i)).toBeCloseTo((position.getX(i) + 5) / 10);
  });

  it('give back what was in those to keep', () => {
    const inner = carve(wall(), new Matrix4(), [{ ...cut, keep: true }])!;
    const mesh = new Mesh(inner);
    expect([hit(mesh, 0, 1), hit(mesh, 1.1, 1)]).toEqual([true, false]);
  });

  it('leave what they do not touch alone', () => {
    const geometry = wall();
    const { index } = geometry;
    const at = (x: number, y = 0): Cut => ({ ...cut, x, y0: y, y1: y + 3 });
    for (const far of [at(20), at(0, 9)]) expect(carve(geometry, new Matrix4(), [far])).toBeNull();
    // near the corner of its box, yet beside each triangle
    expect(carve(geometry, new Matrix4().makeRotationY(Math.PI / 4), [{ ...cut, x: 3.3, z: 3.3 }])).toBeNull();
    expect(carve(geometry.toNonIndexed(), new Matrix4(), [cut])).toBeNull();
    expect(geometry.index).toBe(index);
  });
});

describe('a painted box', () => {
  it('can be seen from every side, and glows if it is to', () => {
    const paint = new Painter();
    expect(paint.empty).toBe(true);
    paint.box(-1, 1, -1, 1, 2, 1, 0x808080);
    paint.box(4, 1, -1, 6, 2, 1, 0x808080, true);
    const mesh = new Mesh(paint.geometry());
    for (const way of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const from = new Vector3(...way).multiplyScalar(3).add(new Vector3(0, 1.5, 0));
      const [first] = new Raycaster(from, new Vector3(...way).negate()).intersectObject(mesh);
      expect(first.distance).toBeCloseTo(Math.abs(way[1]) ? 2.5 : 2);
    }
    const colour = mesh.geometry.getAttribute('color');
    expect(colour.getX(colour.count - 1)).toBeGreaterThan(colour.getX(0));
  });
});

describe('a floor as it is drawn', () => {
  const build = (mall: Mall, level: number): LevelModel => {
    const work = LevelModel.build(mall, level, new MallGround(mall).at(level), mallMaterials(), new Mannequins(people()), 1);
    for (;;) {
      const step = work.next();
      if (step.done) return step.value;
    }
  };

  it('has ground under every aisle and a ceiling over it, but for the escalators', () => {
    for (const mall of MALLS) {
      for (const level of [0, streetFloor(mall), mall.floors.length - 1]) {
        const { y, aisles } = mall.floors[level];
        const { group } = build(mall, level);
        const meshes = group.children.filter((child) => !(child instanceof InstancedMesh));
        for (const aisle of aisles) {
          const [x, z] = [(aisle[0] + aisle[2]) / 2 + 0.01, (aisle[1] + aisle[3]) / 2 + 0.01];
          const look = (down: 1 | -1) => new Raycaster(new Vector3(x, y + 1.5, z), new Vector3(0, -down, 0)).intersectObjects(meshes)[0];
          const over = [...flightsFrom(mall, level), ...flightsFrom(mall, level - 1)].some(
            ({ rect }) => x > rect[0] - 0.1 && x < rect[2] + 0.1 && z > rect[1] && z < rect[3],
          );
          if (over) continue;
          expect(look(1)?.distance, `${mall.id} ${level}: floor at ${x}, ${z}`).toBeCloseTo(1.5, 0);
          expect(look(-1)?.distance, `${mall.id} ${level}: ceiling at ${x}, ${z}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('has the names of its shops, the floors and a guide on its boards', () => {
    build(flags, street);
    const written = canvases.all.flatMap((context) => context.of('fillText')).map(({ args }) => args[0]);
    for (const text of ['GAP', 'カフェ', '1F', 'FLAGS', '10F  音楽・映像']) expect(written, text).toContain(text);
    expect(written.some((text) => String(text).startsWith('↑ 2F'))).toBe(true);
    expect(written.some((text) => String(text).startsWith('↓ B1'))).toBe(true);
  });

  it('has the letters of its posters in the colour of the signs they are like', () => {
    for (const level of flags.floors.keys()) build(flags, level);
    const colours = new Map<string, Set<string>>();
    let ground = '';
    for (const { op, args, fillStyle } of canvases.all.flatMap(({ calls }) => calls)) {
      if (op === 'fillRect') ground = fillStyle;
      if (op !== 'fillText') continue;
      const sign = `${args[0]} on ${ground}`;
      colours.set(sign, (colours.get(sign) ?? new Set()).add(fillStyle));
    }
    expect([...colours].filter(([, letters]) => letters.size > 1)).toEqual([]);
  });

  it('gives back what it was drawn with', () => {
    const model = build(flags, 3);
    const parent = new Group().add(model.group);
    const disposed = vi.fn();
    for (const child of model.group.children)
      if (!(child instanceof InstancedMesh)) (child as Mesh).geometry.addEventListener('dispose', disposed);
    model.dispose();
    expect(parent.children).toHaveLength(0);
    expect(disposed).toHaveBeenCalledTimes(3);
  });

  it('has steps that go round and never leave their flight', () => {
    const steps = new Steps(1, mallMaterials().paint);
    const flights = flightsFrom(flags, street);
    const at = (i: number): Vector3 => {
      const matrix = new Matrix4();
      steps.mesh.getMatrixAt(i, matrix);
      return new Vector3().setFromMatrixPosition(matrix);
    };
    steps.update(0, flights);
    const before = at(5);
    steps.update(0.1, flights);
    expect(steps.mesh.visible).toBe(true);
    expect(at(5).distanceTo(before)).toBeGreaterThan(0.05);
    const [{ rect }] = flights;
    for (let i = 0; i < steps.mesh.count; i++) expect(at(i).z > rect[1] && at(i).z < rect[3]).toBe(true);
    steps.update(0.1, []);
    expect(steps.mesh.visible).toBe(false);
  });
});

describe('the malls in the game', () => {
  const uniforms = createSharedUniforms(new Texture(), { minX: 0, maxX: 1, minZ: 0, maxZ: 1 });
  const make = (): Malls => new Malls(MALLS, people(), uniforms, { people: 6, anisotropy: 1 });
  const before = (out: number) => {
    const [x, z] = toWorld(doorInCity(flags, flags.doors[0]), 0, out);
    return { x, z };
  };
  const view = { x: 0, z: 0, fx: 0, fz: 1, cosHalf: 0.5 };

  it('can be none, in a city without them', () => {
    const malls = new Malls([], people(), uniforms, { people: 6, anisotropy: 1 });
    malls.follow(before(0.2), true);
    malls.update(0.1, before(0.2), false);
    expect(malls.inside).toBeNull();
  });

  it('are entered and left on foot through their doors', () => {
    const malls = make();
    malls.follow(before(5), true);
    expect([malls.inside, malls.doorstep, malls.shop, malls.prompt]).toEqual([null, null, null, null]);
    // not from a floor of the station under them
    malls.follow(before(0.2), false);
    expect(malls.inside).toBeNull();
    malls.follow(before(0.2), true);
    expect(malls.inside?.mall).toBe(flags);
    malls.follow(before(-2), false);
    const step = before(2);
    expect(malls.doorstep!.x).toBeCloseTo(step.x);
    expect(malls.doorstep!.z).toBeCloseTo(step.z);
    malls.follow(before(1), false);
    expect(malls.inside).toBeNull();
  });

  it('say which shop or lift one is at', () => {
    const malls = make();
    const ground = malls.enter('flags', 2);
    malls.follow(ground.atLift(0), false);
    expect(malls.prompt).toEqual(['エレベーターに乗る', 'Take the lift', '搭乘電梯']);
    expect(malls.shop).toBeNull();
    const { units, fittings } = ground.at(2);
    malls.follow(ground.front(units[0]), false);
    const shelf = malls.shop!;
    expect([shelf.name, shelf.kind, shelf.spot.kind]).toEqual([
      flags.floors[2].shops[0][0],
      `mall-${flags.floors[2].shops[0][1]}`,
      'shelf',
    ]);
    const [x, z] = toWorld(frameOf(flags), ...fittings[0].till);
    malls.follow({ x, z }, false);
    expect([malls.shop!.id, malls.shop!.spot.kind]).toEqual([shelf.id, 'till']);
    // the goods of its shelves are the ones its till sells
    expect(TRADES[shelf.kind].shelves.map(({ id }) => id)).toEqual([shelf.spot.id]);
  });

  it('draw the floor behind a door that is near, and only the floors one can see from within', () => {
    const malls = make();
    const shown = (): number[] =>
      malls.inner.children
        .flatMap(({ visible, children }) => (visible ? children.filter((child) => child.visible && child instanceof Group) : []))
        .map(() => 1);
    malls.update(0.1, { x: 5000, z: 0 }, false);
    expect(shown()).toHaveLength(0);
    malls.update(0.1, before(10), false);
    for (let i = 0; i < 400 && !malls.complete; i++) malls.build(50);
    expect([malls.complete, shown().length]).toEqual([true, 1]);
    malls.update(0.1, before(10), true);
    expect(shown()).toHaveLength(0);
    const ground = malls.enter('flags', 5);
    const at = ground.atLift(0);
    malls.update(0.1, at, false);
    for (let i = 0; i < 400 && !malls.complete; i++) malls.build(50);
    // the floor over it and the one below come with the escalators
    expect(shown()).toHaveLength(3);
    malls.leave();
    malls.update(0.1, { x: 5000, z: 0 }, false);
    expect(shown()).toHaveLength(0);
  });

  it('are complete after a lift only with the floors over and under it, which show through the escalators', () => {
    const malls = make();
    expect(malls.complete).toBe(true);
    const at = malls.enter('flags', 5).atLift(0);
    expect(malls.complete).toBe(false);
    for (let i = 0; i < 400 && !malls.complete; i++) malls.build(50);
    malls.update(0, at, false);
    expect(malls.complete).toBe(true);
  });

  it('open their doors to whoever comes', () => {
    const malls = make();
    const leaf = malls.outer.children[MALLS[0].doors.length].children.at(-1)!;
    malls.update(0.1, before(20), false);
    expect([leaf.visible, leaf.position.x]).toEqual([true, 0]);
    for (let i = 0; i < 60; i++) malls.update(0.1, before(1), false);
    expect([leaf.visible, leaf.position.x > 1.5]).toEqual([false, true]);
  });

  it('have shoppers on the floor one is on', () => {
    const malls = make();
    const player = new Vector3();
    malls.walk(0.1, view, player, false, 0);
    expect(malls.inner.children).toHaveLength(MALLS.length);
    for (const level of [2, 3]) {
      const ground = malls.enter('flags', level);
      const { x, z } = ground.atLift(0);
      malls.walk(0.1, view, player.set(x, 0, z), false, ground.floorAt(level));
      expect(malls.inner.children).toHaveLength(MALLS.length + 1);
    }
    malls.leave();
    malls.walk(0.1, view, player, false, 0);
    expect(malls.inner.children).toHaveLength(MALLS.length);
  });

  it('let the view in at their doors', () => {
    const malls = make();
    const [a, b] = [before(2), before(-2)];
    expect(malls.through(a.x, 1.5, a.z, b.x, 1.5, b.z)).toBe(1);
    expect(malls.through(0, 1.5, 5000, 1, 1.5, 5000)).toBeNull();
  });
});

describe('the floor guide', () => {
  const on = { opening: vi.fn<() => void>(), closed: vi.fn<() => void>(), ride: vi.fn<(level: number) => void>() };
  const row = (label: string): HTMLButtonElement =>
    [...document.querySelectorAll<HTMLButtonElement>('#floors li button')].find(
      (button) => button.querySelector('strong')!.textContent === label,
    )!;

  it('lists the floors from the top, and rides to the one that is pressed', () => {
    Element.prototype.scrollIntoView = vi.fn();
    const guide = new FloorGuide(on);
    guide.show(flags, 3);
    expect([guide.open, on.opening.mock.calls.length]).toEqual([true, 1]);
    expect([...document.querySelectorAll('#floors strong')].map(({ textContent }) => textContent)).toEqual(
      flags.floors.map(({ label }) => label).reverse(),
    );
    expect(document.activeElement).toBe(row('3F'));
    expect(row('1F').textContent).toContain('GAP');
    row('9F').click();
    expect([guide.open, on.ride.mock.calls]).toEqual([false, [[9]]]);
    guide.show(flags, 3);
    row('3F').click();
    element('floors-close').click();
    expect(on.ride).toHaveBeenCalledTimes(1);
  });
});

describe('the plan of a floor on the minimap', () => {
  it('has the shops in their colours round the player', () => {
    const canvas = document.createElement('canvas');
    const ground = new MallGround(flags);
    ground.level = 2;
    const { x, z } = ground.atLift(0);
    drawMallFloor(canvas.getContext('2d')!, ground, x, z, 3);
    const colours = canvases
      .of(canvas)
      .of('fill')
      .map(({ fillStyle }) => fillStyle);
    expect(colours).toContain('#ffd400');
    expect(colours.length).toBeGreaterThan(5);
  });
});

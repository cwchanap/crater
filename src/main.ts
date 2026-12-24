import { ACESFilmicToneMapping, Group, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three';
import { createWordAtlas } from './boards';
import { CameraRig } from './camera';
import { CollisionWorld } from './collision';
import { Crowd } from './crowd';
import { element, Hud, onPress, type Pose } from './hud';
import { Input, type Action } from './input';
import { angleDelta, clamp, forwardFromYaw } from './math';
import { Places } from './places';
import { Player, PLAYER_RADIUS } from './player';
import { Post } from './post';
import { createBeacons, Props } from './props';
import { AdaptiveResolution } from './quality';
import { RoadSurface } from './roadSurface';
import { buildCity } from './scene';
import { createSharedUniforms } from './shading';
import { count, Shop } from './shop';
import { ShopPanel } from './shopPanel';
import { Signs } from './signs';
import { Sky, type TimeOfDay } from './sky';
import { StoreRooms } from './storeRooms';
import { Stores } from './stores';
import { FLEET, Traffic } from './traffic';
import { Underground } from './underground';
import { Vehicles } from './vehicles';
import { loadWorld, type Landmark } from './world';

declare global {
  interface Window {
    __crater: CraterDebug;
  }
}

/** Hooks for automated testing. */
interface CraterDebug {
  ready: Promise<void>;
  /** `sheet` puts the player on that sheet of station.json instead of the street. */
  setPose(x: number, z: number, yaw: number, pitch?: number, distance?: number, sheet?: number): void;
  setTime(time: TimeOfDay): void;
  step(dt: number): void;
  renderOnce(): void;
  /** Stop adapting the resolution and draw at this pixel ratio, or the screen's own if that is lower. */
  holdResolution(ratio: number): void;
  stats(): Record<string, unknown>;
  stop(): void;
  start(): void;
}

const title = element('title');
const status = element('status');

function showProgress(fraction: number): void {
  const percent = Math.round(fraction * 100);
  element('progress').setAttribute('aria-valuenow', String(percent));
  element('progress-fill').style.width = `${percent}%`;
}

function fail(message: string, retry: boolean): void {
  status.textContent = message;
  element('start').hidden = true;
  const button = element('retry');
  button.hidden = !retry;
  button.addEventListener('click', () => location.reload());
  title.classList.remove('leaving', 'ready');
}

/** Draws every object once, in view or not, so that nothing is left to hand to the GPU later. */
function drawEverything(scene: Scene, draw: () => void): void {
  const restore: (() => void)[] = [];
  scene.traverse((node) => {
    const { visible, frustumCulled } = node;
    node.visible = true;
    node.frustumCulled = false;
    restore.push(() => Object.assign(node, { visible, frustumCulled }));
  });
  draw();
  for (const undo of restore) undo();
}

function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  return renderer;
}

async function boot(): Promise<CraterDebug> {
  const canvas = element<HTMLCanvasElement>('view');
  let renderer: WebGLRenderer;
  try {
    renderer = createRenderer(canvas);
  } catch (error) {
    fail(
      'This walk needs WebGL 2, which this browser or device does not offer.\nTry a current Chrome, Safari, Firefox or Edge with hardware acceleration on.',
      false,
    );
    throw error;
  }

  const world = await loadWorld('./world/', showProgress).catch((error: unknown) => {
    fail(`The city could not be loaded.\n${error instanceof Error ? error.message : String(error)}`, true);
    throw error;
  });
  status.textContent = 'Building the streets…';

  const phone = window.matchMedia('(pointer: coarse)').matches;
  if (phone) document.body.classList.add('touch');
  const { data } = world;
  const uniforms = createSharedUniforms(world.glow, data.bounds);
  const scene = new Scene();
  const collision = new CollisionWorld(world.polygons, data.bounds);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // before buildCity, which takes the model apart and gives it materials of its own
  const surface = RoadSurface.of(world.city);
  const words = createWordAtlas(anisotropy);
  const city = buildCity(world.city, data.bounds, uniforms, words);
  const rooms = new StoreRooms(data.stores);
  const places = new Places(collision, world.station, city.ceiling, rooms);
  const stores = new Stores(world.store, rooms);
  const underground = new Underground(world, places, uniforms, words, { people: phone ? 70 : 170, anisotropy });
  const sky = new Sky(scene, uniforms, phone ? 1024 : 2048);
  const player = new Player(world.character, uniforms);
  const props = new Props(world.props, data.props, uniforms, data.traffic);
  const traffic = new Traffic(data.traffic, FLEET, data.walks);
  const vehicles = new Vehicles(world.props, traffic, uniforms);
  const crowd = new Crowd(world.props, data.walks, collision, uniforms, phone ? 110 : 260, { road: traffic, surface });
  const rig = new CameraRig();

  const first = data.landmarks[0];
  const [startX, startZ, startYaw] = first ? first.spawn : [0, 0, 0];
  const signs = new Signs(data.signs, uniforms, { pageSize: phone ? 1024 : 2048, maxPages: 12, anisotropy }, startX, startZ);
  // everything that goes out of sight together when the player is down in the station
  const outdoors = new Group();
  outdoors.add(
    city.group,
    props.group,
    crowd.group,
    vehicles.group,
    signs.group,
    stores.group,
    createBeacons(world.polygons, uniforms),
    underground.street,
  );
  scene.add(outdoors, sky.group, player.object, underground.inside);

  const post = new Post(renderer, phone ? 2 : 4);
  // a 2x screen has four times the pixels of a 1x one: start at 1.5, and let a fast desktop climb
  const dpr = window.devicePixelRatio;
  const resolution = new AdaptiveResolution(Math.min(dpr, phone ? 1.5 : 2), phone ? 30 : 55, Math.min(dpr, 1.5));
  let adapting = true;
  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(resolution.ratio);
    renderer.setSize(width, height, false);
    post.setSize(Math.round(width * resolution.ratio), Math.round(height * resolution.ratio));
    rig.resize(width, height);
  };
  window.addEventListener('resize', resize);
  resize();

  let started = false;
  let movedOnce = false;
  let elapsed = 0;

  const pose = (): Pose => ({
    x: player.position.x,
    z: player.position.z,
    heading: rig.yaw,
    facing: rig.firstPerson ? rig.yaw : player.yaw,
    below: player.ground < -1.5 ? player.sheet : null,
    store: stores.inside,
  });

  /** Cars are solid: moves the player out of any, sliding along walls rather than into them. */
  const clearOfCars = (): void => {
    if (player.sheet !== null) return;
    const push = traffic.pushOut(player.position.x, player.position.z, PLAYER_RADIUS);
    if (push) player.push(push.x, push.z, places);
  };

  const teleport = (x: number, z: number, yaw: number, sheet: number | null = null): void => {
    player.teleport(x, z, yaw, places, sheet);
    clearOfCars();
    rig.yaw = yaw;
    rig.snap();
    crowd.reset();
    underground.reset();
    underground.light(Infinity, player.position.x, player.position.z, player.room.value);
  };
  const travel = (landmark: Landmark): void => {
    const [x, z, yaw] = landmark.spawn;
    const sheet = landmark.sheet ?? null;
    const free = places.findFree(x, z, sheet, PLAYER_RADIUS);
    const room = sheet === null ? 4.5 : 3.5;
    const at = places.withRoomBehind(free, yaw, room, PLAYER_RADIUS);
    teleport(at.x, at.z, yaw, sheet);
    // tall places are best met looking up
    const lookUp = clamp(Math.atan2(landmark.height * 0.45, Math.hypot(landmark.x - x, landmark.z - z) + 10), -0.06, 0.6);
    rig.pitch = sheet === null ? lookUp : -0.06;
  };
  const hud = new Hud(data, world.minimap, travel, world.station, places);

  const setTime = (time: TimeOfDay, instant = false): void => {
    sky.set(time, instant);
    hud.setTime(time);
  };

  /** A dialog takes over: whatever was held is let go, and the mouse comes back. */
  const letGo = (): void => {
    input.release();
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const shop = new Shop();
  const panel = new ShopPanel(shop, {
    opening: () => {
      input.enabled = false;
      letGo();
    },
    closed: () => {
      input.enabled = started;
      canvas.focus({ preventScroll: true });
    },
  });

  const onAction = (action: Action): void => {
    if (action === 'use') {
      panel.use();
    } else if (action === 'bag') {
      panel.bag();
    } else if (action === 'view') {
      rig.firstPerson = !rig.firstPerson;
      rig.snap();
    } else if (action === 'time') {
      setTime(sky.time === 'night' ? 'day' : 'night');
    } else {
      letGo();
      hud.togglePlaces(pose());
    }
  };
  const input = new Input(canvas, element('stick'), onAction, () => document.body.classList.add('touch'));

  // after a mouse or finger press the keyboard goes back to walking; keyboard users keep their focus
  document.addEventListener('click', (e) => {
    if (e.detail > 0 && !hud.placesOpen && !panel.open && e.target instanceof Element && e.target.closest('button'))
      canvas.focus({ preventScroll: true });
  });
  element('btn-places').addEventListener('click', () => onAction('map'));
  element('minimap-button').addEventListener('click', () => onAction('map'));
  element('btn-time').addEventListener('click', () => onAction('time'));
  element('btn-view').addEventListener('click', () => onAction('view'));
  // the dialog hands focus back to the button that opened it, where Space would open it again
  element('places').addEventListener('close', () => canvas.focus({ preventScroll: true }));
  onPress(element('btn-jump'), () => input.jump());
  onPress(element('btn-run'), (button) => {
    input.runLatched = !input.runLatched;
    button.setAttribute('aria-pressed', String(input.runLatched));
  });

  const simulate = (dt: number): void => {
    elapsed += dt;
    uniforms.uTime.value = elapsed;
    const [dyaw, dpitch] = input.takeLook();
    rig.look(dyaw, dpitch);
    rig.zoom(input.takeZoom());

    const movement = input.movement();
    const jump = input.takeJump();
    player.update(dt, { ...movement, jump }, rig.yaw, rig.firstPerson, places);
    underground.light(dt, player.position.x, player.position.z, player.room.value);
    // the traffic runs on over the station, but the crowd up there stands still: no car should wait for it
    if (outdoors.visible) for (const w of crowd.walkers.list) if (w.walk) traffic.person(w.x, w.z);
    if (player.sheet === null) traffic.person(player.position.x, player.position.z);
    traffic.update(dt, elapsed, player.position);
    clearOfCars();
    if (player.speed > 0.5) {
      if (!movedOnce) hud.dismissHint();
      movedOnce = true;
      // walking sideways or forward gently brings the camera round behind, as long as the mouse is idle
      if (document.body.classList.contains('touch') && dyaw === 0 && movement.y > -0.3) {
        rig.yaw += angleDelta(rig.yaw, player.yaw) * Math.min(1, dt * 0.7);
      }
    }
    rig.update(dt, player.position, player.hop, places.surroundings(player.sheet, player.position, player.ground));
    player.object.visible = !rig.hidesPlayer;
    stores.update(dt, player.position, player.sheet === null, rig.camera.position);
    player.shopLight(dt, stores.inside !== null);
    panel.update(stores.inside, stores.spot);
    sky.update(dt, player.position.x, player.position.z);
    props.update(player.position.x, player.position.z);

    const [fx, fz] = forwardFromYaw(rig.yaw);
    const camera = rig.camera;
    const halfFov = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const view = { x: camera.position.x, z: camera.position.z, fx, fz, cosHalf: Math.cos(halfFov + 0.25) };
    const wasShown = outdoors.visible;
    if (underground.show(scene, sky, outdoors, player.sheet, player.ground, camera.position)) {
      // whoever was left standing when the city went out of sight may be far behind by now
      if (!wasShown) crowd.reset();
      crowd.update(dt, view, player.position, rig.firstPerson, player.sheet === null ? player.ground : null);
      vehicles.update(view, camera.position, player.position, rig.firstPerson);
    }
    underground.update(dt, view, player.position, rig.firstPerson, player.sheet === null ? null : player.ground);
  };

  const render = (): void => {
    renderer.info.reset();
    post.render(scene, rig.camera, underground.bloom(rig.camera.position.y, uniforms.uNight.value));
  };

  let frame = 0;
  let last = performance.now();
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    input.enabled = started && !hud.placesOpen && !panel.open;
    simulate(dt);
    signs.update(started ? 3 : 14, player.position.x, player.position.z);
    // loading and sign building would read as a slow device. Resizing clears the canvas, so it comes before drawing
    if (adapting && started && signs.done && resolution.sample(dt)) resize();
    render();
    hud.update(now, pose());
  };

  const enter = (): void => {
    if (started) return;
    started = true;
    input.enabled = true;
    title.classList.add('leaving');
    element('hud').hidden = false;
    canvas.focus({ preventScroll: true });
  };

  setTime('night', true);
  if (first) travel(first);
  else teleport(startX, startZ, startYaw);
  simulate(0);
  // letter the boards around the start now, so the first view is complete
  const { x, z } = player.position;
  while (signs.pendingWithin(x, z, 200)) {
    // in big bites: a background tab is only given a timer once a second
    signs.update(120, x, z);
    await new Promise((resolve) => setTimeout(resolve));
  }
  // compile shaders behind the title screen rather than on the first step
  await post.compile(scene, rig.camera);
  // then draw it all once, by day: geometry is otherwise uploaded when it first comes into view, and the shadow
  // shaders are only built at the first switch to day, each a hitch in mid-walk
  sky.set('day', true);
  drawEverything(scene, render);
  sky.set('night', true);

  showProgress(1);
  status.textContent = '';
  title.classList.add('ready');
  const start = element('start');
  start.hidden = false;
  start.addEventListener('click', enter);
  start.focus();
  frame = requestAnimationFrame(loop);

  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    fail('The graphics context was lost, usually because the device ran short of memory.', true);
  });

  return {
    ready: Promise.resolve(),
    setPose(x, z, yaw, pitch = -0.06, distance = 5.5, sheet) {
      enter();
      title.hidden = true;
      rig.pitch = pitch;
      rig.distance = distance;
      teleport(x, z, yaw, sheet ?? null);
      simulate(0);
      hud.refresh(pose());
    },
    setTime(time) {
      setTime(time, true);
      simulate(0);
    },
    step(dt) {
      input.enabled = started && !hud.placesOpen && !panel.open;
      for (let left = dt; left > 1e-6; left -= 1 / 60) simulate(Math.min(left, 1 / 60));
      signs.update(40, player.position.x, player.position.z);
      hud.refresh(pose());
    },
    renderOnce() {
      render();
    },
    holdResolution(ratio) {
      adapting = false;
      resolution.ratio = Math.min(ratio, window.devicePixelRatio);
      resize();
    },
    stats() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        programs: renderer.info.programs?.length ?? 0,
        pixelRatio: resolution.ratio,
        signsDone: signs.done,
        signCount: signs.total,
        time: sky.time,
        player: { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.yaw, speed: player.speed },
        camera: new Vector3().copy(rig.camera.position).toArray(),
        firstPerson: rig.firstPerson,
        place: player.sheet === null ? 'street' : world.station.sheets[player.sheet].id,
        cars: traffic.cars.length,
        carsDrawn: vehicles.drawn,
        carsRescued: traffic.rescued,
        store: stores.inside,
        spot: stores.spot?.id ?? null,
        purse: shop.purse,
        basket: count(shop.basket),
        bag: count(shop.bag),
        people: crowd.walkers.list.filter((w) => w.walk).map((w) => [w.x, w.z]),
      };
    },
    stop() {
      cancelAnimationFrame(frame);
    },
    start() {
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
  };
}

// The hook exists from the start so tests can await `ready`; the rest is filled in once loaded.
const hook = {} as CraterDebug;
window.__crater = hook;
hook.ready = boot().then((debug) => {
  Object.assign(hook, debug, { ready: hook.ready });
});

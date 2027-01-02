import { ACESFilmicToneMapping, Color, Group, PCFShadowMap, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer } from 'three';
import centralBuildings from '../data/central/buildings.glb?url';
import type { Apartment } from './apartments';
import { BagApp } from './bagApp';
import { Bikes } from './bikes';
import { BikesApp } from './bikesApp';
import { createWordAtlas } from './boards';
import { CameraRig, EYE_HEIGHT, type Surroundings } from './camera';
import { CarCamera } from './carCamera';
import { catalogue } from './catalogue';
import { applyCentralGuide } from './central';
import { GlowWindow } from './cityMap';
import { cityAt } from './cities';
import { nameOf } from './cityNames';
import { Collection } from './collection';
import { CollisionWorld, type Point } from './collision';
import { Crowd } from './crowd';
import { Customers } from './customers';
import { Dining } from './dining';
import { Dishes } from './dishes';
import { element } from './dom';
import { Entrances } from './entrances';
import { TRADES } from './goods';
import { doorstep, Homes } from './homes';
import { Gallery } from './gallery';
import { GamesApp } from './gamesApp';
import { HomesApp } from './homesApp';
import { FloorGuide } from './floorGuide';
import { Hud, type Pose } from './hud';
import { Input, onPress, type Action } from './input';
import { DAYLIT, Interior, LAMPLIT } from './interior';
import { onLanguage, reading, signed, startLanguage, t, type Words } from './language';
import { LeasePanel } from './leasePanel';
import { JobPanel } from './jobPanel';
import { withStaffDoor, WORKPLACE, WorkRecord } from './jobs';
import { JobsApp } from './jobsApp';
import { fillLine } from './line';
import { cutsFor, inDoorway, mallLandmarks, Malls, MALLS, MALL_LIGHT } from './malls';
import { angleDelta, forwardFromYaw, rightFromYaw } from './math';
import { Notices, say, yen } from './notices';
import { Phone, type PhoneApp } from './phone';
import { PhotoCamera } from './photoCamera';
import { Photos } from './photos';
import { Places, type Ground } from './places';
import { DINER_LIGHT, Player, PLAYER_RADIUS, SHOP_LIGHT } from './player';
import { Post } from './post';
import { Progress, type Walk } from './progress';
import { createBeacons, Props } from './props';
import { AdaptiveResolution } from './quality';
import { Passengers } from './passengers';
import { RailSigns } from './railSigns';
import { Railway, withRailway } from './railway';
import { Rental, SERVICES, type RentedBike } from './rental';
import { Ride } from './ride';
import { City } from './scene';
import { createSharedUniforms } from './shading';
import { count, Shop } from './shop';
import { ShiftHud } from './shiftHud';
import { SettingsPanel } from './settingsPanel';
import { ShopPanel } from './shopPanel';
import { sightline, Sightseeing, subjectOf } from './sightseeing';
import { Signs } from './signs';
import { Sky, type TimeOfDay } from './sky';
import { Sound } from './sound';
import { addressOf, StoreRooms, toWorld } from './storeRooms';
import { showStart } from './startButtons';
import { Stores } from './stores';
import { nextTask } from './task';
import { TILE_RANGE, tileAt, tileGrid, Tiles, tilesWithin } from './tiles';
import { addLine, addTokyo, joinMaps, loadLines, loadGuides, models, sea, skyline, trains as trainFiles } from './tokyo';
import { Traffic } from './traffic';
import { Trains } from './trains';
import { HEADWAY } from './timetable';
import { arrivalPitch, FastTravel, travelBoard, type Destination, type Trip } from './travel';
import { Underground } from './underground';
import { Vehicles } from './vehicles';
import { districtAt, locate } from './wayfinding';
import { loadWorld, type BikeStation, type Landmark, type Sign, type StoreSite, type WorldData } from './world';
import { Work } from './work';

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
  /**
   * Resolves once any trip is over, every tile in range is in and all their signs are lettered. With the draw loop
   * stopped it does that work itself.
   */
  settled(): Promise<void>;
  /** Puts the player before a lift of a mall on a floor, by their names in data/malls/, or at a place on it. */
  visit(mall: string, floor: string, at?: { x: number; z: number; yaw: number }): void;
  /** Carries the player on to (x, z) without starting anything afresh, for the benchmark's straight run. */
  glide(x: number, z: number, yaw: number): void;
  renderOnce(): void;
  /** Stop adapting the resolution and draw at this pixel ratio, or the screen's own if that is lower. */
  holdResolution(ratio: number): void;
  stats(): Record<string, unknown>;
  /**
   * Sets the line's clock to `seconds` after a train of track `line` arrives at its stop `stop`, and puts the player on
   * that platform by one of its doors, or `aboard` it there.
   */
  ride(line: number, stop: number, seconds: number, aboard?: boolean): void;
  stop(): void;
  start(): void;
}

const title = element('title');
const status = element('status');

function showProgress(fraction: number): void {
  const line = element('progress');
  line.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  fillLine(line, fraction);
}

/** What is written over the title's progress line. */
const showStatus = (words: Words): void => {
  message = words;
  say(status, t(words));
};
let message: Words = ['街を読み込んでいます…', 'Loading the city…', '正在載入城市…'];
onLanguage(() => showStatus(message));
startLanguage();

function fail(words: Words, retry: boolean): void {
  showStatus(words);
  for (const id of ['start', 'start-over', 'sure']) element(id).hidden = true;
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

/** s the view takes to come round behind a bike. */
const SETTLE = 0.8;
/** rad: how the view of the player at a table is turned from the way they face, and how it looks down onto the dish. */
const SEATED_VIEW = { behind: { yaw: 0.75, pitch: -0.36 }, own: { yaw: 0, pitch: -0.62 } };

/** s of play between two looks at where the player is, to go on from there another time. */
const SAVE_EVERY = 5;

/** Where the walk starts: where the last one was left, or at the first landmark. */
const startOf = (data: WorldData, left: Walk | null): [x: number, z: number, yaw: number] =>
  left ? [left.x, left.z, left.yaw] : (data.landmarks[0]?.spawn ?? [0, 0, 0]);

function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  return renderer;
}

async function boot(): Promise<CraterDebug> {
  // draws the title's line before any of the download is in
  showProgress(0);
  const canvas = element<HTMLCanvasElement>('view');
  let renderer: WebGLRenderer;
  try {
    renderer = createRenderer(canvas);
  } catch (error) {
    fail(
      [
        'この散歩にはWebGL 2が必要ですが、このブラウザまたは端末では使えません。\n最新のChrome、Safari、Firefox、Edgeで、ハードウェアアクセラレーションを有効にしてお試しください。',
        'This walk needs WebGL 2, which this browser or device does not offer.\nTry a current Chrome, Safari, Firefox or Edge with hardware acceleration on.',
        '這趟散步需要WebGL 2，但此瀏覽器或裝置不支援。\n請改用最新版的Chrome、Safari、Firefox或Edge，並開啟硬體加速。',
      ],
      false,
    );
    throw error;
  }

  const phone = window.matchMedia('(pointer: coarse)').matches;
  if (phone) document.body.classList.add('touch');
  const range = TILE_RANGE[phone ? 'phone' : 'desktop'];

  const progress = new Progress();
  const { left } = progress;
  const firstTiles = (data: WorldData): string[] => {
    const [x, z] = startOf(data, left);
    return tilesWithin(tileGrid(data), x, z, range.near);
  };
  // Like the sound pack, the posters are absent on builds without DVC.
  const [posterUrl] = Object.values(import.meta.glob<string>('./posters.webp', { eager: true, query: '?url', import: 'default' }));
  const { world, bounds, maps, trainModels, posters } = await Promise.all([
    loadWorld('./world/', showProgress, firstTiles),
    loadGuides(),
    loadLines(),
    // Keep the painted panels if the optional sheet fails to load or decode.
    posterUrl ? new TextureLoader().loadAsync(posterUrl).catch(() => undefined) : undefined,
  ])
    .then(async ([world, guides, lines, posters]) => {
      showStatus(['街をつくっています…', 'Building the streets…', '正在建造街道…']);
      const bounds = addTokyo(world.data, world.polygons, Object.values(guides), world.railway);
      for (const line of lines) addLine(world.data, world.railway, line);
      applyCentralGuide(world.data, world.polygons);
      world.skyline.add(
        ...(await Promise.all([
          world.loadTile('east-skyline', skyline),
          world.loadTile('sea', sea),
          world.loadTile('central-buildings', centralBuildings),
        ])),
      );
      const load = async ([code, url]: [string, string]) => [code, await world.loadTile(`train-${code}`, url)] as const;
      const trainModels = Object.fromEntries(await Promise.all(Object.entries(trainFiles).map(load)));
      return { world, bounds, maps: joinMaps(world, guides), trainModels, posters };
    })
    .catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      fail([`街を読み込めませんでした。\n${reason}`, `The city could not be loaded.\n${reason}`, `無法載入城市。\n${reason}`], true);
      throw error;
    });

  const { data } = world;
  const inCity = MALLS.filter(
    ({ at: [x, z] }) => x > data.bounds.minX && x < data.bounds.maxX && z > data.bounds.minZ && z < data.bounds.maxZ,
  );
  data.landmarks.push(...mallLandmarks(inCity).filter((mall) => data.districts.some((d) => d.id === mall.district)));
  const glow = new GlowWindow(maps.glow, phone ? 4 : 2);
  const uniforms = createSharedUniforms(glow.texture, bounds);
  const [startX, startZ, startYaw] = startOf(data, left);
  glow.follow(startX, startZ, uniforms.uGlowRect.value);
  const scene = new Scene();
  const collision = new CollisionWorld(world.polygons, bounds);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const words = createWordAtlas(anisotropy);
  const grid = tileGrid(data);
  const city = new City(world.skyline, data, uniforms, words, cutsFor(inCity));
  const rooms = new StoreRooms(withStaffDoor(data.stores));
  const line = withRailway(world.station, world.railway);
  const places = new Places(collision, line.station, city.ceiling, rooms, data.boards, line.raised, data.roofs);
  const stores = new Stores(world.stores, rooms, grid, anisotropy);
  const workplace = rooms.data.kinds[WORKPLACE];
  const customers = new Customers(world.props, workplace);
  const dishes = new Dishes(world.stores);
  const underground = new Underground(world, places, uniforms, words, { people: phone ? 70 : 170, anisotropy });
  const bay = data.districts.find((district) => district.bay)?.bay;
  const sky = new Sky(scene, uniforms, phone ? 1024 : 2048, bay);
  const player = new Player(world.character, uniforms);
  const props = new Props(world.props, data.props, uniforms, data.traffic);
  const traffic = new Traffic(data.traffic, data.walks);
  const vehicles = new Vehicles(world.props, traffic, uniforms);
  const crowd = new Crowd(world.props, data.walks, collision, uniforms, phone ? 130 : 420, {
    road: traffic,
    surface: city.road,
    busy: data.busy,
  });
  const malls = new Malls(inCity, world.props, uniforms, { people: phone ? 16 : 40, anisotropy });
  const rig = new CameraRig();
  const shop = new Shop();
  const sound = new Sound();
  const notices = new Notices(() => onAction('use'));
  const collection = new Collection();
  const photos = new Photos();
  const rental = new Rental(data.bikes, shop, (words) => notices.tell(words));
  const bikes = new Bikes(world.props, rental, uniforms);
  const railway = new Railway(
    world.railway,
    places,
    world.station.sheets.length,
    player,
    {
      beep: () => sound.play('gate', 0.15),
      pay: (amount) => shop.spend(amount),
      tell: (words) => notices.tell(words),
      passed: (station, way) => collection.pass(world.railway.stations[station].id, way),
    },
    // the line has been running all day: a walk starts at any moment of it
    Math.random() * HEADWAY * 10,
  );
  if (posters) {
    posters.colorSpace = SRGBColorSpace;
    posters.anisotropy = anisotropy;
  }
  // every kind of train that runs: how it is drawn, and what the camera meets inside it
  const kinds = [...new Map(railway.lines.map(({ consist, data }) => [consist, data.line?.code])).entries()].map(([consist, code]) => {
    const model = code === undefined ? world.train : trainModels[code];
    return {
      consist,
      trains: new Trains(model, world.railway, railway.lines, consist, uniforms, anisotropy, code === undefined ? posters : undefined),
      camera: new CarCamera(model, consist.spec.length),
    };
  });
  const platforms = world.station.sheets.length;
  const passengers = new Passengers(world.props, world.railway, railway.lines, places, platforms, uniforms, phone ? 30 : 70);
  const homes = new Homes(data.apartments, shop);
  const entrances = new Entrances(homes, uniforms);
  const interior = new Interior(uniforms);

  const railSigns = new RailSigns(world.railway, anisotropy, posters);
  const signs = new Signs(uniforms, { density: phone ? 26 : 52, pageSize: phone ? 1024 : 2048, anisotropy });
  const signsOfTile = new Map<string, Sign[]>(grid.names.map((name) => [name, []]));
  for (const sign of data.signs) if (!inDoorway(inCity, sign)) signsOfTile.get(tileAt(grid, sign.x, sign.z))?.push(sign);
  const tiles = new Tiles(grid, range, {
    load: (name) => world.loadTile(name, models[name]),
    *show(name, model) {
      yield* city.show(name, model);
      signs.add(name, signsOfTile.get(name) ?? []);
      stores.show(name);
    },
    hide(name) {
      city.hide(name);
      signs.remove(name);
      stores.hide(name);
    },
  });
  // everything that goes out of sight together when the player is down in the station
  const outdoors = new Group();
  outdoors.add(
    city.group,
    props.group,
    crowd.group,
    vehicles.group,
    signs.group,
    stores.group,
    customers.group,
    dishes.group,
    bikes.group,
    ...kinds.map((kind) => kind.trains.group),
    passengers.group,
    railSigns.group,
    entrances.group,
    malls.outer,
    createBeacons(world.polygons, uniforms),
    underground.street,
  );
  scene.add(outdoors, sky.group, player.object, underground.inside, interior.group, malls.inner);
  // the collision has its own copy of every footprint in the city
  world.polygons.length = 0;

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

  /** s for which the view still comes round behind a bike that has just been got on. */
  let settling = 0;
  let movedOnce = false;
  let elapsed = 0;

  /** Whatever the player walks about in. */
  const ground = (): Ground => homes.room ?? malls.inside ?? places;

  const pose = (): Pose => ({
    x: player.position.x,
    z: player.position.z,
    heading: rig.yaw,
    facing: rig.firstPerson ? rig.yaw : player.yaw,
    below: player.ground < -1.5 ? player.sheet : null,
    store: stores.inside,
    home: homes.at,
    indoors: homes.room !== null,
    mall: malls.inside && { ground: malls.inside, shop: malls.shop },
    station: rental.station,
    bike: rental.bike,
    rail: railway.place(),
  });

  /** Is the player on the ground of the city, rather than on a floor of the station or the line, aboard a train, in a mall or up in an apartment? */
  const inStreet = (): boolean => player.sheet === null && !player.carrier && !homes.room && !malls.inside;

  /** Cars are solid: moves the player out of any, sliding along walls rather than into them. */
  const clearOfCars = (): void => {
    if (!inStreet()) return;
    const push = traffic.pushOut(player.position.x, player.position.z, player.radius);
    if (push) player.push(push.x, push.z, places);
  };

  const put = (x: number, z: number, yaw: number, sheet: number | null = null): void => {
    sound.stopShots();
    railway.leave();
    player.teleport(x, z, yaw, ground(), sheet);
    settling = 0;
    traffic.reset(player.position);
    clearOfCars();
    rig.yaw = yaw;
    rig.snap();
    crowd.reset();
    passengers.reset();
    underground.reset();
    underground.light(Infinity, player.position.x, player.position.z, player.room.value);
  };
  /** Puts the player anywhere in the city; out of an apartment or a mall, if they were in one. */
  const teleport: typeof put = (...at) => {
    homes.leave();
    malls.leave();
    // a rental bike stays in its own city, where its stations are
    if (cityAt({ x: at[0] }) !== cityAt(player.position)) {
      rental.leave();
      mountOrNot();
    }
    put(...at);
  };
  /** As `teleport`, with `room` metres behind them for the camera. */
  const stand = (x: number, z: number, yaw: number, room: number, sheet: number | null = null): void => {
    const free = places.findFree(x, z, sheet, PLAYER_RADIUS);
    const at = places.withRoomBehind(free, yaw, room, PLAYER_RADIUS);
    teleport(at.x, at.z, yaw, sheet);
  };
  const arrive = (landmark: Landmark): void => {
    const [x, z, yaw] = landmark.spawn;
    const sheet = landmark.sheet ?? null;
    stand(x, z, yaw, sheet === null ? 4.5 : 3.5, sheet);
    rig.pitch = arrivalPitch(landmark);
  };

  /**
   * Loads and drops tiles around the player and letters their signs: in the walk one part of a tile a frame and about
   * 3 ms of signs. Those of a railway station go up all at once. `spare` is how many ms may go on it where a long frame
   * is not seen: tiles go up for as long as that lasts, and the signs have what they leave of it. True if it put
   * anything up.
   */
  const stream = (spare?: number): boolean => {
    const { x, z } = player.position;
    const start = performance.now();
    const tilesUp = tiles.update(x, z, spare);
    const stationUp = railSigns.hang(x, z, railway.lines, railway.clock);
    const signsUp = signs.update(spare === undefined ? 3 : spare - (performance.now() - start), x, z);
    return tilesUp || stationUp || signsUp;
  };
  /** Whether the tiles within `near` metres of the player are in, and the signs within `lettered` are up. */
  const around = (near: number, lettered: number): boolean => {
    const { x, z } = player.position;
    return tiles.isIn(x, z, near) && !signs.pendingWithin(x, z, lettered);
  };
  const trip = new FastTravel(travelBoard(data.districts));
  let started = false;
  const travel = (landmark: Landmark): void => {
    // before the walk there is nothing to hide
    if (!started) return arrive(landmark);
    input.release();
    trip.start(
      { lines: signed(nameOf(landmark)), district: landmark.district },
      { move: () => arrive(landmark), ready: () => around(250, 120) && malls.complete },
    );
    // at once: a key pressed before the next frame would be held all the way
    gateInput();
  };
  /** Goes dark under these names meanwhile. */
  const goTo = ({ x, z }: { x: number; z: number }, to: Omit<Destination, 'district'>, move: Trip['move']): void => {
    input.release();
    const { id: district } = districtAt(data.districts, x, z);
    trip.start({ ...to, district }, { move, ready: () => around(250, 120) && malls.complete });
    gateInput();
  };
  const goHome = (home: Apartment, move: Trip['move']): void =>
    goTo(home, { lines: [`${home.nameJa} ${home.number}`, reading(nameOf(home))] }, move);
  const goUp = (home: Apartment): void =>
    goHome(home, () => {
      // the bike waits in the street
      rental.leave();
      mountOrNot();
      malls.leave();
      const { x, z, yaw } = homes.enter(home).arrival();
      put(x, z, yaw);
      sound.play('lift', 0.2);
      sound.play('enter', 0.32, 1, 0.44);
      rig.pitch = -0.04;
    });
  /** To the street before the building: facing its entrance, or with the back to it on the way out. */
  const goDown = (home: Apartment, out: boolean): void =>
    goHome(home, () => {
      const { x, z, yaw } = doorstep(home, out ? 1.4 : 1.8);
      if (out) {
        teleport(x, z, yaw + Math.PI);
        sound.play('exit');
        sound.play('lift', 0.2, 1, 0.32);
      } else stand(x, z, yaw, 3.5);
      rig.pitch = 0.02;
    });
  /** To another floor of the mall they are in, out of the same lift. */
  const rideLift = (level: number): void => {
    const { at, inside } = malls;
    if (!inside || !at || !('lift' in at)) return;
    const { mall } = inside;
    const { label, theme } = mall.floors[level];
    goTo(player.position, { lines: [`${label} ${theme[0]}`, reading(theme)] }, () => {
      const { x, z, yaw } = malls.enter(mall.id, level).atLift(at.lift);
      put(x, z, yaw);
      sound.play('lift', 0.2);
      rig.pitch = -0.06;
    });
  };
  const sleep = (): void => {
    const morning = sky.time === 'night';
    sound.play('bed');
    sound.play(morning ? 'morning' : 'evening', 0.12, 1, 1.6);
    const from = performance.now();
    input.release();
    trip.start(
      {
        lines: [t(morning ? ['おはようございます', 'Good morning', '早安'] : ['こんばんは', 'Good evening', '晚安']), ''],
        said: true,
        district: '',
      },
      { move: () => setTime(morning ? 'day' : 'night', true), ready: () => performance.now() - from > 1600 },
    );
    gateInput();
  };
  const visit = (home: Apartment): void => (homes.isRented(home) ? goUp(home) : goDown(home, false));
  /** To the front of a bike station, facing the bikes, where E rents one. */
  const cycle = (station: BikeStation): void => {
    const [x, z] = toWorld(station, 0, 1.2);
    goTo(station, { lines: [station.name, t(SERVICES[station.service].names)] }, () => {
      stand(x, z, station.yaw, 3.5);
      // down at the bikes, wherever the player looked before
      rig.pitch = -0.25;
    });
  };
  /** To the pavement before a store, facing its door. */
  const goToStore = (site: StoreSite): void => {
    const [x0, x1] = data.stores.kinds[site.kind].door;
    const [x, z] = toWorld(site, (x0 + x1) / 2, 1.6);
    goTo(site, { lines: [site.name, t(TRADES[site.kind].names)] }, () => {
      stand(x, z, site.yaw, 3.5);
      rig.pitch = -0.06;
    });
  };
  /**
   * To the left of the bike they left somewhere, where one gets on. They are not to be moved off it for the camera's sake, so
   * with a wall behind they look another way.
   */
  const goToBike = (bike: RentedBike): void => {
    const [rx, rz] = rightFromYaw(bike.yaw);
    goTo(bike, { lines: [t(['あなたの自転車', 'Your bike', '你的自行車']), ''], said: true }, () => {
      const at = places.findFree(bike.x - rx * 0.8, bike.z - rz * 0.8, null, PLAYER_RADIUS);
      const hasRoom = (yaw: number): boolean => {
        const { x, z } = places.withRoomBehind(at, yaw, 3.5, PLAYER_RADIUS);
        return x === at.x && z === at.z;
      };
      const ways = [0, Math.PI / 2, -Math.PI / 2, Math.PI].map((turn) => bike.yaw + turn);
      teleport(at.x, at.z, ways.find(hasRoom) ?? bike.yaw);
      rig.pitch = -0.25;
    });
  };
  const hud = new Hud({ ...data, bounds }, maps.minimap, travel, line.station, places, world.railway, homes, visit, cycle, goToStore);

  const setTime = (time: TimeOfDay, instant = false): void => {
    sky.set(time, instant);
    hud.setTime(time);
  };

  /** A dialog takes over: whatever was held is let go, and the mouse comes back. */
  const letGo = (): void => {
    // first: the mouse coming back would else pass for Esc
    input.enabled = false;
    input.release();
    // a bike would roll on for some 50 m unseen and unsteered
    if (player.ride) player.ride.speed = 0;
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const openPlaces = (): void => {
    letGo();
    hud.togglePlaces(pose());
    // the very next key is the panel's already
    gateInput();
  };
  const takeOver = {
    opening: (): void => {
      sound.click();
      letGo();
    },
    closed: (): void => {
      sound.click();
      gateInput();
      canvas.focus({ preventScroll: true });
    },
  };
  const whereabouts = ({ x, z }: Point): Words => {
    const { area, district } = locate(data, x, z);
    return nameOf(area ?? district);
  };
  const homesApp = new HomesApp(homes, shop, {
    player: () => player.position,
    whereabouts: (home) => t(whereabouts(home)),
    visit,
    movedOut: (home) => {
      // nobody stays in a room that is not theirs any more
      if (!homes.room || homes.at !== home) return;
      handset.close();
      goDown(home, true);
    },
  });
  const bagApp = new BagApp(shop);
  const bikesApp = new BikesApp(rental, maps.minimap, bounds, { player: pose, goTo: cycle, goToBike });
  const record = new WorkRecord();
  const jobPanel = new JobPanel({
    ...takeOver,
    sound: (cue) => sound.play(cue, cue === 'scan' ? 0.12 : 0.25),
  });
  const work = new Work(workplace, data.stores.sites, stores.clerk(WORKPLACE), shop, record, jobPanel, {
    started: ({ time }) => {
      setTime(time);
      player.dress(true);
      sound.play('stamp');
    },
    ended: (over) => {
      // either shift, worked to its end, lets out into daylight
      if (over) setTime('day');
      player.dress(false);
      sound.play('clockOut');
      // the wages are in the bank: they are not to be owed any more
      keep();
    },
    tell: (words) => notices.tell(words),
    sound: (cue) => {
      if (cue === 'fill') {
        sound.play('putdown');
        sound.play('stock', 0.32, 1, 0.45);
      } else sound.play(cue === 'crate' ? 'pickup' : 'doorbell', cue === 'crate' ? 0.32 : 0.16);
    },
  });
  const shiftHud = new ShiftHud();
  const hiring = data.stores.sites.filter(({ kind }) => kind === WORKPLACE);
  const jobsApp = new JobsApp(hiring, shop, record, {
    player: () => player.position,
    whereabouts: (site) => t(whereabouts(site)),
    shift: () => work.shift,
    goTo: goToStore,
  });
  const mapApp: PhoneApp = {
    names: ['地図', 'Map', '地圖'],
    icon: 'pin',
    colour: '#c2442b',
    open: () => {
      handset.close();
      openPlaces();
    },
  };
  const all = catalogue(data, world.railway);
  const gallery = new Gallery(all, collection, photos, {
    ...takeOver,
    district: () => districtAt(data.districts, player.position.x, player.position.z).id,
    travel,
    goToStore,
  });
  const galleryApp: PhoneApp = {
    names: ['蒐集帖', 'Gallery', '收藏冊'],
    icon: 'gallery',
    colour: '#17514f',
    open: () => {
      handset.close();
      gallery.show();
    },
  };
  const handset = new Phone(
    [homesApp, bagApp, mapApp, bikesApp, jobsApp, new GamesApp((cue, delay) => sound.play(cue, 0.17, 1, delay)), galleryApp],
    bagApp,
    shop,
    {
      ...takeOver,
      time: () => sky.time,
      place: () => whereabouts(player.position),
    },
  );
  const dining = new Dining(rooms, shop, player, {
    tell: (words) => notices.tell(words),
    // from beside them, over the shoulder that hides the least
    sat: (yaw, side) => {
      const view = SEATED_VIEW[rig.firstPerson ? 'own' : 'behind'];
      rig.yaw = yaw + view.yaw * side;
      rig.pitch = view.pitch;
    },
    served: () => sound.play('basket', 0.42),
    ate: (store, meal) => collection.eat(addressOf(data.stores.sites[store]), meal.id),
  });
  const panel = new ShopPanel(shop, dining, notices, {
    ...takeOver,
    bag: () => onAction('bag'),
    sound: (cue) => sound.play(cue, cue === 'pay' ? 0.22 : 0.42),
  });
  const lease = new LeasePanel(homes, shop, { ...takeOver, paid: () => sound.play('stamp'), enter: goUp });
  const floorGuide = new FloorGuide({ ...takeOver, ride: rideLift });
  const settings = new SettingsPanel(takeOver);
  const dialogOpen = (): boolean =>
    hud.placesOpen || panel.open || lease.open || floorGuide.open || jobPanel.open || handset.isOpen || settings.open || gallery.open;
  /** Does what is on offer at an apartment. False if nothing is. */
  const useHome = (): boolean => {
    const { at, offer } = homes;
    if (!at || !offer) return false;
    if (offer === 'see') lease.show(at);
    else {
      sound.click();
      if (offer === 'enter') goUp(at);
      else if (offer === 'leave') goDown(at, true);
      else sleep();
    }
    return true;
  };

  /** Keeps the player on the bike they have, or off it, whichever rental.ts says. `yaw` is the way it stands, if it is to stay that way. */
  const mountOrNot = (yaw?: number): void => {
    if (rental.riding === (player.ride !== null)) return;
    if (!rental.riding) return player.dismount(ground());
    player.mount(new Ride(yaw ?? rideOff()), places);
    settling = SETTLE;
  };
  const useBike = (): void => {
    const before = rental.bike;
    if (!rental.use()) return;
    if (rental.bike !== before) sound.play('lock');
    else sound.click();
    mountOrNot();
  };
  /** Which way to set off on a bike: as the player looks, or from the racks along the street, wherever there is most room. */
  const rideOff = (): number => {
    if (rental.station === null) return rig.yaw;
    const { x, z } = player.position;
    const out = data.bikes[rental.station].yaw + Math.PI;
    const room = (yaw: number): number => {
      const [fx, fz] = forwardFromYaw(yaw);
      return 14 * collision.raycast(x, 0.6, z, x + fx * 14, 0.6, z + fz * 14) - Math.abs(angleDelta(rig.yaw, yaw));
    };
    return [out - Math.PI / 2, out + Math.PI / 2, out].reduce((a, b) => (room(b) > room(a) + 0.01 ? b : a));
  };

  const onAction = (action: Action): void => {
    // for the moment until the next customer steps up there is nothing to do behind the counter
    if (trip.active || work.behind) return;
    if (action === 'use') {
      if (work.use() || panel.use()) return;
      if (malls.inside && malls.prompt) return floorGuide.show(malls.inside.mall, malls.inside.level);
      if (dining.use() || railway.use()) sound.click();
      else if (!useHome()) useBike();
      return;
    }
    if (action === 'bag') return handset.takeOut('bag');
    if (action === 'phone') return handset.takeOut();
    if (action === 'settings') return settings.show();
    if (action === 'lock' && rig.firstPerson) return;
    sound.click();
    if (action === 'view') {
      // a bike goes on straight, not to where a free camera happened to look
      if (player.ride && !rig.turnsPlayer) rig.yaw = player.ride.yaw;
      rig.firstPerson = !rig.firstPerson;
      // whichever way they last stepped out of sight, they are seen standing as the view looked
      if (!rig.firstPerson) player.faceView();
      rig.snap();
      // first person has nothing to lock
      element<HTMLButtonElement>('btn-lock').disabled = rig.firstPerson;
    } else if (action === 'lock') {
      rig.locked = !rig.locked;
      element('btn-lock').setAttribute('aria-pressed', String(rig.locked));
      // someone on a bike rides on, and the camera comes round behind
      settling = rig.locked ? SETTLE : 0;
    } else if (action === 'time') {
      setTime(sky.time === 'night' ? 'day' : 'night');
    } else openPlaces();
  };
  const input = new Input(canvas, element('stick'), onAction, () => document.body.classList.add('touch'));
  /** Walking and looking are off on the title screen, under a dialog and on a trip. */
  const gateInput = (): void => {
    input.enabled = started && !dialogOpen() && !trip.active && !work.behind;
  };

  // after a mouse or finger press the keyboard goes back to walking; keyboard users keep their focus, and so does the title
  document.addEventListener('click', (e) => {
    if (started && e.detail > 0 && !dialogOpen() && e.target instanceof Element && e.target.closest('button'))
      canvas.focus({ preventScroll: true });
  });
  element('btn-places').addEventListener('click', () => onAction('map'));
  element('minimap-button').addEventListener('click', () => onAction('map'));
  element('btn-phone').addEventListener('click', () => onAction('phone'));
  element('btn-time').addEventListener('click', () => onAction('time'));
  element('btn-view').addEventListener('click', () => onAction('view'));
  element('btn-settings').addEventListener('click', () => onAction('settings'));
  element('places').addEventListener('close', () => {
    gateInput();
    // the dialog hands focus back to the button that opened it, where Space would open it again
    canvas.focus({ preventScroll: true });
  });
  // Includes the choice of what the map shows, and the buttons of the list, made anew for each.
  element('places').addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('button:enabled, #layers input')) sound.click();
  });
  element('gallery').addEventListener('click', (e) => {
    if (gallery.open && e.target instanceof Element && e.target.closest('button')) sound.click();
  });
  // a button that puts the phone away has been heard as it did
  element('phone').addEventListener('click', (e) => {
    if (handset.isOpen && e.target instanceof Element && e.target.closest('button:enabled')) {
      if (e.target.closest('.play, .games, .lobby')) sound.play('tap', 0.15);
      else sound.click();
    }
  });
  onPress(element('btn-jump'), () => {
    sound.click();
    input.jump();
  });
  onPress(element('btn-lock'), () => onAction('lock'));
  onPress(element('btn-run'), (button) => {
    sound.click();
    input.runLatched = !input.runLatched;
    button.setAttribute('aria-pressed', String(input.runLatched));
  });

  /** s since the walk was last kept. */
  let unkept = 0;
  /** Keeps where the player is and what goes with it, for the next visit. */
  const keep = (): void => {
    if (!started) return;
    unkept = 0;
    const { x, z } = malls.doorstep ?? dining.standing ?? player.position;
    // nobody can be put down in a train that will be elsewhere by then
    const at = railway.nextPlatform ?? { x, z, yaw: rig.yaw, sheet: player.sheet };
    const { from } = railway.ticket;
    progress.save({
      ...at,
      sheet: at.sheet === null ? null : places.sheets[at.sheet].id,
      home: homes.room && homes.at!.id,
      time: sky.time,
      bike: rental.kept,
      from: from === null ? null : world.railway.stations[from].id,
      wages: work.shift?.pay ?? 0,
    });
  };
  /** Puts the player where they left off: in the street by it, if that is a floor or an apartment they cannot be in any more. */
  const goOn = (walk: Walk): void => {
    const home = data.apartments.find(({ id }) => id === walk.home);
    if (home && homes.isRented(home)) {
      homes.enter(home);
      put(walk.x, walk.z, walk.yaw);
    } else if (home) {
      const { x, z, yaw } = doorstep(home, 1.4);
      teleport(x, z, yaw + Math.PI);
    } else {
      const sheet = places.sheets.findIndex(({ id }) => id === walk.sheet);
      teleport(walk.x, walk.z, walk.yaw, sheet < 0 ? null : sheet);
    }
    rig.pitch = -0.06;
    const from = world.railway.stations.findIndex(({ id }) => id === walk.from);
    if (from >= 0) railway.ticket.board(from);
    if (walk.bike) rental.restore(walk.bike);
    mountOrNot(walk.bike?.yaw);
  };
  // a phone may end a hidden page without another word
  document.addEventListener('visibilitychange', () => document.hidden && keep());
  window.addEventListener('pagehide', keep);

  const roomLight = new Color();
  const simulate = (dt: number): void => {
    elapsed += dt;
    uniforms.uTime.value = elapsed;
    const [dyaw, dpitch] = input.takeLook();
    rig.look(dyaw, dpitch);
    rig.zoom(input.takeZoom());
    // the trains go on, and the view turns with the one the player is aboard
    const previousClock = railway.clock;
    rig.yaw += railway.update(dt, elapsed);

    const movement = input.movement();
    const jump = input.takeJump();
    const { ride } = player;
    if (ride) settling = dyaw === 0 ? Math.max(0, settling - dt) : 0;
    /** Whether the bike goes where the camera looks, rather than take the camera along. */
    const follows = rig.turnsPlayer && settling === 0;
    if (ride && follows) rig.yaw += ride.steer(movement.x, dt);
    const headed = ride?.yaw ?? 0;
    const steered = railway.steer(dining.steer({ ...movement, jump }), rig.yaw, ride ? follows : rig.turnsPlayer);
    player.update(dt, steered.intent, steered.heading, steered.locked, ground());
    railway.walked(steered.intent, steered.heading);
    if (malls.inside) {
      const along = malls.inside.carried(player.position.x, player.position.z, dt);
      if (along.x || along.z) player.push(along.x, along.z, malls.inside);
    }
    malls.follow(player.position, inStreet());
    if (ride && !follows) {
      rig.yaw += ride.yaw - headed;
      if (settling > 0) rig.yaw += angleDelta(rig.yaw, ride.yaw) * Math.min(1, dt * 6);
    }
    underground.light(dt, player.position.x, player.position.z, player.room.value);
    // the traffic runs on over the station, but the crowd up there stands still: no car should wait for it
    if (outdoors.visible) for (const w of crowd.walkers.list) if (w.walk) traffic.person(w.x, w.z);
    if (inStreet()) traffic.person(player.position.x, player.position.z);
    traffic.update(dt, elapsed, player.position);
    clearOfCars();
    if (player.speed > 0.5) {
      if (!movedOnce) hud.dismissHint();
      movedOnce = true;
      // walking sideways or forward gently brings a free camera round behind, as long as the mouse is idle
      if (document.body.classList.contains('touch') && !rig.turnsPlayer && dyaw === 0 && movement.y > -0.3) {
        rig.yaw += angleDelta(rig.yaw, player.yaw) * Math.min(1, dt * 0.7);
      }
    }
    rig.update(dt, player.position, player.hop, inView());
    if (work.behind) work.view(rig.camera);
    player.object.visible = !rig.hidesPlayer && !work.behind;
    stores.relieved = work.shift !== null;
    stores.atDoor = work.duty?.atDoor ?? false;
    stores.update(dt, player.position, inStreet(), rig.camera.position);
    dining.update(dt, stores.inside, stores.spot);
    dishes.update(dining.dish);
    const { room } = homes;
    roomLight.lerpColors(DAYLIT, LAMPLIT, uniforms.uNight.value);
    const { inside: mall, shop: unit } = malls;
    player.shopLight(
      dt,
      stores.inside !== null || room !== null || mall !== null,
      room ? roomLight : mall ? MALL_LIGHT : stores.serves ? DINER_LIGHT : SHOP_LIGHT,
    );
    const { x, z } = player.position;
    const outside = inStreet() && stores.inside === null;
    rental.update(outside ? { x, z, yaw: player.yaw, speed: player.speed } : null);
    if (!outside && player.ride) {
      // no bikes in shops or down in the station: it waits outside, clear of the door, on the side it came from
      rental.leave(player.ride.speed < 0 ? -1.2 : 1.2);
      mountOrNot();
    }
    bikes.update(player.position, player.ride, player.object);
    homes.update(room || (outside && !player.ride) ? player.position : null, rental.toBike);
    entrances.update(player.position);
    interior.show(room && homes.at, room?.frame);
    if (started)
      sound.update(
        player,
        room ? 'apartment' : stores.inside !== null || mall ? 'store' : null,
        outside && city.inConcourse(x, z),
        sky.time === 'night',
      );
    // what they have to say would come and go unseen in the dark of a trip
    if (!trip.active) {
      work.update(dt, stores.inside, stores.spot, dialogOpen());
      player.carrying = work.duty?.crate ?? false;
      const atSpot = work.minds ? null : stores.spot;
      panel.update(
        stores.inside ?? unit?.id ?? null,
        stores.kind ?? unit?.kind ?? null,
        atSpot ?? unit?.spot ?? null,
        rental.offer?.act === 'rent' || homes.offer === 'see',
      );
      const elsewhere = malls.prompt ?? railway.prompt ?? homes.prompt(sky.time === 'night') ?? rental.prompt;
      notices.offer(dialogOpen() || work.behind ? null : (work.prompt ?? panel.prompt ?? dining.prompt ?? elsewhere));
    }
    const seen = { lens: rig.camera.position, player: player.position, firstPerson: rig.firstPerson };
    customers.update(dt, work.duty, work.site, work.behind ? null : seen);
    shiftHud.update(work.shift, work.marks, rig.camera);
    handset.update(dt);
    glow.follow(player.position.x, player.position.z, uniforms.uGlowRect.value);
    sky.update(dt, player.position.x, player.position.z);
    props.update(player.position.x, player.position.z);

    const [fx, fz] = forwardFromYaw(rig.yaw);
    const camera = rig.camera;
    const halfFov = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const view = { x: camera.position.x, z: camera.position.z, fx, fz, cosHalf: Math.cos(halfFov + 0.25) };
    const wasShown = outdoors.visible;
    /** The floor of the street or of the station, where their crowds draw the player's shadow: not on the line. */
    const onLine = player.carrier !== null || places.onLine(player.sheet);
    const visible = mall
      ? underground.leave(scene, sky, outdoors, player.ground > -1.5)
      : underground.show(scene, sky, outdoors, player.sheet, player.ground, camera.position);
    city.open = mall !== null;
    malls.update(dt, player.position, !visible);
    malls.walk(dt, view, player.position, rig.firstPerson, player.ground);
    const running = visible ? railway.trains() : [];
    if (started) sound.trains(railway, room || mall || stores.inside !== null ? [] : running, player.position, previousClock);
    if (visible) {
      // whoever was left standing when the city went out of sight may be far behind by now
      if (!wasShown) {
        crowd.reset();
        passengers.reset();
      }
      crowd.update(dt, view, player.position, rig.firstPerson, inStreet() ? player.ground : null);
      vehicles.update(view, camera.position, player.position, rig.firstPerson);
      for (const kind of kinds) kind.trains.update(running, view, camera.position);
      railSigns.update(railway.lines, railway.clock);
      const onPlatform = player.carrier === null && onLine ? player.ground : null;
      passengers.update(dt, running, view, camera.position, player.position, rig.firstPerson, railway.aboard, onPlatform);
    }
    underground.update(dt, view, player.position, rig.firstPerson, player.sheet === null || onLine ? null : player.ground);
    // last, when everything has caught up with a player who was moved
    collect(dt);
    unkept += dt;
    if (unkept >= SAVE_EVERY) keep();
  };

  /** What the camera has to deal with where the player is. */
  const inView = (): Surroundings => {
    if (homes.room) return homes.room.surroundings();
    if (malls.inside) return malls.inside.surroundings();
    const { aboard } = railway;
    if (aboard) {
      const { track, timetable, consist } = railway.lines[aboard.line];
      const run = timetable.run(aboard.run, railway.clock);
      if (run) {
        const { camera } = kinds.find((kind) => kind.consist === consist)!;
        return camera.surroundings(consist, track, run.s, aboard, player.seated, railway.doorway);
      }
    }
    const seen = places.surroundings(player.sheet, player.position, player.ground);
    const around = places.onLine(player.sheet) ? railway.platformView(seen) : seen;
    if (inStreet()) {
      // the city's walls know nothing of the malls' doorways
      const { raycast } = around;
      around.raycast = (...ray) => malls.through(...ray) ?? raycast(...ray);
    }
    return player.seated ? { ...around, pivot: around.pivot - player.sunk, eye: EYE_HEIGHT - player.sunk } : around;
  };

  const render = (camera = rig.camera): void => {
    renderer.info.reset();
    post.render(scene, camera, underground.bloom(camera.position.y, uniforms.uNight.value));
  };

  const photoCamera = new PhotoCamera(canvas, render);
  const sightseeing = new Sightseeing(all.sights, (id) => collection.sights.has(id), sightline(places));
  /** Counts a visit to a sight, with a photo of the player before it. */
  const photograph = async (sight: Landmark): Promise<void> => {
    const { visible } = player.object;
    // in first person, too
    player.object.visible = true;
    const taken = photoCamera.take(player.position, player.hop, inView(), { ...sight, ...subjectOf(sight) });
    player.object.visible = visible;
    // with a wall at their back they have to step away from it first
    if (!taken) return;
    collection.see(sight.id, sky.time);
    const [ja, en, zh] = nameOf(sight);
    notices.tell([`${ja}を蒐集帖に加えました`, `Photo taken: ${en}`, `已拍照收藏：${zh}`]);
    const photo = await taken;
    if (photo) await photos.keep(sight.id, photo);
  };
  /** The restaurant the player is in, whose visit is counted. */
  let restaurant: number | null = null;
  /** Counts what the player has come to, for the gallery. */
  const collect = (dt: number): void => {
    const inside = stores.inside !== null && TRADES[data.stores.sites[stores.inside].kind].meals ? stores.inside : null;
    if (started && inside !== null && inside !== restaurant) collection.enter(addressOf(data.stores.sites[inside]));
    restaurant = inside;
    const outside = stores.inside === null && !homes.room && !malls.inside && !player.carrier;
    // one at a time, and not over what else there is to read
    if (!started || trip.active || dialogOpen() || !outside || notices.telling) {
      sightseeing.reset();
      return;
    }
    const { x, z } = player.position;
    const sight = sightseeing.update(dt, { x, z, sheet: player.sheet, yaw: rig.yaw, pitch: rig.pitch });
    // where the city is still coming in, they have to go on looking
    if (sight && around(250, 120)) void photograph(sight);
  };

  let frame = 0;
  let last = performance.now();
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    trip.update();
    gateInput();
    simulate(dt);
    // under the title or the travel panel a longer frame is not seen
    const putUp = stream(started && !trip.active ? undefined : 14);
    // loading and sign building would read as a slow device. Resizing clears the canvas, so it comes before drawing
    if (adapting && started && !trip.active && !tiles.busy && signs.done && resolution.sample(dt)) resize();
    // The city is hidden below ground. What is put up of it meanwhile goes to the GPU as it comes all the same, or all of
    // it would have to at once on the way up.
    if (putUp && !outdoors.visible) {
      outdoors.visible = true;
      post.upload(scene, rig.camera);
      outdoors.visible = false;
    }
    render();
    hud.update(now, pose());
  };

  const enter = (): void => {
    if (started) return;
    started = true;
    sound.start();
    input.enabled = true;
    title.classList.add('leaving');
    element('hud').hidden = false;
    canvas.focus({ preventScroll: true });
    if (left?.wages) {
      shop.earn(left.wages);
      record.add(left.wages);
      const pay = yen(left.wages);
      notices.tell([
        `前回の勤務は途中で終わりました。${pay}が銀行口座に入りました`,
        `Your last shift was cut short: ${pay} paid into your bank account.`,
        `上次的班提前結束了：${pay}已匯入銀行帳戶`,
      ]);
    }
    keep();
  };

  const time = left?.time ?? 'night';
  setTime(time, true);
  const [first] = data.landmarks;
  if (left) goOn(left);
  else if (first) arrive(first);
  else teleport(startX, startZ, startYaw);
  simulate(0);
  // the city around the start and the boards close by, so that the first view is complete
  while (!around(range.near, 200)) {
    stream(50);
    await nextTask();
  }
  // compile shaders behind the title screen rather than on the first step
  await post.compile(scene, rig.camera);
  // then draw it all once, by day: geometry is otherwise uploaded when it first comes into view, and the shadow
  // shaders are only built at the first switch to day, each a hitch in mid-walk
  sky.set('day', true);
  drawEverything(scene, render);
  sky.set(time, true);

  showProgress(1);
  showStatus(['', '', '']);
  title.classList.add('ready');
  showStart(left && whereabouts(player.position), {
    enter,
    startOver: () => {
      progress.erase();
      void photos.clear().then(() => location.reload());
    },
  });
  frame = requestAnimationFrame(loop);

  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    fail(
      [
        'グラフィックスが停止しました。端末のメモリ不足が主な原因です。',
        'The graphics context was lost, usually because the device ran short of memory.',
        '圖形顯示已中斷，通常是裝置記憶體不足所致。',
      ],
      true,
    );
  });

  return {
    ready: Promise.resolve(),
    setPose(x, z, yaw, pitch = -0.06, distance = 5.5, sheet) {
      enter();
      title.hidden = true;
      trip.cancel();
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
      trip.update();
      gateInput();
      for (let left = dt; left > 1e-6; left -= 1 / 60) simulate(Math.min(left, 1 / 60));
      stream(40);
      hud.refresh(pose());
    },
    async settled() {
      do {
        if (!frame) {
          trip.update();
          stream(40);
          malls.build(200);
        }
        // a running loop does the work between these looks
        await (frame ? new Promise((resolve) => setTimeout(resolve, 50)) : nextTask());
      } while (trip.active || !around(range.near, 0) || !signs.done || !malls.complete);
      // with the loop stopped, the camera and the keys are left where the trip put them
      gateInput();
      if (!frame) simulate(0);
      hud.refresh(pose());
    },
    glide(x, z, yaw) {
      railway.leave();
      player.teleport(x, z, yaw, places);
      rig.yaw = yaw;
      rig.snap();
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
        tiles: tiles.names,
        signsDone: signs.done,
        signCount: signs.count,
        time: sky.time,
        player: { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.yaw, speed: player.speed },
        camera: new Vector3().copy(rig.camera.position).toArray(),
        firstPerson: rig.firstPerson,
        locked: rig.locked,
        place: player.carrier ? 'train' : player.sheet === null ? 'street' : places.sheets[player.sheet].id,
        rail: railway.stats(),
        trainsDrawn: [0, 1].map((i) => kinds.reduce((sum, kind) => sum + kind.trains.drawn[i], 0)),
        riders: passengers.drawn,
        waiting: passengers.waiting,
        cars: traffic.cars.length,
        carsDrawn: vehicles.drawn,
        carsMoving: traffic.cars.filter((car) => car.speed > 1).length,
        carsRescued: traffic.rescued,
        store: stores.inside,
        spot: stores.spot?.id ?? null,
        /** What the player has a ticket for here, and how much is left of the dish before them. */
        ticket: dining.owed(stores.inside)?.id ?? null,
        dish: dining.dish?.left ?? null,
        seated: player.seated,
        purse: shop.purse,
        bank: shop.bank,
        shift: work.shift && { clock: work.shift.clock, served: work.shift.served, pay: work.shift.pay },
        short: work.duty?.short?.id ?? null,
        crate: player.carrying,
        queue: work.duty?.waiting ?? 0,
        behind: work.behind,
        basket: count(shop.basket),
        bag: count(shop.bag),
        station: rental.station,
        offer: rental.offer?.act ?? null,
        bike: rental.bike && { ...rental.bike },
        /** The apartment in, and the one in or at the door of. */
        apartment: homes.room && homes.at?.id,
        entrance: homes.at?.id ?? null,
        mall: malls.inside && {
          id: malls.inside.mall.id,
          floor: malls.inside.mall.floors[malls.inside.level].label,
          shop: malls.shop?.name ?? null,
        },
        homeOffer: homes.offer,
        people: crowd.walkers.list.filter((w) => w.walk).map((w) => [w.x, w.z]),
      };
    },
    visit(id, floor, at) {
      enter();
      title.hidden = true;
      trip.cancel();
      homes.leave();
      const { floors } = inCity.find((mall) => mall.id === id)!;
      const inside = malls.enter(
        id,
        floors.findIndex(({ label }) => label === floor),
      );
      const { x, z, yaw } = at ?? inside.atLift(0);
      put(x, z, yaw);
      simulate(0);
      hud.refresh(pose());
    },
    ride(line, stop, seconds, aboard = false) {
      enter();
      title.hidden = true;
      trip.cancel();
      const at = railway.seek(line, stop, seconds, elapsed);
      teleport(at.x, at.z, at.yaw, at.sheet);
      if (aboard && railway.enter(line, stop)) {
        rig.yaw = at.yaw;
        rig.snap();
      }
      simulate(0);
      hud.refresh(pose());
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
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

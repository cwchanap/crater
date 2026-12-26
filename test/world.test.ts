import { LinearFilter, Mesh, SRGBColorSpace } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadWorld, type World, type WorldData } from '../src/world';
import { compressedModel, CORNERS } from './compressed.fixture';
import { BASE, fixtureFiles, serve, type Files } from './world.fixture';

const files = fixtureFiles();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The same files with one of them changed, or taken away. */
function changed(name: string, data?: string | Uint8Array<ArrayBuffer>): Files {
  const out = new Map(files);
  if (data === undefined) out.delete(name);
  else out.set(name, typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return out;
}

/** A response that says it is `length` long and arrives in four pieces. */
function inPieces(data: Uint8Array<ArrayBuffer>, length = data.length): Response {
  const size = Math.ceil(data.length / 4);
  const body = new ReadableStream({
    start(controller) {
      for (let at = 0; at < data.length; at += size) controller.enqueue(data.slice(at, at + size));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'content-length': String(length) } });
}

/** A response, of unstated length, whose body does not come until `arrive` is called. */
function held(data: Uint8Array<ArrayBuffer>): { response: Response; arrive: () => void } {
  let arrive = (): void => {};
  const body = new ReadableStream({
    start(controller) {
      arrive = () => {
        controller.enqueue(data);
        controller.close();
      };
    },
  });
  return { response: new Response(body), arrive };
}

/** Serves these files and returns the names of those asked for, in order. */
function serveNoting(served: Files): string[] {
  const asked: string[] = [];
  serve(served, (name, data) => {
    asked.push(name);
    return new Response(data);
  });
  return asked;
}

async function load(
  firstTiles: (data: WorldData) => readonly string[] = () => ['0_0', '0_1'],
): Promise<{ world: World; progress: number[] }> {
  const progress: number[] = [];
  const world = await loadWorld(BASE, (f) => progress.push(f), firstTiles);
  return { world, progress };
}

const climbs = (values: number[]): boolean => values.every((v, i) => i === 0 || v >= values[i - 1]);

describe('loading the world', () => {
  it('gives every part of the fixture world, parsed', async () => {
    serve(files);
    const { world } = await load();
    expect(world.data.landmarks.map((l) => l.id)).toEqual(['shops', 'block', 'tower', 'hall', 'park', 'east_exit']);
    expect(world.data.districts.map((d) => d.id)).toEqual(['north', 'south']);
    expect(world.station.sheets.map((s) => s.id)).toEqual(['stair', 'hall', 'deep']);
    // the buildings and the walls of the parapet
    expect(world.polygons).toEqual(JSON.parse(new TextDecoder().decode(files.get('collision.json'))).polygons);
    expect(world.skyline.getObjectByName('skyline_0_0')).toBeDefined();
    expect(world.stationModel.getObjectByName('stairwell_0_0')).toBeDefined();
    expect(world.props.getObjectByName('car_bus_far')).toBeDefined();
    expect(world.character.getObjectByName('leg_l')).toBeDefined();
    expect(world.minimap.width).toBe(64);
  });

  it('loads the Shibuya guide by landmark ID even if the city uses a different display name', async () => {
    const city = JSON.parse(new TextDecoder().decode(files.get('world.json'))) as WorldData;
    city.landmarks.push({
      id: 'scramble',
      district: 'south',
      name: 'Scramble',
      nameJa: '渋谷駅前交差点',
      x: -12,
      z: 3345,
      spawn: [24, 3406, 0.533],
      height: 40,
    });
    serve(changed('world.json', JSON.stringify(city)));
    const { world } = await load();
    expect(world.data.landmarks.find((l) => l.id === 'scramble')).toMatchObject({ x: 5, z: 3383 });
    expect(world.data.landmarks.find((l) => l.id === 'shinsen_station')?.nameJa).toBe('神泉駅');
  });

  it('keeps the glow map as the shaders sample it: in sRGB, the north row first, unmipped', async () => {
    serve(files);
    const { glow } = (await load()).world;
    expect([glow.colorSpace, glow.flipY, glow.generateMipmaps, glow.minFilter]).toEqual([SRGBColorSpace, false, false, LinearFilter]);
    expect(glow.version).toBeGreaterThan(0);
  });

  it('reports progress that only climbs, to 92% once all is downloaded, keeping the rest for parsing', async () => {
    serve(files);
    const { progress } = await load((data) => data.tiles.names);
    expect(climbs(progress)).toBe(true);
    expect(progress.at(-1)).toBeCloseTo(0.92);
  });

  it('follows each download piece by piece when the server says how long it is', async () => {
    const asked: string[] = [];
    serve(files, (name, data) => {
      asked.push(name);
      return inPieces(data);
    });
    const { world, progress } = await load();
    expect(world.data.landmarks).toHaveLength(6);
    // one report a piece and one at the end of each file
    expect(progress.length).toBeGreaterThan(asked.length * 4);
    expect(new Set(progress).size).toBeGreaterThan(asked.length * 2);
    expect(climbs(progress)).toBe(true);
    expect(progress.at(-1)).toBeCloseTo(0.92);
  });

  it('never runs past the end when more arrives than the server said, as with compressed transfers', async () => {
    serve(files, (_, data) => inPieces(data, Math.ceil(data.length / 3)));
    const { progress } = await load();
    expect(climbs(progress)).toBe(true);
    expect(Math.max(...progress)).toBeCloseTo(0.92);
  });

  it('names the file the server did not have', async () => {
    serve(changed('station.glb'));
    await expect(load()).rejects.toThrow('station.glb: HTTP 404');
  });

  it('names the file that could not be read', async () => {
    serve(changed('collision.json', '{ half a fi'));
    await expect(load()).rejects.toThrow(/^collision\.json: .*JSON/);
  });

  it('says what went wrong even when what was thrown is not an Error', async () => {
    serve(files, (name, data) => {
      if (name === 'glow.png') throw 'offline';
      return new Response(data);
    });
    await expect(load()).rejects.toThrow('glow.png: offline');
  });

  it('reads the models packed as base64 text in the Claude build, the tiles too', async () => {
    const packedFiles = new Map(files);
    for (const [name, data] of files) {
      if (!name.endsWith('.glb')) continue;
      packedFiles.delete(name);
      packedFiles.set(`${name}.json`, new TextEncoder().encode(JSON.stringify([Buffer.from(data).toString('base64')])));
    }
    vi.stubEnv('MODE', 'claude');
    vi.resetModules();
    const claude = await import('../src/world');
    serve(packedFiles);
    const world = await claude.loadWorld(
      BASE,
      () => {},
      () => ['0_0'],
    );
    expect(world.skyline.getObjectByName('skyline_0_0')).toBeDefined();
    expect(world.props.getObjectByName('person_a')).toBeDefined();
    expect((await world.loadTile('0_0')).getObjectByName('road')).toBeDefined();
    expect((await world.loadTile('0_1')).getObjectByName('buildings_0_1')).toBeDefined();
    expect(world.data.landmarks).toHaveLength(6);
  });
});

describe('the tiles of the city', () => {
  it('are read one by one as they are asked for', async () => {
    const asked = serveNoting(files);
    const { world, progress } = await load(() => []);
    expect(asked.filter((name) => name.startsWith('tiles/'))).toEqual([]);
    const reports = progress.length;
    const tile = await world.loadTile('0_2');
    expect(tile.getObjectByName('buildings_0_2')).toBeDefined();
    expect(asked.at(-1)).toBe('tiles/0_2.glb');
    // the bar on the title is done by then
    expect(progress).toHaveLength(reports);
  });

  it('that world.json says to start with are waited for, and count as much on the bar however many they are', async () => {
    const tiles: (() => void)[] = [];
    serve(files, (name, data) => {
      if (!name.startsWith('tiles/')) return new Response(data);
      const { response, arrive } = held(data);
      tiles.push(arrive);
      return response;
    });
    const progress: number[] = [];
    let ready = false;
    const loading = loadWorld(
      BASE,
      (f) => progress.push(f),
      (data) => data.tiles.names.slice(0, 2),
    ).then((world) => {
      ready = true;
      return world;
    });
    // all but the two tiles is in: one report for each of the other files
    const others = [...files.keys()].filter((name) => !name.startsWith('tiles/')).length;
    await vi.waitFor(() => expect([progress.length, tiles.length]).toEqual([others, 2]));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ready).toBe(false);
    const without = progress.at(-1)!;
    tiles[0]();
    await vi.waitFor(() => expect(progress).toHaveLength(others + 1));
    const half = progress.at(-1)!;
    tiles[1]();
    await loading;
    const all = progress.at(-1)!;
    expect(without).toBeLessThan(0.6);
    expect(half - without).toBeCloseTo(all - half);
    expect(all).toBeCloseTo(0.92);
  });

  it('waited for at the start are handed over without a second download, and downloaded afresh after that', async () => {
    const asked = serveNoting(files);
    const { world } = await load();
    const downloads = (): number => asked.filter((name) => name === 'tiles/0_0.glb').length;
    const first = await world.loadTile('0_0');
    expect(first.getObjectByName('road')).toBeDefined();
    expect(downloads()).toBe(1);
    // as after it was dropped far behind
    const again = await world.loadTile('0_0');
    expect(again).not.toBe(first);
    expect(again.getObjectByName('road')).toBeDefined();
    expect(downloads()).toBe(2);
  });

  it('that cannot be had do not keep the walk from starting, and are asked for again', async () => {
    const served = changed('tiles/0_1.glb');
    serve(served);
    const { world } = await load();
    await expect(world.loadTile('0_1')).rejects.toThrow('tiles/0_1.glb: HTTP 404');
    served.set('tiles/0_1.glb', files.get('tiles/0_1.glb')!);
    expect((await world.loadTile('0_1')).getObjectByName('buildings_0_1')).toBeDefined();
  });
});

describe('a compressed model', () => {
  const corners = (tile: Awaited<ReturnType<World['loadTile']>>): number[][] =>
    CORNERS.map((_, i) => Array.from((tile.getObjectByName(`part_${i}`) as Mesh).geometry.getAttribute('position').array));

  it('is read as the pipeline writes it', async () => {
    serve(changed('tiles/0_0.glb', compressedModel()));
    const { world } = await load(() => []);
    expect(corners(await world.loadTile('0_0'))).toEqual(CORNERS);
  });

  it('lets the game run between its parts', async () => {
    serve(changed('tiles/0_0.glb', compressedModel()));
    const { world } = await load(() => []);
    const log: string[] = [];
    const decode = MeshoptDecoder.decodeGltfBuffer;
    vi.spyOn(MeshoptDecoder, 'decodeGltfBuffer').mockImplementation((...args) => {
      log.push('part');
      decode(...args);
      // something else the page has to do, waiting since this part
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        log.push('game');
      };
      port2.postMessage(null);
    });
    await world.loadTile('0_0');
    expect(log).toEqual(['part', 'game', 'part']);
  });

  it('that is broken is named, and does not keep the next one from being read', async () => {
    const broken = compressedModel();
    // the mark the first part starts with, right behind the file's JSON
    broken[28 + new DataView(broken.buffer).getUint32(12, true)] = 0;
    const served = changed('tiles/0_0.glb', broken);
    served.set('tiles/0_1.glb', compressedModel());
    serve(served);
    const { world } = await load(() => []);
    await expect(world.loadTile('0_0')).rejects.toThrow(/^tiles\/0_0\.glb: Malformed/);
    expect(corners(await world.loadTile('0_1'))).toEqual(CORNERS);
  });
});

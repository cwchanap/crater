import { LinearFilter, SRGBColorSpace } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadWorld } from '../src/world';
import { BASE, fixtureFiles, serve, type Files } from './world.fixture';

const files = fixtureFiles();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The same files with one of them changed, or taken away. */
function changed(name: string, data?: string): Files {
  const out = new Map(files);
  if (data === undefined) out.delete(name);
  else out.set(name, new TextEncoder().encode(data));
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

async function load(): Promise<{ world: Awaited<ReturnType<typeof loadWorld>>; progress: number[] }> {
  const progress: number[] = [];
  const world = await loadWorld(BASE, (f) => progress.push(f));
  return { world, progress };
}

const climbs = (values: number[]): boolean => values.every((v, i) => i === 0 || v >= values[i - 1]);

describe('loading the world', () => {
  it('gives every part of the fixture world, parsed', async () => {
    serve(files);
    const { world } = await load();
    expect(world.data.landmarks.map((l) => l.id)).toEqual(['shops', 'block', 'tower', 'hall']);
    expect(world.station.sheets.map((s) => s.id)).toEqual(['stair', 'hall', 'deep']);
    // the buildings and the walls of the parapet
    expect(world.polygons).toEqual(JSON.parse(new TextDecoder().decode(files.get('collision.json'))).polygons);
    expect(world.city.getObjectByName('road')).toBeDefined();
    expect(world.stationModel.getObjectByName('stairwell_0_0')).toBeDefined();
    expect(world.props.getObjectByName('car_bus_far')).toBeDefined();
    expect(world.character.getObjectByName('leg_l')).toBeDefined();
    expect(world.minimap.width).toBe(64);
  });

  it('keeps the glow map as the shaders sample it: in sRGB, the north row first, unmipped', async () => {
    serve(files);
    const { glow } = (await load()).world;
    expect([glow.colorSpace, glow.flipY, glow.generateMipmaps, glow.minFilter]).toEqual([SRGBColorSpace, false, false, LinearFilter]);
    expect(glow.version).toBeGreaterThan(0);
  });

  it('reports progress that only climbs, to 92% once all is downloaded, keeping the rest for parsing', async () => {
    serve(files);
    const { progress } = await load();
    expect(climbs(progress)).toBe(true);
    expect(progress.at(-1)).toBeCloseTo(0.92);
  });

  it('follows each download piece by piece when the server says how long it is', async () => {
    serve(files, (_, data) => inPieces(data));
    const { world, progress } = await load();
    expect(world.data.landmarks).toHaveLength(4);
    // one report a piece and one at the end of each file
    expect(progress.length).toBeGreaterThan(files.size * 4);
    expect(new Set(progress).size).toBeGreaterThan(files.size * 2);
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

  it('reads the models packed as base64 text in the Claude build', async () => {
    const packed = new Map(files);
    for (const [name, data] of files) {
      if (!name.endsWith('.glb')) continue;
      packed.delete(name);
      packed.set(`${name}.json`, new TextEncoder().encode(JSON.stringify([Buffer.from(data).toString('base64')])));
    }
    vi.stubEnv('MODE', 'claude');
    vi.resetModules();
    const claude = await import('../src/world');
    serve(packed);
    const world = await claude.loadWorld(BASE, () => {});
    expect(world.city.getObjectByName('road')).toBeDefined();
    expect(world.props.getObjectByName('person_a')).toBeDefined();
    expect(world.data.landmarks).toHaveLength(4);
  });
});

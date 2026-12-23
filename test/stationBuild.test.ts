import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Texture,
  type MeshBasicMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { Places } from '../src/places';
import { createSharedUniforms } from '../src/shading';
import { buildStation, zoneMap } from '../src/station';
import { stationMaterial, SURFACES } from '../src/stationShaders';
import type { StationArea, StationData } from '../src/world';
import { compile } from './shader.fixture';
import { bounds, HALL_FLOOR, station, street } from './station.fixture';

const uniforms = createSharedUniforms(new Texture(), bounds);
const words = new Texture();

const node = (material: string, geometry: BufferGeometry): Mesh => new Mesh(geometry, new MeshStandardMaterial({ name: material }));

/** A wall in the hall facing south, 4 m long and 2.6 high, standing on its floor. */
const wallGeometry = (): BufferGeometry => new PlaneGeometry(4, 2.6).translate(16, HALL_FLOOR + 1.3, -5);
const floorGeometry = (): BufferGeometry => new PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(16, HALL_FLOOR, 0);

/** A step: a riser facing south and the tread above it. */
function stepGeometry(): BufferGeometry {
  const quad = (a: number[], b: number[], c: number[], d: number[]): number[] => [...a, ...b, ...c, ...a, ...c, ...d];
  const corners = [
    ...quad([0, 0, 0], [1, 0, 0], [1, 0.17, 0], [0, 0.17, 0]),
    ...quad([0, 0.17, 0], [1, 0.17, 0], [1, 0.17, -0.3], [0, 0.17, -0.3]),
  ];
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
}

function build(meshes: Mesh[], data: StationData = station) {
  const model = new Group().add(...meshes);
  const built = buildStation(model, data, new Places(street(), data), uniforms, words);
  return { inside: built.inside.children as Mesh[], street: built.street.children as Mesh[] };
}

const attribute = (mesh: Mesh, name: string): number[] => Array.from(mesh.geometry.getAttribute(name).array);
const key = (mesh: Mesh): string => (mesh.material as MeshBasicMaterial).customProgramCacheKey();

describe('the station put together', () => {
  it('keeps the halls inside and the stairwells in the street, where they cast shadows', () => {
    const { inside, street } = build([node('station_floor', floorGeometry()), node('stairwell', new BoxGeometry())]);
    expect(inside.map(key)).toEqual(['station-floor']);
    expect(street.map(key)).toEqual(['stairwell']);
    expect([street[0].castShadow, street[0].receiveShadow]).toEqual([true, true]);
    expect(compile(street[0].material as MeshStandardMaterial).uniforms.uNight).toBe(uniforms.uNight);
  });

  it('lays out every mesh triangle by triangle, where the model has it', () => {
    const geometry = floorGeometry();
    const mesh = node('station_floor', geometry);
    mesh.position.y = 1;
    const { inside } = build([mesh]);
    const position = inside[0].geometry.getAttribute('position');
    expect([position.count, inside[0].geometry.index]).toEqual([6, null]);
    expect(Array.from({ length: 6 }, (_, i) => position.getY(i))).toEqual(Array(6).fill(HALL_FLOOR + 1));
    // a level surface needs nothing measured
    expect(attribute(inside[0], 'aFace')).toEqual(Array(24).fill(0));
  });

  it('measures walls from the floor they stand on, and steps from their edges', () => {
    const { inside } = build([node('station_wall', wallGeometry()), node('station_steps', stepGeometry())]);
    const [wall, steps] = inside;
    const face = attribute(wall, 'aFace');
    // the floor under each corner comes first
    expect(face.filter((_, i) => i % 4 === 0).every((floor) => Math.abs(floor - HALL_FLOOR) < 1e-3)).toBe(true);
    const along = face.filter((_, i) => i % 4 === 1);
    expect([Math.min(...along), Math.max(...along)]).toEqual([expect.closeTo(0), expect.closeTo(4)]);
    expect(attribute(steps, 'aFace').some((d) => d > 0.1)).toBe(true);
    // both face south
    for (const mesh of [wall, steps]) expect(attribute(mesh, 'normal')[2]).toBe(1);
  });

  it('keeps the colours of the ticket gates, grey where the model has none', () => {
    const coloured = new BoxGeometry();
    coloured.setAttribute('color', new BufferAttribute(new Float32Array(coloured.getAttribute('position').count * 3).fill(0.25), 3));
    const { inside } = build([node('station_gate', coloured), node('station_gate', new BoxGeometry())]);
    expect(attribute(inside[0], 'color').every((c) => c === 0.25)).toBe(true);
    expect(attribute(inside[1], 'color').every((c) => c === 0.5)).toBe(true);
    expect((inside[0].material as MeshBasicMaterial).vertexColors).toBe(true);
    // one material for all of a kind
    expect(inside[1].material).toBe(inside[0].material);
  });

  it('paves the walks, and only where there are some', () => {
    const walked: StationData = { ...station, walks: [{ sheet: 1, points: [12, 0, 28, 0, 28, 3] }] };
    const { inside } = build([], walked);
    expect(inside.map(key)).toEqual(['station-tactile']);
    // 30 cm wide along both legs, a little over at their ends, and a hair above the floor
    inside[0].geometry.computeBoundingBox();
    const { min, max } = inside[0].geometry.boundingBox!;
    const ribbon = [11.98, HALL_FLOOR + 0.012, -0.15, 28.15, HALL_FLOOR + 0.012, 3.02];
    expect([...min.toArray(), ...max.toArray()]).toEqual(ribbon.map((v) => expect.closeTo(v, 3)));
    // the metres along the line carry on round the bend
    const along = attribute(inside[0], 'aFace').filter((_, i) => i % 4 === 0);
    expect([Math.min(...along), Math.max(...along)]).toEqual([0, 19]);
    expect(build([]).inside).toEqual([]);
  });

  it('gives its shaders the words and a map of which hall is where', () => {
    const { inside } = build([node('station_shopfront', wallGeometry())]);
    const shared = compile(inside[0].material as MeshBasicMaterial).uniforms;
    expect(shared.uWords.value).toBe(words);
    const zones = shared.uZones.value as DataTexture;
    const { minX, minZ, width, height } = zoneMap(station.areas);
    expect([zones.image.width, zones.image.height]).toEqual([width, height]);
    expect(shared.uZoneRect.value.toArray()).toEqual([minX, minZ, 1 / width, 1 / height]);
  });

  it('refuses a mesh it has no material for', () => {
    expect(() => build([node('station_moat', new BoxGeometry())])).toThrow('station.glb: unknown material "station_moat"');
  });
});

describe('the materials of the station', () => {
  it('are one program each, free of the haze and seen from either side', () => {
    const materials = [...SURFACES, 'tactile' as const].map((surface) => stationMaterial(surface, uniforms));
    expect(new Set(materials.map((m) => m.customProgramCacheKey())).size).toBe(materials.length);
    expect(materials.every((m) => !m.fog)).toBe(true);
    // the paving lies on the floor, drawn a little nearer so that it does not flicker
    expect(materials.filter((m) => m.polygonOffset).map((m) => m.customProgramCacheKey())).toEqual(['station-tactile']);
    for (const material of materials) expect(compile(material).uniforms.uTime).toBe(uniforms.uTime);
  });
});

describe('the map of which hall is where', () => {
  const hall = (name: string, x0: number, x1: number): StationArea => ({
    name,
    nameJa: name,
    level: 'B1',
    ring: [x0, 0, x1, 0, x1, 4, x0, 4],
  });

  it('marks each texel with the hall there, or the nearest one, and the way its passage runs', () => {
    const { data, width, minX, minZ } = zoneMap([hall('East-West Passage', 0, 20), hall('Shinjuku Subnade', 30, 50)]);
    const at = (x: number, z: number): number[] => {
      const t = Math.floor(z - minZ) * width + Math.floor(x - minX);
      return [data[t * 2], data[t * 2 + 1]];
    };
    expect(at(10, 2)).toEqual([0, expect.closeTo(0)]);
    expect(at(40, 2)).toEqual([2, expect.closeTo(0)]);
    expect(at(-6, 2)[0]).toBe(0);
    expect(at(55, 9)[0]).toBe(2);
    expect([at(23, 2)[0], at(27, 2)[0]]).toEqual([0, 2]);
  });

  it('is one blank texel where there are no halls', () => {
    const { data, width, height } = zoneMap([]);
    expect([width, height, ...data]).toEqual([1, 1, 0, 0]);
  });
});

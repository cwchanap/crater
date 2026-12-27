/** How what is in stores.glb is drawn: its nodes as geometry with the light in the vertices, and the materials for that. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beforeToneMapping } from './filmic';

/**
 * The shop is unlit, its light painted in, so it is as bright by night as by day. These are how bright painted white
 * comes out on the screen: the paint low enough for the bloom barely to touch it, what shines high enough for a soft
 * halo and not a white blob.
 */
const BRIGHTNESS = { paint: 0.78, glow: 0.83, glass: 1 };

export type Surface = 'paint' | 'glow' | 'glass';

export function materials(): Record<Surface, MeshBasicMaterial> {
  // the floor and the door mat lie a few cm over the pavement at the threshold, which is itself drawn nearer
  const paint = new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 });
  const glass = new MeshBasicMaterial({ color: 0xbfe4ee, transparent: true, opacity: 0.1, depthWrite: false, side: DoubleSide });
  return { paint, glow: paint, glass };
}

/** What is under a node as one geometry per kind of surface, seen from `frame`, with its colours in the vertices. */
export function split(node: Object3D, frame: Matrix4): [Surface, BufferGeometry][] {
  const parts = new Map<Surface, BufferGeometry[]>();
  const from = frame.clone().invert();
  const v = new Vector3();
  node.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const material = child.material as MeshStandardMaterial;
    const surface: Surface = material.name.includes('glass') ? 'glass' : material.name.startsWith('glow_') ? 'glow' : 'paint';
    const source = child.geometry as BufferGeometry;
    const position = source.getAttribute('position');
    const painted = source.getAttribute('color');
    const own = surface === 'glow' && material.emissive.getHex() !== 0 ? material.emissive : material.color;
    const points = new Float32Array(position.count * 3);
    const color = new Float32Array(position.count * 3);
    const tone = new Color();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).toArray(points, i * 3);
      tone.setRGB(own.r * (painted?.getX(i) ?? 1), own.g * (painted?.getY(i) ?? 1), own.b * (painted?.getZ(i) ?? 1));
      beforeToneMapping(tone.multiplyScalar(BRIGHTNESS[surface])).toArray(color, i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(points, 3));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    geometry.setIndex(source.index ? Array.from(source.index.array) : Array.from({ length: position.count }, (_, i) => i));
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(from, child.matrixWorld));
    parts.set(surface, [...(parts.get(surface) ?? []), geometry]);
  });
  return [...parts].map(([surface, list]) => [surface, mergeGeometries(list)]);
}

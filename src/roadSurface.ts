/** Where there is road underfoot: the triangles of the city model's `road` mesh, filed by ground cell. */
import { Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';

const CELL = 8;

const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

/** Which side of the line from (ax, az) to (bx, bz) the point (x, z) is on: the sign. */
const side = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);

export class RoadSurface {
  private readonly cells = new Map<number, number[]>();

  /** `triangles`: x and z of each corner, three corners each. */
  constructor(private readonly triangles: readonly number[]) {
    for (let t = 0; t + 5 < triangles.length; t += 6) {
      // one without area would seem to cover everything around it
      if (side(triangles[t + 4], triangles[t + 5], triangles[t], triangles[t + 1], triangles[t + 2], triangles[t + 3]) === 0) continue;
      const xs = [triangles[t], triangles[t + 2], triangles[t + 4]];
      const zs = [triangles[t + 1], triangles[t + 3], triangles[t + 5]];
      for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
        for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
          const cell = this.cells.get(key(i, j));
          if (cell) cell.push(t);
          else this.cells.set(key(i, j), [t]);
        }
      }
    }
  }

  /** From the loaded city.glb. */
  static of(city: Object3D): RoadSurface {
    city.updateMatrixWorld(true);
    const triangles: number[] = [];
    const corner = new Vector3();
    city.traverse((node) => {
      if (!(node instanceof Mesh) || (node.material as Material).name !== 'road') return;
      const geometry = node.geometry as BufferGeometry;
      const position = geometry.getAttribute('position');
      const count = geometry.index ? geometry.index.count : position.count;
      for (let i = 0; i < count; i++) {
        corner.fromBufferAttribute(position, geometry.index ? geometry.index.getX(i) : i).applyMatrix4(node.matrixWorld);
        triangles.push(corner.x, corner.z);
      }
    });
    return new RoadSurface(triangles);
  }

  covers(x: number, z: number): boolean {
    const p = this.triangles;
    for (const t of this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const a = side(x, z, p[t], p[t + 1], p[t + 2], p[t + 3]);
      const b = side(x, z, p[t + 2], p[t + 3], p[t + 4], p[t + 5]);
      const c = side(x, z, p[t + 4], p[t + 5], p[t], p[t + 1]);
      if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) return true;
    }
    return false;
  }
}

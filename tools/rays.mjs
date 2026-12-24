// Which of a list of level rays meet a building of the city, as a JSON list of booleans.
// Usage: bun rays.mjs rays.json file.glb...   where a ray is [x, y, z, dx, dz, length]
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const [, , list, ...files] = process.argv;
const rays = JSON.parse(readFileSync(list, 'utf8'));
const hit = rays.map(() => false);
/** The x and z each ray runs over. */
const spans = rays.map(([x, , z, dx, dz, length]) => [
  Math.min(x, x + dx * length),
  Math.max(x, x + dx * length),
  Math.min(z, z + dz * length),
  Math.max(z, z + dz * length),
]);

/** Those of the rays `among` that run over the x and z between the corners of something. */
function near(among, corners) {
  const [xs, zs] = [corners.map((p) => p[0]), corners.map((p) => p[2])];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return among.filter((r) => spans[r][0] <= x1 && spans[r][1] >= x0 && spans[r][2] <= z1 && spans[r][3] >= z0);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether a ray crosses a triangle (Moller-Trumbore). */
function meets([x, y, z, dx, dz, length], [a, b, c]) {
  const way = [dx, 0, dz];
  const [u, v] = [sub(b, a), sub(c, a)];
  const p = cross(way, v);
  const det = dot(u, p);
  if (Math.abs(det) < 1e-9) return false;
  const from = sub([x, y, z], a);
  const q = cross(from, u);
  const [s, t, along] = [dot(from, p) / det, dot(way, q) / det, dot(v, q) / det];
  return s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6 && along >= 0 && along <= length;
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const file of files) {
  for (const node of (await io.read(file)).getRoot().listNodes()) {
    if (!node.getName().startsWith('buildings_')) continue;
    const m = node.getWorldMatrix();
    const world = ([x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
    for (const primitive of node.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      // the chunks are moved and scaled, never turned
      const here = near([...rays.keys()], [world(position.getMinNormalized([])), world(position.getMaxNormalized([]))]);
      if (!here.length) continue;
      const points = Array.from({ length: position.getCount() }, (_, i) => world(position.getElement(i, [])));
      const indices = primitive.getIndices().getArray();
      for (let t = 0; t < indices.length; t += 3) {
        const triangle = [points[indices[t]], points[indices[t + 1]], points[indices[t + 2]]];
        for (const r of near(here, triangle)) hit[r] ||= meets(rays[r], triangle);
      }
    }
  }
}
process.stdout.write(JSON.stringify(hit));

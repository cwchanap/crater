// The triangles of some models that reach into a slice of height and over one of some boxes, as a JSON list of
// [x, y, z, x, y, z, x, y, z]. Usage: bun slice.mjs y0 y1 boxes.json file.glb...   where a box is [x0, z0, x1, z1]
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const [, , low, high, list, ...files] = process.argv;
const [y0, y1] = [Number(low), Number(high)];
const boxes = JSON.parse(readFileSync(list, 'utf8'));
const found = [];

/** Those of the boxes `among` that the corners' bounds reach, if they reach into the slice. */
function near(among, corners) {
  const [xs, ys, zs] = [0, 1, 2].map((k) => corners.map((p) => p[k]));
  if (Math.min(...ys) >= y1 || Math.max(...ys) <= y0) return [];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return among.filter(([a, b, c, d]) => a <= x1 && c >= x0 && b <= z1 && d >= z0);
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const file of files) {
  for (const node of (await io.read(file)).getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    const m = node.getWorldMatrix();
    const world = ([x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
    for (const primitive of node.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      // the chunks are moved and scaled, never turned
      const here = near(boxes, [world(position.getMinNormalized([])), world(position.getMaxNormalized([]))]);
      if (!here.length) continue;
      const points = Array.from({ length: position.getCount() }, (_, i) => world(position.getElement(i, [])));
      const indices = primitive.getIndices().getArray();
      for (let t = 0; t < indices.length; t += 3) {
        const triangle = [points[indices[t]], points[indices[t + 1]], points[indices[t + 2]]];
        if (near(here, triangle).length) found.push(triangle.flat().map((v) => Math.round(v * 1000) / 1000));
      }
    }
  }
}
process.stdout.write(JSON.stringify(found));

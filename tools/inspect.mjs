// Decode a GLB (meshopt included) and print per-node facts as JSON. Usage: bun inspect.mjs file.glb [rays.json]
// With rays, a list of [ox, oy, oz, dx, dz, length] running level, it prints which of them meet a building.
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const GROUND_LAYERS = new Set(['sidewalk', 'road', 'path', 'park', 'water', 'concourse']);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const document = await io.read(process.argv[2]);

// Which rays cross a triangle of the building chunks (Moller-Trumbore)
function cast(rays) {
  const hit = rays.map(() => false);
  const spans = rays.map(([x, , z, dx, dz, length]) => [
    Math.min(x, x + dx * length),
    Math.max(x, x + dx * length),
    Math.min(z, z + dz * length),
    Math.max(z, z + dz * length),
  ]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const node of document.getRoot().listNodes()) {
    if (!node.getName().startsWith('buildings_')) continue;
    const m = node.getWorldMatrix();
    for (const primitive of node.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      const indices = primitive.getIndices();
      const points = new Float64Array(position.getCount() * 3);
      for (let i = 0; i < position.getCount(); i++) {
        const [x, y, z] = position.getElement(i, []);
        for (let k = 0; k < 3; k++) points[i * 3 + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
      }
      const corner = (t) => Array.from(points.subarray(indices.getScalar(t) * 3, indices.getScalar(t) * 3 + 3));
      for (let t = 0; t < indices.getCount(); t += 3) {
        const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
        const x0 = Math.min(a[0], b[0], c[0]);
        const x1 = Math.max(a[0], b[0], c[0]);
        const z0 = Math.min(a[2], b[2], c[2]);
        const z1 = Math.max(a[2], b[2], c[2]);
        for (let r = 0; r < rays.length; r++) {
          const [left, right, near, far] = spans[r];
          if (hit[r] || x1 < left || x0 > right || z1 < near || z0 > far) continue;
          const [ox, oy, oz, dx, dz, length] = rays[r];
          const d = [dx, 0, dz];
          const [u, v] = [sub(b, a), sub(c, a)];
          const p = cross(d, v);
          const det = dot(u, p);
          if (Math.abs(det) < 1e-9) continue;
          const from = sub([ox, oy, oz], a);
          const s = dot(from, p) / det;
          const q = cross(from, u);
          const w = dot(d, q) / det;
          const along = dot(v, q) / det;
          if (s >= -1e-6 && w >= -1e-6 && s + w <= 1 + 1e-6 && along >= 0 && along <= length) hit[r] = true;
        }
      }
    }
  }
  return hit;
}

if (process.argv[3]) {
  process.stdout.write(JSON.stringify(cast(JSON.parse(readFileSync(process.argv[3], 'utf8')))));
  process.exit(0);
}

const nodes = document
  .getRoot()
  .listNodes()
  .map((node) => {
    const out = { name: node.getName(), translation: node.getTranslation(), primitives: [] };
    const matrix = node.getWorldMatrix();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const indices = primitive.getIndices();
      const info = {
        material: primitive.getMaterial()?.getName(),
        triangles: (indices ? indices.getCount() : primitive.getAttribute('POSITION').getCount()) / 3,
        attributes: {},
      };
      for (const semantic of primitive.listSemantics()) {
        const accessor = primitive.getAttribute(semantic);
        const size = accessor.getElementSize();
        const min = Array(size).fill(Infinity);
        const max = Array(size).fill(-Infinity);
        const element = [];
        for (let i = 0; i < accessor.getCount(); i++) {
          accessor.getElement(i, element);
          if (semantic === 'POSITION') {
            const [x, y, z] = element;
            for (let k = 0; k < 3; k++) element[k] = matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k];
          }
          for (let k = 0; k < size; k++) {
            min[k] = Math.min(min[k], element[k]);
            max[k] = Math.max(max[k], element[k]);
          }
        }
        info.attributes[semantic] = { min, max, componentType: accessor.getComponentType() };
      }
      // divergence theorem per axis (equal and positive for outward-facing solids), downward triangles, and how far
      // TEXCOORD_0.y strays from the height on vertical faces
      const position = primitive.getAttribute('POSITION');
      const uv = primitive.getAttribute('TEXCOORD_0');
      const volume = [0, 0, 0];
      const plan = []; // x, z of the corners of every upward triangle of a ground layer
      const corners = []; // x, y, z of the corners of the station's triangles
      let downward = 0;
      let wallVError = 0;
      const world = (i) => {
        const [x, y, z] = position.getElement(i, []);
        return [0, 1, 2].map((k) => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k]);
      };
      for (let t = 0; t < indices.getCount(); t += 3) {
        const ids = [0, 1, 2].map((k) => indices.getScalar(t + k));
        const [a, b, c] = ids.map(world);
        const u = [0, 1, 2].map((k) => b[k] - a[k]);
        const v = [0, 1, 2].map((k) => c[k] - a[k]);
        const area = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((n) => n / 2);
        for (let k = 0; k < 3; k++) volume[k] += (area[k] * (a[k] + b[k] + c[k])) / 3;
        const length = Math.hypot(...area);
        if (length < 1e-6) continue;
        if (info.material?.startsWith('station_')) corners.push(...a, ...b, ...c);
        if (area[1] / length < -0.9) downward++;
        if (area[1] / length > 0.9 && GROUND_LAYERS.has(info.material)) plan.push(a[0], a[2], b[0], b[2], c[0], c[2]);
        if (uv && Math.abs(area[1] / length) < 0.05) {
          for (const [i, point] of [
            [ids[0], a],
            [ids[1], b],
            [ids[2], c],
          ]) {
            wallVError = Math.max(wallVError, Math.abs(uv.getElement(i, [])[1] - point[1]));
          }
        }
      }
      Object.assign(info, { volume, downward, wallVError });
      if (plan.length) info.plan = plan;
      if (corners.length) info.corners = corners;
      // every distinct integer part of TEXCOORD_1.x (the facade style) and the largest fraction (the seed)
      const data = primitive.getAttribute('TEXCOORD_1');
      // models without it use TEXCOORD_0 as exact tags: each distinct "u,v" and the x and z ranges of its vertices
      if (uv && !data) {
        info.tags = {};
        info.depths = {};
        for (let i = 0; i < uv.getCount(); i++) {
          const key = uv.getElement(i, []).join(',');
          const [x, , z] = world(i);
          for (const [ranges, at] of [
            [info.tags, x],
            [info.depths, z],
          ]) {
            const range = (ranges[key] ??= [at, at]);
            range[0] = Math.min(range[0], at);
            range[1] = Math.max(range[1], at);
          }
        }
      }
      if (data) {
        const styles = new Set();
        let seed = 0;
        const element = [];
        for (let i = 0; i < data.getCount(); i++) {
          data.getElement(i, element);
          styles.add(Math.floor(element[0]));
          seed = Math.max(seed, element[0] - Math.floor(element[0]));
        }
        info.styles = [...styles].sort();
        info.maxSeed = seed;
      }
      out.primitives.push(info);
    }
    return out;
  });
process.stdout.write(
  JSON.stringify({
    extensionsRequired: document
      .getRoot()
      .listExtensionsRequired()
      .map((e) => e.extensionName),
    nodes,
  }),
);

// Decode GLBs (meshopt included) and print per-node facts as JSON, a list in the order of the files.
// Usage: bun inspect.mjs file.glb...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const GROUND_LAYERS = new Set(['sidewalk', 'road', 'path', 'gravel', 'park', 'water', 'concourse']);
// the facade style of a big screen, whose texture coordinates measure the picture and not the wall
const SCREEN = 8;

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

function describe(node) {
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
    const facade = primitive.getAttribute('TEXCOORD_1');
    const styleOf = (i) => (facade ? Math.floor(facade.getElement(i, [])[0]) : 0);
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
      // about the node's own middle in plan: the flux through what is left open would grow with the distance from 0
      for (const [k, centre] of [matrix[12], 0, matrix[14]].entries()) volume[k] += area[k] * ((a[k] + b[k] + c[k]) / 3 - centre);
      const length = Math.hypot(...area);
      if (length < 1e-6) continue;
      if (info.material?.startsWith('station_')) corners.push(...a, ...b, ...c);
      if (area[1] / length < -0.9) downward++;
      if (area[1] / length > 0.9 && GROUND_LAYERS.has(info.material)) plan.push(a[0], a[2], b[0], b[2], c[0], c[2]);
      if (uv && Math.abs(area[1] / length) < 0.05 && styleOf(ids[0]) !== SCREEN) {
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
    // models without facades use TEXCOORD_0 as exact tags: each distinct "u,v" and the x and z ranges of its vertices
    if (uv && !facade) {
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
    // every distinct integer part of TEXCOORD_1.x (the style), the largest fraction (the seed), and the range of
    // TEXCOORD_1.y on walls (the floor height) and on screens (width over height)
    if (facade) {
      const styles = new Set();
      const floors = [Infinity, -Infinity];
      const screens = [Infinity, -Infinity];
      let seed = 0;
      const element = [];
      for (let i = 0; i < facade.getCount(); i++) {
        facade.getElement(i, element);
        const style = Math.floor(element[0]);
        styles.add(style);
        seed = Math.max(seed, element[0] - style);
        const range = style === SCREEN ? screens : floors;
        range[0] = Math.min(range[0], element[1]);
        range[1] = Math.max(range[1], element[1]);
      }
      Object.assign(info, { styles: [...styles].sort(), maxSeed: seed, floors, screens: styles.has(SCREEN) ? screens : [] });
    }
    out.primitives.push(info);
  }
  return out;
}

const results = [];
for (const file of process.argv.slice(2)) {
  const document = await io.read(file);
  results.push({
    extensionsRequired: document
      .getRoot()
      .listExtensionsRequired()
      .map((e) => e.extensionName),
    nodes: document.getRoot().listNodes().map(describe),
  });
}
process.stdout.write(JSON.stringify(results));

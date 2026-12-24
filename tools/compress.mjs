// Meshopt-compress a model, or every one in a folder. Usage: bun compress.mjs in.glb out.glb | in-folder out-folder
//
// The building chunks and the forests' canopy lose their normals: the game shades them flat. Only their positions,
// those of the station's tiles, the other normals and the colours are quantised. UVs stay float32 (metres up to hundreds
// and style + seed must survive exactly), and ground positions stay float32 so the 2 cm layering survives.
import { mkdir, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [, , input, output] = process.argv;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

async function compress(input, output) {
  const document = await io.read(input);
  const chunks = document
    .getRoot()
    .listNodes()
    .filter((node) => /^((buildings|skyline|station|stairwell)_|canopy$)/.test(node.getName()));
  for (const node of chunks) for (const primitive of node.getMesh().listPrimitives()) primitive.setAttribute('NORMAL', null);

  await document.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(NORMAL|COLOR_0)$/, quantizeNormal: 8, quantizeColor: 8, cleanup: false }),
  );

  // 14-bit positions per mesh (steps of up to 3.1 cm in the largest chunk of buildings, 5 cm in the skyline), stored in
  // normalised int16 with the offset and scale on the node
  for (const node of chunks) {
    for (const primitive of node.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      const min = position.getMin([]);
      const max = position.getMax([]);
      const centre = min.map((v, i) => (v + max[i]) / 2);
      const half = Math.max(...max.map((v, i) => (v - min[i]) / 2));
      const source = position.getArray();
      const packed = new Int16Array(source.length);
      for (let i = 0; i < source.length; i++) packed[i] = Math.round(((source[i] - centre[i % 3]) / half) * 8191) * 4;
      position.setArray(packed).setNormalized(true);
      node.setTranslation(centre).setScale([1, 1, 1].map(() => (half * 32767) / 32764));
    }
  }
  await document.transform(prune({ propertyTypes: ['Accessor'], keepAttributes: true }));
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  await io.write(output, document);
}

if ((await stat(input)).isDirectory()) {
  await mkdir(output, { recursive: true });
  for (const file of await readdir(input)) await compress(join(input, file), join(output, basename(file)));
} else {
  await compress(input, output);
}

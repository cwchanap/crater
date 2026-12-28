// Keep the tall facades of the eastern models as one distant mesh per tile.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { copyToDocument, dequantize, joinPrimitives, transformPrimitive, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const output = new Document();
const scene = output.createScene();
/** The folder and the names of the models of each section. */
const guide = async (folder, name) => {
  const { tiles } = JSON.parse(await readFile(`data/${folder}/${name}.json`, 'utf8'));
  return Object.keys(tiles).map((tile) => [folder, tile]);
};
const sections = [
  await guide('yotsuya', 'avenue'),
  [['tokyo', 'tokyo']],
  await guide('ueno', 'ueno'),
  await guide('keikyu', 'tokaido'),
  await guide('keikyu', 'kamata'),
  await guide('keikyu', 'haneda'),
  await guide('chuo', 'gaien'),
  await guide('chuo', 'iidabashi'),
  await guide('chuo', 'ochanomizu'),
  await guide('marunouchi', 'akasaka'),
  await guide('marunouchi', 'kasumigaseki'),
  await guide('marunouchi', 'ginza'),
  await guide('minato', 'nogizaka'),
  await guide('minato', 'roppongi'),
  await guide('minato', 'azabu'),
  await guide('minato', 'shiba'),
  await guide('minato', 'shimbashi'),
  await guide('minato', 'mita'),
  await guide('minato', 'shirokane'),
  await guide('minato', 'shinagawa'),
  await guide('minato', 'odaiba'),
  await guide('ginza', 'aoyama'),
  await guide('ginza', 'toranomon'),
  await guide('ginza', 'nihombashi'),
  await guide('ginza', 'asakusa'),
];
for (const [folder, name] of sections.flat()) {
  const source = await io.read(`data/${folder}/${name}.glb`);
  await source.transform(dequantize());
  const parts = [];
  for (const node of source.getRoot().listNodes()) {
    // what is fine, like the hangers of the Rainbow Bridge, is not to be seen from where the tile is not loaded
    if (!node.getName().startsWith('buildings_') || node.getName().startsWith('buildings_fine_')) continue;
    for (const part of node.getMesh().listPrimitives()) {
      transformPrimitive(part, node.getWorldMatrix());
      const positions = part.getAttribute('POSITION').getArray();
      const indices = part.getIndices().getArray();
      const high = [];
      // Omit short buildings. Extend towers down to the ground where their podium has been omitted.
      for (let i = 1; i < positions.length; i += 3) if (positions[i] < 45) positions[i] = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const face = indices.subarray(i, i + 3);
        if (face.some((v) => positions[3 * v + 1] > 0)) high.push(...face);
      }
      if (high.length) {
        part.getIndices().setArray(new Uint32Array(high));
        parts.push(part);
      }
    }
  }
  if (!parts.length) continue;
  const mesh = source.createMesh().addPrimitive(joinPrimitives(parts));
  scene.addChild(output.createNode('skyline_' + name).setMesh(copyToDocument(output, source, [mesh]).get(mesh)));
}
await output.transform(unpartition());
await mkdir('data/work', { recursive: true });
await io.write('data/work/east.glb', output);
execFileSync('bun', ['tools/compress.mjs', 'data/work/east.glb', 'data/yotsuya/skyline.glb'], { stdio: 'inherit' });

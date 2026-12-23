/** What a material's patch does to three's shader, run on a stand-in holding only the chunks that patches hook into. */
import type { IUniform, Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

const VERTEX = ['common', 'begin_vertex', 'fog_vertex'];
const FRAGMENT = [
  'common',
  'clipping_planes_fragment',
  'color_fragment',
  'normal_fragment_maps',
  'emissivemap_fragment',
  'envmap_fragment',
];
const chunks = (names: string[]): string => names.map((n) => `#include <${n}>`).join('\n');

export interface Compiled {
  uniforms: Record<string, IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export function compile(material: Material): Compiled {
  const shader: Compiled = { uniforms: {}, vertexShader: chunks(VERTEX), fragmentShader: chunks(FRAGMENT) };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, {} as WebGLRenderer);
  return shader;
}

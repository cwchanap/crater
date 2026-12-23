/** What a material's patch does to three's own shader for a material of its type, before the chunks are filled in. */
import { ShaderLib, type IUniform, type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';

const SHADERS: Record<string, { vertexShader: string; fragmentShader: string }> = {
  MeshBasicMaterial: ShaderLib.basic,
  MeshLambertMaterial: ShaderLib.lambert,
  MeshStandardMaterial: ShaderLib.standard,
};

/** Shader source whose replace throws where a string's would silently leave the patch out. */
const strict = (source: string): string =>
  ({
    replace: (target: string, by: string): string => {
      if (!source.includes(target)) throw new Error(`the shader has no ${target}`);
      return strict(source.replace(target, by));
    },
    toString: () => source,
  }) as unknown as string;

export interface Compiled {
  uniforms: Record<string, IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export function compile(material: Material): Compiled {
  const { vertexShader, fragmentShader } = SHADERS[material.type];
  const shader: Compiled = { uniforms: {}, vertexShader: strict(vertexShader), fragmentShader: strict(fragmentShader) };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, {} as WebGLRenderer);
  return { uniforms: shader.uniforms, vertexShader: String(shader.vertexShader), fragmentShader: String(shader.fragmentShader) };
}

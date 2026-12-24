/** HDR render target, a small dual-filter bloom (cheap enough for phones) and tone mapping. */
import {
  HalfFloatType,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const LEVELS = 5;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

function pass(fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
}

export class Post {
  private readonly scene: WebGLRenderTarget;
  private readonly mips: WebGLRenderTarget[] = [];
  private readonly quad = new FullScreenQuad();
  private readonly down = pass(
    /* glsl */ `
      uniform sampler2D source;
      uniform vec2 texel;
      uniform float threshold;
      varying vec2 vUv;
      void main() {
        vec3 sum = vec3(0.0);
        float weight = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 offset = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
          vec3 c = min(texture2D(source, vUv + offset * texel).rgb, vec3(12.0));
          float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
          if (threshold > 0.0) c *= smoothstep(threshold * 0.6, threshold * 1.6, max(luma, max(c.r, max(c.g, c.b)) * 0.6));
          // weighting by brightness keeps single hot pixels from flickering
          float w = threshold > 0.0 ? 1.0 / (1.0 + luma) : 1.0;
          sum += c * w;
          weight += w;
        }
        gl_FragColor = vec4(sum / weight, 1.0);
      }
    `,
    { source: { value: null }, texel: { value: new Vector2() }, threshold: { value: 0 } },
  );
  private readonly up = pass(
    /* glsl */ `
      uniform sampler2D source;
      uniform sampler2D finer;
      uniform vec2 texel;
      varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(source, vUv).rgb * 4.0;
        sum += (texture2D(source, vUv + vec2(texel.x, 0.0)).rgb + texture2D(source, vUv - vec2(texel.x, 0.0)).rgb) * 2.0;
        sum += (texture2D(source, vUv + vec2(0.0, texel.y)).rgb + texture2D(source, vUv - vec2(0.0, texel.y)).rgb) * 2.0;
        sum += texture2D(source, vUv + texel).rgb + texture2D(source, vUv - texel).rgb;
        sum += texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb;
        gl_FragColor = vec4(texture2D(finer, vUv).rgb + sum / 16.0 * 0.85, 1.0);
      }
    `,
    { source: { value: null }, finer: { value: null }, texel: { value: new Vector2() } },
  );
  private readonly ups: WebGLRenderTarget[] = [];
  private readonly final = pass(
    /* glsl */ `
      uniform sampler2D source;
      uniform sampler2D bloom;
      uniform float strength;
      varying vec2 vUv;
      void main() {
        vec3 color = texture2D(source, vUv).rgb + texture2D(bloom, vUv).rgb * strength;
        vec2 centred = vUv - 0.5;
        color *= 1.0 - 0.28 * smoothstep(0.25, 0.8, dot(centred, centred) * 2.0);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // dither away banding in the night sky
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }
    `,
    { source: { value: null }, bloom: { value: null }, strength: { value: 0 } },
  );

  constructor(
    private readonly renderer: WebGLRenderer,
    samples: number,
  ) {
    this.scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples });
    for (let i = 0; i < LEVELS; i++) {
      this.mips.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
      if (i < LEVELS - 1) this.ups.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    }
  }

  setSize(width: number, height: number): void {
    this.scene.setSize(width, height);
    for (let i = 0; i < LEVELS; i++) {
      const w = Math.max(1, width >> (i + 1));
      const h = Math.max(1, height >> (i + 1));
      this.mips[i].setSize(w, h);
      this.ups[i]?.setSize(w, h);
    }
  }

  /** Compiles the scene's shaders for the HDR target, which takes other variants than the screen does. */
  compile(scene: Scene, camera: PerspectiveCamera): Promise<unknown> {
    this.renderer.setRenderTarget(this.scene);
    // three reads the bound target during the call, not when the promise settles
    const compiled = this.renderer.compileAsync(scene, camera);
    this.renderer.setRenderTarget(null);
    return compiled;
  }

  /**
   * Hands the GPU all that is new in the scene, by drawing it where nothing shows: into a single pixel of the picture,
   * which the next `render` paints over.
   */
  upload(scene: Scene, camera: PerspectiveCamera): void {
    this.scene.scissorTest = true;
    this.scene.scissor.set(0, 0, 1, 1);
    this.renderer.setRenderTarget(this.scene);
    this.renderer.render(scene, camera);
    this.scene.scissorTest = false;
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }

  private bloom(): Texture {
    let source = this.scene;
    for (let i = 0; i < LEVELS; i++) {
      this.down.uniforms.source.value = source.texture;
      this.down.uniforms.texel.value.set(1 / source.width, 1 / source.height);
      this.down.uniforms.threshold.value = i === 0 ? 1.05 : 0;
      this.draw(this.down, this.mips[i]);
      source = this.mips[i];
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.up.uniforms.source.value = source.texture;
      this.up.uniforms.finer.value = this.mips[i].texture;
      this.up.uniforms.texel.value.set(1 / source.width, 1 / source.height);
      this.draw(this.up, this.ups[i]);
      source = this.ups[i];
    }
    return source.texture;
  }

  render(scene: Scene, camera: PerspectiveCamera, strength: number): void {
    this.renderer.setRenderTarget(this.scene);
    this.renderer.render(scene, camera);
    this.final.uniforms.bloom.value = strength > 0.01 ? this.bloom() : null;
    this.final.uniforms.strength.value = strength > 0.01 ? strength : 0;
    this.final.uniforms.source.value = this.scene.texture;
    this.draw(this.final, null);
  }
}

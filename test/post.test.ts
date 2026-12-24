import {
  HalfFloatType,
  PerspectiveCamera,
  Scene,
  type Mesh,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Post } from '../src/post';

/** One draw: where it went, and what the material was given at that moment. */
interface Draw {
  target: WebGLRenderTarget | null;
  size: [number, number] | null;
  /** The rectangle the draw is held to, if any. */
  clip: number[] | null;
  material: ShaderMaterial | null;
  source?: Texture;
  finer?: Texture;
  bloom?: Texture | null;
  strength?: number;
  threshold?: number;
}

function fakeRenderer() {
  const draws: Draw[] = [];
  let target: WebGLRenderTarget | null = null;
  const compiled = Promise.resolve();
  const targetsAtCompile: (WebGLRenderTarget | null)[] = [];
  const renderer = {
    setRenderTarget: (t: WebGLRenderTarget | null) => void (target = t),
    render: (object: Scene | Mesh) => {
      const material = 'material' in object ? (object.material as ShaderMaterial) : null;
      const u = material?.uniforms;
      draws.push({
        target,
        size: target && [target.width, target.height],
        clip: target?.scissorTest ? target.scissor.toArray() : null,
        material,
        source: u?.source?.value,
        finer: u?.finer?.value,
        bloom: u?.bloom?.value,
        strength: u?.strength?.value,
        threshold: u?.threshold?.value,
      });
    },
    compileAsync: vi.fn(() => {
      targetsAtCompile.push(target);
      return compiled;
    }),
  };
  return { renderer: renderer as unknown as WebGLRenderer, draws, compiled, targetsAtCompile, current: () => target };
}

const scene = new Scene();
const camera = new PerspectiveCamera();

describe('drawing a frame', () => {
  it('draws the scene in HDR, blooms it down and up through halving sizes, and tone maps it to the screen', () => {
    const { renderer, draws } = fakeRenderer();
    const post = new Post(renderer, 4);
    post.setSize(800, 600);
    post.render(scene, camera, 0.5);

    expect(draws.map((d) => d.size)).toEqual([
      [800, 600],
      [400, 300],
      [200, 150],
      [100, 75],
      [50, 37],
      [25, 18],
      [50, 37],
      [100, 75],
      [200, 150],
      [400, 300],
      null,
    ]);
    const hdr = draws[0].target!;
    expect([hdr.samples, hdr.texture.type, draws[0].material]).toEqual([4, HalfFloatType, null]);
    // each step down reads the one before it, and only the first keeps just the bright parts
    const down = draws.slice(1, 6);
    expect(down.map((d) => d.source)).toEqual(draws.slice(0, 5).map((d) => d.target!.texture));
    expect(down.map((d) => d.threshold! > 0)).toEqual([true, false, false, false, false]);
    // each step up adds the one before it to the step down of its own size
    const up = draws.slice(6, 10);
    expect(up.map((d) => d.source)).toEqual(draws.slice(5, 9).map((d) => d.target!.texture));
    expect(up.map((d) => d.finer)).toEqual(
      draws
        .slice(1, 5)
        .reverse()
        .map((d) => d.target!.texture),
    );
    const screen = draws.at(-1)!;
    expect([screen.source, screen.bloom, screen.strength]).toEqual([hdr.texture, draws[9].target!.texture, 0.5]);
  });

  it('skips the bloom when there is none to see', () => {
    const { renderer, draws } = fakeRenderer();
    const post = new Post(renderer, 2);
    post.setSize(800, 600);
    post.render(scene, camera, 0.5);
    draws.length = 0;
    post.render(scene, camera, 0);
    expect(draws.map((d) => d.size)).toEqual([[800, 600], null]);
    expect([draws[1].bloom, draws[1].strength]).toEqual([null, 0]);
  });

  it('keeps every bloom level at least a pixel big on a tiny screen', () => {
    const { renderer, draws } = fakeRenderer();
    const post = new Post(renderer, 0);
    post.setSize(8, 4);
    post.render(scene, camera, 1);
    expect(draws.slice(1, 6).map((d) => d.size)).toEqual([
      [4, 2],
      [2, 1],
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
  });

  it('uploads what is new by drawing the scene into one pixel of the HDR target, leaving later frames whole', () => {
    const { renderer, draws } = fakeRenderer();
    const post = new Post(renderer, 4);
    post.setSize(640, 480);
    post.upload(scene, camera);
    expect(draws.map((d) => [d.size, d.material, d.clip])).toEqual([[[640, 480], null, [0, 0, 1, 1]]]);
    draws.length = 0;
    post.render(scene, camera, 0);
    expect(draws.map((d) => d.clip)).toEqual([null, null]);
  });

  it('compiles the scene for the HDR target and hands the screen back at once', () => {
    const { renderer, draws, compiled, targetsAtCompile, current } = fakeRenderer();
    const post = new Post(renderer, 4);
    post.setSize(640, 480);
    expect(post.compile(scene, camera)).toBe(compiled);
    expect([targetsAtCompile[0]!.width, targetsAtCompile[0]!.height]).toEqual([640, 480]);
    expect(current()).toBeNull();
    expect(draws).toEqual([]);
  });
});

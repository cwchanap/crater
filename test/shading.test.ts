import { MeshLambertMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { createGroundMaterial, SURFACES } from '../src/ground';
import { createMetroMaterial } from '../src/metro';
import { createSharedUniforms, patchMaterial } from '../src/shading';
import { compile } from './shader.fixture';

const uniforms = createSharedUniforms(new Texture(), { minX: -20, maxX: 80, minZ: 10, maxZ: 60 });

describe('what every material shares', () => {
  it('starts at night, with the glow map stretched over the bounds', () => {
    expect(uniforms.uNight.value).toBe(1);
    expect(uniforms.uGlowRect.value.toArray()).toEqual([-20, 10, 1 / 100, 1 / 50]);
  });

  it('patches a material: the uniforms handed over, the code put after the chunks named', () => {
    const material = new MeshLambertMaterial();
    patchMaterial(material, uniforms, {
      key: 'mine',
      vertex: 'VERTEX_CODE',
      displace: 'DISPLACE_CODE',
      vertexPars: 'VERTEX_PARS',
      fragmentPars: 'FRAGMENT_PARS',
      after: { color_fragment: 'AFTER_COLOR' },
    });
    const shader = compile(material);
    expect(shader.uniforms.uNight).toBe(uniforms.uNight);
    expect(shader.vertexShader).toContain('VERTEX_PARS');
    expect(shader.vertexShader).toMatch(/<begin_vertex>\s+DISPLACE_CODE/);
    expect(shader.vertexShader).toContain('VERTEX_CODE');
    expect(shader.fragmentShader).toContain('FRAGMENT_PARS');
    expect(shader.fragmentShader).toMatch(/<color_fragment>\s+AFTER_COLOR/);
    // so that three does not reuse the program of another patch
    expect(material.customProgramCacheKey()).toBe('mine');
  });
});

describe('what is under the streets', () => {
  it('is lit by its own lamps, whatever the sun and the haze do', () => {
    const material = createMetroMaterial(uniforms);
    expect([material.type, material.fog]).toEqual(['MeshBasicMaterial', false]);
    const { vertexShader, fragmentShader } = compile(material);
    expect(vertexShader).toContain('vStyle = aStyle;');
    expect(fragmentShader).toMatch(/<color_fragment>\s+\{\s+vec2 uv = vWallUv;/);
    expect(fragmentShader.split('diffuseColor.rgb = seen;')).toHaveLength(2);
  });
});

describe('the ground', () => {
  it('layers its surfaces by how far each is drawn nearer: paint over road, pavement over paint, track over all', () => {
    const offset = Object.fromEntries(
      SURFACES.map((surface) => {
        const material = createGroundMaterial(surface, uniforms);
        expect(material.polygonOffset).toBe(material.polygonOffsetFactor < 0);
        return [surface, material.polygonOffsetFactor];
      }),
    );
    expect(offset.road).toBeCloseTo(0);
    expect(offset.marking).toBeLessThan(0);
    expect(offset.sidewalk).toBeLessThan(offset.marking);
    expect(offset.rail_track).toBeLessThan(offset.sidewalk);
  });

  it('gives each surface its own colour and its own program', () => {
    const materials = SURFACES.map((surface) => createGroundMaterial(surface, uniforms));
    expect(new Set(materials.map((m) => m.color.getHex())).size).toBe(SURFACES.length);
    expect(new Set(materials.map((m) => m.customProgramCacheKey())).size).toBe(SURFACES.length);
    for (const material of materials) expect(compile(material).uniforms.uGlow).toBe(uniforms.uGlow);
  });
});

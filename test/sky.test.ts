import { DirectionalLight, FogExp2, HemisphereLight, Mesh, Scene, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { createSharedUniforms } from '../src/shading';
import { Sky } from '../src/sky';

function sky(shadowSize = 1024, bay?: [number, number, number, number]) {
  const scene = new Scene();
  const uniforms = createSharedUniforms(new Texture(), { minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  const made = new Sky(scene, uniforms, shadowSize, bay);
  const child = <T>(type: new (...args: never[]) => T): T => made.group.children.find((c) => c instanceof type) as T;
  return {
    sky: made,
    scene,
    uniforms,
    fog: scene.fog as FogExp2,
    dome: child(Mesh),
    hemi: child(HemisphereLight),
    sun: child(DirectionalLight),
  };
}

describe('the sky', () => {
  it('starts at night: haze the colour of the horizon, a moon that casts no shadows', () => {
    const { sky: s, uniforms, fog, sun } = sky();
    expect([s.time, uniforms.uNight.value]).toEqual(['night', 1]);
    expect(fog.color.getHex()).toBe(uniforms.uSkyHorizon.value.getHex());
    // a blue night, not the black or white that the colours start as
    expect(fog.color.b).toBeGreaterThan(fog.color.r);
    expect([sun.shadow.intensity, sun.shadow.autoUpdate]).toEqual([0, false]);
  });

  it('turns to day at once when asked to: bright sun with shadows, thinner haze, blue above', () => {
    const { sky: s, uniforms, fog, sun, hemi } = sky(2048);
    const [zenith, ground] = [uniforms.uSkyZenith.value.clone(), hemi.groundColor.clone()];
    const [horizon, haze] = [uniforms.uSkyHorizon.value.clone(), fog.density];
    const [moon, dim] = [sun.intensity, hemi.intensity];
    s.set('day', true);
    expect([s.time, uniforms.uNight.value]).toEqual(['day', 0]);
    expect(fog.density).toBeLessThan(haze);
    expect(uniforms.uSkyHorizon.value.r).toBeGreaterThan(horizon.r);
    expect([sun.castShadow, ...sun.shadow.mapSize.toArray()]).toEqual([true, 2048, 2048]);
    expect([sun.shadow.intensity, sun.shadow.autoUpdate]).toEqual([1, true]);
    expect(sun.intensity).toBeGreaterThan(moon);
    expect(hemi.intensity).toBeGreaterThan(dim);
    expect(uniforms.uSkyZenith.value.b).toBeGreaterThan(zenith.b);
    expect(hemi.groundColor.getHex()).not.toBe(ground.getHex());
  });

  it('otherwise fades there and back over a second or so, and stops on arrival', () => {
    const { sky: s, uniforms } = sky();
    s.set('day');
    // the choice counts at once, the light follows
    expect([s.time, uniforms.uNight.value]).toEqual(['day', 1]);
    s.update(0.55, 0, 0);
    expect(uniforms.uNight.value).toBeCloseTo(0.5);
    s.update(5, 0, 0);
    expect(uniforms.uNight.value).toBe(0);
    s.set('night');
    s.update(0.275, 0, 0);
    expect(uniforms.uNight.value).toBeCloseTo(0.25);
    s.update(5, 0, 0);
    expect(uniforms.uNight.value).toBe(1);
  });

  it('carries the sun along with the player in whole shadow texels, so edges do not crawl', () => {
    const { sky: s, sun } = sky(1024);
    const texel = 140 / 1024;
    s.update(0, 100.05, -33.3);
    const { x, z } = sun.target.position;
    expect([x / texel, z / texel]).toEqual([expect.closeTo(Math.round(x / texel)), expect.closeTo(Math.round(z / texel))]);
    expect(Math.hypot(x - 100.05, z + 33.3)).toBeLessThan(texel);
    // and stays in the same direction from there
    const from = sun.position.clone().sub(sun.target.position);
    expect(from.length()).toBeCloseTo(350);
    expect(from.y).toBeGreaterThan(200);
  });

  it('thins its haze towards open water, by day too, and has all of it back in the city', () => {
    const { sky: s, fog } = sky(1024, [0, 0, 1000, 1000]);
    /** How much of the city's haze there is that far west of the water. */
    const from = (west: number, city: number): number => {
      s.update(0, -west, 500);
      return fog.density / city;
    };
    for (const time of ['night', 'day'] as const) {
      s.update(0, -5000, 500);
      s.set(time, true);
      const city = fog.density;
      const way = [600, 450, 300, 150, 0, -10].map((west) => from(west, city));
      expect(way[0]).toBe(1);
      for (const [i, haze] of way.slice(1, 5).entries()) expect(haze).toBeLessThan(way[i]);
      expect(way[4]).toBeCloseTo(0.55);
      expect(way[5]).toBe(way[4]);
      expect(from(5000, city)).toBe(1);
    }
  });

  it('can put the dome away underground while the lights stay', () => {
    const { sky: s, dome, hemi, sun } = sky();
    s.show(false);
    expect([dome.visible, hemi.visible, sun.visible, s.group.visible]).toEqual([false, true, true, true]);
    s.show(true);
    expect(dome.visible).toBe(true);
  });

  it('gives way to the lamps in a tunnel by day, and comes back after it', () => {
    const { sky: s, dome, hemi, sun } = sky();
    s.set('day', true);
    const lit = () => [dome.visible, hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity, sun.intensity, sun.shadow.autoUpdate];
    const outside = lit();
    s.show(false, true);
    // the same light from above and below, none from the sun, whose shadows are not drawn meanwhile
    expect(lit()).toEqual([false, 0xe6e2d8, 0xe6e2d8, 2.2, 0, false]);
    // night falling on the way changes nothing down there
    s.set('night', true);
    expect(lit()).toEqual([false, 0xe6e2d8, 0xe6e2d8, 2.2, 0, false]);
    s.set('day', true);
    s.show(true, false);
    expect(lit()).toEqual(outside);
  });
});

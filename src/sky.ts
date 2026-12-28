/** Day/night: sky dome, sun or moon, hemisphere light, haze, and the blend between the two moods. */
import {
  BackSide,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import { COMMON_GLSL, type SharedUniforms } from './shading';

export type TimeOfDay = 'day' | 'night';

const PALETTE = {
  night: {
    horizon: new Color(0x393260),
    zenith: new Color(0x10163c),
    glow: new Color(0x6e3d68),
    hemiSky: new Color(0x6a74c0),
    hemiGround: new Color(0x55402f),
    hemi: 1.15,
    sun: new Color(0x8ea4ff),
    sunPower: 0.3,
    fog: 0.00125,
  },
  day: {
    horizon: new Color(0xbdd2e8),
    zenith: new Color(0x2f6fc9),
    glow: new Color(0xe8eef5),
    hemiSky: new Color(0xd3e3fa),
    hemiGround: new Color(0xa89a86),
    hemi: 1.9,
    sun: new Color(0xfff0d6),
    sunPower: 2.7,
    fog: 0.0007,
  },
};

/** The light in a tunnel, from all sides. */
const LAMPS = new Color(0xe6e2d8);

/** How much of the haze there is over open water, and m from it to where there is all of it. */
const OVER_WATER = 0.55;
const SHORE = 600;

const SUN_DIRECTION = new Vector3(0.42, 0.72, 0.55).normalize();
const SHADOW_HALF = 70;

export class Sky {
  readonly group = new Group();
  private readonly dome: Mesh;
  private readonly hemi = new HemisphereLight();
  private readonly sun = new DirectionalLight();
  private readonly fog = new FogExp2(0, 0.001);
  private target = 1;
  private blend = 1;
  private lamps = false;
  /** How thick the haze is where the player is, 1 in the city. */
  private haze = 1;
  private readonly glow = { value: new Color() };
  private readonly sunDirection = { value: SUN_DIRECTION };

  constructor(
    scene: Scene,
    private readonly uniforms: SharedUniforms,
    shadowSize: number,
    /** The open water, as min x, min z, max x, max z. */
    private readonly bay?: readonly [number, number, number, number],
  ) {
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, uSkyGlow: this.glow, uSunDirection: this.sunDirection },
      side: BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vWorld = position;
          vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
          gl_Position = clip.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyGlow;
        uniform vec3 uSunDirection;
        float clouds(vec2 p) {
          return vnoise(p) * 0.55 + vnoise(p * 2.3 + 11.0) * 0.3 + vnoise(p * 5.1 + 29.0) * 0.15;
        }
        void main() {
          vec3 dir = normalize(vWorld);
          float height = max(dir.y, 0.0);
          vec3 color = mix(uSkyHorizon, uSkyZenith, pow(smoothstep(0.0, 0.75, height), 0.65));
          // the haze band where the city lights the air (night) or the sun whitens it (day)
          float band = smoothstep(0.0, 0.06, height) * exp(-height * 7.0);
          color = mix(color, uSkyGlow, band * 0.75);

          vec2 cloudAt = dir.xz / (height + 0.18) * 1.6 + uTime * 0.004;
          float cover = smoothstep(0.48, 0.82, clouds(cloudAt)) * smoothstep(0.03, 0.25, height);
          vec3 cloudColor = mix(vec3(0.95, 0.96, 0.98), uSkyGlow * 0.75, uNight);
          color = mix(color, cloudColor, cover * mix(0.7, 0.45, uNight));

          float sun = max(dot(dir, uSunDirection), 0.0);
          color += (1.0 - uNight) * (vec3(14.0, 12.0, 9.0) * smoothstep(0.9993, 0.9997, sun) + vec3(0.3, 0.24, 0.16) * pow(sun, 24.0));

          float star = step(0.9988, hash21(floor(dir.xz / (dir.y + 0.4) * 320.0)));
          color += uNight * star * smoothstep(0.35, 0.8, height) * 0.14 * (1.0 - cover);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    this.dome = new Mesh(new SphereGeometry(100, 32, 16), material);
    this.dome.frustumCulled = false;
    // after the opaque city, so only the pixels that still show sky are shaded
    this.dome.renderOrder = 1;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -SHADOW_HALF;
    camera.right = camera.top = SHADOW_HALF;
    camera.near = 10;
    camera.far = 700;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.35;

    this.group.add(this.dome, this.hemi, this.sun, this.sun.target);
    scene.fog = this.fog;
    this.apply();
  }

  get time(): TimeOfDay {
    return this.target > 0.5 ? 'night' : 'day';
  }

  /**
   * The dome goes where no sky can be seen: down in the station, away from every stairwell. The lights stay, but in a
   * tunnel its `lamps` take their place.
   */
  show(dome: boolean, lamps = false): void {
    this.dome.visible = dome;
    if (lamps === this.lamps) return;
    this.lamps = lamps;
    this.apply();
  }

  /** `instant` skips the transition. */
  set(time: TimeOfDay, instant = false): void {
    this.target = time === 'night' ? 1 : 0;
    if (instant) {
      this.blend = this.target;
      this.apply();
    }
  }

  private apply(): void {
    const t = this.blend;
    const { day, night } = PALETTE;
    this.uniforms.uNight.value = t;
    this.uniforms.uSkyHorizon.value.lerpColors(day.horizon, night.horizon, t);
    this.uniforms.uSkyZenith.value.lerpColors(day.zenith, night.zenith, t);
    this.glow.value.lerpColors(day.glow, night.glow, t);
    this.fog.color.copy(this.uniforms.uSkyHorizon.value);
    this.fog.density = (day.fog + (night.fog - day.fog) * t) * this.haze;
    this.hemi.color.lerpColors(day.hemiSky, night.hemiSky, t);
    this.hemi.groundColor.lerpColors(day.hemiGround, night.hemiGround, t);
    this.hemi.intensity = day.hemi + (night.hemi - day.hemi) * t;
    this.sun.color.lerpColors(day.sun, night.sun, t);
    this.sun.intensity = day.sunPower + (night.sunPower - day.sunPower) * t;
    // moon shadows would be invisible: keep the shader variant but stop paying for the map
    this.sun.shadow.intensity = 1 - t;
    this.sun.shadow.autoUpdate = t < 0.98 && !this.lamps;
    if (!this.lamps) return;
    this.hemi.color.copy(LAMPS);
    this.hemi.groundColor.copy(LAMPS);
    this.hemi.intensity = 2.2;
    this.sun.intensity = 0;
  }

  update(dt: number, x: number, z: number): void {
    if (this.blend !== this.target) {
      const step = dt / 1.1;
      this.blend = this.target > this.blend ? Math.min(this.target, this.blend + step) : Math.max(this.target, this.blend - step);
      this.apply();
    }
    if (this.bay) {
      const [minX, minZ, maxX, maxZ] = this.bay;
      const away = Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
      const haze = OVER_WATER + (1 - OVER_WATER) * Math.min(1, away / SHORE);
      if (haze !== this.haze) {
        this.haze = haze;
        this.apply();
      }
    }
    // move in whole shadow texels so edges do not crawl as the player walks
    const texel = (SHADOW_HALF * 2) / this.sun.shadow.mapSize.x;
    const sx = Math.round(x / texel) * texel;
    const sz = Math.round(z / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIRECTION, 350);
  }
}

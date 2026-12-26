/** One mix for the walk. The city keeps playing across the thresholds of shops and station stairs. */
import { element } from './dom';
import { clamp, smooth } from './math';
import type { Player } from './player';
import { CRUISE } from './ride';

const files = import.meta.glob<string>('./sfx/*.mp3', { eager: true, query: '?url&no-inline', import: 'default' });
const loops = ['street', 'station', 'store', 'bike'];
const preference = 'crater.sound';

export class Sound {
  private context?: AudioContext;
  private enabled = true;
  private readonly clips = new Map<string, AudioBuffer>();
  private readonly playing = new Map<string, { source: AudioBufferSourceNode; volume: GainNode; level: number; rate: number }>();
  private foot = 0;
  private airborne = false;
  private step = 0;

  constructor(private readonly assets: Record<string, string> = files) {}

  /** Called by Start walking, while the browser allows audio. Never hold up the game for a download. */
  start(): void {
    const button = element('sound');
    const sync = (confirm = false): void => {
      button.setAttribute('aria-pressed', String(this.enabled));
      element('sound-state').textContent = this.enabled ? 'On' : 'Off';
      if (this.enabled && !document.hidden) {
        if (!this.context) {
          const context = (this.context = new AudioContext());
          // The first press starts audio. Confirm it as soon as its short sample is ready.
          for (const [path, url] of Object.entries(this.assets)) {
            const name = path.slice('./sfx/'.length, -4);
            this.load(context, name, url).catch(() => console.warn(`Could not load sound: ${name}`));
          }
        } else if (confirm) {
          void this.context.resume().then(() => this.click());
          return;
        }
        void this.context.resume();
      } else {
        void this.context?.suspend();
      }
    };
    if (!window.AudioContext || !Object.keys(this.assets).length) {
      button.hidden = true;
      return;
    }
    try {
      this.enabled = localStorage.getItem(preference) !== 'off';
    } catch {
      // A sandboxed frame may have no storage.
    }
    button.addEventListener('click', () => {
      this.enabled = !this.enabled;
      sync(true);
      try {
        localStorage.setItem(preference, this.enabled ? 'on' : 'off');
      } catch {
        // The setting lasts for this walk.
      }
    });
    document.addEventListener('visibilitychange', () => sync());
    sync();
  }

  private async load(context: AudioContext, name: string, url: string): Promise<void> {
    const response = await fetch(url);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (!loops.includes(name)) {
      this.clips.set(name, buffer);
      if (name === 'click') this.click();
      return;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const volume = context.createGain();
    volume.gain.value = 0;
    source.connect(volume).connect(context.destination);
    source.start();
    this.playing.set(name, { source, volume, level: 0, rate: 1 });
  }

  click(): void {
    this.play('click', 0.21);
  }

  play(name: 'click' | 'basket' | 'pay' | 'lock' | 'land' | `step${number}`, level = 0.32, rate = 1): void {
    const buffer = this.clips.get(name);
    const context = this.context;
    if (!context || !buffer || context.state !== 'running' || !this.enabled) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const volume = context.createGain();
    volume.gain.value = level;
    source.connect(volume).connect(context.destination);
    source.start();
  }

  private mix(name: string, level: number, rate?: number): void {
    const loop = this.playing.get(name);
    if (!loop) return;
    const now = loop.source.context.currentTime;
    if (level !== loop.level) {
      loop.volume.gain.setTargetAtTime(level, now, rate === undefined ? 0.18 : 0.06);
      loop.level = level;
    }
    if (rate !== undefined && rate !== loop.rate) {
      loop.source.playbackRate.setTargetAtTime(rate, now, 0.06);
      loop.rate = rate;
    }
  }

  update(player: Player, shopping: boolean): void {
    if (!this.enabled || document.hidden) return;
    const { speed, ride, hop, footfall } = player;
    const below = player.sheet === null ? 0 : smooth(0, 3, -player.ground);
    this.mix('street', shopping ? 0.04 : 0.21 * (1 - below));
    this.mix('station', 0.19 * below);
    this.mix('store', shopping ? 0.16 : 0);
    const rolling = ride ? clamp(speed / CRUISE, 0, 1.5) : 0;
    this.mix('bike', 0.16 * Math.min(1, rolling), 0.45 + 0.55 * rolling);

    if (!ride && hop === 0) {
      if (this.airborne) this.play('land', 0.65, 0.85);
      else if (footfall !== this.foot && speed > 0.5) {
        this.step = (this.step % 6) + 1;
        this.play(`step${this.step}`, 0.26 + speed * 0.023, 0.9 + speed * 0.035);
      }
    }
    this.foot = footfall;
    this.airborne = hop > 0;
  }
}
